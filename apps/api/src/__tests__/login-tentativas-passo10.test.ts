import { describe, expect, it } from 'vitest';
import {
  aguardarSegundos,
  atrasoAposFalhas,
  contadorAposFalha,
  type ContadorLogin,
} from '../domain/login-tentativas';
import {
  conferirSenha,
  hashPrecisaAtualizar,
  hashSenha,
  ITERACOES_PBKDF2_ALVO,
} from '../security/auth';
import { AppError } from '../http/errors';
import type { LoginAttemptsRepository } from '../repositories/login-attempts.repository';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';
import { AuthService } from '../services/auth.service';

/**
 * Passo 10, Rodada D — limite de tentativas de login + hash versionado
 * (manual §45). O esperado vem da proposta aprovada: só falhas contam,
 * atraso progressivo após 5 falhas com teto, nunca bloqueio duro, teto
 * agregado alto por IP sem bloquear rede compartilhada, contador
 * persistente gravando só falhas com expiração, e hash versionado sem
 * enfraquecer o PBKDF2 (100 mil iterações mantidas).
 */

const AGORA = Date.parse('2026-12-16T12:00:00.000Z');

function contador(parcial: Partial<ContadorLogin> = {}): ContadorLogin {
  return {
    failureCount: 5,
    windowStartedAt: new Date(AGORA - 60_000).toISOString(),
    lastFailureAt: new Date(AGORA - 60_000).toISOString(),
    nextAllowedAt: null,
    expiresAt: new Date(AGORA + 24 * 3600_000).toISOString(),
    ...parcial,
  };
}

/** Monta hash em formato/custo arbitrários, como os já gravados no banco. */
async function hashManual(senha: string, iteracoes: number, formato: 'antigo' | 'v1') {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(senha),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: iteracoes, hash: 'SHA-256' },
    chave,
    256,
  );
  const b64 = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return formato === 'antigo'
    ? `pbkdf2$${b64(salt)}$${b64(new Uint8Array(bits))}`
    : `pbkdf2-sha256$v1$${iteracoes}$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

describe('atraso progressivo por conta (domínio puro)', () => {
  it('5 primeiras falhas livres; depois 5s dobrando com teto de 300s', () => {
    expect(atrasoAposFalhas('conta', 1)).toBe(0);
    expect(atrasoAposFalhas('conta', 4)).toBe(0);
    expect(atrasoAposFalhas('conta', 5)).toBe(5);
    expect(atrasoAposFalhas('conta', 6)).toBe(10);
    expect(atrasoAposFalhas('conta', 7)).toBe(20);
    expect(atrasoAposFalhas('conta', 8)).toBe(40);
    expect(atrasoAposFalhas('conta', 9)).toBe(80);
    expect(atrasoAposFalhas('conta', 10)).toBe(160);
    expect(atrasoAposFalhas('conta', 11)).toBe(300);
    expect(atrasoAposFalhas('conta', 500)).toBe(300);
  });

  it('IP: teto agregado alto (100 falhas/h) e atraso curto com teto de 60s', () => {
    expect(atrasoAposFalhas('ip', 99)).toBe(0);
    expect(atrasoAposFalhas('ip', 100)).toBe(5);
    expect(atrasoAposFalhas('ip', 103)).toBe(40);
    expect(atrasoAposFalhas('ip', 104)).toBe(60);
    expect(atrasoAposFalhas('ip', 10_000)).toBe(60);
  });

  it('aguardar só dentro do atraso e da janela; janela vencida zera', () => {
    const emAtraso = contador({ nextAllowedAt: new Date(AGORA + 4_200).toISOString() });
    expect(aguardarSegundos('conta', emAtraso, AGORA)).toBe(5);
    expect(aguardarSegundos('conta', emAtraso, AGORA + 5_000)).toBe(0);
    // 1 h sem falha nova: contagem velha não segura mais ninguém.
    const velho = contador({
      lastFailureAt: new Date(AGORA - 61 * 60_000).toISOString(),
      nextAllowedAt: new Date(AGORA + 300_000).toISOString(),
    });
    expect(aguardarSegundos('conta', velho, AGORA)).toBe(0);
    expect(aguardarSegundos('conta', undefined, AGORA)).toBe(0);
  });

  it('contador após falha: soma na janela, recomeça fora dela e expira em 24h', () => {
    const primeira = contadorAposFalha('conta', undefined, AGORA);
    expect(primeira.failureCount).toBe(1);
    expect(primeira.nextAllowedAt).toBeNull();
    expect(Date.parse(primeira.expiresAt) - AGORA).toBe(24 * 3600_000);

    const quinta = contadorAposFalha('conta', contador({ failureCount: 4 }), AGORA);
    expect(quinta.failureCount).toBe(5);
    expect(Date.parse(quinta.nextAllowedAt!) - AGORA).toBe(5_000);

    const recomeco = contadorAposFalha(
      'conta',
      contador({ failureCount: 9, lastFailureAt: new Date(AGORA - 2 * 3600_000).toISOString() }),
      AGORA,
    );
    expect(recomeco.failureCount).toBe(1);
    expect(recomeco.windowStartedAt).toBe(new Date(AGORA).toISOString());
  });
});

describe('hash de senha versionado', () => {
  it('hash novo carrega algoritmo, versão e iterações; confere certo e errado', async () => {
    const hash = await hashSenha('senha-falsa-123');
    expect(hash).toMatch(
      new RegExp(`^pbkdf2-sha256\\$v1\\$${ITERACOES_PBKDF2_ALVO}\\$[^$]+\\$[^$]+$`),
    );
    expect(ITERACOES_PBKDF2_ALVO).toBe(100_000);
    expect(await conferirSenha('senha-falsa-123', hash)).toBe(true);
    expect(await conferirSenha('senha-errada', hash)).toBe(false);
    expect(hashPrecisaAtualizar(hash)).toBe(false);
  });

  it('hash antigo (sem versão/iterações) continua entrando e pede atualização', async () => {
    const antigo = await hashManual('senha-falsa-123', 100_000, 'antigo');
    expect(await conferirSenha('senha-falsa-123', antigo)).toBe(true);
    expect(await conferirSenha('senha-errada', antigo)).toBe(false);
    expect(hashPrecisaAtualizar(antigo)).toBe(true);
  });

  it('custo abaixo do alvo atualiza; custo acima nunca é rebaixado', async () => {
    const barato = await hashManual('senha-falsa-123', 1_000, 'v1');
    expect(await conferirSenha('senha-falsa-123', barato)).toBe(true);
    expect(hashPrecisaAtualizar(barato)).toBe(true);

    const caro = await hashManual('senha-falsa-123', 200_000, 'v1');
    expect(await conferirSenha('senha-falsa-123', caro)).toBe(true);
    expect(hashPrecisaAtualizar(caro)).toBe(false);
  });

  it('formato desconhecido ou custo absurdo nunca confere', async () => {
    expect(await conferirSenha('x', 'lixo')).toBe(false);
    expect(await conferirSenha('x', 'pbkdf2-sha256$v9$100000$AAAA$AAAA')).toBe(false);
    expect(await conferirSenha('x', 'pbkdf2-sha256$v1$999999999$AAAA$AAAA')).toBe(false);
    expect(hashPrecisaAtualizar('lixo')).toBe(false);
  });
});

/** Repositórios falsos mínimos para o login (sem banco). */
class TentativasMemoria implements LoginAttemptsRepository {
  linhas = new Map<string, ContadorLogin>();
  gravacoes = 0;
  apagadas = 0;
  async buscarVarios(chaves: string[]) {
    return new Map(chaves.filter((c) => this.linhas.has(c)).map((c) => [c, this.linhas.get(c)!]));
  }
  async registrarFalha(chave: string, c: ContadorLogin) {
    this.gravacoes += 1;
    this.linhas.set(chave, c);
  }
  async apagar(chave: string) {
    this.apagadas += 1;
    this.linhas.delete(chave);
  }
  async limparExpirados(agoraIso: string) {
    let n = 0;
    for (const [chave, c] of this.linhas) {
      if (c.expiresAt <= agoraIso) {
        this.linhas.delete(chave);
        n += 1;
      }
    }
    return n;
  }
}

async function servicoComUsuario(hash: string) {
  const usuario = {
    id: 7,
    name: 'Maria Teste',
    username: 'maria',
    email: 'maria@teste.local',
    emailVerifiedAt: new Date(AGORA).toISOString(),
    passwordHash: hash,
    role: 'cliente',
    canDelete: 0,
    sessionVersion: 0,
  } as unknown as UsuarioRegistro;
  const atualizacoes: Record<string, unknown>[] = [];
  const users = {
    buscarPorUsername: async (u: string) => (u === 'maria' ? usuario : undefined),
    buscarPorEmail: async (e: string) => (e === 'maria@teste.local' ? usuario : undefined),
    enderecosDoUsuario: async () => [],
    atualizar: async (_id: number, dados: Record<string, unknown>) => {
      atualizacoes.push(dados);
      Object.assign(usuario, dados);
    },
  } as unknown as UsersRepository;
  const tentativas = new TentativasMemoria();
  const auth = new AuthService(
    users,
    'segredo-so-de-teste',
    async () => undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    tentativas,
  );
  return { auth, tentativas, usuario, atualizacoes };
}

describe('login com contador (service, relógio controlado)', () => {
  it('falhas contam no mesmo balde (usuário/e-mail), atraso barra e sucesso limpa', async () => {
    const { auth, tentativas } = await servicoComUsuario(await hashSenha('senha-certa-123'));
    const ctx = { ip: '203.0.113.10', agoraMs: AGORA };

    // Sucesso sem contador não grava nada (nem falha, nem limpeza).
    await auth.login({ username: 'maria', password: 'senha-certa-123' }, ctx);
    expect(tentativas.gravacoes).toBe(0);
    expect(tentativas.apagadas).toBe(0);
    expect(tentativas.linhas.size).toBe(0);

    // 5 falhas alternando usuário e e-mail: um balde só da conta.
    for (const identificador of ['maria', 'maria@teste.local', 'maria', 'MARIA', 'maria']) {
      await expect(
        auth.login({ username: identificador, password: 'errada' }, ctx),
      ).rejects.toMatchObject({ codigo: 'CREDENCIAIS_INVALIDAS', httpStatus: 401 });
    }
    expect(tentativas.linhas.get('conta:7')?.failureCount).toBe(5);
    // Balde do IP existe só com hash (nunca o IP em claro).
    const chaves = [...tentativas.linhas.keys()];
    expect(chaves.some((c) => c.startsWith('ip:'))).toBe(true);
    expect(chaves.join(' ')).not.toContain('203.0.113.10');

    // Durante o atraso, até a senha certa aguarda: 429 com código,
    // mensagem clara e Retry-After — e a recusa não conta nem estende.
    const recusada = await auth
      .login({ username: 'maria', password: 'senha-certa-123' }, ctx)
      .catch((e: unknown) => e);
    expect(recusada).toBeInstanceOf(AppError);
    expect(recusada).toMatchObject({
      codigo: 'LOGIN_AGUARDE',
      httpStatus: 429,
      retryAfterSeconds: 5,
    });
    expect((recusada as AppError).message).toContain('Aguarde 5 segundos');
    expect(tentativas.linhas.get('conta:7')?.failureCount).toBe(5);

    // Passado o atraso, a senha certa entra (nunca bloqueio duro) e o
    // contador da conta é limpo; o do IP fica (decai pela janela).
    const sessao = await auth.login(
      { username: 'maria', password: 'senha-certa-123' },
      { ip: ctx.ip, agoraMs: AGORA + 6_000 },
    );
    expect(sessao.token).toBeTruthy();
    expect(tentativas.linhas.has('conta:7')).toBe(false);
    expect([...tentativas.linhas.keys()].some((c) => c.startsWith('ip:'))).toBe(true);
  });

  it('identificador inexistente tem o mesmo atraso (não revela existência)', async () => {
    const { auth, tentativas } = await servicoComUsuario(await hashSenha('senha-certa-123'));
    const ctx = { ip: '203.0.113.11', agoraMs: AGORA };
    for (let i = 0; i < 5; i++) {
      await expect(
        auth.login({ username: 'ninguem@teste.local', password: 'errada' }, ctx),
      ).rejects.toMatchObject({ codigo: 'CREDENCIAIS_INVALIDAS' });
    }
    await expect(
      auth.login({ username: 'ninguem@teste.local', password: 'errada' }, ctx),
    ).rejects.toMatchObject({ codigo: 'LOGIN_AGUARDE', httpStatus: 429 });
    const chaves = [...tentativas.linhas.keys()];
    expect(chaves.some((c) => c.startsWith('ident:'))).toBe(true);
    expect(chaves.join(' ')).not.toContain('ninguem');
  });

  it('hash antigo migra para o formato versionado no login bem-sucedido', async () => {
    const antigo = await hashManual('senha-certa-123', 100_000, 'antigo');
    const { auth, usuario, atualizacoes } = await servicoComUsuario(antigo);
    await auth.login({ username: 'maria', password: 'senha-certa-123' }, { agoraMs: AGORA });
    expect(atualizacoes).toHaveLength(1);
    expect(usuario.passwordHash).toMatch(/^pbkdf2-sha256\$v1\$100000\$/);
    // E continua entrando com o hash novo; errado continua barrado.
    await auth.login({ username: 'maria', password: 'senha-certa-123' }, { agoraMs: AGORA });
    expect(atualizacoes).toHaveLength(1);
    await expect(
      auth.login({ username: 'maria', password: 'errada' }, { agoraMs: AGORA }),
    ).rejects.toMatchObject({ codigo: 'CREDENCIAIS_INVALIDAS' });
  });

  it('contador indisponível não tranca a dona fora do sistema', async () => {
    const { auth } = await servicoComUsuario(await hashSenha('senha-certa-123'));
    const quebrado: LoginAttemptsRepository = {
      buscarVarios: async () => {
        throw new Error('tabela ausente');
      },
      registrarFalha: async () => {
        throw new Error('tabela ausente');
      },
      apagar: async () => {
        throw new Error('tabela ausente');
      },
      limparExpirados: async () => {
        throw new Error('tabela ausente');
      },
    };
    const authSemContador = new AuthService(
      (auth as unknown as { users: UsersRepository }).users,
      'segredo-so-de-teste',
      async () => undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      quebrado,
    );
    const sessao = await authSemContador.login(
      { username: 'maria', password: 'senha-certa-123' },
      { ip: '203.0.113.12', agoraMs: AGORA },
    );
    expect(sessao.token).toBeTruthy();
    await expect(
      authSemContador.login({ username: 'maria', password: 'errada' }, { agoraMs: AGORA }),
    ).rejects.toMatchObject({ codigo: 'CREDENCIAIS_INVALIDAS' });
    expect(await authSemContador.limparTentativasLoginExpiradas(AGORA)).toBe(0);
  });

  it('limpeza remove só os expirados', async () => {
    const { auth, tentativas } = await servicoComUsuario(await hashSenha('senha-certa-123'));
    tentativas.linhas.set('conta:1', contador({ expiresAt: new Date(AGORA - 1000).toISOString() }));
    tentativas.linhas.set('conta:2', contador({ expiresAt: new Date(AGORA + 1000).toISOString() }));
    expect(await auth.limparTentativasLoginExpiradas(AGORA)).toBe(1);
    expect([...tentativas.linhas.keys()]).toEqual(['conta:2']);
  });
});
