/**
 * Adaptadores locais com a mesma interface do D1 (Cloudflare).
 *
 * Produção continua D1/SQLite via Wrangler. Localmente, sem depender da
 * Cloudflare, o mesmo código (routes/services/repositories/Drizzle) roda
 * sobre:
 *  - SQLite local (node:sqlite, arquivo em disco/volume), ou
 *  - PostgreSQL (driver `pg`), traduzindo os placeholders `?` do SQLite
 *    para `$1, $2, ...` do Postgres.
 * O isolamento fica aqui: nenhum service/repository sabe qual banco é.
 */
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';

type Valor = string | number | null;

interface Resultado {
  results: Record<string, unknown>[];
  success: true;
  meta: Record<string, unknown>;
}
const resultado = (results: Record<string, unknown>[]): Resultado => ({
  results,
  success: true,
  meta: {},
});

/** Traduz SQL estilo SQLite/Drizzle para PostgreSQL (testável). */
export function traduzirSqlParaPostgres(sql: string): string {
  let indice = 0;
  return (
    sql
      .replace(/\?/g, () => `$${++indice}`)
      .replace(/datetime\('now'\)/gi, "(now() at time zone 'utc')::text")
      // Código do pedido CG-#### nasce no batch atômico (Passo 9):
      // printf('%04d', id) do SQLite = lpad(id::text, 4, '0') no Postgres.
      .replace(/printf\('%04d',\s*id\)/gi, "lpad(id::text, 4, '0')")
      .replace(/\bAUTOINCREMENT\b/gi, '')
  );
}

function normalizarLinhaPg(linha: Record<string, unknown>): Record<string, unknown> {
  // count(*) volta como string (bigint) no Postgres; o restante já é
  // number/text como no SQLite.
  const saida: Record<string, unknown> = {};
  for (const [chave, valor] of Object.entries(linha)) {
    saida[chave] =
      typeof valor === 'string' && /^-?\d+$/.test(valor) && (chave === 'count' || chave === 'total')
        ? Number(valor)
        : valor;
  }
  return saida;
}

/** D1 sobre SQLite local (arquivo). Migrations: apps/api/migrations/. */
export class SqliteD1Adapter {
  private db: DatabaseSync;
  constructor(caminho: string) {
    this.db = new DatabaseSync(caminho);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  }
  executarScript(sql: string) {
    this.db.exec(sql);
  }
  prepare(sql: string) {
    const db = this.db;
    const executarSync = (params: Valor[]): Resultado => {
      const stmt = db.prepare(sql);
      const linhas =
        /^\s*(select|with|pragma)/i.test(sql) || /returning/i.test(sql)
          ? (stmt.all(...(params as never[])) as Record<string, unknown>[])
          : (stmt.run(...(params as never[])), []);
      return resultado(linhas);
    };
    const montar = (params: Valor[]) => ({
      // Uso interno do batch transacional (Passo 9): executar sem
      // await no meio, para nenhuma outra requisição entrar na
      // transação aberta nesta conexão única.
      __executarSync: () => executarSync(params),
      async all() {
        return executarSync(params);
      },
      async run() {
        const stmt = db.prepare(sql);
        if (/returning/i.test(sql) || /^\s*(select|with)/i.test(sql)) {
          return resultado(stmt.all(...(params as never[])) as Record<string, unknown>[]);
        }
        stmt.run(...(params as never[]));
        return resultado([]);
      },
      async first() {
        const linhas = db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[];
        return linhas[0] ?? null;
      },
      async raw() {
        const linhas = db.prepare(sql).all(...(params as never[])) as Record<string, unknown>[];
        return linhas.map((l) => Object.values(l));
      },
    });
    return { bind: (...params: Valor[]) => montar(params), ...montar([]) };
  }
  /**
   * Batch = transação (Passo 9), igual ao D1 na Cloudflare: ou todas
   * as gravações entram, ou nenhuma. Falha no meio faz ROLLBACK e o
   * erro sobe — nunca sobra pedido sem itens/pagamento pela metade.
   */
  async batch(statements: { all: () => Promise<Resultado>; __executarSync?: () => Resultado }[]) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const saida: Resultado[] = [];
      for (const s of statements) {
        saida.push(s.__executarSync ? s.__executarSync() : await s.all());
      }
      this.db.exec('COMMIT');
      return saida;
    } catch (erro) {
      this.db.exec('ROLLBACK');
      throw erro;
    }
  }
}

/** D1 sobre PostgreSQL. Migrations: apps/api/migrations-postgres/. */
export class PostgresD1Adapter {
  private pool: Pool;
  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl });
  }
  async executarScript(sql: string) {
    await this.pool.query(sql);
  }
  prepare(sqlOriginal: string) {
    const pool = this.pool;
    const sql = traduzirSqlParaPostgres(sqlOriginal);
    const montar = (params: Valor[]) => ({
      // Uso interno do batch transacional (Passo 9): SQL + parâmetros
      // para executar tudo na MESMA conexão, dentro da transação.
      __sql: sql,
      __params: params,
      async all() {
        const r = await pool.query(sql, params);
        return resultado(r.rows.map(normalizarLinhaPg));
      },
      async run() {
        const r = await pool.query(sql, params);
        return resultado(r.rows.map(normalizarLinhaPg));
      },
      async first() {
        const r = await pool.query(sql, params);
        return r.rows[0] ? normalizarLinhaPg(r.rows[0]) : null;
      },
      async raw() {
        const r = await pool.query({ text: sql, rowMode: 'array' }, params);
        return r.rows as unknown[][];
      },
    });
    return { bind: (...params: Valor[]) => montar(params), ...montar([]) };
  }
  /**
   * Batch = transação (Passo 9), igual ao D1 na Cloudflare: uma
   * conexão só, BEGIN no início, COMMIT no fim e ROLLBACK se qualquer
   * gravação falhar — tudo junto ou nada.
   */
  async batch(statements: { all: () => Promise<Resultado>; __sql?: string; __params?: Valor[] }[]) {
    const cliente = await this.pool.connect();
    try {
      await cliente.query('BEGIN');
      const saida: Resultado[] = [];
      for (const s of statements) {
        if (s.__sql) {
          const r = await cliente.query(s.__sql, s.__params ?? []);
          saida.push(resultado(r.rows.map(normalizarLinhaPg)));
        } else {
          saida.push(await s.all());
        }
      }
      await cliente.query('COMMIT');
      return saida;
    } catch (erro) {
      await cliente.query('ROLLBACK').catch(() => undefined);
      throw erro;
    } finally {
      cliente.release();
    }
  }
}
