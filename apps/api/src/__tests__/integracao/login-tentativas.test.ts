import { describe, expect, it } from 'vitest';
import { criarDb } from '../../db/client';
import { DrizzleLoginAttemptsRepository } from '../../repositories/login-attempts.repository';
import { criarAmbiente, SENHA_TESTE } from './ajuda';

/**
 * Integração — limite de tentativas de login (Passo 10, Rodada D;
 * manual §45). Hono real + SQLite real com as migrations reais (V16).
 *
 * O esperado vem da proposta aprovada pela Suelen: só falhas contam
 * (usuário/e-mail no mesmo balde), atraso progressivo após 5 falhas com
 * teto e mensagem/código/Retry-After claros, nunca bloqueio duro (senha
 * certa entra após o atraso e limpa o contador), teto agregado alto por
 * IP sem bloquear rede compartilhada, contador gravando só falhas com
 * expiração/limpeza, e hash antigo entrando e migrando para o formato
 * versionado sem enfraquecer o PBKDF2.
 */

async function contadores(amb: ReturnType<typeof criarAmbiente>) {
  return amb.consultar(
    'SELECT bucket_key, failure_count, next_allowed_at, expires_at FROM login_attempt_counters ORDER BY bucket_key',
  );
}

/** Hash no formato antigo (pbkdf2$salt$hash, 100 mil implícitas). */
async function hashAntigo(senha: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(senha),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    chave,
    256,
  );
  const b64 = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `pbkdf2$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

describe('tentativas de login — conta', () => {
  it('só falhas gravam; 5 falhas ligam o atraso; senha certa após o atraso entra e limpa', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');

    // Logins certos (setup + perfil + este) não gravam contador nenhum.
    expect((await amb.login(cliente.username)).status).toBe(200);
    expect(await contadores(amb)).toEqual([]);

    // 5 falhas alternando usuário/e-mail: mesmo balde da conta.
    for (const identificador of [
      cliente.username,
      cliente.email,
      cliente.username,
      cliente.email,
      cliente.username,
    ]) {
      const r = await amb.login(identificador, 'senha-errada');
      expect(r.status).toBe(401);
      expect(r.corpo.codigo).toBe('CREDENCIAIS_INVALIDAS');
    }
    const linhas = await contadores(amb);
    const conta = linhas.find((l) => String(l.bucket_key).startsWith('conta:'));
    expect(conta?.failure_count).toBe(5);
    // Balde do IP só com hash; nenhum identificador/IP em claro.
    expect(linhas.some((l) => String(l.bucket_key).startsWith('ip:'))).toBe(true);
    expect(JSON.stringify(linhas)).not.toContain(cliente.username);
    expect(JSON.stringify(linhas)).not.toContain('10.0.');

    // Durante o atraso: 429 LOGIN_AGUARDE com Retry-After e mensagem
    // clara, mesmo com a senha certa — e a recusa não conta nem estende.
    const recusada = await amb.login(cliente.username);
    expect(recusada.status).toBe(429);
    expect(recusada.corpo.codigo).toBe('LOGIN_AGUARDE');
    expect(recusada.corpo.mensagem).toContain('Aguarde');
    expect(Number(recusada.cabecalhos.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(
      (await contadores(amb)).find((l) => l.bucket_key === conta?.bucket_key)?.failure_count,
    ).toBe(5);

    // Outra conta do mesmo IP não é punida pelo atraso desta.
    expect((await amb.login(`admin${amb.sufixo}`)).status).toBe(200);

    // Passado o atraso (relógio do banco adiantado no teste), a senha
    // certa entra — nunca bloqueio duro — e limpa o contador da conta.
    amb.db.executarScript(
      `UPDATE login_attempt_counters SET next_allowed_at = '2000-01-01T00:00:00.000Z' WHERE bucket_key = '${conta?.bucket_key}'`,
    );
    expect((await amb.login(cliente.username)).status).toBe(200);
    const depois = await contadores(amb);
    expect(depois.some((l) => l.bucket_key === conta?.bucket_key)).toBe(false);
    // Sucesso seguinte, sem contador, continua sem gravar nada da conta.
    expect((await amb.login(cliente.email)).status).toBe(200);
    expect((await contadores(amb)).some((l) => String(l.bucket_key).startsWith('conta:'))).toBe(
      false,
    );
  });

  it('identificador inexistente recebe o mesmo atraso (não revela existência)', async () => {
    const amb = criarAmbiente();
    await amb.criarAdmin();
    const inexistente = `ninguem${amb.sufixo}@teste.local`;
    for (let i = 0; i < 5; i++) {
      const r = await amb.login(inexistente, 'senha-errada');
      expect(r.status).toBe(401);
      expect(r.corpo.codigo).toBe('CREDENCIAIS_INVALIDAS');
    }
    const recusada = await amb.login(inexistente, 'senha-errada');
    expect(recusada.status).toBe(429);
    expect(recusada.corpo.codigo).toBe('LOGIN_AGUARDE');
    expect(Number(recusada.cabecalhos.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    const linhas = await contadores(amb);
    expect(linhas.some((l) => String(l.bucket_key).startsWith('ident:'))).toBe(true);
    expect(JSON.stringify(linhas)).not.toContain('ninguem');
  });
});

describe('tentativas de login — rede compartilhada e teto por IP', () => {
  // 12 contas × criação temporária + troca obrigatória + logins
  // repetidos (hash de senha em cada passo): teto maior só p/ este caso.
  it('muita gente logando certo do mesmo IP não bloqueia ninguém nem grava contador', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const pessoas = [];
    for (let i = 0; i < 12; i++) {
      pessoas.push(await amb.criarPerfil(admin.token, 'cliente'));
    }
    // Todos do mesmo IP do ambiente, repetindo o login: sucesso não conta.
    for (const pessoa of pessoas) {
      expect((await amb.login(pessoa.username)).status).toBe(200);
      expect((await amb.login(pessoa.email)).status).toBe(200);
    }
    expect(await contadores(amb)).toEqual([]);

    // Algumas falhas esparsas de contas diferentes (abaixo dos tetos)
    // também não bloqueiam o login certo de ninguém da mesma rede.
    for (const pessoa of pessoas.slice(0, 4)) {
      expect((await amb.login(pessoa.username, 'senha-errada')).status).toBe(401);
    }
    for (const pessoa of pessoas) {
      expect((await amb.login(pessoa.username)).status).toBe(200);
    }
  }, 20_000);

  it('teto agregado do IP só atrasa (teto curto) e a janela vencida libera', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');

    // Uma falha real cria o balde do IP; o teste eleva a contagem ao
    // teto (100 falhas/h) sem martelar a API com 100 tentativas.
    expect((await amb.login(cliente.username, 'senha-errada')).status).toBe(401);
    const futuro = new Date(Date.now() + 30_000).toISOString();
    amb.db.executarScript(
      `UPDATE login_attempt_counters SET failure_count = 100, next_allowed_at = '${futuro}' WHERE bucket_key LIKE 'ip:%'`,
    );
    // Login certo de outra conta do mesmo IP aguarda no máximo o teto
    // curto do IP — atraso, nunca bloqueio da rede compartilhada.
    const recusada = await amb.login(`admin${amb.sufixo}`);
    expect(recusada.status).toBe(429);
    expect(recusada.corpo.codigo).toBe('LOGIN_AGUARDE');
    expect(Number(recusada.cabecalhos.get('Retry-After'))).toBeLessThanOrEqual(60);

    // Janela do IP vencida (início há mais de 1 h): libera na hora,
    // mesmo com next_allowed_at ainda no futuro.
    const janelaVelha = new Date(Date.now() - 2 * 3600_000).toISOString();
    amb.db.executarScript(
      `UPDATE login_attempt_counters SET window_started_at = '${janelaVelha}' WHERE bucket_key LIKE 'ip:%'`,
    );
    expect((await amb.login(`admin${amb.sufixo}`)).status).toBe(200);
  });
});

describe('contador persistente — expiração e limpeza', () => {
  it('limparExpirados remove só as linhas vencidas (Cron usa este caminho)', async () => {
    const amb = criarAmbiente();
    await amb.criarAdmin();
    const agora = new Date().toISOString();
    const ontem = new Date(Date.now() - 24 * 3600_000).toISOString();
    const amanha = new Date(Date.now() + 24 * 3600_000).toISOString();
    amb.db.executarScript(
      `INSERT INTO login_attempt_counters (bucket_key, failure_count, window_started_at, last_failure_at, next_allowed_at, expires_at) VALUES
       ('conta:9001', 3, '${ontem}', '${ontem}', NULL, '${ontem}'),
       ('ip:expirado', 50, '${ontem}', '${ontem}', NULL, '${ontem}'),
       ('conta:9002', 2, '${agora}', '${agora}', NULL, '${amanha}')`,
    );
    const repo = new DrizzleLoginAttemptsRepository(criarDb(amb.db as never));
    expect(await repo.limparExpirados(agora)).toBe(2);
    const restantes = await contadores(amb);
    expect(restantes.map((l) => l.bucket_key)).toEqual(['conta:9002']);
  });
});

describe('hash de senha versionado', () => {
  it('conta nova já nasce com hash versionado; hash antigo entra e migra no login', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const id = (cliente.user as { id: number }).id;

    const [novo] = await amb.consultar('SELECT password_hash FROM users WHERE id = ?', id);
    expect(String(novo.password_hash)).toMatch(/^pbkdf2-sha256\$v1\$100000\$/);

    // Simula conta antiga: hash no formato sem versão/iterações.
    amb.db.executarScript(
      `UPDATE users SET password_hash = '${await hashAntigo(SENHA_TESTE)}' WHERE id = ${id}`,
    );
    // Senha errada continua barrada; a certa entra e migra o formato.
    expect((await amb.login(cliente.username, 'senha-errada')).status).toBe(401);
    expect((await amb.login(cliente.username)).status).toBe(200);
    const [migrado] = await amb.consultar('SELECT password_hash FROM users WHERE id = ?', id);
    expect(String(migrado.password_hash)).toMatch(/^pbkdf2-sha256\$v1\$100000\$/);
    // E o login seguinte, já no formato novo, segue funcionando.
    expect((await amb.login(cliente.email)).status).toBe(200);
  });
});
