import { and, asc, desc, eq, gte, lt } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type RegistroTransferencia = typeof schema.dataTransferLog.$inferSelect;

/**
 * Consultas da exportação/importação (4B): pedidos/clientes por
 * período e o registro de auditoria. Produtos/faixas/acabamentos vêm
 * dos repositórios próprios, em lote. Sem JOIN entre tabelas com
 * colunas de mesmo nome (adaptadores locais): junta em memória.
 */
export class DrizzleDadosRepository {
  constructor(private db: Db) {}

  pedidosNoPeriodo(inicioIso: string | null, fimExclusivoIso: string | null, teto: number) {
    const condicoes = [
      ...(inicioIso ? [gte(schema.orders.createdAt, inicioIso)] : []),
      ...(fimExclusivoIso ? [lt(schema.orders.createdAt, fimExclusivoIso)] : []),
    ];
    const base = this.db.select().from(schema.orders);
    return (condicoes.length ? base.where(and(...condicoes)) : base)
      .orderBy(asc(schema.orders.createdAt), asc(schema.orders.id))
      .limit(teto);
  }

  fichasNoPeriodo(inicioIso: string | null, fimExclusivoIso: string | null, teto: number) {
    const condicoes = [
      ...(inicioIso ? [gte(schema.customers.createdAt, inicioIso)] : []),
      ...(fimExclusivoIso ? [lt(schema.customers.createdAt, fimExclusivoIso)] : []),
    ];
    const base = this.db.select().from(schema.customers);
    return (condicoes.length ? base.where(and(...condicoes)) : base)
      .orderBy(asc(schema.customers.createdAt), asc(schema.customers.id))
      .limit(teto);
  }

  /** Contas de cliente (p/ e-mail da ficha e conta sem ficha). */
  contasClientes() {
    return this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.role, 'cliente'))
      .orderBy(asc(schema.users.id));
  }

  async lerConfig(chave: string): Promise<string | null> {
    const [linha] = await this.db
      .select()
      .from(schema.settings)
      .where(eq(schema.settings.key, chave))
      .limit(1);
    return linha?.value ?? null;
  }

  async gravarConfig(chave: string, valor: string) {
    await this.db
      .insert(schema.settings)
      .values({ key: chave, value: valor })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: valor } });
  }

  async registrar(dados: typeof schema.dataTransferLog.$inferInsert) {
    const [linha] = await this.db.insert(schema.dataTransferLog).values(dados).returning();
    return linha;
  }

  historico(teto = 50) {
    return this.db
      .select()
      .from(schema.dataTransferLog)
      .orderBy(desc(schema.dataTransferLog.createdAt), desc(schema.dataTransferLog.id))
      .limit(teto);
  }
}
