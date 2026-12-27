import { and, asc, desc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

/**
 * Integrações (V27, 4C): endpoints/entregas de webhook e chaves de
 * API. Entrega usa o mesmo desenho da fila externa: dedupe único,
 * reivindicação condicional (dois processamentos nunca pegam a
 * mesma linha) e linha 'enviando' travada volta após 10 min.
 */
export type WebhookEndpointRegistro = typeof schema.webhookEndpoints.$inferSelect;
export type NovoWebhookEndpoint = typeof schema.webhookEndpoints.$inferInsert;
export type WebhookEntregaRegistro = typeof schema.webhookDeliveries.$inferSelect;
export type NovaWebhookEntrega = typeof schema.webhookDeliveries.$inferInsert;
export type ChaveApiRegistro = typeof schema.apiKeys.$inferSelect;
export type NovaChaveApi = typeof schema.apiKeys.$inferInsert;

export interface IntegracoesRepository {
  listarEndpoints(): Promise<WebhookEndpointRegistro[]>;
  endpointsAtivos(): Promise<WebhookEndpointRegistro[]>;
  buscarEndpoint(id: number): Promise<WebhookEndpointRegistro | undefined>;
  criarEndpoint(dados: NovoWebhookEndpoint): Promise<WebhookEndpointRegistro>;
  atualizarEndpoint(id: number, dados: Partial<NovoWebhookEndpoint>): Promise<void>;
  excluirEndpoint(id: number): Promise<void>;
  reservarEntrega(dados: NovaWebhookEntrega): Promise<WebhookEntregaRegistro | null>;
  buscarEntrega(id: number): Promise<WebhookEntregaRegistro | undefined>;
  listarEntregas(limite: number): Promise<WebhookEntregaRegistro[]>;
  atualizarEntrega(id: number, dados: Partial<NovaWebhookEntrega>): Promise<void>;
  reivindicarEntregas(agoraISO: string, limite: number): Promise<WebhookEntregaRegistro[]>;
  listarChaves(): Promise<ChaveApiRegistro[]>;
  buscarChavePorPrefixo(prefixo: string): Promise<ChaveApiRegistro | undefined>;
  criarChave(dados: NovaChaveApi): Promise<ChaveApiRegistro>;
  atualizarChave(id: number, dados: Partial<NovaChaveApi>): Promise<void>;
  /** Consome 1 do limite da chave na janela; false = estourou. */
  consumirLimiteChave(id: number, agoraISO: string, limite: number): Promise<boolean>;
  // Leituras da API somente leitura (DTO mínimo montado no service).
  produtosLeitura(): Promise<Record<string, unknown>[]>;
  pedidosLeitura(limite: number): Promise<Record<string, unknown>[]>;
  clientesLeitura(limite: number): Promise<Record<string, unknown>[]>;
}

export class DrizzleIntegracoesRepository implements IntegracoesRepository {
  constructor(private db: Db) {}

  listarEndpoints() {
    return this.db.select().from(schema.webhookEndpoints).orderBy(asc(schema.webhookEndpoints.id));
  }
  endpointsAtivos() {
    return this.db
      .select()
      .from(schema.webhookEndpoints)
      .where(eq(schema.webhookEndpoints.active, 1))
      .orderBy(asc(schema.webhookEndpoints.id));
  }
  async buscarEndpoint(id: number) {
    const [linha] = await this.db
      .select()
      .from(schema.webhookEndpoints)
      .where(eq(schema.webhookEndpoints.id, id))
      .limit(1);
    return linha;
  }
  async criarEndpoint(dados: NovoWebhookEndpoint) {
    const [linha] = await this.db.insert(schema.webhookEndpoints).values(dados).returning();
    return linha;
  }
  async atualizarEndpoint(id: number, dados: Partial<NovoWebhookEndpoint>) {
    await this.db
      .update(schema.webhookEndpoints)
      .set(dados)
      .where(eq(schema.webhookEndpoints.id, id));
  }
  async excluirEndpoint(id: number) {
    await this.db.delete(schema.webhookEndpoints).where(eq(schema.webhookEndpoints.id, id));
  }
  async reservarEntrega(dados: NovaWebhookEntrega) {
    const inseridas = await this.db
      .insert(schema.webhookDeliveries)
      .values(dados)
      .onConflictDoNothing()
      .returning();
    return inseridas[0] ?? null;
  }
  async buscarEntrega(id: number) {
    const [linha] = await this.db
      .select()
      .from(schema.webhookDeliveries)
      .where(eq(schema.webhookDeliveries.id, id))
      .limit(1);
    return linha;
  }
  listarEntregas(limite: number) {
    return this.db
      .select()
      .from(schema.webhookDeliveries)
      .orderBy(desc(schema.webhookDeliveries.id))
      .limit(limite);
  }
  async atualizarEntrega(id: number, dados: Partial<NovaWebhookEntrega>) {
    await this.db
      .update(schema.webhookDeliveries)
      .set(dados)
      .where(eq(schema.webhookDeliveries.id, id));
  }
  async reivindicarEntregas(agoraISO: string, limite: number) {
    const travadaAntesDe = new Date(new Date(agoraISO).getTime() - 10 * 60_000).toISOString();
    const candidatas = await this.db
      .select()
      .from(schema.webhookDeliveries)
      .where(
        or(
          and(
            eq(schema.webhookDeliveries.status, 'pendente'),
            or(
              sql`${schema.webhookDeliveries.nextAttemptAt} IS NULL`,
              lte(schema.webhookDeliveries.nextAttemptAt, agoraISO),
            ),
          ),
          and(
            eq(schema.webhookDeliveries.status, 'enviando'),
            lte(schema.webhookDeliveries.updatedAt, travadaAntesDe),
          ),
        ),
      )
      .orderBy(asc(schema.webhookDeliveries.id))
      .limit(limite);
    const reivindicadas: WebhookEntregaRegistro[] = [];
    for (const candidata of candidatas) {
      const alteradas = await this.db
        .update(schema.webhookDeliveries)
        .set({ status: 'enviando', updatedAt: agoraISO })
        .where(
          and(
            eq(schema.webhookDeliveries.id, candidata.id),
            eq(schema.webhookDeliveries.status, candidata.status),
            eq(schema.webhookDeliveries.updatedAt, candidata.updatedAt),
          ),
        )
        .returning();
      if (alteradas[0]) reivindicadas.push(alteradas[0]);
    }
    return reivindicadas;
  }
  listarChaves() {
    return this.db.select().from(schema.apiKeys).orderBy(asc(schema.apiKeys.id));
  }
  async buscarChavePorPrefixo(prefixo: string) {
    const [linha] = await this.db
      .select()
      .from(schema.apiKeys)
      .where(eq(schema.apiKeys.prefix, prefixo))
      .limit(1);
    return linha;
  }
  async criarChave(dados: NovaChaveApi) {
    const [linha] = await this.db.insert(schema.apiKeys).values(dados).returning();
    return linha;
  }
  async atualizarChave(id: number, dados: Partial<NovaChaveApi>) {
    await this.db.update(schema.apiKeys).set(dados).where(eq(schema.apiKeys.id, id));
  }
  async consumirLimiteChave(id: number, agoraISO: string, limite: number) {
    // Janela fixa de 1 min gravada na própria chave: contador
    // persistente (vale entre isolates), sem tabela nova.
    const inicioJanela = new Date(Math.floor(Date.parse(agoraISO) / 60_000) * 60_000).toISOString();
    const [chave] = await this.db
      .select()
      .from(schema.apiKeys)
      .where(eq(schema.apiKeys.id, id))
      .limit(1);
    if (!chave || chave.revokedAt) return false;
    if (chave.rateWindowStartedAt !== inicioJanela) {
      const alteradas = await this.db
        .update(schema.apiKeys)
        .set({ rateWindowStartedAt: inicioJanela, rateWindowCount: 1, lastUsedAt: agoraISO, updatedAt: agoraISO })
        .where(
          and(
            eq(schema.apiKeys.id, id),
            or(
              sql`${schema.apiKeys.rateWindowStartedAt} IS NULL`,
              sql`${schema.apiKeys.rateWindowStartedAt} <> ${inicioJanela}`,
            ),
            isNull(schema.apiKeys.revokedAt),
          ),
        )
        .returning();
      if (alteradas[0]) return true;
      // Outro processo abriu a janela: cai para o incremento abaixo.
    }
    const alteradas = await this.db
      .update(schema.apiKeys)
      .set({
        rateWindowCount: sql`${schema.apiKeys.rateWindowCount} + 1`,
        lastUsedAt: agoraISO,
        updatedAt: agoraISO,
      })
      .where(
        and(
          eq(schema.apiKeys.id, id),
          eq(schema.apiKeys.rateWindowStartedAt, inicioJanela),
          sql`${schema.apiKeys.rateWindowCount} < ${limite}`,
          isNull(schema.apiKeys.revokedAt),
        ),
      )
      .returning();
    return Boolean(alteradas[0]);
  }

  async produtosLeitura() {
    const linhas = await this.db
      .select({
        id: schema.products.id,
        name: schema.products.name,
        category: schema.products.category,
        description: schema.products.description,
        priceCents: schema.products.basePriceCents,
        pricingMode: schema.products.pricingMode,
        pricePerM2Cents: schema.products.pricePerM2Cents,
        artFeeCents: schema.products.artFeeCents,
        productionDays: schema.products.productionDays,
        active: schema.products.active,
        createdAt: schema.products.createdAt,
      })
      .from(schema.products)
      .orderBy(asc(schema.products.id));
    return linhas as Record<string, unknown>[];
  }
  async pedidosLeitura(limite: number) {
    const linhas = await this.db
      .select({
        id: schema.orders.id,
        code: schema.orders.code,
        clientName: schema.orders.clientName,
        productionStatus: schema.orders.productionStatus,
        paymentStatus: schema.orders.paymentStatus,
        customStatusId: schema.orders.customStatusId,
        totalCents: schema.orders.totalCents,
        deliveryType: schema.orders.deliveryType,
        dueDate: schema.orders.dueDate,
        createdAt: schema.orders.createdAt,
        updatedAt: schema.orders.updatedAt,
      })
      .from(schema.orders)
      .orderBy(desc(schema.orders.id))
      .limit(limite);
    return linhas as Record<string, unknown>[];
  }
  async clientesLeitura(limite: number) {
    // Só ficha de cliente: nome/contato, sem documento/endereço/nascimento.
    const linhas = await this.db
      .select({
        id: schema.customers.id,
        name: schema.customers.name,
        whatsapp: schema.customers.whatsapp,
        archivedAt: schema.customers.archivedAt,
        createdAt: schema.customers.createdAt,
      })
      .from(schema.customers)
      .orderBy(desc(schema.customers.id))
      .limit(limite);
    return linhas as Record<string, unknown>[];
  }
}
