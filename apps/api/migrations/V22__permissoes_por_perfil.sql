-- V22 — gerenciador de permissões por perfil (Fase 3, Rodada 3A).
-- Aditiva: role continua tipo-base de segurança; perfis de acesso
-- editáveis valem só para equipe. Seed idêntico ao comportamento
-- anterior, cliente/visitante fixos e canDelete individual migrado
-- como exceção por pessoa. Depois de aplicada, nunca edite.

CREATE TABLE access_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  system_key TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_access_profiles_system_key ON access_profiles (system_key);
CREATE INDEX idx_access_profiles_active_name ON access_profiles (active, name);

CREATE TABLE access_profile_permissions (
  profile_id INTEGER NOT NULL REFERENCES access_profiles(id),
  permission_key TEXT NOT NULL,
  PRIMARY KEY (profile_id, permission_key)
);
CREATE INDEX idx_access_profile_permissions_key
  ON access_profile_permissions (permission_key, profile_id);

CREATE TABLE user_permission_overrides (
  user_id INTEGER NOT NULL REFERENCES users(id),
  permission_key TEXT NOT NULL,
  allowed INTEGER NOT NULL CHECK (allowed IN (0, 1)),
  PRIMARY KEY (user_id, permission_key)
);

CREATE TABLE permission_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER,
  actor_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER,
  target_name TEXT NOT NULL DEFAULT '',
  before_json TEXT NOT NULL DEFAULT '{}',
  after_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_permission_audit_created ON permission_audit_log (created_at, id);
CREATE INDEX idx_permission_audit_target ON permission_audit_log (target_type, target_id, created_at);

ALTER TABLE users ADD COLUMN access_profile_id INTEGER REFERENCES access_profiles(id);
ALTER TABLE users ADD COLUMN is_primary_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_primary_admin IN (0, 1));
CREATE INDEX idx_users_access_profile ON users (access_profile_id);
CREATE INDEX idx_users_primary_admin ON users (is_primary_admin);

INSERT INTO access_profiles (id, name, description, system_key, active, created_at, updated_at) VALUES
  (1, 'Administradora', 'Acesso completo da administradora.', 'admin', 1, '2026-12-25T00:00:00.000Z', '2026-12-25T00:00:00.000Z'),
  (2, 'Atendente', 'Atendimento, pedidos, clientes e pagamentos.', 'atendente', 1, '2026-12-25T00:00:00.000Z', '2026-12-25T00:00:00.000Z'),
  (3, 'Designer gráfico', 'Nasce igual ao atendente e pode ficar diferente depois.', 'designer', 1, '2026-12-25T00:00:00.000Z', '2026-12-25T00:00:00.000Z'),
  (4, 'Cliente', 'Limites fixos de segurança; sem permissões de equipe.', 'cliente', 1, '2026-12-25T00:00:00.000Z', '2026-12-25T00:00:00.000Z');

INSERT INTO access_profile_permissions (profile_id, permission_key) VALUES
(1, 'pedidos.ver_todos'),
(1, 'pedidos.criar_equipe'),
(1, 'pedidos.editar'),
(1, 'pedidos.alterar_status'),
(1, 'pedidos.aprovar_arte'),
(1, 'pedidos.arquivos_enviar'),
(1, 'pedidos.arquivos_baixar'),
(1, 'pedidos.arquivos_excluir'),
(1, 'pedidos.pagamentos_ver'),
(1, 'pedidos.pagamentos_registrar'),
(1, 'pedidos.pagamentos_confirmar'),
(1, 'pedidos.pagamentos_estornar'),
(1, 'pedidos.responsaveis'),
(1, 'pedidos.recuperar_abandonado'),
(1, 'pedidos.recuperacao_optout'),
(1, 'pedidos.excluir_cancelado'),
(1, 'pedidos.excluir_qualquer'),
(1, 'pedidos.recibo_gerar'),
(1, 'pedidos.recibo_enviar'),
(1, 'clientes.ver'),
(1, 'clientes.criar'),
(1, 'clientes.editar'),
(1, 'clientes.reativar'),
(1, 'produtos.ver_interno'),
(1, 'produtos.criar_editar'),
(1, 'produtos.precos'),
(1, 'produtos.acabamentos'),
(1, 'produtos.gabarito_baixar'),
(1, 'status.criar_editar'),
(1, 'status.excluir'),
(1, 'site.personalizar'),
(1, 'site.restaurar_padrao'),
(1, 'site.pontos_retirada'),
(1, 'site.recuperacao_automatica'),
(1, 'pessoas.ver_perfis'),
(1, 'pessoas.gerenciar_usuarios'),
(1, 'pessoas.redefinir_senha'),
(1, 'pessoas.alterar_email'),
(1, 'pessoas.gerenciar_permissoes'),
(1, 'resumo.ver'),
(2, 'pedidos.ver_todos'),
(2, 'pedidos.criar_equipe'),
(2, 'pedidos.editar'),
(2, 'pedidos.alterar_status'),
(2, 'pedidos.aprovar_arte'),
(2, 'pedidos.arquivos_enviar'),
(2, 'pedidos.arquivos_baixar'),
(2, 'pedidos.arquivos_excluir'),
(2, 'pedidos.pagamentos_ver'),
(2, 'pedidos.pagamentos_registrar'),
(2, 'pedidos.pagamentos_confirmar'),
(2, 'pedidos.pagamentos_estornar'),
(2, 'pedidos.responsaveis'),
(2, 'pedidos.recuperacao_optout'),
(2, 'clientes.ver'),
(2, 'clientes.criar'),
(2, 'clientes.editar'),
(2, 'produtos.gabarito_baixar'),
(2, 'status.criar_editar'),
(2, 'resumo.ver'),
(3, 'pedidos.ver_todos'),
(3, 'pedidos.criar_equipe'),
(3, 'pedidos.editar'),
(3, 'pedidos.alterar_status'),
(3, 'pedidos.aprovar_arte'),
(3, 'pedidos.arquivos_enviar'),
(3, 'pedidos.arquivos_baixar'),
(3, 'pedidos.arquivos_excluir'),
(3, 'pedidos.pagamentos_ver'),
(3, 'pedidos.pagamentos_registrar'),
(3, 'pedidos.pagamentos_confirmar'),
(3, 'pedidos.pagamentos_estornar'),
(3, 'pedidos.responsaveis'),
(3, 'pedidos.recuperacao_optout'),
(3, 'clientes.ver'),
(3, 'clientes.criar'),
(3, 'clientes.editar'),
(3, 'produtos.gabarito_baixar'),
(3, 'status.criar_editar'),
(3, 'resumo.ver');

UPDATE users SET access_profile_id = CASE role
  WHEN 'admin' THEN 1
  WHEN 'atendente' THEN 2
  WHEN 'designer' THEN 3
  WHEN 'cliente' THEN 4
  ELSE NULL
END;

INSERT INTO user_permission_overrides (user_id, permission_key, allowed)
SELECT id, 'pedidos.excluir_cancelado', 1
FROM users
WHERE role IN ('atendente', 'designer') AND can_delete = 1;

UPDATE users SET is_primary_admin = 1
WHERE id = (
  SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC, id ASC LIMIT 1
);
