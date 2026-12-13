import { describe, expect, it } from 'vitest';
import { SqliteD1Adapter, traduzirSqlParaPostgres } from '../local/d1-adapters';

/**
 * Camada local (Postgres/SQLite). O Postgres de verdade não foi testado neste
 * ambiente (sem Docker) — a tradução de SQL é testada aqui e o SQLite local
 * é exercitado de verdade. Ver manual, seção de instalação local.
 */
describe('instalação local — adaptadores de banco', () => {
  it('traduz placeholders ? para $1, $2 no Postgres', () => {
    expect(traduzirSqlParaPostgres('select * from users where id = ? and role = ?')).toBe(
      'select * from users where id = $1 and role = $2',
    );
    expect(
      traduzirSqlParaPostgres("insert into t (created_at) values (datetime('now'))"),
    ).toContain("now() at time zone 'utc'");
  });

  it('SQLite local responde como D1 (prepare/bind/all/run/raw)', async () => {
    const db = new SqliteD1Adapter(':memory:');
    db.executarScript(
      "CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT); INSERT INTO t (nome) VALUES ('a');",
    );
    const inserido = await db
      .prepare('INSERT INTO t (nome) VALUES (?) RETURNING id, nome')
      .bind('b')
      .all();
    expect(inserido.results[0]).toMatchObject({ nome: 'b' });
    const linhas = await db.prepare('SELECT nome FROM t ORDER BY id').all();
    expect(linhas.results.map((l) => l.nome)).toEqual(['a', 'b']);
    const bruto = await db.prepare('SELECT nome FROM t ORDER BY id').raw();
    expect(bruto).toEqual([['a'], ['b']]);
  });
});
