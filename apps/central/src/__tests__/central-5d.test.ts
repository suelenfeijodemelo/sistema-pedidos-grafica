import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { validarPayloadHeartbeat } from '../../../../packages/regras/src/heartbeat';
import { SqliteD1Adapter } from '../../../api/src/local/d1-adapters';
import { assinarLicenca, montarPayload } from '../../../../scripts/emitir-licenca.mjs';
import { criarAppCentral, gerarHashSenhaCentral } from '../app';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

async function ambiente() {
  const db = new SqliteD1Adapter(':memory:');
  db.executarScript(
    readFileSync(path.resolve(aqui, '../../migrations/0001_central_metadados.sql'), 'utf8'),
  );
  db.executarScript(
    readFileSync(path.resolve(aqui, '../../migrations/0002_saida_metadados.sql'), 'utf8'),
  );
  const parLicenca = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const publicaLicenca = (await crypto.subtle.exportKey('jwk', parLicenca.publicKey)) as JsonWebKey;
  const privadaLicenca = (await crypto.subtle.exportKey('jwk', parLicenca.privateKey)) as JsonWebKey;
  const env = {
    CENTRAL_DB: db,
    CENTRAL_OWNER_EMAIL: 'dona@exemplo.test',
    CENTRAL_OWNER_PASSWORD_HASH: await gerarHashSenhaCentral('senha-falsa-central-123'),
    CENTRAL_SESSION_SECRET: 'segredo-de-sessao-so-dos-testes-123456',
    LICENSE_PUBLIC_KEY: JSON.stringify(publicaLicenca),
  };
  const app = criarAppCentral();
  const chamar = async (
    metodo: string,
    caminho: string,
    opcoes: { corpo?: unknown; cookie?: string } = {},
  ) => {
    const resposta = await app.fetch(
      new Request(`http://central.local${caminho}`, {
        method: metodo,
        headers: {
          ...(opcoes.corpo !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(opcoes.cookie ? { cookie: opcoes.cookie } : {}),
        },
        body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
      }),
      env as never,
    );
    const texto = await resposta.text();
    let corpo: Record<string, never>;
    try {
      corpo = JSON.parse(texto) as Record<string, never>;
    } catch {
      corpo = {};
    }
    return { status: resposta.status, cabecalhos: resposta.headers, corpo, texto };
  };
  const login = await chamar('POST', '/api/auth/login', {
    corpo: { email: 'dona@exemplo.test', password: 'senha-falsa-central-123' },
  });
  const cookie = (login.cabecalhos.get('set-cookie') ?? '').split(';')[0];
  return { db, env, chamar, cookie, privadaLicenca };
}

async function assinarHeartbeat(payload: Record<string, unknown>, privada: JsonWebKey) {
  const chave = await crypto.subtle.importKey('jwk', privada, { name: 'Ed25519' }, false, ['sign']);
  const ordenado = Object.fromEntries(Object.entries(payload).sort(([a], [b]) => a.localeCompare(b)));
  const payloadB64 = b64url(new TextEncoder().encode(JSON.stringify(ordenado)));
  const assinatura = await crypto.subtle.sign(
    { name: 'Ed25519' },
    chave,
    new TextEncoder().encode(`hb1.${payloadB64}`),
  );
  return `hb1.${payloadB64}.${b64url(new Uint8Array(assinatura))}`;
}

describe('Fase 5, Rodada 5D — painel central só de metadados', () => {
  it('payload fechado: campo comercial extra invalida', () => {
    const base = {
      v: 1,
      installationId: 'instalacao123',
      sentAt: new Date().toISOString(),
      nonce: 'nonce1234567890abc',
      systemVersion: '1.0.0',
      schemaVersion: 30,
      health: 'ok',
      plan: 'pago',
      licenseExpiresAt: null,
      databaseBytesApprox: 123,
      filesBytesApprox: 456,
      lastBackupAt: null,
    };
    expect(validarPayloadHeartbeat(base)).not.toBeNull();
    expect(validarPayloadHeartbeat({ ...base, cliente: 'Alguém' })).toBeNull();
    expect(validarPayloadHeartbeat({ ...base, valorPedidoCents: 100 })).toBeNull();
    const { plan: _plan, ...semPlano } = base;
    expect(validarPayloadHeartbeat(semPlano)).toBeNull();
  });

  it('auth forte: sem login 401, senha errada 401, sessão HttpOnly entra', async () => {
    const { chamar, cookie } = await ambiente();
    expect((await chamar('GET', '/api/installations')).status).toBe(401);
    expect(
      (
        await chamar('POST', '/api/auth/login', {
          corpo: { email: 'dona@exemplo.test', password: 'errada' },
        })
      ).status,
    ).toBe(401);
    const lista = await chamar('GET', '/api/installations', { cookie });
    expect(lista.status).toBe(200);
    expect(cookie).toContain('central_session=');
  });

  it('cadastro, heartbeat assinado, replay recusado e auditoria', async () => {
    const { chamar, cookie, db } = await ambiente();
    const par = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const publica = (await crypto.subtle.exportKey('jwk', par.publicKey)) as JsonWebKey;
    const privada = (await crypto.subtle.exportKey('jwk', par.privateKey)) as JsonWebKey;
    const criada = await chamar('POST', '/api/installations', {
      cookie,
      corpo: {
        installationId: 'graficaexemplo1',
        businessName: 'Gráfica Exemplo',
        commercialContact: 'contato@exemplo.test',
        publicUrl: 'https://exemplo.test',
        plan: 'teste',
        heartbeatPublicKey: JSON.stringify(publica),
      },
    });
    expect(criada.status).toBe(201);
    const payload = {
      v: 1,
      installationId: 'graficaexemplo1',
      sentAt: new Date().toISOString(),
      nonce: 'nonce1234567890abc',
      systemVersion: '1.0.0',
      schemaVersion: 30,
      health: 'ok',
      plan: 'teste',
      licenseExpiresAt: '2027-01-01T00:00:00.000Z',
      databaseBytesApprox: 1000,
      filesBytesApprox: 2000,
      lastBackupAt: '2026-12-27T00:00:00.000Z',
    };
    const token = await assinarHeartbeat(payload, privada);
    expect((await chamar('POST', '/api/heartbeat', { corpo: { token } })).status).toBe(200);
    const replay = await chamar('POST', '/api/heartbeat', { corpo: { token } });
    expect(replay.status).toBe(409);
    expect(replay.corpo.codigo).toBe('HEARTBEAT_REPLAY');
    const adulterado = await assinarHeartbeat(
      { ...payload, nonce: 'nonce1234567890abd', plan: 'pago' },
      privada,
    );
    // Assinatura válida, mas payload com campo extra nunca passa:
    const comExtra = await assinarHeartbeat(
      { ...payload, nonce: 'nonce1234567890abe', pedido: 'CG-1' },
      privada,
    );
    expect((await chamar('POST', '/api/heartbeat', { corpo: { token: comExtra } })).status).toBe(400);
    expect(adulterado).toContain('hb1.');
    const lista = await chamar('GET', '/api/installations', { cookie });
    expect(lista.texto).toContain('Gráfica Exemplo');
    expect(lista.texto).toContain('2026-12-27');
    const tabelas = await db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all();
    const nomes = tabelas.results.map((r) => String(r.name));
    expect(nomes).not.toContain('orders');
    expect(nomes).not.toContain('customers');
    expect(nomes).not.toContain('products');
    const auditoria = await chamar('GET', '/api/audit', { cookie });
    expect(auditoria.texto).toContain('instalacao_criada');
    expect(auditoria.texto).toContain('login');
  });

  it('licença preparada/registrada confere sem privada no central; pagamento, suporte e encerrar auditam', async () => {
    const { chamar, cookie, privadaLicenca } = await ambiente();
    await chamar('POST', '/api/installations', {
      cookie,
      corpo: { installationId: 'graficaexemplo2', businessName: 'Outra Exemplo', plan: 'gratuito' },
    });
    const preparo = await chamar('POST', '/api/installations/graficaexemplo2/licenses/prepare', {
      cookie,
      corpo: { plan: 'pago', days: 365 },
    });
    expect(preparo.status).toBe(200);
    expect(preparo.texto).toContain('emitir-licenca.mjs');
    expect(preparo.texto).not.toContain('"d":');
    const token = await assinarLicenca(
      montarPayload({ instalacao: 'graficaexemplo2', plano: 'pago', dias: 365 }),
      privadaLicenca,
    );
    const registro = await chamar(
      'POST',
      '/api/installations/graficaexemplo2/licenses/register',
      { cookie, corpo: { token } },
    );
    expect(registro.status).toBe(200);
    expect(registro.texto).toContain('"signatureVerified":true');
    expect(
      (
        await chamar('POST', '/api/installations/graficaexemplo2/payments', {
          cookie,
          corpo: { amountCents: 4990, method: 'pix', paidAt: new Date().toISOString() },
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await chamar('POST', '/api/installations/graficaexemplo2/support-notes', {
          cookie,
          corpo: { note: 'Cliente pediu ajuda com produtos.' },
        })
      ).status,
    ).toBe(201);
    expect(
      (await chamar('POST', '/api/installations/graficaexemplo2/end', { cookie, corpo: {} })).status,
    ).toBe(200);
    const auditoria = await chamar('GET', '/api/audit', { cookie });
    for (const acao of [
      'licenca_preparada',
      'licenca_registrada',
      'pagamento_registrado',
      'suporte_anotado',
      'instalacao_encerrada',
    ]) {
      expect(auditoria.texto).toContain(acao);
    }
  });

  it('5E: saída no central só metadados, sem conteúdo e sem apagar antes do prazo', async () => {
    const { chamar, cookie } = await ambiente();
    await chamar('POST', '/api/installations', {
      cookie,
      corpo: { installationId: 'graficaexemplo3', businessName: 'Saída Exemplo', plan: 'pago' },
    });
    const comConteudo = await chamar('POST', '/api/installations/graficaexemplo3/end', {
      cookie,
      corpo: { exportContent: 'Cliente Secreto' },
    });
    expect(comConteudo.status).toBe(400);
    const antes = await chamar('POST', '/api/installations/graficaexemplo3/end', {
      cookie,
      corpo: {
        downloadUntil: '2999-01-01T00:00:00.000Z',
        deletionNotBefore: '2999-01-01T00:00:00.000Z',
        exportCounts: { products: 2, orders: 3, customers: 4 },
        exportSha256: 'a'.repeat(64),
        checklistConfirmed: true,
        confirmDeletion: true,
      },
    });
    expect(antes.status).toBe(409);
    expect(antes.corpo.codigo).toBe('SAIDA_PRAZO_NAO_VENCEU');
    const fim = await chamar('POST', '/api/installations/graficaexemplo3/end', {
      cookie,
      corpo: {
        downloadUntil: '2020-01-01T00:00:00.000Z',
        deletionNotBefore: '2020-01-01T00:00:00.000Z',
        exportCounts: { products: 2, orders: 3, customers: 4 },
        exportSha256: 'a'.repeat(64),
        checklistConfirmed: true,
        confirmDeletion: true,
      },
    });
    expect(fim.status).toBe(200);
    const lista = await chamar('GET', '/api/installations', { cookie });
    expect(lista.texto).toContain('exitExportCounts');
    expect(lista.texto).not.toContain('Cliente Secreto');
    const auditoria = await chamar('GET', '/api/audit', { cookie });
    expect(auditoria.texto).toContain('instalacao_encerrada');
    expect(auditoria.texto).not.toContain('Cliente Secreto');
  });

  it('wrangler do central só tem o binding do próprio banco', () => {
    const toml = readFileSync(path.resolve(aqui, '../../wrangler.toml'), 'utf8');
    expect(toml).toContain('binding = "CENTRAL_DB"');
    expect(toml).not.toContain('cardgraf-db');
    expect(toml).not.toContain('r2_buckets');
    expect(toml).toContain('00000000-0000-0000-0000-000000000000');
  });
});
