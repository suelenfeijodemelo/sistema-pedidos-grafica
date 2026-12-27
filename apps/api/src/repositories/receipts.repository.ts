import { and, desc, eq, inArray, like, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/client';
import type { NovaNotificacaoExterna } from './external-notifications.repository';

/**
 * Recibos de entrega/retirada (V23, Rodada 3B).
 *
 * Um vigente por pedido, versão única e idempotency_key única são
 * travas do banco (índices da V23): clique duplo/concorrência nunca
 * criam dois vigentes — o batch do perdedor falha inteiro e o
 * service devolve o vigente existente ou 409 claro, sem v2 nem
 * e-mail duplicado. A gravação é um batch só (recibo + pedido +
 * confirmação de pagamentos + linha do e-mail): ou tudo, ou nada.
 * O PDF já foi gravado no R2 antes, em chave endereçada por
 * conteúdo; objeto órfão de corrida é inofensivo e nunca é apontado.
 */
export type ReciboRegistro = typeof schema.orderReceipts.$inferSelect;
export type NovoRecibo = typeof schema.orderReceipts.$inferInsert;

export interface GravacaoRecibo {
  recibo: NovoRecibo;
  /** Campos do pedido gravados junto (status/entrega/pagamento). */
  alteracoesPedido: Partial<typeof schema.orders.$inferInsert>;
  /** Pagamentos pendentes confirmados no ato da entrega. */
  pagamentosConfirmar: {
    id: number;
    confirmedById: number;
    confirmedByName: string;
    confirmedAt: string;
  }[];
  /** Correção: versão vigente anterior que vira 'substituido'. */
  substituirReciboId?: number;
  /**
   * Linha do e-mail automático na mesma transação. O payload traz
   * `"receiptId":"__RECIBO_ID__"` como marcador único: o id real só
   * existe no INSERT e é pinado por subconsulta dentro do batch.
   */
  email?: NovaNotificacaoExterna;
  /** E-mails pendentes da versão substituída não saem (prefixo dedupe). */
  cancelarEmailsPendentesPrefixo?: string;
  agoraISO: string;
}

export interface ReceiptsRepository {
  buscarPorId(id: number): Promise<ReciboRegistro | undefined>;
  vigenteDoPedido(orderId: number): Promise<ReciboRegistro | undefined>;
  /** Histórico completo, versão mais nova primeiro. */
  listarDoPedido(orderId: number): Promise<ReciboRegistro[]>;
  buscarVersao(orderId: number, version: number): Promise<ReciboRegistro | undefined>;
  buscarPorIdempotencia(chave: string): Promise<ReciboRegistro | undefined>;
  /** Vigentes de vários pedidos numa consulta só (DTO em lote). */
  vigentesDosPedidos(orderIds: number[]): Promise<ReciboRegistro[]>;
  /** Pedidos (dentre os ids) que têm qualquer recibo — trava exclusão. */
  pedidosComRecibo(orderIds: number[]): Promise<number[]>;
  /** Grava recibo+pedido+pagamentos+e-mail num batch transacional. */
  gravar(dados: GravacaoRecibo): Promise<ReciboRegistro>;
}

export class DrizzleReceiptsRepository implements ReceiptsRepository {
  constructor(private db: Db) {}

  async buscarPorId(id: number) {
    const [linha] = await this.db
      .select()
      .from(schema.orderReceipts)
      .where(eq(schema.orderReceipts.id, id))
      .limit(1);
    return linha;
  }

  async vigenteDoPedido(orderId: number) {
    const [linha] = await this.db
      .select()
      .from(schema.orderReceipts)
      .where(
        and(eq(schema.orderReceipts.orderId, orderId), eq(schema.orderReceipts.status, 'vigente')),
      )
      .limit(1);
    return linha;
  }

  listarDoPedido(orderId: number) {
    return this.db
      .select()
      .from(schema.orderReceipts)
      .where(eq(schema.orderReceipts.orderId, orderId))
      .orderBy(desc(schema.orderReceipts.version));
  }

  async buscarVersao(orderId: number, version: number) {
    const [linha] = await this.db
      .select()
      .from(schema.orderReceipts)
      .where(
        and(eq(schema.orderReceipts.orderId, orderId), eq(schema.orderReceipts.version, version)),
      )
      .limit(1);
    return linha;
  }

  async buscarPorIdempotencia(chave: string) {
    const [linha] = await this.db
      .select()
      .from(schema.orderReceipts)
      .where(eq(schema.orderReceipts.idempotencyKey, chave))
      .limit(1);
    return linha;
  }

  vigentesDosPedidos(orderIds: number[]) {
    return orderIds.length
      ? this.db
          .select()
          .from(schema.orderReceipts)
          .where(
            and(
              inArray(schema.orderReceipts.orderId, orderIds),
              eq(schema.orderReceipts.status, 'vigente'),
            ),
          )
      : Promise.resolve([]);
  }

  async pedidosComRecibo(orderIds: number[]) {
    if (!orderIds.length) return [];
    const linhas = await this.db
      .selectDistinct({ orderId: schema.orderReceipts.orderId })
      .from(schema.orderReceipts)
      .where(inArray(schema.orderReceipts.orderId, orderIds));
    return linhas.map((linha) => linha.orderId);
  }

  async gravar(dados: GravacaoRecibo): Promise<ReciboRegistro> {
    const { recibo } = dados;
    const idDoRecibo = sql`(SELECT id FROM order_receipts WHERE order_id = ${recibo.orderId} AND version = ${recibo.version})`;
    const comandos: unknown[] = [];
    if (dados.substituirReciboId !== undefined) {
      // Só substitui quem ainda está vigente: se outra correção
      // venceu a corrida, o INSERT da nova versão bate no índice
      // único de vigente/versão e o batch inteiro desfaz.
      comandos.push(
        this.db
          .update(schema.orderReceipts)
          .set({ status: 'substituido', updatedAt: dados.agoraISO })
          .where(
            and(
              eq(schema.orderReceipts.id, dados.substituirReciboId),
              eq(schema.orderReceipts.status, 'vigente'),
            ),
          ),
      );
    }
    const indiceInsert = comandos.length;
    comandos.push(this.db.insert(schema.orderReceipts).values(recibo).returning());
    for (const pagamento of dados.pagamentosConfirmar) {
      comandos.push(
        this.db
          .update(schema.payments)
          .set({
            status: 'confirmado',
            confirmedById: pagamento.confirmedById,
            confirmedByName: pagamento.confirmedByName,
            confirmedAt: pagamento.confirmedAt,
            updatedAt: pagamento.confirmedAt,
          })
          .where(
            and(
              eq(schema.payments.id, pagamento.id),
              eq(schema.payments.orderId, recibo.orderId),
              // Idempotente: só confirma quem ainda está pendente.
              eq(schema.payments.status, 'pendente'),
            ),
          ),
      );
    }
    comandos.push(
      this.db
        .update(schema.orders)
        .set({
          ...dados.alteracoesPedido,
          deliveryReceiptCurrentId: idDoRecibo as unknown as number,
        })
        .where(eq(schema.orders.id, recibo.orderId)),
    );
    if (dados.cancelarEmailsPendentesPrefixo) {
      comandos.push(
        this.db
          .update(schema.externalNotifications)
          .set({
            status: 'nao_enviado',
            lastError: 'RECIBO_SUBSTITUIDO',
            nextAttemptAt: null,
            updatedAt: dados.agoraISO,
          })
          .where(
            and(
              eq(schema.externalNotifications.orderId, recibo.orderId),
              eq(schema.externalNotifications.eventType, 'recibo_entrega'),
              eq(schema.externalNotifications.status, 'pendente'),
              like(
                schema.externalNotifications.dedupeKey,
                `${dados.cancelarEmailsPendentesPrefixo}%`,
              ),
            ),
          ),
      );
    }
    if (dados.email) {
      comandos.push(
        this.db.insert(schema.externalNotifications).values({
          ...dados.email,
          payload:
            sql`replace(${dados.email.payload}, '"receiptId":"__RECIBO_ID__"', '"receiptId":' || CAST(${idDoRecibo} AS TEXT))` as unknown as string,
        }),
      );
    }
    const resultados = (await this.db.batch(comandos as [never, ...never[]])) as unknown as Record<
      string,
      unknown
    >[][];
    return resultados[indiceInsert]?.[0] as unknown as ReciboRegistro;
  }
}
