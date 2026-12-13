import { and, desc, eq, inArray, like, or, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type PedidoRegistro = typeof schema.orders.$inferSelect;
export type ItemRegistro = typeof schema.orderItems.$inferSelect;
export type ArquivoRegistro = typeof schema.orderFiles.$inferSelect;

export interface FiltroPedidos {
  clientUserId?: number;
  busca?: string;
  limit: number;
  offset: number;
}

export interface OrdersRepository {
  listar(filtro: FiltroPedidos): Promise<{ pedidos: PedidoRegistro[]; total: number }>;
  listarTodos(): Promise<PedidoRegistro[]>;
  buscarPorId(id: number): Promise<PedidoRegistro | undefined>;
  criar(dados: typeof schema.orders.$inferInsert): Promise<PedidoRegistro>;
  atualizar(
    id: number,
    dados: Partial<typeof schema.orders.$inferInsert>,
  ): Promise<PedidoRegistro | undefined>;
  excluir(id: number): Promise<void>;
  inserirItens(itens: (typeof schema.orderItems.$inferInsert)[]): Promise<void>;
  /** Itens de vários pedidos numa consulta só (evita N+1 na listagem). */
  itensDosPedidos(orderIds: number[]): Promise<ItemRegistro[]>;
  arquivosDosPedidos(orderIds: number[]): Promise<ArquivoRegistro[]>;
  arquivosDoPedido(orderId: number): Promise<ArquivoRegistro[]>;
  temArquivoDoTipo(orderId: number, kind: string): Promise<boolean>;
  registrarArquivo(dados: typeof schema.orderFiles.$inferInsert): Promise<ArquivoRegistro>;
  buscarArquivo(orderId: number, fileId: number): Promise<ArquivoRegistro | undefined>;
  excluirArquivo(fileId: number): Promise<void>;
  /** Ao excluir um status personalizado, pedidos nele voltam p/ orçamento enviado. */
  liberarStatusPersonalizado(customStatusId: number, agora: string): Promise<void>;
}

export class DrizzleOrdersRepository implements OrdersRepository {
  constructor(private db: Db) {}

  async listar(filtro: FiltroPedidos) {
    const condicoes = [];
    if (filtro.clientUserId !== undefined)
      condicoes.push(eq(schema.orders.clientUserId, filtro.clientUserId));
    if (filtro.busca) {
      const termo = `%${filtro.busca}%`;
      condicoes.push(or(like(schema.orders.clientName, termo), like(schema.orders.code, termo)));
    }
    const where = condicoes.length ? and(...condicoes) : undefined;
    const [totalLinha] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(schema.orders)
      .where(where);
    const pedidos = await this.db
      .select()
      .from(schema.orders)
      .where(where)
      .orderBy(desc(schema.orders.id))
      .limit(filtro.limit)
      .offset(filtro.offset);
    return { pedidos, total: totalLinha?.total ?? 0 };
  }

  listarTodos() {
    return this.db.select().from(schema.orders).orderBy(desc(schema.orders.id));
  }
  async buscarPorId(id: number) {
    const [p] = await this.db.select().from(schema.orders).where(eq(schema.orders.id, id)).limit(1);
    return p;
  }
  async criar(dados: typeof schema.orders.$inferInsert) {
    const [p] = await this.db.insert(schema.orders).values(dados).returning();
    return p;
  }
  async atualizar(id: number, dados: Partial<typeof schema.orders.$inferInsert>) {
    const [p] = await this.db
      .update(schema.orders)
      .set(dados)
      .where(eq(schema.orders.id, id))
      .returning();
    return p;
  }
  async excluir(id: number) {
    await this.db.delete(schema.orderFiles).where(eq(schema.orderFiles.orderId, id));
    await this.db.delete(schema.orderItems).where(eq(schema.orderItems.orderId, id));
    await this.db.delete(schema.orders).where(eq(schema.orders.id, id));
  }
  async inserirItens(itens: (typeof schema.orderItems.$inferInsert)[]) {
    if (itens.length) await this.db.insert(schema.orderItems).values(itens);
  }
  itensDosPedidos(orderIds: number[]) {
    return orderIds.length
      ? this.db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, orderIds))
      : Promise.resolve([]);
  }
  arquivosDosPedidos(orderIds: number[]) {
    return orderIds.length
      ? this.db.select().from(schema.orderFiles).where(inArray(schema.orderFiles.orderId, orderIds))
      : Promise.resolve([]);
  }
  arquivosDoPedido(orderId: number) {
    return this.db.select().from(schema.orderFiles).where(eq(schema.orderFiles.orderId, orderId));
  }
  async temArquivoDoTipo(orderId: number, kind: string) {
    const [a] = await this.db
      .select({ id: schema.orderFiles.id })
      .from(schema.orderFiles)
      .where(and(eq(schema.orderFiles.orderId, orderId), eq(schema.orderFiles.kind, kind)))
      .limit(1);
    return Boolean(a);
  }
  async registrarArquivo(dados: typeof schema.orderFiles.$inferInsert) {
    const [a] = await this.db.insert(schema.orderFiles).values(dados).returning();
    return a;
  }
  async buscarArquivo(orderId: number, fileId: number) {
    const [a] = await this.db
      .select()
      .from(schema.orderFiles)
      .where(and(eq(schema.orderFiles.id, fileId), eq(schema.orderFiles.orderId, orderId)))
      .limit(1);
    return a;
  }
  async excluirArquivo(fileId: number) {
    await this.db.delete(schema.orderFiles).where(eq(schema.orderFiles.id, fileId));
  }
  async liberarStatusPersonalizado(customStatusId: number, agora: string) {
    await this.db
      .update(schema.orders)
      .set({ customStatusId: null, status: 'orcamento_enviado', updatedAt: agora })
      .where(eq(schema.orders.customStatusId, customStatusId));
  }
}
