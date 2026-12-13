/**
 * Aplica as migrations locais (Postgres se DATABASE_URL, senão SQLite) e o
 * seed de status. A tabela de preços é semeada pelo próprio sistema ao criar
 * o administrador / listar produtos (seed automático, idempotente).
 * Uso: npm run db:migrate:postgres  |  npm run db:migrate:sqlite
 */
import { readdir, readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresD1Adapter, SqliteD1Adapter } from '../apps/api/src/local/d1-adapters';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raizApi = path.join(raiz, 'apps/api');

async function main() {
  const usandoPg = Boolean(process.env.DATABASE_URL);
  let executar: (sql: string) => Promise<void>;
  let aplicadas: () => Promise<string[]>;
  let pasta: string;
  if (usandoPg) {
    const db = new PostgresD1Adapter(process.env.DATABASE_URL as string);
    executar = (sql) => db.executarScript(sql);
    aplicadas = async () =>
      (await db.prepare('SELECT name FROM d1_migrations').all().catch(() => ({ results: [] })))
        .results.map((l) => String(l.name));
    pasta = path.join(raizApi, 'migrations-postgres');
    await executar(
      "CREATE TABLE IF NOT EXISTS d1_migrations (id SERIAL PRIMARY KEY, name TEXT, applied_at TEXT DEFAULT (now() at time zone 'utc')::text)",
    );
  } else {
    const caminho = process.env.SQLITE_PATH ?? path.join(raizApi, 'dados-locais/cardgraf.sqlite');
    await mkdir(path.dirname(caminho), { recursive: true });
    const db = new SqliteD1Adapter(caminho);
    executar = async (sql) => db.executarScript(sql);
    aplicadas = async () =>
      (await db.prepare('SELECT name FROM d1_migrations').all().catch(() => ({ results: [] })))
        .results.map((l) => String(l.name));
    pasta = path.join(raizApi, 'migrations');
    await executar(
      "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY, name TEXT, applied_at TEXT DEFAULT (datetime('now')))",
    );
  }
  const jaAplicadas = new Set(await aplicadas());
  for (const arquivo of (await readdir(pasta)).filter((f) => f.endsWith('.sql')).sort()) {
    if (jaAplicadas.has(arquivo)) {
      console.log(`Já aplicada: ${arquivo}`);
      continue;
    }
    console.log(`Aplicando ${arquivo}...`);
    await executar(await readFile(path.join(pasta, arquivo), 'utf8'));
    await executar(`INSERT INTO d1_migrations (name) VALUES ('${arquivo}')`);
  }
  // Seed de status personalizado de exemplo (idempotente).
  await executar(
    `INSERT INTO custom_statuses (name, color, created_at)
     SELECT 'Orçamento aprovado', '#16a34a', ${usandoPg ? "(now() at time zone 'utc')::text" : "datetime('now')"}
     WHERE NOT EXISTS (SELECT 1 FROM custom_statuses WHERE name = 'Orçamento aprovado')`,
  );
  console.log('Migrations + seed de status prontos. Produtos: seed automático no 1º acesso.');
  process.exit(0);
}
void main();
