import { asc, eq, inArray } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type ProdutoRegistro = typeof schema.products.$inferSelect;
export type FaixaPrecoRegistro = typeof schema.productPriceTiers.$inferSelect;

export interface ProductsRepository {
  listarTodos(): Promise<ProdutoRegistro[]>;
  buscarPorId(id: number): Promise<ProdutoRegistro | undefined>;
  buscarPorIds(ids: number[]): Promise<ProdutoRegistro[]>;
  existeAlgum(): Promise<boolean>;
  criar(dados: typeof schema.products.$inferInsert): Promise<ProdutoRegistro>;
  atualizar(
    id: number,
    dados: Partial<typeof schema.products.$inferInsert>,
  ): Promise<ProdutoRegistro | undefined>;
  excluir(id: number): Promise<void>;
  /** Faixas de vários produtos numa consulta só (catálogo sem N+1). */
  faixasDosProdutos?(productIds: number[]): Promise<FaixaPrecoRegistro[]>;
  /** Substitui as faixas do produto; lista vazia apaga só as faixas. */
  substituirFaixas?(
    productId: number,
    faixas: Omit<typeof schema.productPriceTiers.$inferInsert, 'productId'>[],
  ): Promise<FaixaPrecoRegistro[]>;
}

export class DrizzleProductsRepository implements ProductsRepository {
  constructor(private db: Db) {}
  listarTodos() {
    // Fase 1, Rodada 3: indisponível continua visível no catálogo
    // (marcado), então a listagem traz ativos e inativos; quem barra
    // a compra é a tela + a trava PRODUTO_INATIVO na criação do pedido.
    return this.db.select().from(schema.products).orderBy(asc(schema.products.id));
  }
  async buscarPorId(id: number) {
    const [p] = await this.db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, id))
      .limit(1);
    return p;
  }
  buscarPorIds(ids: number[]) {
    return ids.length
      ? this.db.select().from(schema.products).where(inArray(schema.products.id, ids))
      : Promise.resolve([]);
  }
  async existeAlgum() {
    const [p] = await this.db.select({ id: schema.products.id }).from(schema.products).limit(1);
    return Boolean(p);
  }
  async criar(dados: typeof schema.products.$inferInsert) {
    const [p] = await this.db.insert(schema.products).values(dados).returning();
    return p;
  }
  async atualizar(id: number, dados: Partial<typeof schema.products.$inferInsert>) {
    const [p] = await this.db
      .update(schema.products)
      .set(dados)
      .where(eq(schema.products.id, id))
      .returning();
    return p;
  }
  faixasDosProdutos(productIds: number[]) {
    return productIds.length
      ? this.db
          .select()
          .from(schema.productPriceTiers)
          .where(inArray(schema.productPriceTiers.productId, productIds))
          .orderBy(
            asc(schema.productPriceTiers.productId),
            asc(schema.productPriceTiers.variationId),
            asc(schema.productPriceTiers.minQuantity),
          )
      : Promise.resolve([]);
  }
  async substituirFaixas(
    productId: number,
    faixas: Omit<typeof schema.productPriceTiers.$inferInsert, 'productId'>[],
  ) {
    const apagar = this.db
      .delete(schema.productPriceTiers)
      .where(eq(schema.productPriceTiers.productId, productId));
    if (!faixas.length) {
      await apagar;
      return [];
    }
    const inserir = this.db
      .insert(schema.productPriceTiers)
      .values(faixas.map((faixa) => ({ ...faixa, productId })))
      .returning();
    // Batch transacional no D1/local: nunca fica metade das faixas.
    const resultados = (await this.db.batch([apagar, inserir] as [never, never])) as unknown as [
      unknown,
      FaixaPrecoRegistro[],
    ];
    return resultados[1];
  }
  async excluir(id: number) {
    // Excluir o produto não apaga o histórico: itens de pedidos já
    // feitos guardam nome/preço/retratos (inclusive acabamentos) e só
    // perdem o vínculo com o cadastro excluído. Faixas e vínculos de
    // acabamento do produto saem junto, tudo num batch só.
    await this.db.batch([
      this.db
        .update(schema.orderItems)
        .set({ productId: null })
        .where(eq(schema.orderItems.productId, id)),
      this.db.delete(schema.productPriceTiers).where(eq(schema.productPriceTiers.productId, id)),
      this.db.delete(schema.productFinishes).where(eq(schema.productFinishes.productId, id)),
      this.db.delete(schema.products).where(eq(schema.products.id, id)),
    ] as [never, never, never, never]);
  }
  /** Usado pelo seed do catálogo simulado. */
  async inserirVarios(dados: (typeof schema.products.$inferInsert)[]) {
    if (dados.length) await this.db.insert(schema.products).values(dados);
  }
}
