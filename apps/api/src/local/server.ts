/**
 * Servidor LOCAL completo (sem Cloudflare): API Node + frontend compilado +
 * banco local (PostgreSQL se DATABASE_URL estiver definida, senão SQLite em
 * arquivo) + arquivos em pasta local (sem R2).
 *
 * Uso: npm run dev:local   (ver docs/MANUAL.md, seção de instalação local)
 * Produção continua Cloudflare Workers + D1 + R2 — este arquivo não entra
 * no bundle do Worker (nada em src/index.ts importa daqui).
 */
import { createServer } from 'node:http';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../app';
import { PostgresD1Adapter, SqliteD1Adapter } from './d1-adapters';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizApi = path.resolve(aqui, '../..');
const porta = Number(process.env.PORT ?? 8787);
const segredo = process.env.JWT_SECRET ?? '';
if (!segredo) {
  console.error('Defina JWT_SECRET no .env (veja .env.example). Ex.: openssl rand -hex 32');
  process.exit(1);
}
const pastaArquivos = process.env.LOCAL_FILES_DIR ?? path.join(raizApi, 'arquivos-locais');
const pastaWeb = process.env.WEB_DIST_DIR ?? path.resolve(raizApi, '../web/dist');

/** Arquivos locais com a mesma cara do R2 (put/get/delete). */
const armazenamentoLocal = {
  async put(chave: string, conteudo: ReadableStream | ArrayBuffer, opcoes?: unknown) {
    const destino = path.join(pastaArquivos, chave);
    await mkdir(path.dirname(destino), { recursive: true });
    const bytes =
      conteudo instanceof ArrayBuffer
        ? Buffer.from(conteudo)
        : Buffer.from(await new Response(conteudo).arrayBuffer());
    await writeFile(destino, bytes);
    const tipo =
      (opcoes as { httpMetadata?: { contentType?: string } })?.httpMetadata?.contentType ??
      'application/octet-stream';
    await writeFile(`${destino}.tipo`, tipo);
  },
  async get(chave: string) {
    const origem = path.join(pastaArquivos, chave);
    if (!existsSync(origem)) return null;
    const bytes = await readFile(origem);
    const tipo = existsSync(`${origem}.tipo`)
      ? await readFile(`${origem}.tipo`, 'utf8')
      : 'application/octet-stream';
    return {
      body: new Response(bytes).body as ReadableStream,
      httpMetadata: { contentType: tipo },
    };
  },
  async delete(chave: string) {
    await rm(path.join(pastaArquivos, chave), { force: true });
    await rm(path.join(pastaArquivos, `${chave}.tipo`), { force: true });
  },
};

/** Serve o frontend compilado (apps/web/dist) como o binding ASSETS faz. */
const assetsLocais = {
  async fetch(requisicao: Request): Promise<Response> {
    const url = new URL(requisicao.url);
    const relativo = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const arquivo = path.join(pastaWeb, relativo);
    const tipos: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
    };
    try {
      const info = await stat(arquivo);
      if (info.isFile()) {
        return new Response(await readFile(arquivo), {
          headers: { 'Content-Type': tipos[path.extname(arquivo)] ?? 'application/octet-stream' },
        });
      }
    } catch {
      // cai para o index.html (SPA)
    }
    const index = path.join(pastaWeb, 'index.html');
    if (existsSync(index)) {
      return new Response(await readFile(index), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response(
      'Frontend não compilado. Rode: npm run build (ou use npm run dev na porta 5173).',
      { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
    );
  },
};

async function aplicarMigrations(
  executar: (sql: string) => Promise<void>,
  pasta: string,
  consultarAplicadas: () => Promise<string[]>,
) {
  await executar(
    "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY, name TEXT, applied_at TEXT DEFAULT (datetime('now')))",
  ).catch(async () => {
    // Postgres: sintaxe própria da tabela de histórico
    await executar(
      "CREATE TABLE IF NOT EXISTS d1_migrations (id SERIAL PRIMARY KEY, name TEXT, applied_at TEXT DEFAULT (now() at time zone 'utc')::text)",
    );
  });
  const aplicadas = new Set(await consultarAplicadas());
  const arquivos = (await readdir(pasta)).filter((f) => f.endsWith('.sql')).sort();
  for (const arquivo of arquivos) {
    if (aplicadas.has(arquivo)) continue;
    console.log(`Aplicando migration ${arquivo}...`);
    await executar(await readFile(path.join(pasta, arquivo), 'utf8'));
    await executar(`INSERT INTO d1_migrations (name) VALUES ('${arquivo}')`);
  }
}

async function main() {
  await mkdir(pastaArquivos, { recursive: true });
  let db: PostgresD1Adapter | SqliteD1Adapter;
  if (process.env.DATABASE_URL) {
    db = new PostgresD1Adapter(process.env.DATABASE_URL);
    const pg = db as PostgresD1Adapter;
    await aplicarMigrations(
      (sql) => pg.executarScript(sql),
      path.join(raizApi, 'migrations-postgres'),
      async () => {
        const r = await pg
          .prepare('SELECT name FROM d1_migrations')
          .all()
          .catch(() => ({ results: [] as Record<string, unknown>[] }));
        return r.results.map((l) => String(l.name));
      },
    );
    console.log('Banco local: PostgreSQL (DATABASE_URL)');
  } else {
    const caminho =
      process.env.SQLITE_PATH ?? path.join(raizApi, 'dados-locais', 'cardgraf.sqlite');
    await mkdir(path.dirname(caminho), { recursive: true });
    db = new SqliteD1Adapter(caminho);
    const sqlite = db as SqliteD1Adapter;
    await aplicarMigrations(
      async (sql) => sqlite.executarScript(sql),
      path.join(raizApi, 'migrations'),
      async () =>
        sqlite
          .prepare('SELECT name FROM d1_migrations')
          .all()
          .then((r) => r.results.map((l) => String(l.name)))
          .catch(() => []),
    );
    console.log(`Banco local: SQLite em ${caminho}`);
  }

  const env = {
    DB: db,
    FILES: armazenamentoLocal,
    ASSETS: assetsLocais,
    JWT_SECRET: segredo,
    APP_NAME: process.env.APP_NAME ?? 'Minha Gráfica',
    // E-mail (verificação/recuperação) a partir do .env local; sem
    // provedor configurado o sistema não finge enviar (ver .env.example).
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    EMAIL_API_KEY: process.env.EMAIL_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME,
  };

  const servidor = createServer(async (req, res) => {
    try {
      const url = `http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`;
      const corpo =
        req.method === 'GET' || req.method === 'HEAD'
          ? undefined
          : await new Promise<Buffer>((resolve) => {
              const partes: Buffer[] = [];
              req.on('data', (p) => partes.push(p as Buffer));
              req.on('end', () => resolve(Buffer.concat(partes)));
            });
      const requisicao = new Request(url, {
        method: req.method,
        headers: req.headers as HeadersInit,
        body: corpo && corpo.length ? corpo : undefined,
      });
      const resposta = await app.fetch(requisicao, env as never);
      res.writeHead(resposta.status, Object.fromEntries(resposta.headers.entries()));
      res.end(Buffer.from(await resposta.arrayBuffer()));
    } catch (erro) {
      console.error(erro);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ codigo: 'ERRO_INTERNO', mensagem: 'Algo deu errado.' }));
    }
  });
  servidor.listen(porta, () => {
    console.log(`Sistema da gráfica local em http://localhost:${porta} (API em /api/health)`);
    console.log(`Arquivos locais em ${pastaArquivos}`);
  });
}

void main();
