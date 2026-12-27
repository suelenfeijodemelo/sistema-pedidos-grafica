/**
 * Base dos testes de integração (pedido da Suelen, Rodada 1).
 *
 * Chama a aplicação Hono DE VERDADE (`app.fetch`, com middlewares,
 * rotas, services e repositories reais) sobre um banco SQLite real em
 * memória, usando o adaptador local `SqliteD1Adapter`
 * (apps/api/src/local) e as migrations reais de apps/api/migrations.
 * Sem mocks de repositório: o que o teste vê é o caminho inteiro que a
 * cliente usa — rota, validação, regra, banco.
 *
 * Só dados falsos. E-mail/WhatsApp desligados (sem provedor), igual ao
 * ambiente dev: nenhum código é "fingido". Quando um fluxo precisa do
 * código de 6 dígitos (que iria por e-mail), o teste grava o HASH do
 * código direto no banco real — como o servidor faria ao enviar — e
 * chama a rota com o código, sem atalho no service.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../app';
import { SqliteD1Adapter } from '../../local/d1-adapters';
import { hashCodigo } from '../../security/auth';

export const SEGREDO_TESTE = 'segredo-so-dos-testes-de-integracao';
export const SENHA_TESTE = 'senha-falsa-123';
export const SENHA_TEMPORARIA_TESTE = 'temporaria-falsa-123';
export const TOKEN_SETUP_TESTE = 'token-setup-so-dos-testes';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const pastaMigrations = path.resolve(aqui, '../../../migrations');

/** Aplica as migrations reais em ordem numérica (V1, V2, ..., V12). */
function aplicarMigrations(db: SqliteD1Adapter) {
  const arquivos = readdirSync(pastaMigrations)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => Number(/^V(\d+)/.exec(a)?.[1] ?? 0) - Number(/^V(\d+)/.exec(b)?.[1] ?? 0));
  for (const arquivo of arquivos) {
    db.executarScript(readFileSync(path.join(pastaMigrations, arquivo), 'utf8'));
  }
}

/** Arquivos em memória com a mesma cara do R2/local (put/get/delete). */
function armazenamentoMemoria() {
  const arquivos = new Map<string, { bytes: ArrayBuffer; tipo: string }>();
  return {
    async put(chave: string, conteudo: ReadableStream | ArrayBuffer, opcoes?: unknown) {
      const bytes =
        conteudo instanceof ArrayBuffer ? conteudo : await new Response(conteudo).arrayBuffer();
      const tipo =
        (opcoes as { httpMetadata?: { contentType?: string } })?.httpMetadata?.contentType ??
        'application/octet-stream';
      arquivos.set(chave, { bytes, tipo });
    },
    async get(chave: string) {
      const achado = arquivos.get(chave);
      if (!achado) return null;
      return {
        body: new Response(achado.bytes).body as ReadableStream,
        httpMetadata: { contentType: achado.tipo },
      };
    },
    async delete(chave: string) {
      arquivos.delete(chave);
    },
  };
}

export interface RespostaTeste {
  status: number;
  cabecalhos: Headers;
  corpo: {
    data?: Record<string, unknown> & { user?: Record<string, unknown>; token?: string };
    codigo?: string;
    mensagem?: string;
    detalhes?: unknown;
  };
  texto: string;
}

let contadorAmbiente = 0;

export interface AmbienteTeste {
  db: SqliteD1Adapter;
  /** Sufixo único por ambiente: evita rate limit entre testes (login/código). */
  sufixo: string;
  chamar: (
    metodo: string,
    caminho: string,
    opcoes?: { token?: string; corpo?: unknown; cabecalhos?: Record<string, string> },
  ) => Promise<RespostaTeste>;
  /** Upload multipart real (foto/gabarito/anexo), sem fingir o arquivo. */
  chamarFormulario: (
    metodo: string,
    caminho: string,
    opcoes?: {
      token?: string;
      campos?: Record<string, string>;
      arquivo?: { nome: string; tipo: string; conteudo: string | Uint8Array };
    },
  ) => Promise<RespostaTeste>;
  /** Cria a administradora pelo setup real e devolve sessão + dados. */
  criarAdmin: () => Promise<{ token: string; user: Record<string, unknown> }>;
  /**
   * Cria perfil pelo painel da adm (POST /api/users), entra com a
   * senha temporária, cumpre a troca obrigatória da Rodada 3B e
   * devolve a sessão liberada já com SENHA_TESTE como definitiva.
   */
  criarPerfil: (
    tokenAdmin: string,
    perfil: 'admin' | 'atendente' | 'designer' | 'cliente',
    extras?: Record<string, unknown>,
  ) => Promise<{ token: string; user: Record<string, unknown>; username: string; email: string }>;
  login: (identificador: string, senha?: string) => Promise<RespostaTeste>;
  /** Grava hash de código no banco real, como o envio por e-mail faria. */
  semearCodigo: (
    userId: number,
    finalidade: 'verificar' | 'reset' | 'trocar-email',
    codigo?: string,
    extras?: { emailPendente?: string },
  ) => Promise<string>;
  consultar: (
    sql: string,
    ...params: (string | number | null)[]
  ) => Promise<Record<string, unknown>[]>;
}

/** Ambiente novo e isolado: banco vazio + migrations, sem e-mail/WhatsApp. */
export function criarAmbiente(
  opcoesAmbiente: {
    semArmazenamento?: boolean;
    setupToken?: string;
    setupTokenExpiresAt?: string;
    licensePublicKey?: string;
  } = {},
): AmbienteTeste {
  contadorAmbiente += 1;
  const sufixo = `${contadorAmbiente}${Math.floor(Math.random() * 1e6)}`;
  const db = new SqliteD1Adapter(':memory:');
  aplicarMigrations(db);
  const env = {
    DB: db,
    // Sem FILES = R2 não ativado: a API deve avisar, nunca fingir anexo.
    FILES: opcoesAmbiente.semArmazenamento ? undefined : armazenamentoMemoria(),
    ASSETS: { fetch: async () => new Response('nao encontrado', { status: 404 }) },
    JWT_SECRET: SEGREDO_TESTE,
    APP_NAME: 'Minha Gráfica (teste)',
    SETUP_TOKEN: opcoesAmbiente.setupToken ?? TOKEN_SETUP_TESTE,
    SETUP_TOKEN_EXPIRES_AT:
      opcoesAmbiente.setupTokenExpiresAt ?? new Date(Date.now() + 3600_000).toISOString(),
    WEBHOOKS_DESATIVADOS: '1',
    LICENSE_PUBLIC_KEY: opcoesAmbiente.licensePublicKey,
    // Sem EMAIL_*/WAHA_*: canal desligado, nada é fingido (igual ao dev).
  };

  const chamar: AmbienteTeste['chamar'] = async (metodo, caminho, opcoes = {}) => {
    const resposta = await app.fetch(
      new Request(`http://teste.local${caminho}`, {
        method: metodo,
        headers: {
          ...(opcoes.corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(opcoes.token ? { Authorization: `Bearer ${opcoes.token}` } : {}),
          ...(opcoes.cabecalhos ?? {}),
          // IP único por ambiente: rate limit de um teste não vaza p/ outro.
          'CF-Connecting-IP': `10.0.${contadorAmbiente % 250}.${(contadorAmbiente * 7) % 250}`,
        },
        body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
      }),
      env as never,
    );
    const texto = await resposta.text();
    let corpo: RespostaTeste['corpo'];
    try {
      corpo = JSON.parse(texto) as RespostaTeste['corpo'];
    } catch {
      corpo = {};
    }
    return { status: resposta.status, cabecalhos: resposta.headers, corpo, texto };
  };

  const chamarFormulario: AmbienteTeste['chamarFormulario'] = async (
    metodo,
    caminho,
    opcoes = {},
  ) => {
    const formulario = new FormData();
    for (const [campo, valor] of Object.entries(opcoes.campos ?? {})) formulario.set(campo, valor);
    if (opcoes.arquivo) {
      formulario.set(
        'arquivo',
        new File([opcoes.arquivo.conteudo as never], opcoes.arquivo.nome, {
          type: opcoes.arquivo.tipo,
        }),
      );
    }
    const resposta = await app.fetch(
      new Request(`http://teste.local${caminho}`, {
        method: metodo,
        headers: {
          ...(opcoes.token ? { Authorization: `Bearer ${opcoes.token}` } : {}),
          'CF-Connecting-IP': `10.0.${contadorAmbiente % 250}.${(contadorAmbiente * 7) % 250}`,
        },
        body: formulario,
      }),
      env as never,
    );
    const texto = await resposta.text();
    let corpo: RespostaTeste['corpo'];
    try {
      corpo = JSON.parse(texto) as RespostaTeste['corpo'];
    } catch {
      corpo = {};
    }
    return { status: resposta.status, cabecalhos: resposta.headers, corpo, texto };
  };

  const login: AmbienteTeste['login'] = (identificador, senha = SENHA_TESTE) =>
    chamar('POST', '/api/auth/login', { corpo: { username: identificador, password: senha } });

  let contadorPerfil = 0;
  return {
    db,
    sufixo,
    chamar,
    chamarFormulario,
    login,
    async criarAdmin() {
      const r = await chamar('POST', '/api/setup', {
        corpo: {
          name: 'Administradora Teste',
          username: `admin${sufixo}`,
          email: `admin${sufixo}@teste.local`,
          password: SENHA_TESTE,
          lgpdAccepted: true,
          setupToken: opcoesAmbiente.setupToken ?? TOKEN_SETUP_TESTE,
          catalogMode: 'exemplo',
          identity: {
            businessName: 'CardGraf SG',
            shortName: 'CardGraf SG',
            publicUrl: 'https://cardgraf-sistema.cardgraf-sg.workers.dev',
            whatsapp: '5581996587414',
            instagram: '@cardgrafsg',
            senderName: 'CardGraf SG',
            city: 'Recife',
            state: 'PE',
            timezone: 'America/Recife',
            orderPrefix: 'CG',
          },
        },
      });
      if (r.status !== 201 || !r.corpo.data?.token) {
        throw new Error(`setup da adm falhou: ${r.status} ${r.texto}`);
      }
      // A suíte histórica representa a instalação que já existia:
      // exemplos do setup viram o catálogo antigo ativo/desmarcado.
      // Testes da 5A usam chamar('/api/setup') direto, sem este atalho.
      // Instalação histórica sem licença = legado sem trava (5C).
      db.executarScript("UPDATE installation_license SET base_mode='legado' WHERE id=1;");
      db.executarScript(
        "UPDATE products SET active = 1, simulated = 0, name = REPLACE(name, 'Exemplo — ', ''), description = REPLACE(description, 'Produto de exemplo: revise o preço antes de ativar. ', '') WHERE simulated = 1;",
      );
      return { token: r.corpo.data.token, user: r.corpo.data.user ?? {} };
    },
    async criarPerfil(tokenAdmin, perfil, extras = {}) {
      contadorPerfil += 1;
      const username = `${perfil}${sufixo}x${contadorPerfil}`;
      const email = `${username}@teste.local`;
      const r = await chamar('POST', '/api/users', {
        token: tokenAdmin,
        corpo: {
          name: `Pessoa ${perfil} ${contadorPerfil}`,
          username,
          email,
          password: SENHA_TEMPORARIA_TESTE,
          role: perfil,
          // Cadastro real de cliente exige WhatsApp (manual §46): o
          // perfil de teste nasce com contato ÚNICO por pessoa (mesmo
          // número em nome diferente = duplicidade, Rodada 2), salvo
          // extras dizerem outro.
          ...(perfil === 'cliente'
            ? { whatsapp: `(81) 98888-${String(1000 + contadorPerfil)}` }
            : {}),
          ...extras,
        },
      });
      if (r.status !== 201) throw new Error(`criar perfil falhou: ${r.status} ${r.texto}`);
      const sessaoTemporaria = await login(username, SENHA_TEMPORARIA_TESTE);
      if (sessaoTemporaria.status !== 200 || !sessaoTemporaria.corpo.data?.token) {
        throw new Error(
          `login temporário do perfil falhou: ${sessaoTemporaria.status} ${sessaoTemporaria.texto}`,
        );
      }
      const troca = await chamar('POST', '/api/auth/change-password', {
        token: sessaoTemporaria.corpo.data.token,
        corpo: { currentPassword: SENHA_TEMPORARIA_TESTE, newPassword: SENHA_TESTE },
      });
      if (troca.status !== 200 || !troca.corpo.data?.token) {
        throw new Error(`troca obrigatória do perfil falhou: ${troca.status} ${troca.texto}`);
      }
      return {
        token: troca.corpo.data.token,
        user: {
          ...((r.corpo.data?.user ?? {}) as Record<string, unknown>),
          mustChangePassword: false,
        },
        username,
        email,
      };
    },
    async semearCodigo(userId, finalidade, codigo = '123456', extras = {}) {
      const hash = await hashCodigo(codigo, SEGREDO_TESTE, userId, finalidade);
      const expira = new Date(Date.now() + 30 * 60_000).toISOString();
      if (finalidade === 'verificar') {
        db.executarScript(
          `UPDATE users SET email_verification_code_hash = '${hash}', email_verification_expires_at = '${expira}', email_verification_attempts = 0 WHERE id = ${userId}`,
        );
      } else if (finalidade === 'reset') {
        db.executarScript(
          `UPDATE users SET password_reset_code_hash = '${hash}', password_reset_expires_at = '${expira}', password_reset_attempts = 0 WHERE id = ${userId}`,
        );
      } else {
        db.executarScript(
          `UPDATE users SET pending_email = '${extras.emailPendente ?? ''}', pending_email_code_hash = '${hash}', pending_email_expires_at = '${expira}', pending_email_attempts = 0 WHERE id = ${userId}`,
        );
      }
      return codigo;
    },
    async consultar(sql, ...params) {
      const r = await db
        .prepare(sql)
        .bind(...params)
        .all();
      return r.results;
    },
  };
}
