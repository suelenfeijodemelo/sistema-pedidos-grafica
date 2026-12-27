import { badRequest, BusinessRuleError, forbidden } from '../http/errors';
import { ehEquipe, temPermissao } from '../domain/permissions';
import { resumirPagamentos, simularParcelas, ehCartaoCredito } from '@cardgraf/regras/pagamento';
import { eixosDoPedido } from '@cardgraf/regras/status';
import { rotuloStatus } from '../domain/notifications';
import type { TokenPayload } from '../security/auth';
import {
  pagamentoDto,
  type EstornarPagamentoDto,
  type RegistrarPagamentoDto,
} from '../dto/orders.dto';
import { PedidosBase, agora, formatarReais } from './pedidos-base';

/** Pagamentos do pedido (Passo 12, Rodada 2): histórico, registrar (cliente pendente, equipe confirmado), confirmar e estornar, recalculando status/falta pagar só da soma confirmada — corpos movidos na íntegra, sem mudar comportamento. */
export class PagamentoPedidoService extends PedidosBase {
  /** Histórico de pagamentos do pedido (tela da Rodada 3). */
  async listarPagamentos(usuario: TokenPayload, id: number) {
    if (ehEquipe(usuario) && !temPermissao(usuario, 'pedidos.pagamentos_ver')) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const pagamentos = (await this.pagamentosDoPedido(id)) ?? [];
    const resumo = this.resumoDosPagamentos(pedido, pagamentos);
    return {
      payments: pagamentos.map(pagamentoDto),
      paidCents: resumo.confirmedCents,
      pendingPaymentCents: resumo.pendingCents,
      remainingCents: resumo.remainingCents,
      paymentStatus: eixosDoPedido(pedido).paymentStatus,
    };
  }

  /**
   * Registra um pagamento (várias parcelas/formas no mesmo pedido).
   * Cliente informa e fica PENDENTE até a equipe confirmar; equipe
   * registra já CONFIRMADO. Só confirmado abate o falta pagar.
   */
  async registrarPagamento(usuario: TokenPayload, id: number, dto: RegistrarPagamentoDto) {
    if (ehEquipe(usuario) && !temPermissao(usuario, 'pedidos.pagamentos_registrar')) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const eixosAntes = eixosDoPedido(pedido);
    if (eixosAntes.productionStatus === 'cancelado') {
      throw new BusinessRuleError(
        'PEDIDO_ENCERRADO',
        'Este pedido foi cancelado e não recebe pagamento novo.',
      );
    }
    const ehCliente = usuario.role === 'cliente';
    if (ehCliente && dto.method.toLowerCase() === 'a combinar') {
      throw badRequest('Escolha uma forma de pagamento (não pode ser "a combinar").');
    }
    const pagamentos = (await this.pagamentosDoPedido(id)) ?? [];
    const resumo = resumirPagamentos(pagamentos, pedido.totalCents);
    const teto = pedido.totalCents - resumo.confirmedCents - resumo.pendingCents;
    if (dto.amountCents <= 0 || dto.amountCents > teto) {
      throw new BusinessRuleError('PAGAMENTO_VALOR_INVALIDO');
    }
    const sim = ehCartaoCredito(dto.method)
      ? simularParcelas(dto.amountCents, dto.installments)
      : { parcelas: 1, jurosCents: 0 };
    const carimbo = agora();
    const pagamento = await this.orders.registrarPagamento?.({
      orderId: id,
      amountCents: dto.amountCents,
      method: dto.method,
      installments: sim.parcelas,
      interestCents: sim.jurosCents,
      status: ehCliente ? 'pendente' : 'confirmado',
      origin: ehCliente ? 'cliente' : 'equipe',
      legacyEntry: null,
      notes: dto.notes,
      createdById: usuario.sub,
      createdByName: usuario.name,
      confirmedById: ehCliente ? null : usuario.sub,
      confirmedByName: ehCliente ? null : usuario.name,
      confirmedAt: ehCliente ? null : carimbo,
      createdAt: carimbo,
      updatedAt: carimbo,
    });
    if (!pagamento) throw new BusinessRuleError('ERRO_INTERNO');
    const { pedido: atualizado, resumo: resumoDepois } = await this.sincronizarPagamentoDoPedido(
      pedido,
      usuario,
    );
    await this.notifications?.notificarPedido(usuario, atualizado, {
      tipo: 'pagamento',
      titulo: ehCliente
        ? `Pagamento informado: ${atualizado.code}`
        : `Pagamento confirmado: ${atualizado.code}`,
      mensagem: ehCliente
        ? `${usuario.name} informou ${formatarReais(dto.amountCents)} (${dto.method}); aguardando confirmação da equipe. Falta pagar ${formatarReais(resumoDepois.remainingCents)}.`
        : `${formatarReais(dto.amountCents)} (${dto.method}) confirmado. Falta pagar ${formatarReais(resumoDepois.remainingCents)}.`,
      dedupe: `pagamento:${id}:${pagamento.id}:${pagamento.status}`,
    });
    const dtoPedido = await this.montarUm(atualizado, undefined, usuario);
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.externas?.notificarStatusAlterado(
        dtoPedido,
        pedido.status,
        atualizado.updatedAt,
        `${rotuloStatus(eixosAntes.productionStatus)} · ${rotuloStatus(eixosDoPedido(atualizado).paymentStatus)}`,
      );
    }
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.emitirWebhook(
        dtoPedido,
        'order.status_changed',
        `order.status_changed:${id}:pagamento:${atualizado.updatedAt}`,
        { previousPaymentStatus: eixosAntes.paymentStatus },
      );
    }
    if (pagamento.status === 'confirmado') {
      await this.emitirWebhook(
        dtoPedido,
        'order.payment_confirmed',
        `order.payment_confirmed:${id}:pagamento:${pagamento.id}`,
        { paymentId: pagamento.id, paymentAmountCents: pagamento.amountCents },
      );
    }
    return { payment: pagamentoDto(pagamento), order: dtoPedido };
  }

  /** Equipe confirma um pagamento informado (pendente -> confirmado). */
  async confirmarPagamento(usuario: TokenPayload, id: number, paymentId: number) {
    if (!temPermissao(usuario, 'pedidos.pagamentos_confirmar')) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const eixosAntes = eixosDoPedido(pedido);
    if (eixosAntes.productionStatus === 'cancelado') {
      throw new BusinessRuleError(
        'PEDIDO_ENCERRADO',
        'Este pedido foi cancelado e não recebe confirmação de pagamento.',
      );
    }
    const pagamento = await this.orders.buscarPagamento?.(id, paymentId);
    if (!pagamento) {
      throw new BusinessRuleError('PAGAMENTO_NAO_ENCONTRADO');
    }
    if (pagamento.status === 'confirmado') throw new BusinessRuleError('PAGAMENTO_JA_CONFIRMADO');
    if (pagamento.status === 'estornado') throw new BusinessRuleError('PAGAMENTO_JA_ESTORNADO');
    const carimbo = agora();
    const confirmado = await this.orders.atualizarPagamento?.(paymentId, {
      status: 'confirmado',
      confirmedById: usuario.sub,
      confirmedByName: usuario.name,
      confirmedAt: carimbo,
      updatedAt: carimbo,
    });
    const { pedido: atualizado, resumo } = await this.sincronizarPagamentoDoPedido(pedido, usuario);
    await this.notifications?.notificarPedido(usuario, atualizado, {
      tipo: 'pagamento_confirmado',
      titulo: `Pagamento confirmado: ${atualizado.code}`,
      mensagem: `${formatarReais(pagamento.amountCents)} (${pagamento.method}) confirmado por ${usuario.name}. Falta pagar ${formatarReais(resumo.remainingCents)}.`,
      dedupe: `pagamento:${id}:${paymentId}:confirmado`,
    });
    const dtoPedido = await this.montarUm(atualizado, undefined, usuario);
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.externas?.notificarStatusAlterado(
        dtoPedido,
        pedido.status,
        atualizado.updatedAt,
        `${rotuloStatus(eixosAntes.productionStatus)} · ${rotuloStatus(eixosDoPedido(atualizado).paymentStatus)}`,
      );
    }
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.emitirWebhook(
        dtoPedido,
        'order.status_changed',
        `order.status_changed:${id}:pagamento:${atualizado.updatedAt}`,
        { previousPaymentStatus: eixosAntes.paymentStatus },
      );
    }
    await this.emitirWebhook(
      dtoPedido,
      'order.payment_confirmed',
      `order.payment_confirmed:${id}:pagamento:${paymentId}`,
      { paymentId, paymentAmountCents: pagamento.amountCents },
    );
    return { payment: pagamentoDto(confirmado ?? pagamento), order: dtoPedido };
  }

  /**
   * Equipe estorna confirmado ou RECUSA pendente informado pelo
   * cliente (Passo 8, Rodada 3): nos dois casos sai da conta e o
   * histórico fica; recusado é o estornado que nunca foi confirmado.
   */
  async estornarPagamento(
    usuario: TokenPayload,
    id: number,
    paymentId: number,
    dto: EstornarPagamentoDto,
  ) {
    if (!temPermissao(usuario, 'pedidos.pagamentos_estornar')) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const eixosAntes = eixosDoPedido(pedido);
    const pagamento = await this.orders.buscarPagamento?.(id, paymentId);
    if (!pagamento) throw new BusinessRuleError('PAGAMENTO_NAO_ENCONTRADO');
    if (pagamento.status === 'estornado') throw new BusinessRuleError('PAGAMENTO_JA_ESTORNADO');
    const recusando = pagamento.status === 'pendente';
    const carimbo = agora();
    const estornado = await this.orders.atualizarPagamento?.(paymentId, {
      status: 'estornado',
      reversedById: usuario.sub,
      reversedByName: usuario.name,
      reversedAt: carimbo,
      notes: dto.notes
        ? `${pagamento.notes} ${recusando ? 'Recusa' : 'Estorno'}: ${dto.notes}`.trim()
        : pagamento.notes,
      updatedAt: carimbo,
    });
    const { pedido: atualizado, resumo } = await this.sincronizarPagamentoDoPedido(
      pedido,
      usuario,
      {
        manualZeradoPendente: eixosAntes.paymentStatus === 'pagamento_pendente_aprovacao',
      },
    );
    await this.notifications?.notificarPedido(usuario, atualizado, {
      tipo: 'pagamento',
      titulo: recusando
        ? `Pagamento informado recusado: ${atualizado.code}`
        : `Pagamento estornado: ${atualizado.code}`,
      mensagem: recusando
        ? `${formatarReais(pagamento.amountCents)} (${pagamento.method}) informado não foi confirmado pela equipe. Falta pagar ${formatarReais(resumo.remainingCents)}.`
        : `${formatarReais(pagamento.amountCents)} (${pagamento.method}) estornado por ${usuario.name}. Falta pagar ${formatarReais(resumo.remainingCents)}.`,
      dedupe: `pagamento:${id}:${paymentId}:${recusando ? 'recusado' : 'estornado'}`,
    });
    const dtoPedido = await this.montarUm(atualizado, undefined, usuario);
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.externas?.notificarStatusAlterado(
        dtoPedido,
        pedido.status,
        atualizado.updatedAt,
        `${rotuloStatus(eixosAntes.productionStatus)} · ${rotuloStatus(eixosDoPedido(atualizado).paymentStatus)}`,
      );
    }
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.emitirWebhook(
        dtoPedido,
        'order.status_changed',
        `order.status_changed:${id}:pagamento:${atualizado.updatedAt}`,
        { previousPaymentStatus: eixosAntes.paymentStatus },
      );
    }
    return { payment: pagamentoDto(estornado ?? pagamento), order: dtoPedido };
  }
}
