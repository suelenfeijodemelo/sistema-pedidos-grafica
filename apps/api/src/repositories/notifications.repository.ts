import { and, desc, eq, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type NotificacaoRegistro = typeof schema.notifications.$inferSelect;
export type NovaNotificacao = typeof schema.notifications.$inferInsert;

export interface NotificationsRepository {
  /** Insere em lote ignorando duplicadas (mesmo user_id + dedupe_key). */
  criarVarias(notificacoes: NovaNotificacao[]): Promise<void>;
  listarDoUsuario(
    userId: number,
    limit: number,
    offset: number,
    somenteNaoLidas: boolean,
  ): Promise<{ notificacoes: NotificacaoRegistro[]; total: number; naoLidas: number }>;
  contarNaoLidas(userId: number): Promise<number>;
  marcarLida(userId: number, id: number, quando: string): Promise<boolean>;
  marcarTodasLidas(userId: number, quando: string): Promise<number>;
  /** Limpa as já lidas DESTE usuário (não lidas e alheias ficam). Retorna quantas saíram. */
  apagarLidasDoUsuario(userId: number): Promise<number>;
  /**
   * Remove uma notificação já lida DESTE usuário.
   * 'removida' | 'nao_lida' (existe, mas ainda não foi lida) | 'nao_encontrada'.
   */
  removerLida(userId: number, id: number): Promise<'removida' | 'nao_lida' | 'nao_encontrada'>;
  /** Limpeza: apaga lidas antigas para a tabela não crescer sem limite. */
  apagarLidasAntigas(antesDe: string): Promise<void>;
}

export class DrizzleNotificationsRepository implements NotificationsRepository {
  constructor(private db: Db) {}

  async criarVarias(notificacoes: NovaNotificacao[]): Promise<void> {
    if (!notificacoes.length) return;
    // onConflictDoNothing: o índice único (user_id, dedupe_key) garante
    // que polling/retry nunca duplica a mesma notificação.
    await this.db.insert(schema.notifications).values(notificacoes).onConflictDoNothing();
  }

  async listarDoUsuario(userId: number, limit: number, offset: number, somenteNaoLidas: boolean) {
    const condicoes = [eq(schema.notifications.userId, userId)];
    if (somenteNaoLidas) condicoes.push(eq(schema.notifications.isRead, 0));
    const where = and(...condicoes);
    const [totalLinha, naoLidas, notificacoes] = await Promise.all([
      this.db
        .select({ total: sql<number>`count(*)` })
        .from(schema.notifications)
        .where(where),
      this.contarNaoLidas(userId),
      this.db
        .select()
        .from(schema.notifications)
        .where(where)
        .orderBy(desc(schema.notifications.id))
        .limit(limit)
        .offset(offset),
    ]);
    return { notificacoes, total: totalLinha[0]?.total ?? 0, naoLidas };
  }

  async contarNaoLidas(userId: number): Promise<number> {
    const [linha] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(schema.notifications)
      .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.isRead, 0)));
    return linha?.total ?? 0;
  }

  async marcarLida(userId: number, id: number, quando: string): Promise<boolean> {
    // O filtro por user_id é a trava de permissão: ninguém marca a do outro.
    const alteradas = await this.db
      .update(schema.notifications)
      .set({ isRead: 1, readAt: quando })
      .where(and(eq(schema.notifications.id, id), eq(schema.notifications.userId, userId)))
      .returning({ id: schema.notifications.id });
    return alteradas.length > 0;
  }

  async marcarTodasLidas(userId: number, quando: string): Promise<number> {
    const alteradas = await this.db
      .update(schema.notifications)
      .set({ isRead: 1, readAt: quando })
      .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.isRead, 0)))
      .returning({ id: schema.notifications.id });
    return alteradas.length;
  }

  async apagarLidasDoUsuario(userId: number): Promise<number> {
    // Filtro por user_id + is_read: cada um limpa só as suas já lidas;
    // não lidas continuam no sininho e ninguém apaga a do outro.
    const apagadas = await this.db
      .delete(schema.notifications)
      .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.isRead, 1)))
      .returning({ id: schema.notifications.id });
    return apagadas.length;
  }

  async removerLida(
    userId: number,
    id: number,
  ): Promise<'removida' | 'nao_lida' | 'nao_encontrada'> {
    const apagadas = await this.db
      .delete(schema.notifications)
      .where(
        and(
          eq(schema.notifications.id, id),
          eq(schema.notifications.userId, userId),
          eq(schema.notifications.isRead, 1),
        ),
      )
      .returning({ id: schema.notifications.id });
    if (apagadas.length > 0) return 'removida';
    // Não apagou: ou é de outro usuário/não existe (404, sem vazar),
    // ou é deste usuário mas ainda não foi lida (regra clara na tela).
    const [existente] = await this.db
      .select({ id: schema.notifications.id })
      .from(schema.notifications)
      .where(and(eq(schema.notifications.id, id), eq(schema.notifications.userId, userId)));
    return existente ? 'nao_lida' : 'nao_encontrada';
  }

  async apagarLidasAntigas(antesDe: string): Promise<void> {
    await this.db
      .delete(schema.notifications)
      .where(
        and(
          eq(schema.notifications.isRead, 1),
          sql`${schema.notifications.createdAt} < ${antesDe}`,
        ),
      );
  }
}
