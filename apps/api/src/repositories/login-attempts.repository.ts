import { eq, inArray, lte } from 'drizzle-orm';
import { schema, type Db } from '../db/client';
import type { ContadorLogin } from '../domain/login-tentativas';

/**
 * Acesso ao contador persistente de falhas de login (migration V16,
 * Passo 10 Rodada D). Só falhas gravam: `registrarFalha` é chamado
 * apenas depois de senha errada/identificador inexistente; sucesso só
 * apaga a linha da conta quando ela existe (quem decide é o service,
 * que já leu o contador — sucesso sem contador não grava nada).
 * Regras e parâmetros em domain/login-tentativas.ts.
 */
export interface LoginAttemptsRepository {
  /** Contadores dos baldes pedidos, indexados pela chave (1 consulta). */
  buscarVarios(chaves: string[]): Promise<Map<string, ContadorLogin>>;
  /** Cria/atualiza a linha do balde com o estado após a falha. */
  registrarFalha(chave: string, contador: ContadorLogin): Promise<void>;
  /** Apaga a linha do balde (sucesso da conta / conta excluída). */
  apagar(chave: string): Promise<void>;
  /** Limpeza de expirados (Cron): devolve quantas linhas saíram. */
  limparExpirados(agoraIso: string): Promise<number>;
}

export class DrizzleLoginAttemptsRepository implements LoginAttemptsRepository {
  constructor(private db: Db) {}

  async buscarVarios(chaves: string[]) {
    const mapa = new Map<string, ContadorLogin>();
    if (chaves.length === 0) return mapa;
    const linhas = await this.db
      .select()
      .from(schema.loginAttemptCounters)
      .where(inArray(schema.loginAttemptCounters.bucketKey, chaves));
    for (const linha of linhas) {
      mapa.set(linha.bucketKey, {
        failureCount: linha.failureCount,
        windowStartedAt: linha.windowStartedAt,
        lastFailureAt: linha.lastFailureAt,
        nextAllowedAt: linha.nextAllowedAt,
        expiresAt: linha.expiresAt,
      });
    }
    return mapa;
  }

  async registrarFalha(chave: string, contador: ContadorLogin) {
    await this.db
      .insert(schema.loginAttemptCounters)
      .values({ bucketKey: chave, ...contador })
      .onConflictDoUpdate({
        target: schema.loginAttemptCounters.bucketKey,
        set: { ...contador },
      });
  }

  async apagar(chave: string) {
    await this.db
      .delete(schema.loginAttemptCounters)
      .where(eq(schema.loginAttemptCounters.bucketKey, chave));
  }

  async limparExpirados(agoraIso: string) {
    const apagadas = await this.db
      .delete(schema.loginAttemptCounters)
      .where(lte(schema.loginAttemptCounters.expiresAt, agoraIso))
      .returning({ bucketKey: schema.loginAttemptCounters.bucketKey });
    return apagadas.length;
  }
}
