import { desc, eq } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type SupportGrantRegistro = typeof schema.supportGrants.$inferSelect;
export type ExitRequestRegistro = typeof schema.exitRequests.$inferSelect;

/** Suporte/saída (5E): código só como hash; saída só metadados. */
export class DrizzleOperationRepository {
  constructor(private db: Db) {}

  listarSuportes(teto = 50) {
    return this.db
      .select()
      .from(schema.supportGrants)
      .orderBy(desc(schema.supportGrants.createdAt), desc(schema.supportGrants.id))
      .limit(teto);
  }

  async criarSuporte(dados: typeof schema.supportGrants.$inferInsert) {
    const [linha] = await this.db.insert(schema.supportGrants).values(dados).returning();
    return linha;
  }

  async suportePorId(id: number) {
    const [linha] = await this.db
      .select()
      .from(schema.supportGrants)
      .where(eq(schema.supportGrants.id, id))
      .limit(1);
    return linha ?? null;
  }

  async suportePorHash(codeHash: string) {
    const [linha] = await this.db
      .select()
      .from(schema.supportGrants)
      .where(eq(schema.supportGrants.codeHash, codeHash))
      .limit(1);
    return linha ?? null;
  }

  async atualizarSuporte(id: number, dados: Partial<typeof schema.supportGrants.$inferInsert>) {
    const [linha] = await this.db
      .update(schema.supportGrants)
      .set(dados)
      .where(eq(schema.supportGrants.id, id))
      .returning();
    return linha ?? null;
  }

  async saidaAtual() {
    const [linha] = await this.db
      .select()
      .from(schema.exitRequests)
      .orderBy(desc(schema.exitRequests.createdAt), desc(schema.exitRequests.id))
      .limit(1);
    return linha ?? null;
  }

  async criarSaida(dados: typeof schema.exitRequests.$inferInsert) {
    const [linha] = await this.db.insert(schema.exitRequests).values(dados).returning();
    return linha;
  }

  async atualizarSaida(id: number, dados: Partial<typeof schema.exitRequests.$inferInsert>) {
    const [linha] = await this.db
      .update(schema.exitRequests)
      .set(dados)
      .where(eq(schema.exitRequests.id, id))
      .returning();
    return linha ?? null;
  }

  async auditar(dados: typeof schema.operationAuditLog.$inferInsert) {
    await this.db.insert(schema.operationAuditLog).values(dados);
  }

  auditoria(teto = 50) {
    return this.db
      .select()
      .from(schema.operationAuditLog)
      .orderBy(desc(schema.operationAuditLog.createdAt), desc(schema.operationAuditLog.id))
      .limit(teto);
  }
}
