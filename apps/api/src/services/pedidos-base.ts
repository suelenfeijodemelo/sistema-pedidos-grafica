import { BusinessRuleError, forbidden, notFound } from '../http/errors';
import { podeAcessarPedido } from '../domain/permissions';
import { dataPrevistaEntrega, resumirPagamentos } from '@cardgraf/regras/pagamento';
import type { ConfigRepository } from '../repositories/config.repository';
import type { StatusesRepository } from '../repositories/statuses.repository';
import type { UsersRepository } from '../repositories/users.repository';
import {
  eixosDoPedido,
  pedidoEncerrado,
  rotuloStatusFixo,
  statusLegadoDosEixos,
  statusPagamentoPorConfirmado,
} from '@cardgraf/regras/status';
import type { NotificationsService } from './notifications.service';
import type { NotificacoesExternasService } from './notificacoes-externas.service';
import type {
  OrdersRepository,
  PagamentoRegistro,
  PedidoRegistro,
} from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import { pedidoDto, type PedidoDto } from '../dto/orders.dto';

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
  ) {}

  /** Monta DTOs de vários pedidos com 2 consultas em lote (sem N+1). */
  protected async montarVarios(pedidos: PedidoRegistro[]): Promise<PedidoDto[]> {
    const ids = pedidos.map((p) => p.id);
    const [itens, arquivos, pagamentos] = await Promise.all([
      this.orders.itensDosPedidos(ids),
      this.orders.arquivosDosPedidos(ids),
      // Pagamentos em lote (sem N+1): paidCents/falta pagar saem só
      // dos confirmados da tabela payments.
      this.orders.pagamentosDosPedidos?.(ids),
    ]);
    return pedidos.map((pedido) =>
      pedidoDto(
        pedido,
        itens.filter((i) => i.orderId === pedido.id),
        arquivos.filter((a) => a.orderId === pedido.id),
        pagamentos?.filter((pagamento) => pagamento.orderId === pedido.id),
      ),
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
          : dataPrevistaEntrega(pedido.productionDays ?? 7, base);
    } else if (!sinalConfirmado) {
      alteracoes.dueDate = null;
    }
    const atualizado = await this.orders.atualizar(pedido.id, alteracoes);
    return { pedido: atualizado ?? ({ ...pedido, ...alteracoes } as PedidoRegistro), resumo };
  }

  protected async montarUm(
    pedido: PedidoRegistro,
    pagamentosFornecidos?: PagamentoRegistro[],
  ): Promise<PedidoDto> {
    const [itens, arquivos, pagamentos] = await Promise.all([
      this.orders.itensDosPedidos([pedido.id]),
      this.orders.arquivosDosPedidos([pedido.id]),
      pagamentosFornecidos === undefined
        ? this.pagamentosDoPedido(pedido.id)
        : Promise.resolve(pagamentosFornecidos),
    ]);
    return pedidoDto(pedido, itens, arquivos, pagamentos);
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
      `Este pedido já está ${rotuloStatusFixo(productionStatus).toLowerCase()} e não pode ${acao}. Fale com a CardGraf se precisar de um novo pedido.`,
    );
  }
}
