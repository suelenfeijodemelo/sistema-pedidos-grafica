import { BusinessRuleError, forbidden, notFound } from '../http/errors';
import {
  ehFuncionario,
  podeAcessarPedido,
  rotuloPerfil,
  temPermissao,
} from '../domain/permissions';
import { dataPrevistaEntrega, resumirPagamentos } from '@cardgraf/regras/pagamento';
import { inicioCicloRecuperacao, pedidoAbandonado } from '@cardgraf/regras/recuperacao';
import type { ConfigRepository } from '../repositories/config.repository';
import type { StatusesRepository } from '../repositories/statuses.repository';
import type { UsersRepository } from '../repositories/users.repository';
import {
  ETAPAS_RESPONSAVEL_PEDIDO,
  eixosDoPedido,
  etapaResponsavelDaProducao,
  pedidoEncerrado,
  rotuloEtapaResponsavel,
  rotuloStatusFixo,
  statusLegadoDosEixos,
  statusPagamentoPorConfirmado,
} from '@cardgraf/regras/status';
import type { NotificationsService } from './notifications.service';
import type { NotificacoesExternasService } from './notificacoes-externas.service';
import type { IntegracoesService } from './integracoes.service';
import type { EventoWebhook } from '../domain/integracoes';
import type {
  OrdersRepository,
  PagamentoRegistro,
  PedidoRegistro,
  ResponsavelEtapaRegistro,
} from '../repositories/orders.repository';
import type { UsuarioRegistro } from '../repositories/users.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { FinishesRepository } from '../repositories/finishes.repository';
import type { ReceiptsRepository } from '../repositories/receipts.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import type { ProvedorIdentidade } from './installation.service';
import { IDENTIDADE_NEUTRA, type IdentidadeInstalacao } from '@cardgraf/regras/identidade';
import { hojeISO } from '@cardgraf/regras/status';
import {
  pedidoDto,
  reciboResumoDto,
  type EmailReciboDto,
  type FuncionarioResponsavelDto,
  type HistoricoResponsavelDto,
  type PedidoDto,
  type ReciboResumoDto,
  type RecuperacaoPedidoDto,
  type ResponsavelEtapaDto,
} from '../dto/orders.dto';

export const agora = () => new Date().toISOString();
export const formatarReais = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Base compartilhada dos pedidos (Passo 12, Rodada 2): dependências e
 * ajudantes usados por mais de um assunto (montar DTO, buscar com
 * permissão, resumo/sincronização de pagamentos e trava de pedido
 * encerrado). As operações públicas moram nos serviços por assunto
 * (pedidos-criar/status/arte/pagamento.service.ts) e a fachada
 * OrdersService (orders.service.ts) mantém a API pública de sempre.
 * Divisão sem mudança de comportamento: corpos movidos na íntegra.
 */
export class PedidosBase {
  constructor(
    protected orders: OrdersRepository,
    protected products: ProductsRepository,
    protected storage: Storage,
    protected semearCatalogo: () => Promise<void>,
    protected extras?: {
      config: ConfigRepository;
      users: UsersRepository;
      statuses?: StatusesRepository;
    },
    protected notifications?: NotificationsService,
    protected externas?: NotificacoesExternasService,
    // Acabamentos (Rodada 8B). Opcional só p/ dublês unitários antigos;
    // no sistema real o container sempre injeta o repositório.
    protected finishes?: FinishesRepository,
    // Recibos de entrega (Rodada 3B). Idem: opcional p/ dublês
    // antigos; sem ele o DTO sai com receipt null e a entrega recusa.
    protected receipts?: ReceiptsRepository,
    // Webhooks de saída (4C): opcional p/ dublês; nunca trava pedido.
    protected integracoes?: IntegracoesService,
    protected instalacao?: ProvedorIdentidade,
  ) {}

  /** Identidade atual; dublês antigos sem provedor usam o neutro. */
  protected async identidadeAtual(): Promise<IdentidadeInstalacao> {
    return (await this.instalacao?.identidade()) ?? IDENTIDADE_NEUTRA;
  }

  protected async fusoAtual(): Promise<string> {
    return (await this.identidadeAtual()).timezone;
  }

  protected async hojeAtual(): Promise<string> {
    return hojeISO(new Date(), await this.fusoAtual());
  }

  /** Enfileira webhook com payload mínimo; falha nunca derruba o pedido. */
  protected async emitirWebhook(
    dto: PedidoDto,
    evento: EventoWebhook,
    dedupe: string,
    extras: Record<string, unknown> = {},
  ): Promise<void> {
    try {
      await this.integracoes?.emitir(
        evento,
        {
          id: dto.id,
          code: dto.code,
          clientName: dto.clientName,
          productionStatus: dto.productionStatus,
          paymentStatus: dto.paymentStatus,
          customStatusId: dto.customStatusId,
          totalCents: dto.totalCents,
          paidCents: dto.paidCents,
          pendingPaymentCents: dto.pendingPaymentCents,
          remainingCents: dto.remainingCents,
          deliveryType: dto.deliveryType,
          dueDate: dto.dueDate,
          createdAt: dto.createdAt,
          updatedAt: dto.updatedAt,
          items: dto.items.map((item) => ({
            productName: item.productName,
            quantity: item.quantity,
            variationLabel: item.variationLabel,
          })),
        },
        dedupe,
        extras,
      );
    } catch (erro) {
      console.error('Falha ao emitir webhook', evento, dto.code, erro);
    }
  }

  /**
   * Resumo do recibo vigente + último e-mail dele, por pedido, em
   * lote (2 consultas, sem N+1). Cliente dono e equipe com acesso ao
   * pedido veem o resumo; ele não carrega chave R2, assinatura crua
   * nem documento completo.
   */
  protected async resumosRecibo(pedidos: PedidoRegistro[]): Promise<Map<number, ReciboResumoDto>> {
    if (!this.receipts || !pedidos.length) return new Map();
    const ids = pedidos.map((p) => p.id);
    const [vigentes, emails] = await Promise.all([
      this.receipts.vigentesDosPedidos(ids),
      this.externas?.ultimosEmailsRecibo(ids) ?? Promise.resolve([]),
    ]);
    const emailPorRecibo = new Map<number, EmailReciboDto>();
    for (const linha of emails) {
      // Linhas vêm da mais nova p/ a mais antiga: a primeira de cada
      // recibo é o estado atual do e-mail dele.
      let receiptId: number | undefined;
      try {
        receiptId = (JSON.parse(linha.payload) as { recibo?: { receiptId?: number } }).recibo
          ?.receiptId;
      } catch {
        receiptId = undefined;
      }
      if (receiptId === undefined || emailPorRecibo.has(receiptId)) continue;
      emailPorRecibo.set(receiptId, {
        status: linha.status,
        reason: linha.lastError,
        destination: linha.destination || null,
        attempts: linha.attempts,
        sentAt: linha.sentAt,
        nextAttemptAt: linha.nextAttemptAt,
      });
    }
    return new Map(
      vigentes.map((recibo) => [
        recibo.orderId,
        reciboResumoDto(recibo, emailPorRecibo.get(recibo.id) ?? null),
      ]),
    );
  }

  /**
   * E-mail do cliente por pedido (V24), em lote sem N+1: retrato
   * gravado na criação vence; pedido antigo sem retrato resolve pela
   * conta vinculada direto (clientUserId) ou pela ficha selecionada
   * (customerId -> customers.userId). O destino do recibo exige
   * conta com e-mail verificado + LGPD — e-mail só digitado no
   * pedido aparece no detalhe, mas não vira envio automático.
   */
  protected async emailsDosClientes(pedidos: PedidoRegistro[]): Promise<
    Map<
      number,
      { email: string | null; destination: string | null; blockedReason: string | null }
    >
  > {
    const contextos = (await this.orders.contextosRecuperacao?.(pedidos.map((p) => p.id))) ?? [];
    const contextoPorPedido = new Map(contextos.map((c) => [c.orderId, c]));
    // Reserva p/ repositório falso antigo sem contextos: conta direta.
    const idsDiretos = [
      ...new Set(pedidos.map((p) => p.clientUserId).filter((id) => id != null)),
    ];
    const usuariosDiretos =
      !contextos.length && idsDiretos.length && this.extras?.users.buscarVariosPorIds
        ? await this.extras.users.buscarVariosPorIds(idsDiretos)
        : [];
    const diretoPorId = new Map(usuariosDiretos.map((u) => [u.id, u]));
    const emailValido = (v: string | null | undefined) =>
      v && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? v.trim() : null;
    return new Map(
      pedidos.map((pedido) => {
        const contexto = contextoPorPedido.get(pedido.id);
        const direto =
          pedido.clientUserId != null ? diretoPorId.get(pedido.clientUserId) : undefined;
        const emailConta = emailValido(contexto?.userEmail ?? direto?.email);
        const email = emailValido(pedido.clientEmail) ?? emailConta;
        const verificado = Boolean(
          emailConta && (contexto?.userEmailVerifiedAt ?? direto?.emailVerifiedAt),
        );
        const lgpd = Boolean(contexto?.userLgpdAcceptedAt ?? direto?.lgpdAcceptedAt);
        const destination = verificado && lgpd ? emailConta : null;
        const blockedReason = destination
          ? null
          : !email
            ? 'Este cliente não tem e-mail informado neste pedido nem conta vinculada.'
            : !emailConta || !verificado
              ? 'O e-mail deste pedido não é de uma conta verificada do cliente.'
              : 'O cliente ainda não registrou o aceite LGPD para receber e-mail.';
        return [pedido.id, { email, destination, blockedReason }];
      }),
    );
  }

  /** Conta do cliente do pedido: direta ou pela ficha (pedido antigo). */
  protected async contaClienteDoPedido(pedido: PedidoRegistro) {
    if (pedido.clientUserId) return this.extras?.users.buscarPorId(pedido.clientUserId);
    if (!pedido.customerId || !this.extras) return undefined;
    const ficha = await this.extras.config.buscarCliente(pedido.customerId);
    return ficha?.userId ? this.extras.users.buscarPorId(ficha.userId) : undefined;
  }

  /** Funcionários que podem ser responsáveis (conta existente da equipe). */
  protected async funcionariosResponsaveis(): Promise<FuncionarioResponsavelDto[]> {
    if (!this.extras?.users) return [];
    const usuarios = await this.extras.users.listar();
    return usuarios
      .filter((u) => ehFuncionario(u.role))
      .map((u) => ({ id: u.id, name: u.name, role: u.role, roleLabel: rotuloPerfil(u.role) }));
  }

  /**
   * Resume as 5 etapas internas a partir das atribuições vigentes.
   * Só é chamado p/ equipe: cliente nunca recebe estes campos.
   * Conta excluída/rebaixada = inválida (nome retratado preservado).
   */
  protected resumirResponsaveis(
    pedido: PedidoRegistro,
    atuais: ResponsavelEtapaRegistro[],
    usuariosPorId: Map<number, UsuarioRegistro>,
  ): ResponsavelEtapaDto[] {
    const eixos = eixosDoPedido(pedido);
    const etapaAtual = etapaResponsavelDaProducao(eixos.productionStatus);
    const cancelado = eixos.productionStatus === 'cancelado';
    const entregue = eixos.productionStatus === 'entregue';
    const pagamentoPendente = !cancelado && eixos.paymentStatus !== 'pago';
    return ETAPAS_RESPONSAVEL_PEDIDO.map((stage) => {
      const linha = atuais.find((a) => a.stage === stage);
      const usuarioAtual =
        linha?.responsibleUserId != null ? usuariosPorId.get(linha.responsibleUserId) : undefined;
      const isValid = Boolean(usuarioAtual && ehFuncionario(usuarioAtual.role));
      const isCurrentStage =
        !cancelado && (stage === etapaAtual || (stage === 'pagamento' && pagamentoPendente));
      const needsResponsible =
        !isValid &&
        ((stage === etapaAtual && !cancelado && !entregue) ||
          (stage === 'pagamento' && pagamentoPendente));
      return {
        stage,
        label: rotuloEtapaResponsavel(stage),
        responsibleUserId: linha?.responsibleUserId ?? null,
        responsibleName: isValid ? usuarioAtual!.name : (linha?.responsibleName ?? ''),
        responsibleRole: isValid ? usuarioAtual!.role : (linha?.responsibleRole ?? ''),
        isValid,
        isCurrentStage,
        needsResponsible,
        assignedByName: linha?.assignedByName ?? '',
        assignedAt: linha?.createdAt ?? null,
        action: linha?.action ?? '',
      };
    });
  }

  protected historicoResponsavelDto(linhas: ResponsavelEtapaRegistro[]): HistoricoResponsavelDto[] {
    return linhas.map((linha) => ({
      id: linha.id,
      stage: linha.stage as HistoricoResponsavelDto['stage'],
      label: rotuloEtapaResponsavel(linha.stage),
      action: linha.action,
      previousUserId: linha.previousUserId,
      previousName: linha.previousName,
      previousRole: linha.previousRole,
      responsibleUserId: linha.responsibleUserId,
      responsibleName: linha.responsibleName,
      responsibleRole: linha.responsibleRole,
      assignedById: linha.assignedById,
      assignedByName: linha.assignedByName,
      isCurrent: linha.isCurrent === 1,
      createdAt: linha.createdAt,
      endedAt: linha.endedAt,
    }));
  }

  /** Atribuições vigentes resumidas por pedido, em lote (sem N+1). */
  protected async responsaveisResumidos(
    pedidos: PedidoRegistro[],
  ): Promise<Map<number, ResponsavelEtapaDto[]>> {
    const ids = pedidos.map((p) => p.id);
    const atuais = (await this.orders.responsaveisDosPedidos?.(ids)) ?? [];
    const responsavelIds = [
      ...new Set(atuais.map((a) => a.responsibleUserId).filter((id) => id != null)),
    ];
    const usuarios =
      responsavelIds.length && this.extras?.users.buscarVariosPorIds
        ? await this.extras.users.buscarVariosPorIds(responsavelIds)
        : [];
    const usuariosPorId = new Map(usuarios.map((u) => [u.id, u]));
    return new Map(
      pedidos.map((pedido) => [
        pedido.id,
        this.resumirResponsaveis(
          pedido,
          atuais.filter((a) => a.orderId === pedido.id),
          usuariosPorId,
        ),
      ]),
    );
  }

  /** Anexa os campos internos de responsáveis (só equipe) ao DTO. */
  protected comResponsaveis(
    dto: PedidoDto,
    pedido: PedidoRegistro,
    assignments: ResponsavelEtapaDto[],
  ): PedidoDto {
    const etapaAtual = etapaResponsavelDaProducao(eixosDoPedido(pedido).productionStatus);
    return {
      ...dto,
      stageAssignments: assignments,
      currentStage: etapaAtual,
      currentStageResponsible: assignments.find((a) => a.stage === etapaAtual) ?? null,
      paymentStageResponsible: assignments.find((a) => a.stage === 'pagamento') ?? null,
      needsResponsible: assignments.some((a) => a.needsResponsible),
    };
  }

  /**
   * Anexa abandonado/recuperação (só equipe): carimbo, ciclo, opt-outs
   * de pedido/ficha/conta e última mensagem registrada. Cliente nunca
   * recebe este bloco — ele vê o pedido normalmente.
   */
  protected async comRecuperacao(
    dto: PedidoDto,
    pedido: PedidoRegistro,
    contexto?: Awaited<ReturnType<NonNullable<OrdersRepository['contextosRecuperacao']>>>[number],
    mensagem?: RecuperacaoPedidoDto['message'],
  ): Promise<PedidoDto> {
    const eixos = eixosDoPedido(pedido);
    return {
      ...dto,
      recovery: {
        isAbandoned: pedidoAbandonado({
          productionStatus: eixos.productionStatus,
          totalCents: pedido.totalCents,
          confirmedCents: dto.paidCents,
          pendingCents: dto.pendingPaymentCents,
          createdAt: pedido.createdAt,
          abandonedRecoveredAt: pedido.abandonedRecoveredAt,
        }),
        abandonedAt: pedido.abandonedAt ?? null,
        cycleStartedAt: inicioCicloRecuperacao(pedido),
        recoveredAt: pedido.abandonedRecoveredAt ?? null,
        recoveredByName: pedido.abandonedRecoveredByName ?? null,
        orderOptOutAt: pedido.recoveryOptOutAt ?? null,
        orderOptOutByName: pedido.recoveryOptOutByName ?? null,
        customerOptOutAt: contexto?.customerOptOutAt ?? null,
        customerOptOutByName: contexto?.customerOptOutByName ?? null,
        accountOptOutAt: contexto?.userOptOutAt ?? null,
        accountOptOutByName: contexto?.userOptOutByName ?? null,
        message: mensagem ?? null,
      },
    };
  }

  /** Contextos + últimas mensagens de recuperação em lote (equipe). */
  protected async dadosRecuperacao(pedidos: PedidoRegistro[]) {
    const ids = pedidos.map((p) => p.id);
    const [contextos, mensagens] = await Promise.all([
      this.orders.contextosRecuperacao?.(ids) ?? Promise.resolve([]),
      this.externas?.ultimasRecuperacao(ids) ?? Promise.resolve([]),
    ]);
    return {
      contextoPorPedido: new Map(contextos.map((c) => [c.orderId, c])),
      mensagemPorPedido: new Map(
        mensagens
          .filter((m, indice) => mensagens.findIndex((x) => x.orderId === m.orderId) === indice)
          .map((m) => [
            m.orderId,
            {
              channel: m.channel,
              status: m.status,
              reason: m.lastError,
              attempts: m.attempts,
              createdAt: m.createdAt,
              sentAt: m.sentAt,
              nextAttemptAt: m.nextAttemptAt,
            },
          ]),
      ),
    };
  }

  /** Monta DTOs de vários pedidos com consultas em lote (sem N+1). */
  protected async montarVarios(
    pedidos: PedidoRegistro[],
    usuario?: TokenPayload,
  ): Promise<PedidoDto[]> {
    const ids = pedidos.map((p) => p.id);
    const equipe = Boolean(usuario && temPermissao(usuario, 'pedidos.ver_todos'));
    const verResponsaveis = Boolean(usuario && temPermissao(usuario, 'pedidos.responsaveis'));
    const verRecuperacao = Boolean(
      usuario &&
      (temPermissao(usuario, 'pedidos.recuperar_abandonado') ||
        temPermissao(usuario, 'pedidos.recuperacao_optout') ||
        temPermissao(usuario, 'site.recuperacao_automatica')),
    );
    const [
      itens,
      arquivos,
      pagamentos,
      emails,
      responsaveis,
      retratosAcabamentos,
      recuperacao,
      recibos,
    ] = await Promise.all([
      this.orders.itensDosPedidos(ids),
      this.orders.arquivosDosPedidos(ids),
      // Pagamentos em lote (sem N+1): paidCents/falta pagar saem só
      // dos confirmados da tabela payments.
      this.orders.pagamentosDosPedidos?.(ids),
      this.emailsDosClientes(pedidos),
      // Responsáveis são internos: só busca/monta p/ equipe.
      verResponsaveis
        ? this.responsaveisResumidos(pedidos)
        : Promise.resolve(new Map<number, ResponsavelEtapaDto[]>()),
      // Retratos de acabamento em lote (sem N+1); pedido antigo = [].
      this.orders.acabamentosDosPedidos?.(ids) ?? Promise.resolve([]),
      verRecuperacao
        ? this.dadosRecuperacao(pedidos)
        : Promise.resolve({ contextoPorPedido: new Map(), mensagemPorPedido: new Map() }),
      // Recibo vigente resumido em lote (3B), sem N+1.
      this.resumosRecibo(pedidos),
    ]);
    return Promise.all(
      pedidos.map(async (pedido) => {
        const dto = pedidoDto(
          pedido,
          itens.filter((i) => i.orderId === pedido.id),
          arquivos.filter((a) => a.orderId === pedido.id),
          pagamentos?.filter((pagamento) => pagamento.orderId === pedido.id),
          emails.get(pedido.id)?.email ?? null,
          emails.get(pedido.id) ?? { destination: null, blockedReason: null },
          retratosAcabamentos.filter((retrato) => retrato.orderId === pedido.id),
          recibos.get(pedido.id) ?? null,
          await this.fusoAtual(),
        );
        if (!equipe && !verResponsaveis && !verRecuperacao) return dto;
        const comResponsaveis = verResponsaveis
          ? this.comResponsaveis(dto, pedido, responsaveis.get(pedido.id) ?? [])
          : dto;
        return verRecuperacao
          ? this.comRecuperacao(
              comResponsaveis,
              pedido,
              recuperacao.contextoPorPedido.get(pedido.id),
              recuperacao.mensagemPorPedido.get(pedido.id) ?? null,
            )
          : comResponsaveis;
      }),
    );
  }

  /** Pagamentos gravados do pedido ([] em repositório falso antigo). */
  protected async pagamentosDoPedido(id: number): Promise<PagamentoRegistro[] | undefined> {
    return this.orders.pagamentosDosPedidos?.([id]);
  }

  /**
   * Entradas legadas como pagamentos confirmados. Só é usado quando o
   * repositório não expõe a tabela payments (dublês unitários antigos);
   * no banco real, quem manda é sempre a tabela.
   */
  protected pagamentosLegados(pedido: PedidoRegistro): PagamentoRegistro[] {
    return ([1, 2] as const)
      .filter((n) => (n === 1 ? pedido.entry1AmountCents : pedido.entry2AmountCents) > 0)
      .map((n) => ({
        id: -n,
        orderId: pedido.id,
        amountCents: n === 1 ? pedido.entry1AmountCents : pedido.entry2AmountCents,
        method: n === 1 ? pedido.entry1Method : pedido.entry2Method,
        installments: n === 1 ? pedido.entry1Installments : pedido.entry2Installments,
        interestCents: n === 1 ? pedido.entry1InterestCents : pedido.entry2InterestCents,
        status: 'confirmado',
        origin: 'migracao',
        legacyEntry: n,
        notes: '',
        createdById: null,
        createdByName: '',
        confirmedById: null,
        confirmedByName: pedido.paymentConfirmedBy,
        confirmedAt: pedido.paymentConfirmedAt ?? pedido.createdAt,
        reversedById: null,
        reversedByName: null,
        reversedAt: null,
        createdAt: pedido.createdAt,
        updatedAt: pedido.updatedAt,
      }));
  }

  /** Resumo dos pagamentos; sem tabela (fake antigo), usa as entradas. */
  protected resumoDosPagamentos(
    pedido: PedidoRegistro,
    pagamentos: PagamentoRegistro[] | undefined,
    totalCents = pedido.totalCents,
  ) {
    return resumirPagamentos(
      pagamentos ?? [
        { amountCents: pedido.entry1AmountCents, status: 'confirmado' },
        { amountCents: pedido.entry2AmountCents, status: 'confirmado' },
      ],
      totalCents,
    );
  }

  /**
   * Recalcula status/carimbos de pagamento a partir da soma CONFIRMADA
   * e grava no pedido. Pendente/estornado nunca contam como pago;
   * sinal confirmado exige 50% confirmado e a confirmação final exige
   * o total confirmado. Se um estorno derrubar a soma, os carimbos e
   * o prazo deixam de valer (o prazo só conta com pagamento confirmado).
   */
  protected async sincronizarPagamentoDoPedido(
    pedido: PedidoRegistro,
    usuario: TokenPayload,
    opcoes: {
      manualZeradoPendente?: boolean;
      statusLegado?: string;
      totalCents?: number;
    } = {},
  ): Promise<{ pedido: PedidoRegistro; resumo: ReturnType<typeof resumirPagamentos> }> {
    const pagamentos = await this.pagamentosDoPedido(pedido.id);
    const totalCents = opcoes.totalCents ?? pedido.totalCents;
    const resumo = this.resumoDosPagamentos(pedido, pagamentos, totalCents);
    const eixos = eixosDoPedido(pedido);
    const paymentStatus = statusPagamentoPorConfirmado({
      totalCents,
      confirmedCents: resumo.confirmedCents,
      pendingCents: resumo.pendingCents,
      manualZeradoPendente: opcoes.manualZeradoPendente,
      statusAtual: eixos.paymentStatus,
    });
    const sinalConfirmado = totalCents > 0 && resumo.confirmedCents * 2 >= totalCents;
    const totalConfirmado = totalCents > 0 && resumo.confirmedCents >= totalCents;
    const carimbo = agora();
    const confirmadoEm = sinalConfirmado ? (pedido.paymentConfirmedAt ?? carimbo) : null;
    const finalEm = totalConfirmado
      ? (pedido.paymentFinalConfirmedAt ?? confirmadoEm ?? carimbo)
      : null;
    const alteracoes: Record<string, unknown> = {
      paymentStatus,
      paymentConfirmedAt: confirmadoEm,
      paymentConfirmedBy: sinalConfirmado ? (pedido.paymentConfirmedBy ?? usuario.name) : null,
      paymentFinalConfirmedAt: finalEm,
      paymentFinalConfirmedBy: totalConfirmado
        ? (pedido.paymentFinalConfirmedBy ?? usuario.name)
        : null,
      depositPercent: totalCents > 0 ? Math.round((resumo.confirmedCents / totalCents) * 100) : 0,
      updatedAt: carimbo,
    };
    if (opcoes.totalCents !== undefined) alteracoes.totalCents = totalCents;
    // Sinal confirmado ou pendente em conferência tira do abandono.
    if (sinalConfirmado || resumo.pendingCents > 0) alteracoes.abandonedAt = null;
    alteracoes.status =
      opcoes.statusLegado ?? statusLegadoDosEixos(eixos.productionStatus, paymentStatus);
    // Prazo nasce/recalcula quando arte aprovada + sinal confirmado
    // coexistem; sem sinal confirmado, não há prazo contando.
    if (pedido.approvedAt && confirmadoEm) {
      const base = new Date(
        Math.max(new Date(pedido.approvedAt).getTime(), new Date(confirmadoEm).getTime()),
      );
      alteracoes.dueDate =
        pedido.dueDate && pedido.paymentConfirmedAt
          ? pedido.dueDate
          : dataPrevistaEntrega(pedido.productionDays ?? 7, base, await this.fusoAtual());
    } else if (!sinalConfirmado) {
      alteracoes.dueDate = null;
    }
    const atualizado = await this.orders.atualizar(pedido.id, alteracoes);
    return { pedido: atualizado ?? ({ ...pedido, ...alteracoes } as PedidoRegistro), resumo };
  }

  protected async montarUm(
    pedido: PedidoRegistro,
    pagamentosFornecidos?: PagamentoRegistro[],
    usuario?: TokenPayload,
  ): Promise<PedidoDto> {
    const equipe = Boolean(usuario && temPermissao(usuario, 'pedidos.ver_todos'));
    const verResponsaveis = Boolean(usuario && temPermissao(usuario, 'pedidos.responsaveis'));
    const verRecuperacao = Boolean(
      usuario &&
      (temPermissao(usuario, 'pedidos.recuperar_abandonado') ||
        temPermissao(usuario, 'pedidos.recuperacao_optout') ||
        temPermissao(usuario, 'site.recuperacao_automatica')),
    );
    const [
      itens,
      arquivos,
      pagamentos,
      emails,
      responsaveis,
      retratosAcabamentos,
      recuperacao,
      recibos,
    ] = await Promise.all([
      this.orders.itensDosPedidos([pedido.id]),
      this.orders.arquivosDosPedidos([pedido.id]),
      pagamentosFornecidos === undefined
        ? this.pagamentosDoPedido(pedido.id)
        : Promise.resolve(pagamentosFornecidos),
      this.emailsDosClientes([pedido]),
      verResponsaveis
        ? this.responsaveisResumidos([pedido])
        : Promise.resolve(new Map<number, ResponsavelEtapaDto[]>()),
      this.orders.acabamentosDosPedidos?.([pedido.id]) ?? Promise.resolve([]),
      verRecuperacao
        ? this.dadosRecuperacao([pedido])
        : Promise.resolve({ contextoPorPedido: new Map(), mensagemPorPedido: new Map() }),
      this.resumosRecibo([pedido]),
    ]);
    const dto = pedidoDto(
      pedido,
      itens,
      arquivos,
      pagamentos,
      emails.get(pedido.id)?.email ?? null,
      emails.get(pedido.id) ?? { destination: null, blockedReason: null },
      retratosAcabamentos,
      recibos.get(pedido.id) ?? null,
      await this.fusoAtual(),
    );
    if (!equipe && !verResponsaveis && !verRecuperacao) return dto;
    const comResponsaveis = verResponsaveis
      ? this.comResponsaveis(dto, pedido, responsaveis.get(pedido.id) ?? [])
      : dto;
    return verRecuperacao
      ? this.comRecuperacao(
          comResponsaveis,
          pedido,
          recuperacao.contextoPorPedido.get(pedido.id),
          recuperacao.mensagemPorPedido.get(pedido.id) ?? null,
        )
      : comResponsaveis;
  }

  protected async buscarAcessivel(usuario: TokenPayload, id: number): Promise<PedidoRegistro> {
    const pedido = await this.orders.buscarPorId(id);
    if (!pedido) throw notFound('Pedido');
    if (!podeAcessarPedido(usuario, pedido)) throw forbidden('Você não tem acesso a esse pedido.');
    return pedido;
  }

  /**
   * Entregue/cancelado é estado final: ação de arte não reabre o pedido
   * nem gera cobrança nova. A recusa acontece antes de qualquer gravação
   * ou notificação, para a tentativa não deixar efeito colateral.
   */
  protected exigirPedidoAberto(pedido: PedidoRegistro, acao: string): void {
    const { productionStatus } = eixosDoPedido(pedido);
    if (!pedidoEncerrado(productionStatus)) return;
    throw new BusinessRuleError(
      'PEDIDO_ENCERRADO',
      `Este pedido já está ${rotuloStatusFixo(productionStatus).toLowerCase()} e não pode ${acao}. Fale com a gráfica se precisar de um novo pedido.`,
    );
  }
}
