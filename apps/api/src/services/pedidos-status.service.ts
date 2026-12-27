import {
  BusinessRuleError,
  ForbiddenError,
  forbidden,
  notFound,
  ValidationError,
} from '../http/errors';
import { metaPaginacao } from '../http/pagination';
import { ehEquipe, podeAprovarArte, podeExcluirPedido, temPermissao } from '../domain/permissions';
import {
  dataPrevistaEntrega,
  montarDuasEntradas,
  resumirPagamentos,
} from '@cardgraf/regras/pagamento';
import {
  STATUS_FIXOS,
  eixosDoPedido,
  ehStatusPagamento,
  ehStatusProducao,
  estadoPrazo,
  producoesDoStatusCliente,
  rotuloStatusFixo,
  statusLegadoDosEixos,
  statusPagamentoPorConfirmado,
  type StatusPagamento,
  type StatusProducao,
} from '@cardgraf/regras/status';
import { rotuloStatus } from '../domain/notifications';
import type { PagamentoRegistro, PedidoRegistro } from '../repositories/orders.repository';
import type { TokenPayload } from '../security/auth';
import {
  type AtualizarPedidoDto,
  type ExcluirPedidosLoteDto,
  type ListarPedidosQuery,
  type PedidoDto,
} from '../dto/orders.dto';
import { PedidosBase, agora, formatarReais } from './pedidos-base';

/** Status e gestão do pedido (Passo 12, Rodada 2): listar/obter, atualizar eixos de produção/pagamento com as travas de arte e sinal, excluir (individual e em lote), clientes e resumo — corpos movidos na íntegra, sem mudar comportamento. */
export class StatusPedidoService extends PedidosBase {
  async listar(usuario: TokenPayload, query: ListarPedidosQuery) {
    const equipe = temPermissao(usuario, 'pedidos.ver_todos');
    if (ehEquipe(usuario) && !equipe)
      throw forbidden('Você não tem permissão para ver todos os pedidos.');
    const agoraISO = agora();
    // Filtro por status efetivo resolvido NO BANCO (índices), paginado:
    // nada de buscar 1000 pedidos e filtrar em memória com muita gente.
    const { pedidos, total } = await this.orders.listar({
      // Cliente sempre só os próprios (ignora filtro vindo da tela);
      // equipe pode filtrar por cliente (customerId/clientUserId).
      clientUserId: usuario.role === 'cliente' ? usuario.sub : query.clientUserId,
      customerId: usuario.role === 'cliente' ? undefined : query.customerId,
      busca: query.busca || undefined,
      statusEfetivo: query.status || undefined,
      productionStatus: query.productionStatus || undefined,
      paymentStatus: query.paymentStatus || undefined,
      // Responsáveis (Rodada 7): filtros internos da equipe. "Meus
      // pedidos" = etapa atual de produção minha OU pagamento ainda
      // pendente meu, sem duplicar. Cliente nunca filtra por isso.
      responsavelAtualUsuarioId: equipe && query.meusPedidos ? usuario.sub : undefined,
      semResponsavel: equipe && query.semResponsavel ? true : undefined,
      // 4.3: grupo simplificado resolvido no servidor (cliente e equipe).
      clientStatusProductions: query.clientStatus
        ? producoesDoStatusCliente(query.clientStatus)
        : undefined,
      // 4.5: abandonado atual sai da lista principal da equipe e só
      // aparece na aba própria; cliente vê os pedidos dele normalmente.
      abandonados: equipe ? (query.abandonados ? 'somente' : 'excluir') : undefined,
      agoraISO,
      ordenar: query.ordenar,
      hoje: await this.hojeAtual(),
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
    });
    return {
      pedidos: await this.montarVarios(pedidos, usuario),
      meta: metaPaginacao(query, total),
      // Contador da aba (só equipe; cliente não recebe bloco interno).
      abandonadosTotal: equipe
        ? ((await this.orders.contarAbandonados?.(agoraISO)) ?? 0)
        : undefined,
    };
  }

  async obter(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    if (ehEquipe(usuario) && !temPermissao(usuario, 'pedidos.ver_todos')) {
      throw forbidden('Você não tem permissão para ver todos os pedidos.');
    }
    return this.montarUm(await this.buscarAcessivel(usuario, id), undefined, usuario);
  }

  async atualizar(usuario: TokenPayload, id: number, dto: AtualizarPedidoDto): Promise<PedidoDto> {
    if (!ehEquipe(usuario)) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const mexeuGeral =
      (dto.deliveryType !== undefined && dto.deliveryType !== pedido.deliveryType) ||
      (dto.pickupPointId !== undefined && dto.pickupPointId !== pedido.pickupPointId) ||
      (dto.notes !== undefined && dto.notes !== pedido.notes) ||
      (dto.address !== undefined && dto.address !== pedido.address) ||
      (dto.cep !== undefined && dto.cep !== pedido.cep) ||
      (dto.addressNumber !== undefined && dto.addressNumber !== pedido.addressNumber) ||
      (dto.addressReference !== undefined && dto.addressReference !== pedido.addressReference) ||
      (dto.whatsapp !== undefined && dto.whatsapp !== pedido.whatsapp) ||
      dto.dueDate !== undefined;
    if (mexeuGeral && !temPermissao(usuario, 'pedidos.editar')) {
      throw forbidden('Você não tem permissão para editar dados do pedido.');
    }
    const mexeuStatus = Boolean(dto.status || dto.productionStatus || dto.paymentStatus);
    if (mexeuStatus && !temPermissao(usuario, 'pedidos.alterar_status')) {
      throw forbidden('Você não tem permissão para alterar o status do pedido.');
    }
    if (
      (dto.status === 'arte_aprovada' || dto.productionStatus === 'arte_aprovada') &&
      !temPermissao(usuario, 'pedidos.aprovar_arte')
    ) {
      throw forbidden('Você não tem permissão para aprovar arte.');
    }
    const mexeuPagamentoDto =
      dto.entry1AmountCents !== undefined ||
      dto.entry2AmountCents !== undefined ||
      dto.entry1Method ||
      dto.entry2Method ||
      dto.entry1Installments ||
      dto.entry2Installments ||
      dto.singlePayment !== undefined ||
      typeof dto.paidOption === 'string' ||
      dto.paymentMethod ||
      typeof dto.depositPercent === 'number';
    if (mexeuPagamentoDto && !temPermissao(usuario, 'pedidos.pagamentos_registrar')) {
      throw forbidden('Você não tem permissão para registrar pagamentos.');
    }
    const reduziuEntrada =
      (dto.entry1AmountCents !== undefined &&
        (dto.entry1AmountCents ?? 0) < pedido.entry1AmountCents) ||
      (dto.entry2AmountCents !== undefined &&
        (dto.entry2AmountCents ?? 0) < pedido.entry2AmountCents);
    if (reduziuEntrada && !temPermissao(usuario, 'pedidos.pagamentos_estornar')) {
      throw forbidden('Você não tem permissão para estornar pagamentos.');
    }
    if (
      !mexeuGeral &&
      !mexeuStatus &&
      !mexeuPagamentoDto &&
      !temPermissao(usuario, 'pedidos.editar')
    ) {
      throw forbidden('Você não tem permissão para editar dados do pedido.');
    }
    // Entrega só com recibo assinado (Rodada 3B): o PATCH genérico
    // não marca entregue, nem tira pedido de entregue/cancelado.
    // Pagamento sozinho continua editável em pedido entregue
    // (confirmar saldo depois da entrega é legítimo); cancelado não
    // muda de eixo por PATCH comum.
    const producaoAntesTrava = eixosDoPedido(pedido).productionStatus;
    const producaoPedidaTrava =
      dto.productionStatus ?? (dto.status && ehStatusProducao(dto.status) ? dto.status : undefined);
    if (producaoPedidaTrava === 'entregue') {
      throw new BusinessRuleError('PEDIDO_ENTREGA_REQUER_RECIBO');
    }
    if (
      producaoAntesTrava === 'cancelado' &&
      (dto.status || dto.productionStatus || dto.paymentStatus)
    ) {
      throw new BusinessRuleError(
        'PEDIDO_ENCERRADO',
        'Este pedido está cancelado e não muda de status pela edição comum. Fale com a gráfica se precisar de um novo pedido.',
      );
    }
    if (
      producaoAntesTrava === 'entregue' &&
      (producaoPedidaTrava !== undefined || dto.status?.startsWith('custom:'))
    ) {
      throw new BusinessRuleError(
        'PEDIDO_ENCERRADO',
        'Este pedido já foi entregue com recibo e não volta de etapa pela edição comum. Para corrigir o recibo, gere uma nova versão.',
      );
    }
    const alteracoes: Record<string, unknown> = { updatedAt: agora() };
    // Rodada 2: trabalha numa projeção dos pagamentos e só grava
    // depois de todas as validações — PATCH recusado não confirma nem
    // estorna pagamento como efeito colateral.
    const pagamentosGravados = await this.pagamentosDoPedido(id);
    const pagamentosAntes = pagamentosGravados ?? this.pagamentosLegados(pedido);
    const pagamentosProjetados: PagamentoRegistro[] = pagamentosAntes.map((pagamento) => ({
      ...pagamento,
    }));
    const statusConfirmaPendente = Boolean(dto.status || dto.productionStatus || dto.paymentStatus);
    if (
      statusConfirmaPendente &&
      pagamentosAntes.some((pagamento) => pagamento.status === 'pendente') &&
      !temPermissao(usuario, 'pedidos.pagamentos_confirmar')
    ) {
      throw forbidden('Você não tem permissão para confirmar pagamentos.');
    }
    let proximoIdTemporario = -1;
    const resumoProjetado = () => resumirPagamentos(pagamentosProjetados, pedido.totalCents);
    const confirmarPendentesProjetados = (limiteCents?: number) => {
      for (const pagamento of pagamentosProjetados) {
        if (limiteCents !== undefined && resumoProjetado().confirmedCents >= limiteCents) break;
        if (pagamento.status !== 'pendente') continue;
        pagamento.status = 'confirmado';
        pagamento.confirmedById = usuario.sub;
        pagamento.confirmedByName = usuario.name;
        pagamento.confirmedAt = agora();
        pagamento.updatedAt = pagamento.confirmedAt;
      }
    };

    // Entrega/retirada é validada pelo estado FINAL da edição, antes de
    // gravar qualquer campo: retirada exige ponto existente e ativo,
    // igual à criação. Assim, trocar só o tipo, só o ponto ou os dois
    // não deixa pedido de retirada sem ponto (ou com ponto desativado).
    if (dto.deliveryType !== undefined || dto.pickupPointId !== undefined) {
      const tipoDepois = dto.deliveryType ?? pedido.deliveryType;
      const pontoIdDepois =
        dto.pickupPointId !== undefined ? dto.pickupPointId : pedido.pickupPointId;
      if (tipoDepois === 'retirada') {
        const ponto = pontoIdDepois
          ? await this.extras?.config.buscarPontoRetirada(pontoIdDepois)
          : undefined;
        if (!ponto || ponto.active !== 1) {
          throw new BusinessRuleError('PONTO_RETIRADA_INVALIDO');
        }
        alteracoes.deliveryType = 'retirada';
        alteracoes.pickupPointId = ponto.id;
        alteracoes.pickupPointName = ponto.name;
      } else {
        // Entrega não carrega ponto de retirada antigo/informado: limpa
        // os dois campos para o orçamento não mostrar balcão errado.
        alteracoes.deliveryType = 'entrega';
        alteracoes.pickupPointId = null;
        alteracoes.pickupPointName = '';
      }
    }

    let aprovadoEmDepois: string | null = pedido.approvedAt;
    let confirmadoEmDepois: string | null = pedido.paymentConfirmedAt;
    let confirmouAgora = false;

    // Passo 8: produção e pagamento independentes. O campo legado
    // `status` continua aceito e é traduzido para o eixo certo;
    // productionStatus/paymentStatus podem vir juntos e vencem o
    // legado no eixo correspondente. Um eixo nunca apaga o outro.
    const eixosAntes = eixosDoPedido(pedido);
    let producaoDepois: StatusProducao = eixosAntes.productionStatus;
    let pagamentoDepois: StatusPagamento = eixosAntes.paymentStatus;
    let customDepois: number | null = pedido.customStatusId;
    let confirmacaoSolicitada: 'sinal' | 'final' | null = null;
    let pagamentoExplicito = false;
    let statusSolicitado = '';
    const mexeuPagamento =
      dto.entry1AmountCents !== undefined ||
      dto.entry2AmountCents !== undefined ||
      dto.entry1Method ||
      dto.entry2Method ||
      dto.entry1Installments ||
      dto.entry2Installments ||
      dto.singlePayment !== undefined ||
      typeof dto.paidOption === 'string';
    // Entradas legadas editadas pela equipe sincronizam as linhas
    // legacyEntry 1/2 de payments como CONFIRMADAS (equipe registrando
    // confirma); zerar uma entrada estorna a linha, sem apagar o
    // histórico. Pagamentos extras fora das entradas não são tocados.
    let entradasDepois: ReturnType<typeof montarDuasEntradas> | null = null;
    if (mexeuPagamento) {
      entradasDepois = montarDuasEntradas({
        totalCents: pedido.totalCents,
        paidOption: dto.paidOption ?? pedido.paidOption,
        entry1AmountCents: dto.entry1AmountCents ?? pedido.entry1AmountCents,
        entry2AmountCents: dto.entry2AmountCents ?? pedido.entry2AmountCents,
        entry1Method: dto.entry1Method || pedido.entry1Method || dto.paymentMethod || 'Pix',
        entry2Method: dto.entry2Method || pedido.entry2Method || dto.paymentMethod || 'Pix',
        entry1Installments: dto.entry1Installments ?? pedido.entry1Installments,
        entry2Installments: dto.entry2Installments ?? pedido.entry2Installments,
        singlePayment: dto.singlePayment,
      });
      for (const [indice, entrada] of [entradasDepois.entry1, entradasDepois.entry2].entries()) {
        const legado = indice + 1;
        const existente = pagamentosProjetados.find(
          (pagamento) => pagamento.legacyEntry === legado && pagamento.status !== 'estornado',
        );
        if (entrada.amountCents <= 0) {
          if (existente) {
            existente.status = 'estornado';
            existente.reversedById = usuario.sub;
            existente.reversedByName = usuario.name;
            existente.reversedAt = agora();
            existente.updatedAt = existente.reversedAt;
            existente.notes = `${existente.notes} Estornado ao zerar a ${legado}ª entrada.`.trim();
          }
          continue;
        }
        if (existente) {
          existente.amountCents = entrada.amountCents;
          existente.method = entrada.method || 'Pix';
          existente.installments = entrada.installments;
          existente.interestCents = entrada.interestCents;
          existente.status = 'confirmado';
          existente.origin = `entrada${legado}`;
          existente.confirmedById = existente.confirmedById ?? usuario.sub;
          existente.confirmedByName = existente.confirmedByName ?? usuario.name;
          existente.confirmedAt = existente.confirmedAt ?? agora();
          existente.updatedAt = agora();
        } else {
          pagamentosProjetados.push({
            id: proximoIdTemporario--,
            orderId: id,
            amountCents: entrada.amountCents,
            method: entrada.method || 'Pix',
            installments: entrada.installments,
            interestCents: entrada.interestCents,
            status: 'confirmado',
            origin: `entrada${legado}`,
            legacyEntry: legado,
            notes: `Pagamento registrado pela equipe na ${legado}ª entrada.`,
            createdById: usuario.sub,
            createdByName: usuario.name,
            confirmedById: usuario.sub,
            confirmedByName: usuario.name,
            confirmedAt: agora(),
            reversedById: null,
            reversedByName: null,
            reversedAt: null,
            createdAt: agora(),
            updatedAt: agora(),
          });
        }
      }
    }
    const sinalMinimoCents = Math.ceil(pedido.totalCents / 2);

    if (dto.status) {
      statusSolicitado = dto.status;
      if (dto.status.startsWith('custom:')) {
        const customId = Number(dto.status.replace('custom:', ''));
        if (!Number.isInteger(customId) || customId <= 0)
          throw new ValidationError(undefined, undefined, 'STATUS_INVALIDO');
        const statusPersonalizado = this.extras?.statuses
          ? await this.extras.statuses.buscarPorId(customId)
          : undefined;
        if (!statusPersonalizado) throw notFound('Status');
        customDepois = customId;
      } else if ((STATUS_FIXOS as readonly string[]).includes(dto.status)) {
        if (dto.status === 'pagamento_confirmado') {
          confirmacaoSolicitada = 'sinal';
          pagamentoDepois = 'pago_50';
          pagamentoExplicito = true;
        } else if (dto.status === 'pagamento_confirmado_final') {
          confirmacaoSolicitada = 'final';
          pagamentoDepois = 'pago';
          pagamentoExplicito = true;
        } else if (ehStatusPagamento(dto.status)) {
          pagamentoDepois = dto.status;
          pagamentoExplicito = true;
        } else if (ehStatusProducao(dto.status)) {
          producaoDepois = dto.status;
          customDepois = null;
        }
      } else {
        throw new ValidationError(undefined, undefined, 'STATUS_INVALIDO');
      }
    }
    if (dto.productionStatus) {
      producaoDepois = dto.productionStatus;
      customDepois = null;
      statusSolicitado = dto.productionStatus;
    }
    if (dto.paymentStatus) {
      pagamentoDepois = dto.paymentStatus;
      pagamentoExplicito = true;
      statusSolicitado = dto.paymentStatus;
    }

    const producaoSolicitada =
      dto.productionStatus ?? (dto.status && ehStatusProducao(dto.status) ? dto.status : undefined);
    const avancaFluxo =
      producaoSolicitada !== undefined &&
      [
        'arte_em_criacao',
        'arte_em_aprovacao',
        'arte_aprovada',
        'em_producao',
        'pronto',
        'entregue',
      ].includes(producaoSolicitada);
    // Confirmar é ato da equipe sobre os pagamentos pendentes: sinal
    // confirma pendentes até atingir 50%; final/entregue confirma
    // todos. Avançar arte/produção confirma o sinal informado.
    // Status de pagamento explícito também confirma pendentes até a
    // faixa pedida — nunca marca pago sem soma confirmada que sustente.
    if (confirmacaoSolicitada === 'sinal') confirmarPendentesProjetados(sinalMinimoCents);
    if (confirmacaoSolicitada === 'final' || producaoSolicitada === 'entregue')
      confirmarPendentesProjetados();
    if (avancaFluxo) confirmarPendentesProjetados(sinalMinimoCents);
    if (pagamentoExplicito && pagamentoDepois === 'pago_50')
      confirmarPendentesProjetados(sinalMinimoCents);
    if (pagamentoExplicito && pagamentoDepois === 'pago') confirmarPendentesProjetados();

    const resumoDepois = resumoProjetado();
    const sinalEfetivoDepois =
      pedido.totalCents > 0 && resumoDepois.confirmedCents * 2 >= pedido.totalCents;
    const totalEfetivoDepois =
      pedido.totalCents > 0 && resumoDepois.confirmedCents >= pedido.totalCents;
    const mexeuPagamentoOuStatus =
      mexeuPagamento || pagamentoExplicito || confirmacaoSolicitada !== null || avancaFluxo;
    if (mexeuPagamentoOuStatus) {
      const calculado = statusPagamentoPorConfirmado({
        totalCents: pedido.totalCents,
        confirmedCents: resumoDepois.confirmedCents,
        pendingCents: resumoDepois.pendingCents,
        statusAtual: eixosAntes.paymentStatus,
      });
      if (pagamentoExplicito && !confirmacaoSolicitada) {
        const ordem: StatusPagamento[] = [
          'aguardando_pagamento',
          'pagamento_pendente_aprovacao',
          'pago_50',
          'pago',
        ];
        if (ordem.indexOf(pagamentoDepois) < ordem.indexOf(calculado)) {
          throw new BusinessRuleError(
            'PAGAMENTO_NAO_CONFIRMADO',
            `O status de pagamento é calculado dos pagamentos confirmados (${rotuloStatusFixo(calculado)}). Para voltar, estorne o pagamento.`,
          );
        }
        if (ordem.indexOf(pagamentoDepois) > ordem.indexOf(calculado)) {
          throw new BusinessRuleError(
            'PAGAMENTO_NAO_CONFIRMADO',
            'Ainda não há pagamento confirmado suficiente para esse status. Registre/confirme o pagamento primeiro.',
          );
        }
        // Equipe pode marcar pendente de aprovação mesmo sem valor
        // (manual zerado aguardando conferência).
        pagamentoDepois =
          pagamentoDepois === 'pagamento_pendente_aprovacao' && calculado === 'aguardando_pagamento'
            ? 'pagamento_pendente_aprovacao'
            : calculado;
      } else {
        pagamentoDepois = calculado;
      }
      confirmadoEmDepois = sinalEfetivoDepois ? (pedido.paymentConfirmedAt ?? agora()) : null;
      confirmouAgora = Boolean(sinalEfetivoDepois && !pedido.paymentConfirmedAt);
      alteracoes.paymentConfirmedAt = confirmadoEmDepois;
      alteracoes.paymentConfirmedBy = sinalEfetivoDepois
        ? (pedido.paymentConfirmedBy ?? usuario.name)
        : null;
      alteracoes.paymentFinalConfirmedAt = totalEfetivoDepois
        ? (pedido.paymentFinalConfirmedAt ?? confirmadoEmDepois ?? agora())
        : null;
      alteracoes.paymentFinalConfirmedBy = totalEfetivoDepois
        ? (pedido.paymentFinalConfirmedBy ?? usuario.name)
        : null;
      alteracoes.depositPercent =
        pedido.totalCents > 0
          ? Math.round((resumoDepois.confirmedCents / pedido.totalCents) * 100)
          : 0;
      if (!sinalEfetivoDepois) alteracoes.dueDate = null;
    }
    if (confirmacaoSolicitada === 'sinal' && !sinalEfetivoDepois) {
      throw new BusinessRuleError('PAGAMENTO_NAO_CONFIRMADO');
    }
    if (confirmacaoSolicitada === 'final' && !totalEfetivoDepois) {
      throw new BusinessRuleError(
        'PAGAMENTO_NAO_CONFIRMADO',
        'O pagamento total ainda não consta. Registre o restante antes de confirmar o pagamento total.',
      );
    }
    if (producaoSolicitada === 'em_producao') {
      if (!pedido.approvedAt) throw new BusinessRuleError('ARTE_NAO_APROVADA');
      // Impressão só após mínimo de 50% CONFIRMADO.
      if (!sinalEfetivoDepois) throw new BusinessRuleError('PAGAMENTO_NAO_CONFIRMADO');
    }
    if (
      producaoDepois === 'arte_aprovada' &&
      (dto.status === 'arte_aprovada' || dto.productionStatus === 'arte_aprovada')
    ) {
      const temLayout = await this.orders.temArquivoDoTipo(id, 'layout_aprovacao');
      if (!podeAprovarArte(temLayout)) {
        throw new BusinessRuleError('ARTE_SEM_LAYOUT');
      }
      if (!pedido.approvedAt) {
        aprovadoEmDepois = agora();
        alteracoes.approvedBy = usuario.name;
        alteracoes.approvedAt = aprovadoEmDepois;
      }
    }
    // Prazo de produção: nasce quando arte aprovada + pagamento
    // confirmado coexistem, contando dias úteis da ÚLTIMA confirmação.
    // Confirmação nova depois da aprovação recalcula (o prazo só
    // começou a contar agora); aprovação nova, idem.
    const aprovouAgora = Boolean(aprovadoEmDepois && !pedido.approvedAt);
    if (aprovadoEmDepois && confirmadoEmDepois) {
      if (!pedido.dueDate || aprovouAgora || confirmouAgora) {
        const base = new Date(
          Math.max(
            new Date(aprovadoEmDepois).getTime(),
            new Date(confirmadoEmDepois ?? pedido.paymentConfirmedAt ?? aprovadoEmDepois).getTime(),
          ),
        );
        alteracoes.dueDate = dataPrevistaEntrega(pedido.productionDays ?? 7, base, await this.fusoAtual());
      }
    }
    if (typeof dto.dueDate === 'string' && dto.dueDate) {
      // Prazo manual só com arte aprovada + pagamento confirmado (ou
      // aprovando/confirmando neste mesmo PATCH, como ajuste fino).
      const podePrazo = Boolean(aprovadoEmDepois) && Boolean(confirmadoEmDepois);
      if (!podePrazo) {
        throw new BusinessRuleError('PRAZO_ANTES_ARTE_APROVADA');
      }
      alteracoes.dueDate = dto.dueDate;
    } else if (dto.dueDate === '' && estadoPrazo(pedido) === 'contando') {
      alteracoes.dueDate = null;
    }
    if (dto.paymentMethod) alteracoes.paymentMethod = dto.paymentMethod;
    if (typeof dto.paidOption === 'string') alteracoes.paidOption = dto.paidOption;
    if (typeof dto.depositPercent === 'number' && !mexeuPagamentoOuStatus)
      alteracoes.depositPercent = dto.depositPercent;
    // Restante recalculado só dos confirmados (p/ a notificação).
    const restanteAtualizado = mexeuPagamentoOuStatus ? resumoDepois.remainingCents : null;
    if (mexeuPagamento && entradasDepois) {
      const entradas = entradasDepois;
      alteracoes.entry1AmountCents = entradas.entry1.amountCents;
      alteracoes.entry1Method = entradas.entry1.method;
      alteracoes.entry1Installments = entradas.entry1.installments;
      alteracoes.entry1InterestCents = entradas.entry1.interestCents;
      alteracoes.entry2AmountCents = entradas.entry2.amountCents;
      alteracoes.entry2Method = entradas.entry2.method;
      alteracoes.entry2Installments = entradas.entry2.installments;
      alteracoes.entry2InterestCents = entradas.entry2.interestCents;
      alteracoes.interestCents = entradas.interestCents;
      alteracoes.amountDueCents = entradas.amountDueCents;
      alteracoes.paymentMethod = entradas.entry1.method || entradas.entry2.method;
      if (dto.singlePayment) alteracoes.paidOption = 'pago';
    }
    // Grava os dois eixos + projeção legada sempre que status ou
    // pagamento mexeram. Confirmação explícita mantém a etapa legada
    // própria (pagamento confirmado/final) sem apagar os eixos.
    const mexeuEixo =
      dto.status !== undefined ||
      dto.productionStatus !== undefined ||
      dto.paymentStatus !== undefined ||
      mexeuPagamento;
    if (mexeuEixo) {
      alteracoes.productionStatus = producaoDepois;
      alteracoes.paymentStatus = pagamentoDepois;
      alteracoes.customStatusId = customDepois;
      alteracoes.status =
        customDepois !== null && dto.status?.startsWith('custom:')
          ? pedido.status
          : confirmacaoSolicitada === 'final' &&
              producaoDepois !== 'entregue' &&
              producaoDepois !== 'cancelado'
            ? 'pagamento_confirmado_final'
            : confirmacaoSolicitada === 'sinal' &&
                !['em_producao', 'pronto', 'entregue', 'cancelado'].includes(producaoDepois)
              ? 'pagamento_confirmado'
              : pedido.status === 'pagamento_confirmado' &&
                  !['em_producao', 'pronto', 'entregue', 'cancelado'].includes(producaoDepois) &&
                  !dto.status &&
                  !dto.productionStatus &&
                  !dto.paymentStatus
                ? 'pagamento_confirmado'
                : pedido.status === 'pagamento_confirmado_final' &&
                    producaoDepois === 'pronto' &&
                    pagamentoDepois === 'pago' &&
                    !dto.status &&
                    !dto.productionStatus &&
                    !dto.paymentStatus
                  ? 'pagamento_confirmado_final'
                  : statusLegadoDosEixos(producaoDepois, pagamentoDepois);
    }
    if (typeof dto.notes === 'string') alteracoes.notes = dto.notes;
    if (typeof dto.address === 'string') alteracoes.address = dto.address;
    // Endereço estruturado: ausente não mexe, '' limpa (CEP já normalizado).
    if (typeof dto.cep === 'string') alteracoes.cep = dto.cep;
    if (typeof dto.addressNumber === 'string') alteracoes.addressNumber = dto.addressNumber;
    if (typeof dto.addressReference === 'string')
      alteracoes.addressReference = dto.addressReference;
    if (typeof dto.whatsapp === 'string') alteracoes.whatsapp = dto.whatsapp;

    // Grava só as diferenças da projeção de pagamentos, depois de
    // todas as validações acima.
    const pagamentosPorId = new Map(pagamentosAntes.map((pagamento) => [pagamento.id, pagamento]));
    for (const pagamento of pagamentosGravados === undefined ? [] : pagamentosProjetados) {
      if (pagamento.id < 0) {
        const { id: _temporario, ...dados } = pagamento;
        await this.orders.registrarPagamento?.(dados);
      } else if (JSON.stringify(pagamentosPorId.get(pagamento.id)) !== JSON.stringify(pagamento)) {
        const { id: pagamentoId, orderId: _pedidoId, ...dados } = pagamento;
        await this.orders.atualizarPagamento?.(pagamentoId, dados);
      }
    }
    const atualizado = await this.orders.atualizar(id, alteracoes);
    const depois = atualizado!;
    const carimbo = depois.updatedAt;
    // Toda mudança de eixo notifica os envolvidos, dizendo os dois
    // status (produção + pagamento) para um não esconder o outro.
    const eixosDepois = eixosDoPedido(depois);
    const mudouEixo =
      eixosDepois.productionStatus !== eixosAntes.productionStatus ||
      eixosDepois.paymentStatus !== eixosAntes.paymentStatus ||
      depois.customStatusId !== pedido.customStatusId ||
      depois.status !== pedido.status;
    if (mudouEixo && (dto.status || dto.productionStatus || dto.paymentStatus)) {
      const chave = statusSolicitado || depois.status;
      const tipo =
        chave === 'orcamento_enviado'
          ? 'orcamento'
          : chave === 'arte_em_aprovacao'
            ? 'arte_em_aprovacao'
            : chave === 'arte_em_criacao'
              ? 'arte_em_criacao'
              : chave === 'arte_aprovada'
                ? 'arte_aprovada'
                : chave === 'pagamento_pendente_aprovacao'
                  ? 'pagamento_pendente_aprovacao'
                  : chave === 'aguardando_pagamento'
                    ? 'aguardando_pagamento'
                    : chave === 'pedido_em_verificacao'
                      ? 'pedido_em_verificacao'
                      : chave === 'pagamento_confirmado' || chave === 'pagamento_confirmado_final'
                        ? 'pagamento_confirmado'
                        : chave === 'pago' || chave === 'pago_50'
                          ? 'pagamento'
                          : 'status_alterado';
      await this.notifications?.notificarPedido(usuario, depois, {
        tipo,
        titulo: `Pedido ${depois.code}: ${rotuloStatus(chave)}`,
        mensagem:
          `Produção: ${rotuloStatus(eixosDepois.productionStatus)} · ` +
          `Pagamento: ${rotuloStatus(eixosDepois.paymentStatus)} ` +
          `(antes: produção ${rotuloStatus(eixosAntes.productionStatus)}, ` +
          `pagamento ${rotuloStatus(eixosAntes.paymentStatus)}).`,
        dedupe: `status:${id}:${eixosDepois.productionStatus}:${eixosDepois.paymentStatus}:${depois.customStatusId ?? ''}:${carimbo}`,
      });
    }
    if (mexeuPagamento) {
      await this.notifications?.notificarPedido(usuario, depois, {
        tipo: 'pagamento',
        titulo: `Pagamento atualizado: ${depois.code}`,
        // Restante = o que falta pagar na retirada (remainingCents), não
        // o amountDueCents (que é o total + juros do pedido inteiro).
        mensagem: `Pago confirmado: ${formatarReais(resumoDepois.confirmedCents)}${resumoDepois.pendingCents > 0 ? `; aguardando confirmação: ${formatarReais(resumoDepois.pendingCents)}` : ''}. Falta pagar: ${formatarReais(restanteAtualizado ?? resumoDepois.remainingCents)}.`,
        dedupe: `pagamento:${id}:${carimbo}`,
      });
    }
    if (dto.deliveryType || dto.pickupPointId !== undefined) {
      await this.notifications?.notificarPedido(usuario, depois, {
        tipo: 'entrega_retirada',
        titulo: `Entrega/retirada do pedido ${depois.code}`,
        mensagem:
          depois.deliveryType === 'retirada'
            ? `Retirada em: ${depois.pickupPointName || 'ponto a definir'}.`
            : 'O pedido será entregue no endereço cadastrado.',
        dedupe: `entrega_retirada:${id}:${carimbo}`,
      });
    }
    const dtoDepois = await this.montarUm(
      depois,
      pagamentosGravados === undefined ? pagamentosProjetados : undefined,
      usuario,
    );
    // Cada atualização de eixo avisa o cliente por e-mail/WhatsApp,
    // com produção e pagamento no texto.
    if (mudouEixo && (dto.status || dto.productionStatus || dto.paymentStatus)) {
      await this.externas?.notificarStatusAlterado(
        dtoDepois,
        pedido.status,
        carimbo,
        dto.status?.startsWith('custom:')
          ? 'Status atualizado'
          : `${rotuloStatus(eixosDepois.productionStatus)} · ${rotuloStatus(eixosDepois.paymentStatus)}`,
      );
      await this.emitirWebhook(
        dtoDepois,
        'order.status_changed',
        `order.status_changed:${id}:${eixosDepois.productionStatus}:${eixosDepois.paymentStatus}:${depois.customStatusId ?? ''}:${carimbo}`,
        {
          previousProductionStatus: eixosAntes.productionStatus,
          previousPaymentStatus: eixosAntes.paymentStatus,
        },
      );
      if (eixosDepois.productionStatus === 'pronto' && eixosAntes.productionStatus !== 'pronto') {
        await this.emitirWebhook(dtoDepois, 'order.ready', `order.ready:${id}:${carimbo}`);
      }
      if (
        ['pago_50', 'pago'].includes(eixosDepois.paymentStatus) &&
        !['pago_50', 'pago'].includes(eixosAntes.paymentStatus)
      ) {
        await this.emitirWebhook(
          dtoDepois,
          'order.payment_confirmed',
          `order.payment_confirmed:${id}:${carimbo}`,
        );
      }
    }
    return dtoDepois;
  }

  async excluir(usuario: TokenPayload, id: number): Promise<void> {
    const pedido = await this.orders.buscarPorId(id);
    if (!pedido) throw notFound('Pedido');
    if (!podeExcluirPedido(usuario, pedido)) {
      throw new ForbiddenError(undefined, 'PEDIDO_NAO_PODE_EXCLUIR');
    }
    // Recibo assinado é prova da entrega (3B): pedido com recibo
    // nunca exclui, p/ preservar o histórico. Sem recibo, nada muda.
    if (this.receipts && (await this.receipts.pedidosComRecibo([id])).length) {
      throw new BusinessRuleError('PEDIDO_COM_RECIBO_NAO_EXCLUI');
    }
    const arquivos = await this.orders.arquivosDoPedido(id);
    for (const arquivo of arquivos) await this.storage.delete(arquivo.r2Key);
    await this.orders.excluir(id);
  }

  /**
   * Exclusão em massa da seleção da lista (ex.: todos de um status).
   * Permissão é conferida pedido a pedido no servidor: admin exclui
   * qualquer status; atendente/designer com permissão só cancelado.
   * Quem não pode (ou já não existe) é PULADO e contado no retorno,
   * para a tela mostrar quantos foram e quantos não — sem derrubar
   * a exclusão dos demais.
   */
  async excluirEmLote(usuario: TokenPayload, dto: ExcluirPedidosLoteDto) {
    const ids = [...new Set(dto.ids)];
    const pedidos = await this.orders.buscarPorIds(ids);
    const porId = new Map(pedidos.map((p) => [p.id, p]));
    // Pedido com recibo assinado não exclui nem em lote (3B): entra
    // nos não excluídos com o motivo, sem derrubar os demais.
    const comRecibo = new Set(this.receipts ? await this.receipts.pedidosComRecibo(ids) : []);
    const excluidos: PedidoRegistro[] = [];
    const naoExcluidos: { id: number; codigo: string | null; motivo: string }[] = [];
    for (const id of ids) {
      const pedido = porId.get(id);
      if (!pedido) {
        naoExcluidos.push({ id, codigo: null, motivo: 'Pedido não encontrado (já excluído?).' });
      } else if (comRecibo.has(id)) {
        naoExcluidos.push({
          id,
          codigo: pedido.code,
          motivo:
            'Pedido com recibo de entrega assinado não pode ser excluído, para preservar o histórico da entrega.',
        });
      } else if (!podeExcluirPedido(usuario, pedido)) {
        naoExcluidos.push({
          id,
          codigo: pedido.code,
          motivo:
            usuario.role === 'cliente'
              ? 'Cliente não exclui pedido.'
              : 'Sem permissão: atendente/designer com permissão só exclui pedido cancelado.',
        });
      } else {
        excluidos.push(pedido);
      }
    }
    if (excluidos.length) {
      const arquivos = await this.orders.arquivosDosPedidos(excluidos.map((p) => p.id));
      for (const arquivo of arquivos) await this.storage.delete(arquivo.r2Key);
      await this.orders.excluirVarios(excluidos.map((p) => p.id));
      // Aviso p/ a equipe (sem link: o pedido não existe mais) —
      // falha ao notificar não derruba a exclusão já feita.
      await this.notifications?.notificarEquipe(usuario, {
        tipo: 'pedido_excluido',
        titulo: `${excluidos.length} pedido(s) excluído(s) em massa`,
        mensagem: `${usuario.name} excluiu: ${excluidos.map((p) => p.code).join(', ')}.`,
        dedupe: `exclusao_lote:${usuario.sub}:${excluidos.map((p) => p.id).join('-')}:${agora()}`,
      });
    }
    return {
      excluidos: excluidos.length,
      naoExcluidos: naoExcluidos.length,
      idsExcluidos: excluidos.map((p) => p.id),
      detalhesNaoExcluidos: naoExcluidos,
    };
  }

  async clientes(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'clientes.ver')) throw forbidden();
    const agregados = await this.orders.agregacaoPorCliente();
    return agregados.map((a) => ({
      // Ids para a tela abrir os pedidos do cliente ao clicar nele.
      customerId: a.customerId,
      clientUserId: a.clientUserId,
      name: a.clientName,
      whatsapp: a.whatsapp,
      orders: a.orders,
      totalCents: a.totalCents,
      receivableCents: a.receivableCents,
      lastOrderAt: a.lastOrderAt,
    }));
  }

  async resumo(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'resumo.ver')) throw forbidden();
    return this.orders.resumoAgregado(await this.hojeAtual());
  }
}
