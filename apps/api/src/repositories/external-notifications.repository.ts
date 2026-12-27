import { and, asc, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

/**
 * Fila de notificações externas (e-mail/WhatsApp ao cliente), V11.
 *
 * Anti-duplicação: `dedupe_key` é único — reservar o mesmo evento duas
 * vezes devolve null na segunda e nada é reenviado. Retry: linhas
 * 'pendente' vencidas (ou 'enviando' travadas há mais de 10 min, ex.:
 * Worker caiu no meio) são reivindicadas com UPDATE condicional, então
 * dois processamentos simultâneos nunca pegam a mesma linha.
 */
export type NotificacaoExternaRegistro = typeof schema.externalNotifications.$inferSelect;
export type NovaNotificacaoExterna = typeof schema.externalNotifications.$inferInsert;

export interface ExternalNotificationsRepository {
  /** Insere se o dedupe_key ainda não existe; null = já existia. */
  reservar(dados: NovaNotificacaoExterna): Promise<NotificacaoExternaRegistro | null>;
  atualizar(id: number, dados: Partial<NovaNotificacaoExterna>): Promise<void>;
  buscarPorDedupe(dedupeKey: string): Promise<NotificacaoExternaRegistro | undefined>;
  /** Reivindica até `limite` pendentes vencidas (marca 'enviando'). */
  reivindicarPendentes(agoraISO: string, limite: number): Promise<NotificacaoExternaRegistro[]>;
  /** Quantos e-mails já saíram desde o instante dado (teto diário Brevo). */
  contarEnviadosDesde(canal: string, desdeISO: string): Promise<number>;
  /** Últimas linhas de recuperação dos pedidos (registro p/ equipe). */
  ultimasRecuperacao?(orderIds: number[]): Promise<NotificacaoExternaRegistro[]>;
  /** Linhas de e-mail de recibo dos pedidos, recentes primeiro (3B). */
  ultimosRecibo?(orderIds: number[]): Promise<NotificacaoExternaRegistro[]>;
}

export class DrizzleExternalNotificationsRepository implements ExternalNotificationsRepository {
  constructor(private db: Db) {}

  async reservar(dados: NovaNotificacaoExterna) {
    const inseridas = await this.db
      .insert(schema.externalNotifications)
      .values(dados)
      .onConflictDoNothing()
      .returning();
    return inseridas[0] ?? null;
  }

  async atualizar(id: number, dados: Partial<NovaNotificacaoExterna>): Promise<void> {
    await this.db
      .update(schema.externalNotifications)
      .set(dados)
      .where(eq(schema.externalNotifications.id, id));
  }

  async buscarPorDedupe(dedupeKey: string) {
    const [linha] = await this.db
      .select()
      .from(schema.externalNotifications)
      .where(eq(schema.externalNotifications.dedupeKey, dedupeKey))
      .limit(1);
    return linha;
  }

  async reivindicarPendentes(agoraISO: string, limite: number) {
    const travadaAntesDe = new Date(new Date(agoraISO).getTime() - 10 * 60_000).toISOString();
    const candidatas = await this.db
      .select()
      .from(schema.externalNotifications)
      .where(
        or(
          and(
            eq(schema.externalNotifications.status, 'pendente'),
            or(
              sql`${schema.externalNotifications.nextAttemptAt} IS NULL`,
              lte(schema.externalNotifications.nextAttemptAt, agoraISO),
            ),
          ),
          and(
            eq(schema.externalNotifications.status, 'enviando'),
            lte(schema.externalNotifications.updatedAt, travadaAntesDe),
          ),
        ),
      )
      .orderBy(asc(schema.externalNotifications.id))
      .limit(limite);
    const reivindicadas: NotificacaoExternaRegistro[] = [];
    for (const candidata of candidatas) {
      // UPDATE condicional pelo status lido: se outro processamento
      // pegou primeiro, esta linha não volta e não é reenviada.
      const alteradas = await this.db
        .update(schema.externalNotifications)
        .set({ status: 'enviando', updatedAt: agoraISO })
        .where(
          and(
            eq(schema.externalNotifications.id, candidata.id),
            eq(schema.externalNotifications.status, candidata.status),
            eq(schema.externalNotifications.updatedAt, candidata.updatedAt),
          ),
        )
        .returning();
      if (alteradas[0]) reivindicadas.push(alteradas[0]);
    }
    return reivindicadas;
  }

  ultimasRecuperacao(orderIds: number[]) {
    return orderIds.length
      ? this.db
          .select()
          .from(schema.externalNotifications)
          .where(
            and(
              inArray(schema.externalNotifications.orderId, orderIds),
              eq(schema.externalNotifications.eventType, 'recuperacao_pagamento'),
            ),
          )
          .orderBy(desc(schema.externalNotifications.id))
      : Promise.resolve([]);
  }

  ultimosRecibo(orderIds: number[]) {
    return orderIds.length
      ? this.db
          .select()
          .from(schema.externalNotifications)
          .where(
            and(
              inArray(schema.externalNotifications.orderId, orderIds),
              eq(schema.externalNotifications.eventType, 'recibo_entrega'),
              eq(schema.externalNotifications.channel, 'email'),
            ),
          )
          .orderBy(desc(schema.externalNotifications.id))
      : Promise.resolve([]);
  }

  async contarEnviadosDesde(canal: string, desdeISO: string): Promise<number> {
    const [linha] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(schema.externalNotifications)
      .where(
        and(
          eq(schema.externalNotifications.channel, canal),
          eq(schema.externalNotifications.status, 'enviado'),
          gte(schema.externalNotifications.sentAt, desdeISO),
        ),
      );
    return linha?.total ?? 0;
  }
}
