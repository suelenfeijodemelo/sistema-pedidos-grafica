import {
  dentroHorarioRecuperacao,
  elegivelMensagemRecuperacao,
  inicioCicloRecuperacao,
  pedidoAbandonado,
  proximoHorarioRecuperacao,
  renderizarTextoRecuperacao,
} from '@cardgraf/regras/recuperacao';
import { eixosDoPedido } from '@cardgraf/regras/status';
import { resumirPagamentos } from '@cardgraf/regras/pagamento';
import { temPermissao } from '../domain/permissions';
import { reais } from '../domain/notificacoes-externas';
import { normalizarWhatsappBr } from '../domain/whatsapp';
import { BusinessRuleError, forbidden, notFound } from '../http/errors';
import type { TokenPayload } from '../security/auth';
import {
  RECUPERACAO_PADRAO,
  type RecuperacaoPedidosDto,
  type RecuperacaoPedidosInput,
} from '../dto/config.dto';
import type { OptOutRecuperacaoDto, PedidoDto } from '../dto/orders.dto';
import type {
  ContextoRecuperacaoRegistro,
  PedidoRegistro,
} from '../repositories/orders.repository';
import type { NotificacaoExternaRegistro } from '../repositories/external-notifications.repository';
import type { ResultadoValidacaoRecuperacao } from './notificacoes-externas.service';
import { PedidosBase, agora } from './pedidos-base';
import type { IdentidadeInstalacao } from '@cardgraf/regras/identidade';

/** Chave própria em settings: restaurar visual nunca apaga isto. */
export const CHAVE_RECUPERACAO = 'recuperacao_pedidos_v1';
const EMAIL_VALIDO = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/;

/**
 * Abandonados + recuperação (Fase 2, itens 4.5/4.6).
 *
 * - Abandonado é classificação derivada (>5 dias, sem sinal, sem
 *   pendente, etapa inicial); o Cron carimba uma vez e avisa a equipe
 *   no sininho, sem apagar nem esconder o pedido do cliente.
 * - Recuperação automática: 1 mensagem por ciclo, após 1 dia, só
 *   pedido criado depois de ligar, só conta com LGPD (e-mail
 *   verificado p/ e-mail), seg–sáb 8h–18h no fuso da instalação, um canal por
 *   ciclo (WhatsApp se WAHA ativo, senão Brevo), com revalidação
 *   completa antes do envio e opt-out registrado.
 */
export class RecuperacaoPedidosService extends PedidosBase {
  /** Liga a revalidação na fila externa (container chama uma vez). */
  ligarValidador() {
    this.externas?.definirValidadorRecuperacao((linha, ciclo) =>
      this.validarAntesDeEnviar(linha, ciclo),
    );
  }

  private exigirAdmin(
    usuario: TokenPayload,
    chave: 'site.recuperacao_automatica' | 'pedidos.recuperar_abandonado' = 'site.recuperacao_automatica',
  ) {
    if (!temPermissao(usuario, chave)) throw forbidden();
  }

  /**
   * Lê a configuração; na primeira vez (ou religada sem marco) grava
   * o marco de estreia = agora, para pedido antigo nunca receber
   * mensagem automática. JSON corrompido = desligado (fail-closed).
   */
  async lerConfiguracao(): Promise<RecuperacaoPedidosDto> {
    const bruto = await this.extras?.config.lerConfig(CHAVE_RECUPERACAO);
    if (!bruto) {
      const inicial = { ...RECUPERACAO_PADRAO, enabledSince: agora() };
      await this.extras?.config.gravarConfig(CHAVE_RECUPERACAO, JSON.stringify(inicial));
      return inicial;
    }
    try {
      const salva = JSON.parse(bruto) as Partial<RecuperacaoPedidosDto>;
      const config: RecuperacaoPedidosDto = {
        enabled: salva.enabled === true,
        text:
          typeof salva.text === 'string' && salva.text.trim()
            ? salva.text
            : RECUPERACAO_PADRAO.text,
        enabledSince: typeof salva.enabledSince === 'string' ? salva.enabledSince : null,
      };
      if (config.enabled && !config.enabledSince) {
        config.enabledSince = agora();
        await this.extras?.config.gravarConfig(CHAVE_RECUPERACAO, JSON.stringify(config));
      }
      return config;
    } catch {
      return { enabled: false, text: RECUPERACAO_PADRAO.text, enabledSince: null };
    }
  }

  async obterConfiguracao(usuario: TokenPayload): Promise<RecuperacaoPedidosDto> {
    this.exigirAdmin(usuario);
    return this.lerConfiguracao();
  }

  async salvarConfiguracao(
    usuario: TokenPayload,
    input: RecuperacaoPedidosInput,
  ): Promise<RecuperacaoPedidosDto> {
    this.exigirAdmin(usuario);
    const atual = await this.lerConfiguracao();
    const config: RecuperacaoPedidosDto = {
      enabled: input.enabled,
      text: input.text,
      // Religar depois de desligar reinicia o marco (sem enxurrada);
      // editar só o texto com o recurso ligado preserva o marco.
      enabledSince: input.enabled
        ? atual.enabled && atual.enabledSince
          ? atual.enabledSince
          : agora()
        : atual.enabledSince,
    };
    await this.extras?.config.gravarConfig(CHAVE_RECUPERACAO, JSON.stringify(config));
    return config;
  }

  /** Recuperar abandonado: só administradora, reinicia o relógio. */
  async recuperarAbandonado(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    this.exigirAdmin(usuario, 'pedidos.recuperar_abandonado');
    const pedido = await this.orders.buscarPorId(id);
    if (!pedido) throw notFound('Pedido');
    const pagamentos = await this.pagamentosDoPedido(id);
    const resumo = this.resumoDosPagamentos(pedido, pagamentos);
    const abandonado = pedidoAbandonado({
      productionStatus: eixosDoPedido(pedido).productionStatus,
      totalCents: pedido.totalCents,
      confirmedCents: resumo.confirmedCents,
      pendingCents: resumo.pendingCents,
      createdAt: pedido.createdAt,
      abandonedRecoveredAt: pedido.abandonedRecoveredAt,
    });
    if (!abandonado) throw new BusinessRuleError('PEDIDO_NAO_ABANDONADO');
    const carimbo = agora();
    const atualizado = await this.orders.atualizar(id, {
      abandonedAt: null,
      abandonedRecoveredAt: carimbo,
      abandonedRecoveredById: usuario.sub,
      abandonedRecoveredByName: usuario.name,
      updatedAt: carimbo,
    });
    return this.montarUm(atualizado ?? pedido, pagamentos, usuario);
  }

  /** Opt-out da equipe: só este pedido ou o cliente (ficha + conta). */
  async optOutRecuperacao(
    usuario: TokenPayload,
    id: number,
    dto: OptOutRecuperacaoDto,
  ): Promise<PedidoDto> {
    if (!temPermissao(usuario, 'pedidos.recuperacao_optout')) throw forbidden();
    const pedido = await this.orders.buscarPorId(id);
    if (!pedido) throw notFound('Pedido');
    const carimbo = dto.optOut ? agora() : null;
    const porId = dto.optOut ? usuario.sub : null;
    const porNome = dto.optOut ? usuario.name : null;
    if (dto.scope === 'pedido') {
      await this.orders.atualizar(id, {
        recoveryOptOutAt: carimbo,
        recoveryOptOutById: porId,
        recoveryOptOutByName: porNome,
        updatedAt: agora(),
      });
    } else {
      const [contexto] = (await this.orders.contextosRecuperacao?.([id])) ?? [];
      const customerId = contexto?.customerId ?? pedido.customerId;
      const userId = contexto?.effectiveUserId ?? pedido.clientUserId;
      if (!customerId && !userId) throw new BusinessRuleError('RECUPERACAO_CLIENTE_SEM_CADASTRO');
      if (customerId) {
        await this.extras?.config.atualizarCliente(customerId, {
          recoveryOptOutAt: carimbo,
          recoveryOptOutById: porId,
          recoveryOptOutByName: porNome,
          updatedAt: agora(),
        });
      }
      if (userId) {
        await this.extras?.users.atualizar(userId, {
          recoveryOptOutAt: carimbo,
          recoveryOptOutById: porId,
          recoveryOptOutByName: porNome,
        });
      }
    }
    const relido = (await this.orders.buscarPorId(id)) ?? pedido;
    return this.montarUm(relido, undefined, usuario);
  }

  /**
   * Rodada do Cron (30 min): limpa carimbo inválido, carimba novos
   * abandonados com sininho p/ equipe e enfileira recuperação dos
   * elegíveis dentro da janela. Fora da janela não enfileira — o
   * próximo Cron dentro do horário pega (sem mensagem de madrugada).
   */
  async processarCron(agoraData = new Date()): Promise<{
    abandonadosCarimbados: number;
    recuperacoesEnfileiradas: number;
  }> {
    const agoraISO = agoraData.toISOString();
    await this.orders.limparCarimbosAbandonoInvalidos?.(agoraISO);
    let carimbados = 0;
    const candidatos = (await this.orders.candidatosAbandono?.(agoraISO, 50)) ?? [];
    for (const pedido of candidatos) {
      const carimbou = await this.orders.carimbarAbandonado?.(pedido.id, agoraISO);
      if (!carimbou) continue;
      carimbados += 1;
      await this.notifications?.notificarEquipe(
        { sub: 0, name: 'Sistema' },
        {
          tipo: 'pedido_abandonado',
          titulo: `Pedido ${pedido.code} abandonado`,
          mensagem:
            'Sem confirmação do sinal há mais de 5 dias. Ele saiu da lista principal e está na aba Pedidos abandonados.',
          dedupe: `abandonado:${pedido.id}:${inicioCicloRecuperacao(pedido)}`,
          orderId: pedido.id,
        },
      );
      try {
        await this.integracoes?.emitir(
          'order.abandoned',
          {
            id: pedido.id,
            code: pedido.code,
            clientName: pedido.clientName,
            productionStatus: pedido.productionStatus,
            paymentStatus: pedido.paymentStatus,
            customStatusId: pedido.customStatusId,
            totalCents: pedido.totalCents,
            deliveryType: pedido.deliveryType,
            dueDate: pedido.dueDate,
            createdAt: pedido.createdAt,
            updatedAt: agoraISO,
          },
          `order.abandoned:${pedido.id}:${inicioCicloRecuperacao(pedido)}`,
          { abandonedAt: agoraISO },
        );
      } catch (erro) {
        console.error('Falha ao emitir webhook de abandonado', pedido.code, erro);
      }
    }

    let enfileiradas = 0;
    const config = await this.lerConfiguracao();
    const identidadeCron = await this.identidadeAtual();
    if (config.enabled && config.enabledSince && dentroHorarioRecuperacao(agoraData, identidadeCron.timezone)) {
      const elegiveis =
        (await this.orders.candidatosRecuperacao?.(agoraISO, config.enabledSince, 50)) ?? [];
      if (elegiveis.length) {
        const ids = elegiveis.map((p) => p.id);
        const [contextos, pagamentos] = await Promise.all([
          this.orders.contextosRecuperacao?.(ids) ?? Promise.resolve([]),
          this.orders.pagamentosDosPedidos?.(ids) ?? Promise.resolve([]),
        ]);
        const contextoPorPedido = new Map(contextos.map((c) => [c.orderId, c]));
        for (const pedido of elegiveis) {
          const contexto = contextoPorPedido.get(pedido.id);
          const resumo = resumirPagamentos(
            pagamentos.filter((p) => p.orderId === pedido.id),
            pedido.totalCents,
          );
          const destino = this.destinoAutomatico(pedido, contexto);
          if (!destino) continue;
          const ciclo = inicioCicloRecuperacao(pedido);
          const texto = this.montarTexto(config.text, pedido, resumo.remainingCents, identidadeCron);
          const reservou = await this.externas?.enfileirarRecuperacao({
            orderId: pedido.id,
            code: pedido.code,
            clientName: pedido.clientName,
            cycleStartedAt: ciclo,
            recipientUserId: destino.userId,
            email: destino.email,
            whatsapp: destino.whatsapp,
            mensagem: {
              assunto: `${identidadeCron.shortName} — seu pedido ${pedido.code} continua disponível`,
              texto,
              html: texto
                .split('\n')
                .map((linha) =>
                  linha
                    ? `<p style="margin:4px 0">${linha.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`
                    : '<br>',
                )
                .join(''),
              whatsapp: texto,
            },
          });
          if (reservou) enfileiradas += 1;
        }
      }
    }
    return { abandonadosCarimbados: carimbados, recuperacoesEnfileiradas: enfileiradas };
  }

  /**
   * Quem pode receber automático: só conta de cliente com LGPD e sem
   * opt-out (pedido/ficha/conta). Balcão sem conta fica no bloco p/
   * contato manual. E-mail só verificado; WhatsApp da conta/pedido.
   */
  private destinoAutomatico(
    pedido: PedidoRegistro,
    contexto?: ContextoRecuperacaoRegistro,
  ): { userId: number; email: string | null; whatsapp: string | null } | null {
    if (!contexto?.effectiveUserId || contexto.userRole !== 'cliente') return null;
    if (!contexto.userLgpdAcceptedAt) return null;
    if (contexto.customerArchivedAt) return null;
    if (pedido.recoveryOptOutAt || contexto.customerOptOutAt || contexto.userOptOutAt) return null;
    const email =
      contexto.userEmail && contexto.userEmailVerifiedAt && EMAIL_VALIDO.test(contexto.userEmail)
        ? contexto.userEmail
        : null;
    const whatsapp = normalizarWhatsappBr(contexto.userWhatsapp || pedido.whatsapp);
    if (!email && !whatsapp) return null;
    return { userId: contexto.effectiveUserId, email, whatsapp };
  }

  private montarTexto(textoBase: string, pedido: PedidoRegistro, faltaCents: number, identidade: IdentidadeInstalacao): string {
    const nome = pedido.clientName.trim().split(/\s+/)[0] || pedido.clientName;
    let texto = renderizarTextoRecuperacao(textoBase, {
      nome,
      codigo: pedido.code,
      valor: reais(faltaCents),
      link: identidade.publicUrl,
      grafica: identidade.shortName,
    });
    // Código/valor/link sempre chegam, mesmo se o texto editado não
    // usar as variáveis.
    const extras: string[] = [];
    if (!textoBase.includes('{codigo}')) extras.push(`Pedido: ${pedido.code}`);
    if (!textoBase.includes('{valor}')) extras.push(`Valor a pagar: ${reais(faltaCents)}`);
    if (identidade.publicUrl && !textoBase.includes('{link}')) extras.push(`Acompanhe seu pedido: ${identidade.publicUrl}`);
    if (extras.length) texto = `${texto}\n\n${extras.join('\n')}`;
    return texto;
  }

  /** Revalidação completa imediatamente antes do envio na fila. */
  async validarAntesDeEnviar(
    linha: NotificacaoExternaRegistro,
    cycleStartedAt: string,
    agoraData = new Date(),
  ): Promise<ResultadoValidacaoRecuperacao> {
    const nao = (motivo: string): ResultadoValidacaoRecuperacao => ({
      acao: 'nao_enviado',
      motivo,
    });
    const config = await this.lerConfiguracao();
    if (!config.enabled || !config.enabledSince) return nao('RECUPERACAO_DESLIGADA');
    const fuso = await this.fusoAtual();
    if (!dentroHorarioRecuperacao(agoraData, fuso)) {
      return {
        acao: 'adiar',
        proximoEm: proximoHorarioRecuperacao(agoraData, fuso).toISOString(),
        motivo: 'FORA_DO_HORARIO',
      };
    }
    const pedido = linha.orderId ? await this.orders.buscarPorId(linha.orderId) : undefined;
    if (!pedido) return nao('PEDIDO_EXCLUIDO');
    if (inicioCicloRecuperacao(pedido) !== cycleStartedAt) return nao('CICLO_ENCERRADO');
    const [contexto] = (await this.orders.contextosRecuperacao?.([pedido.id])) ?? [];
    const pagamentos = (await this.pagamentosDoPedido(pedido.id)) ?? [];
    const resumo = resumirPagamentos(pagamentos, pedido.totalCents);
    const producao = eixosDoPedido(pedido).productionStatus;
    if (producao === 'cancelado') return nao('PEDIDO_CANCELADO');
    if (resumo.confirmedCents * 2 >= pedido.totalCents && pedido.totalCents > 0)
      return nao('SINAL_CONFIRMADO');
    if (resumo.pendingCents > 0) return nao('PAGAMENTO_EM_CONFERENCIA');
    if (
      !elegivelMensagemRecuperacao(
        {
          productionStatus: producao,
          totalCents: pedido.totalCents,
          confirmedCents: resumo.confirmedCents,
          pendingCents: resumo.pendingCents,
          createdAt: pedido.createdAt,
          abandonedRecoveredAt: pedido.abandonedRecoveredAt,
        },
        { agora: agoraData, enabledSince: config.enabledSince },
      )
    )
      return nao('NAO_ELEGIVEL');
    if (pedido.recoveryOptOutAt || contexto?.customerOptOutAt || contexto?.userOptOutAt)
      return nao('OPT_OUT');
    const destino = this.destinoAutomatico(pedido, contexto);
    if (!destino) return nao('SEM_CONTA_OU_CONSENTIMENTO');
    const ativos = await this.externas?.canaisRecuperacaoAtivos();
    if (linha.channel === 'whatsapp') {
      if (!ativos?.whatsapp) return nao('DESLIGADO_NO_PERSONALIZAR');
      if (!destino.whatsapp) return nao('SEM_WHATSAPP_VALIDO');
      return { acao: 'enviar', destinoAtualizado: destino.whatsapp };
    }
    if (!ativos?.email) return nao('DESLIGADO_NO_PERSONALIZAR');
    if (!destino.email) return nao('SEM_EMAIL_VERIFICADO');
    return { acao: 'enviar', destinoAtualizado: destino.email };
  }
}
