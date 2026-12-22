import { asc, eq, inArray } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type AcabamentoRegistro = typeof schema.finishes.$inferSelect;
export type VinculoAcabamentoRegistro = typeof schema.productFinishes.$inferSelect;
/** Vínculo já com o acabamento, numa consulta só (catálogo sem N+1). */
export interface VinculoComAcabamentoRegistro {
  vinculo: VinculoAcabamentoRegistro;
  acabamento: AcabamentoRegistro;
}

export interface FinishesRepository {
  /** Todos, ativos e inativos (a lista do painel é só da administradora). */
  listarTodos(): Promise<AcabamentoRegistro[]>;
  buscarPorId(id: number): Promise<AcabamentoRegistro | undefined>;
  buscarPorIds(ids: number[]): Promise<AcabamentoRegistro[]>;
  criar(dados: typeof schema.finishes.$inferInsert): Promise<AcabamentoRegistro>;
  atualizar(
    id: number,
    dados: Partial<typeof schema.finishes.$inferInsert>,
  ): Promise<AcabamentoRegistro | undefined>;
  /** Vínculos de vários produtos numa consulta só (catálogo sem N+1). */
  vinculosDosProdutos(productIds: number[]): Promise<VinculoComAcabamentoRegistro[]>;
  /** Substitui os vínculos do produto; lista vazia apaga só os vínculos. */
  substituirVinculosProduto(
    productId: number,
    vinculos: Omit<typeof schema.productFinishes.$inferInsert, 'productId'>[],
  ): Promise<VinculoAcabamentoRegistro[]>;
}

export class DrizzleFinishesRepository implements FinishesRepository {
  constructor(private db: Db) {}

  listarTodos() {
    return this.db
      .select()
      .from(schema.finishes)
      .orderBy(asc(schema.finishes.sortOrder), asc(schema.finishes.name), asc(schema.finishes.id));
  }
  async buscarPorId(id: number) {
    const [f] = await this.db
      .select()
      .from(schema.finishes)
      .where(eq(schema.finishes.id, id))
      .limit(1);
    return f;
  }
  buscarPorIds(ids: number[]) {
    return ids.length
      ? this.db.select().from(schema.finishes).where(inArray(schema.finishes.id, ids))
      : Promise.resolve([]);
  }
  async criar(dados: typeof schema.finishes.$inferInsert) {
    const [f] = await this.db.insert(schema.finishes).values(dados).returning();
    return f;
  }
  async atualizar(id: number, dados: Partial<typeof schema.finishes.$inferInsert>) {
    const [f] = await this.db
      .update(schema.finishes)
      .set(dados)
      .where(eq(schema.finishes.id, id))
      .returning();
    return f;
  }
  async vinculosDosProdutos(productIds: number[]) {
    if (!productIds.length) return [];
    // Duas consultas em lote (vínculos + acabamentos), sem N+1 e sem
    // JOIN: as duas tabelas têm colunas de mesmo nome (id, active,
    // sort_order...) e o resultado do JOIN embaralha o mapeamento nos
    // adaptadores locais. Juntar em memória é exato em D1/SQLite/PG.
    const vinculos = await this.db
      .select()
      .from(schema.productFinishes)
      .where(inArray(schema.productFinishes.productId, productIds))
      .orderBy(
        asc(schema.productFinishes.productId),
        asc(schema.productFinishes.sortOrder),
        asc(schema.productFinishes.id),
      );
    if (!vinculos.length) return [];
    const acabamentos = await this.buscarPorIds([...new Set(vinculos.map((v) => v.finishId))]);
    const porId = new Map(acabamentos.map((acabamento) => [acabamento.id, acabamento]));
    return vinculos
      .flatMap((vinculo) => {
        const acabamento = porId.get(vinculo.finishId);
        return acabamento ? [{ vinculo, acabamento }] : [];
      })
      .sort(
        (a, b) =>
          a.vinculo.productId - b.vinculo.productId ||
          a.vinculo.sortOrder - b.vinculo.sortOrder ||
          a.acabamento.sortOrder - b.acabamento.sortOrder ||
          a.acabamento.name.localeCompare(b.acabamento.name) ||
          a.vinculo.id - b.vinculo.id,
      );
  }
  async substituirVinculosProduto(
    productId: number,
    vinculos: Omit<typeof schema.productFinishes.$inferInsert, 'productId'>[],
  ) {
    const apagar = this.db
      .delete(schema.productFinishes)
      .where(eq(schema.productFinishes.productId, productId));
    if (!vinculos.length) {
      await apagar;
      return [];
    }
    const inserir = this.db
      .insert(schema.productFinishes)
      .values(vinculos.map((vinculo) => ({ ...vinculo, productId })))
      .returning();
    // Batch transacional no D1/local: nunca fica metade dos vínculos.
    // Os retratos em pedidos antigos não apontam por FK para cá, então
    // substituir o vínculo não apaga nem altera o histórico.
    const resultados = (await this.db.batch([apagar, inserir] as [never, never])) as unknown as [
      unknown,
      VinculoAcabamentoRegistro[],
    ];
    return resultados[1];
  }
}
