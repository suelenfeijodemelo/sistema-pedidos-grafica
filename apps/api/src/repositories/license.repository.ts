import { desc, eq, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/client';
import type { UsoPlano } from '@cardgraf/regras/licenca';

export type LicencaRegistro = typeof schema.installationLicense.$inferSelect;
export type LicencaDados = typeof schema.installationLicense.$inferInsert;
export type HistoricoLicencaRegistro = typeof schema.licenseHistory.$inferSelect;

export interface LicenseRepository {
  buscar(): Promise<LicencaRegistro | undefined>;
  criar(dados: LicencaDados): Promise<LicencaRegistro>;
  atualizar(dados: Partial<LicencaDados>): Promise<LicencaRegistro | undefined>;
  registrarHistorico(dados: typeof schema.licenseHistory.$inferInsert): Promise<void>;
  historico(limite?: number): Promise<HistoricoLicencaRegistro[]>;
  uso(periodo: string): Promise<UsoPlano>;
  gravarUso(periodo: string, uso: UsoPlano, atualizadoEm: string): Promise<void>;
}

const numero = (valor: unknown) => Number(valor ?? 0) || 0;

export class DrizzleLicenseRepository implements LicenseRepository {
  constructor(private db: Db) {}

  async buscar() {
    const [linha] = await this.db
      .select()
      .from(schema.installationLicense)
      .where(eq(schema.installationLicense.id, 1))
      .limit(1);
    return linha;
  }
  async criar(dados: LicencaDados) {
    const [linha] = await this.db
      .insert(schema.installationLicense)
      .values({ ...dados, id: 1 })
      .onConflictDoNothing({ target: schema.installationLicense.id })
      .returning();
    return linha ?? (await this.buscar())!;
  }
  async atualizar(dados: Partial<LicencaDados>) {
    const [linha] = await this.db
      .update(schema.installationLicense)
      .set(dados)
      .where(eq(schema.installationLicense.id, 1))
      .returning();
    return linha;
  }
  async registrarHistorico(dados: typeof schema.licenseHistory.$inferInsert) {
    await this.db.insert(schema.licenseHistory).values(dados);
  }
  async historico(limite = 20) {
    return this.db
      .select()
      .from(schema.licenseHistory)
      .orderBy(desc(schema.licenseHistory.createdAt), desc(schema.licenseHistory.id))
      .limit(limite);
  }
  /** Uso aproximado em consultas agregadas, sem listar registros. */
  async uso(periodo: string): Promise<UsoPlano> {
    const [equipe, pedidosMes, pedidosTotal, arquivos, recibos, webhooks, chaves, produtos] =
      await Promise.all([
        this.db
          .select({ total: sql<number>`count(*)` })
          .from(schema.users)
          .where(sql`${schema.users.role} IN ('admin','atendente','designer')`),
        this.db
          .select({ total: sql<number>`count(*)` })
          .from(schema.orders)
          .where(sql`substr(${schema.orders.createdAt},1,7) = ${periodo}`),
        this.db.select({ total: sql<number>`count(*)` }).from(schema.orders),
        this.db
          .select({ total: sql<number>`coalesce(sum(${schema.orderFiles.sizeBytes}),0)` })
          .from(schema.orderFiles),
        this.db
          .select({ total: sql<number>`coalesce(sum(${schema.orderReceipts.pdfSizeBytes}),0)` })
          .from(schema.orderReceipts),
        this.db
          .select({ total: sql<number>`count(*)` })
          .from(schema.webhookEndpoints)
          .where(eq(schema.webhookEndpoints.active, 1)),
        this.db
          .select({ total: sql<number>`count(*)` })
          .from(schema.apiKeys)
          .where(sql`${schema.apiKeys.revokedAt} IS NULL`),
        this.db.select({ total: sql<number>`count(*)` }).from(schema.products),
      ]);
    return {
      teamUsers: numero(equipe[0]?.total),
      ordersThisMonth: numero(pedidosMes[0]?.total),
      ordersTotal: numero(pedidosTotal[0]?.total),
      storageBytesApprox: numero(arquivos[0]?.total) + numero(recibos[0]?.total),
      integrations: numero(webhooks[0]?.total) + numero(chaves[0]?.total),
      products: numero(produtos[0]?.total),
    };
  }
  async gravarUso(periodo: string, uso: UsoPlano, atualizadoEm: string) {
    const dados = {
      periodKey: periodo,
      teamUsers: uso.teamUsers,
      ordersThisMonth: uso.ordersThisMonth,
      ordersTotal: uso.ordersTotal,
      storageBytesApprox: uso.storageBytesApprox,
      integrations: uso.integrations,
      products: uso.products,
      updatedAt: atualizadoEm,
    };
    await this.db
      .insert(schema.usageCounters)
      .values(dados)
      .onConflictDoUpdate({ target: schema.usageCounters.periodKey, set: dados });
  }
}
