import { asc, eq, inArray } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type ProdutoRegistro = typeof schema.products.$inferSelect;

export interface ProductsRepository {
  listarAtivos(): Promise<ProdutoRegistro[]>;
  buscarPorId(id: number): Promise<ProdutoRegistro | undefined>;
  buscarPorIds(ids: number[]): Promise<ProdutoRegistro[]>;
  existeAlgum(): Promise<boolean>;
  criar(dados: typeof schema.products.$inferInsert): Promise<ProdutoRegistro>;
  atualizar(
    id: number,
    dados: Partial<typeof schema.products.$inferInsert>,
  ): Promise<ProdutoRegistro | undefined>;
  excluir(id: number): Promise<void>;
}

export class DrizzleProductsRepository implements ProductsRepository {
  constructor(private db: Db) {}
  listarAtivos() {
    return this.db
      .select()
      .from(schema.products)
      .where(eq(schema.products.active, 1))
      .orderBy(asc(schema.products.id));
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
  async excluir(id: number) {
    await this.db.delete(schema.products).where(eq(schema.products.id, id));
  }
  /** Usado pelo seed do catálogo simulado. */
  async inserirVarios(dados: (typeof schema.products.$inferInsert)[]) {
    if (dados.length) await this.db.insert(schema.products).values(dados);
  }
}
