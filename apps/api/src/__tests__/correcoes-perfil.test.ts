import { describe, expect, it } from 'vitest';
import { loginSchema, registrarClienteSchema } from '../dto/auth.dto';
import { atualizarUsuarioSchema, criarUsuarioSchema } from '../dto/users.dto';
import { validarCorpo } from '../http/validate';
import { criarDb } from '../db/client';
import { SqliteD1Adapter } from '../local/d1-adapters';
import { DrizzleUsersRepository } from '../repositories/users.repository';
import { UsersService } from '../services/users.service';
import type { TokenPayload } from '../security/auth';

/**
 * Correções relatadas pela Suelen testando (manual §30):
 * 1) editar cliente sem e-mail caía em VALIDACAO genérico;
 * 2) excluir cliente/funcionário caía em ERRO_INTERNO (chave estrangeira);
 * 3) nascimento é obrigatório no cadastro (não opcional);
 * 4) usuário de entrada não pode ter espaços (conta antiga não trava).
 */
const admin: TokenPayload = { sub: 1, name: 'Adm', role: 'admin', canDelete: true, exp: 0 };

describe('editar perfil sem e-mail (bug VALIDACAO)', () => {
  it('DTO aceita o payload exato da tela para conta antiga sem e-mail', () => {
    const dto = atualizarUsuarioSchema.parse({
      name: 'Maria',
      username: 'maria',
      email: null,
      role: 'cliente',
      canDelete: false,
      whatsapp: null,
      document: null,
      birthDate: null,
      maritalStatus: null,
      personType: null,
      addresses: [],
      address: null,
    });
    expect(dto.email).toBeNull();
  });

  it('service salva edição de conta sem e-mail sem tentar buscar dono de null', async () => {
    const existente = {
      id: 4,
      name: 'Maria',
      username: 'maria',
      email: null,
      emailVerifiedAt: null,
      role: 'cliente',
      canDelete: 0,
      whatsapp: null,
      document: null,
      address: null,
      birthDate: null,
      maritalStatus: null,
      personType: null,
      sessionVersion: 0,
    };
    let atualizado: Record<string, unknown> | undefined;
    const repo = {
      buscarPorId: async () => existente,
      buscarPorUsername: async () => undefined,
      buscarPorEmail: async () => {
        throw new Error('não deveria buscar e-mail null');
      },
      atualizar: async (_id: number, dados: Record<string, unknown>) => {
        atualizado = dados;
      },
      registrarAuditoria: async () => undefined,
    };
    const servico = new UsersService(repo as never);
    await servico.atualizar(admin, 4, { name: 'Maria Silva', email: null, addresses: undefined });
    expect(atualizado?.name).toBe('Maria Silva');
  });

  it('mensagem de validação diz QUAL campo está inválido', async () => {
    const contexto = {
      req: { json: async () => ({ email: 'nao-e-email' }) },
    };
    await expect(validarCorpo(contexto as never, atualizarUsuarioSchema)).rejects.toMatchObject({
      codigo: 'VALIDACAO',
      message: expect.stringContaining('E-mail:'),
    });
  });
});

describe('excluir cliente/funcionário com referências (bug ERRO_INTERNO)', () => {
  function bancoComReferencias() {
    const d1 = new SqliteD1Adapter(':memory:');
    d1.executarScript(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE access_profiles (id INTEGER PRIMARY KEY, name TEXT, description TEXT DEFAULT '', system_key TEXT, active INTEGER DEFAULT 1, created_at TEXT, updated_at TEXT);
      CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, role TEXT, recovery_opt_out_by_id INTEGER REFERENCES users(id), access_profile_id INTEGER REFERENCES access_profiles(id), is_primary_admin INTEGER DEFAULT 0);
      CREATE TABLE user_permission_overrides (user_id INTEGER NOT NULL REFERENCES users(id), permission_key TEXT NOT NULL, allowed INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, permission_key));
      CREATE TABLE permission_audit_log (id INTEGER PRIMARY KEY, actor_user_id INTEGER REFERENCES users(id), actor_name TEXT DEFAULT '', action TEXT, target_type TEXT, target_id INTEGER, target_name TEXT DEFAULT '', before_json TEXT DEFAULT '{}', after_json TEXT DEFAULT '{}', created_at TEXT);
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY,
        client_user_id INTEGER REFERENCES users(id),
        attendant_id INTEGER REFERENCES users(id),
        client_name TEXT NOT NULL DEFAULT '',
        attendant_name TEXT NOT NULL DEFAULT '',
        abandoned_recovered_by_id INTEGER REFERENCES users(id),
        recovery_opt_out_by_id INTEGER REFERENCES users(id),
        delivered_by_id INTEGER REFERENCES users(id),
        delivered_by_name TEXT
      );
      CREATE TABLE order_receipts (id INTEGER PRIMARY KEY, order_id INTEGER REFERENCES orders(id), delivered_by_id INTEGER REFERENCES users(id), delivered_by_name TEXT);
      CREATE TABLE customers (id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE REFERENCES users(id), name TEXT, archived_at TEXT, recovery_opt_out_by_id INTEGER REFERENCES users(id));
      CREATE TABLE lgpd_acceptances (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), version TEXT, accepted_at TEXT);
      CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, type TEXT, title TEXT, message TEXT, order_id INTEGER, actor_name TEXT DEFAULT '', dedupe_key TEXT, is_read INTEGER DEFAULT 0, created_at TEXT, read_at TEXT);
      CREATE TABLE user_addresses (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, label TEXT DEFAULT '', address TEXT DEFAULT '', cep TEXT DEFAULT '', number TEXT DEFAULT '', reference TEXT DEFAULT '', is_primary INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
      CREATE TABLE user_audit_log (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, actor_id INTEGER, actor_name TEXT DEFAULT '', fields TEXT DEFAULT '', created_at TEXT);
      CREATE TABLE order_stage_assignments (
        id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), stage TEXT NOT NULL,
        responsible_user_id INTEGER REFERENCES users(id), responsible_name TEXT NOT NULL DEFAULT '',
        responsible_role TEXT NOT NULL DEFAULT '', previous_user_id INTEGER REFERENCES users(id),
        previous_name TEXT NOT NULL DEFAULT '', previous_role TEXT NOT NULL DEFAULT '',
        assigned_by_id INTEGER REFERENCES users(id), assigned_by_name TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL DEFAULT 'atribuicao', is_current INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL, ended_at TEXT
      );
      CREATE TABLE login_attempt_counters (bucket_key TEXT PRIMARY KEY, failure_count INTEGER NOT NULL DEFAULT 0, window_started_at TEXT NOT NULL, last_failure_at TEXT NOT NULL, next_allowed_at TEXT, expires_at TEXT NOT NULL);
      INSERT INTO users (id, name, role) VALUES (1, 'Adm', 'admin'), (2, 'Maria Cliente', 'cliente'), (3, 'Ana Atendente', 'atendente');
      INSERT INTO customers (user_id, name) VALUES (2, 'Maria Cliente');
      INSERT INTO orders (client_user_id, attendant_id, client_name, attendant_name)
        VALUES (2, 3, 'Maria Cliente', 'Ana Atendente');
      INSERT INTO order_stage_assignments (order_id, stage, responsible_user_id, responsible_name, responsible_role, assigned_by_id, assigned_by_name, created_at)
        VALUES (1, 'atendimento_verificacao', 3, 'Ana Atendente', 'atendente', 3, 'Ana Atendente', '2026-12-13');
      INSERT INTO lgpd_acceptances (user_id, version, accepted_at) VALUES (2, '2026-12-13', '2026-12-13');
      INSERT INTO notifications (user_id, type, title, message, dedupe_key, created_at)
        VALUES (2, 'pedido', 'Oi', 'Msg', 'k1', '2026-12-13'), (3, 'pedido', 'Oi', 'Msg', 'k2', '2026-12-13');
      INSERT INTO user_addresses (user_id, address, created_at, updated_at) VALUES (2, 'Rua A', '2026-12-13', '2026-12-13');
      INSERT INTO login_attempt_counters VALUES ('conta:2', 3, '2026-12-13', '2026-12-13', NULL, '2026-12-14'), ('conta:3', 1, '2026-12-13', '2026-12-13', NULL, '2026-12-14');
      INSERT INTO user_audit_log (user_id, actor_id, actor_name, fields, created_at)
        VALUES (2, 1, 'Adm', 'name', '2026-12-13'), (1, 3, 'Ana Atendente', 'email', '2026-12-13');
    `);
    return d1;
  }

  it('exclui cliente com pedido/ficha/LGPD preservando o histórico', async () => {
    const d1 = bancoComReferencias();
    const repo = new DrizzleUsersRepository(criarDb(d1 as never));
    await repo.excluir(2);
    const usuarios = await d1.prepare('SELECT id FROM users ORDER BY id').all();
    expect(usuarios.results.map((u) => u.id)).toEqual([1, 3]);
    const pedido = await d1
      .prepare('SELECT client_user_id, attendant_id, client_name FROM orders')
      .all();
    expect(pedido.results[0]).toMatchObject({
      client_user_id: null,
      attendant_id: 3,
      client_name: 'Maria Cliente',
    });
    const ficha = await d1.prepare('SELECT user_id, name, archived_at FROM customers').all();
    expect(ficha.results[0]).toMatchObject({ user_id: null, name: 'Maria Cliente' });
    // Ficha arquivada: fora da seleção p/ novo pedido (manual §32).
    expect(ficha.results[0].archived_at).toBeTruthy();
    const lgpd = await d1.prepare('SELECT user_id FROM lgpd_acceptances').all();
    expect(lgpd.results[0].user_id).toBeNull();
    const notificacoes = await d1.prepare('SELECT user_id FROM notifications').all();
    expect(notificacoes.results.map((n) => n.user_id)).toEqual([3]);
    const enderecos = await d1.prepare('SELECT id FROM user_addresses').all();
    expect(enderecos.results).toEqual([]);
    // Balde de falhas de login da conta excluída sai junto (V16).
    const baldes = await d1.prepare('SELECT bucket_key FROM login_attempt_counters').all();
    expect(baldes.results.map((b) => b.bucket_key)).toEqual(['conta:3']);
  });

  it('exclui funcionário que atendeu pedido, sem apagar o pedido', async () => {
    const d1 = bancoComReferencias();
    const repo = new DrizzleUsersRepository(criarDb(d1 as never));
    await repo.excluir(3);
    const pedido = await d1
      .prepare('SELECT client_user_id, attendant_id, attendant_name FROM orders')
      .all();
    expect(pedido.results[0]).toMatchObject({
      client_user_id: 2,
      attendant_id: null,
      attendant_name: 'Ana Atendente',
    });
    // Responsável por etapa (V18): vínculo sai, retrato do nome fica.
    const responsavel = await d1
      .prepare(
        'SELECT responsible_user_id, responsible_name, assigned_by_id FROM order_stage_assignments',
      )
      .all();
    expect(responsavel.results[0]).toMatchObject({
      responsible_user_id: null,
      responsible_name: 'Ana Atendente',
      assigned_by_id: null,
    });
    // Auditoria feita por ela em outra conta fica, sem o vínculo.
    const auditoria = await d1
      .prepare('SELECT user_id, actor_id, actor_name FROM user_audit_log ORDER BY id')
      .all();
    expect(auditoria.results).toEqual([
      { user_id: 2, actor_id: 1, actor_name: 'Adm' },
      { user_id: 1, actor_id: null, actor_name: 'Ana Atendente' },
    ]);
  });
});

describe('nascimento obrigatório no cadastro', () => {
  const base = {
    name: 'Maria',
    email: 'maria@exemplo.com',
    whatsapp: '(81) 99999-0000',
    password: 'senha123',
  };
  it('sem data de nascimento, o DTO recusa dizendo que é obrigatória', () => {
    const resultado = registrarClienteSchema.safeParse(base);
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues[0].path).toEqual(['birthDate']);
      expect(resultado.error.issues[0].message).toContain('obrigatória');
    }
  });
  it('com data válida, aceita', () => {
    expect(registrarClienteSchema.safeParse({ ...base, birthDate: '1990-05-10' }).success).toBe(
      true,
    );
  });
});

describe('usuário sem espaços', () => {
  it('perfil criado pela adm recusa espaço (cadastro público nem pede usuário)', () => {
    const cadastro = registrarClienteSchema.safeParse({
      name: 'Maria',
      email: 'maria@exemplo.com',
      whatsapp: '(81) 99999-0000',
      password: 'senha123',
      birthDate: '1990-05-10',
    });
    expect(cadastro.success).toBe(true);
    const perfil = criarUsuarioSchema.safeParse({
      name: 'Ana',
      username: 'ana atendente',
      email: 'ana@exemplo.com',
      password: 'senha123',
      role: 'atendente',
    });
    expect(perfil.success).toBe(false);
  });

  it('login de conta antiga com espaço continua aceito (transição segura)', () => {
    const login = loginSchema.parse({ username: ' Maria Silva ', password: 'senha123' });
    expect(login.username).toBe('maria silva');
  });

  it('editar conta antiga mantendo o usuário com espaço funciona; trocar por outro com espaço, não', async () => {
    const existente = {
      id: 4,
      name: 'Maria',
      username: 'maria silva',
      email: null,
      emailVerifiedAt: null,
      role: 'cliente',
      canDelete: 0,
      sessionVersion: 0,
    };
    const repo = {
      buscarPorId: async () => existente,
      buscarPorUsername: async () => undefined,
      atualizar: async () => undefined,
      registrarAuditoria: async () => undefined,
    };
    const servico = new UsersService(repo as never);
    // Mesmo usuário (com espaço) + outro campo: salva.
    await servico.atualizar(admin, 4, { name: 'Maria S.', username: 'maria silva' });
    // Troca para um novo usuário com espaço: recusa com motivo claro.
    await expect(servico.atualizar(admin, 4, { username: 'maria souza' })).rejects.toMatchObject({
      codigo: 'VALIDACAO',
      message: expect.stringContaining('não pode ter espaços'),
    });
  });
});
