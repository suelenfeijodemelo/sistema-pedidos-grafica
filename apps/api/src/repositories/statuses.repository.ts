import { asc, eq } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type StatusRegistro = typeof schema.customStatuses.$inferSelect;

export interface StatusesRepository {
  listar(): Promise<StatusRegistro[]>;
  buscarPorId(id: number): Promise<StatusRegistro | undefined>;
  criar(dados: typeof schema.customStatuses.$inferInsert): Promise<StatusRegistro>;
  atualizar(
    id: number,
    dados: Partial<typeof schema.customStatuses.$inferInsert>,
  ): Promise<StatusRegistro | undefined>;
  excluir(id: number): Promise<void>;
}

export class DrizzleStatusesRepository implements StatusesRepository {
  constructor(private db: Db) {}
  listar() {
    return this.db.select().from(schema.customStatuses).orderBy(asc(schema.customStatuses.id));
  }
  async buscarPorId(id: number) {
    const [s] = await this.db
      .select()
      .from(schema.customStatuses)
      .where(eq(schema.customStatuses.id, id))
      .limit(1);
    return s;
  }
  async criar(dados: typeof schema.customStatuses.$inferInsert) {
    const [s] = await this.db.insert(schema.customStatuses).values(dados).returning();
    return s;
  }
  async atualizar(id: number, dados: Partial<typeof schema.customStatuses.$inferInsert>) {
    const [s] = await this.db
      .update(schema.customStatuses)
      .set(dados)
      .where(eq(schema.customStatuses.id, id))
      .returning();
    return s;
  }
  async excluir(id: number) {
    await this.db.delete(schema.customStatuses).where(eq(schema.customStatuses.id, id));
  }
}
