-- V10 — Perfil "designer gráfico" e separação funcionários × clientes.
--
-- Funcionário = admin, atendente ou designer gráfico (mesmas permissões
-- do atendente, função/rótulo próprios). Cliente = quem compra.
-- O CHECK de role da V1 não incluía 'designer'; SQLite não altera CHECK,
-- então a tabela users é recriada copiando TODAS as linhas e colunas
-- (nenhum dado apagado, ids preservados p/ pedidos/clientes/notificações
-- continuarem apontando para as mesmas contas).
PRAGMA foreign_keys = OFF;

CREATE TABLE users_nova (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'atendente', 'designer', 'cliente')),
  can_delete INTEGER NOT NULL DEFAULT 0,
  whatsapp TEXT,
  document TEXT,
  address TEXT,
  birth_date TEXT,
  marital_status TEXT,
  person_type TEXT,
  lgpd_accepted_at TEXT,
  lgpd_version TEXT,
  email TEXT,
  email_verified_at TEXT,
  email_verification_code_hash TEXT,
  email_verification_expires_at TEXT,
  email_verification_attempts INTEGER NOT NULL DEFAULT 0,
  email_code_last_sent_at TEXT,
  password_reset_code_hash TEXT,
  password_reset_expires_at TEXT,
  password_reset_attempts INTEGER NOT NULL DEFAULT 0,
  password_reset_last_sent_at TEXT,
  session_version INTEGER NOT NULL DEFAULT 0,
  birth_date_locked_at TEXT,
  marital_status_locked_at TEXT,
  person_type_locked_at TEXT,
  email_change_used_at TEXT,
  pending_email TEXT,
  pending_email_code_hash TEXT,
  pending_email_expires_at TEXT,
  pending_email_attempts INTEGER NOT NULL DEFAULT 0,
  pending_email_last_sent_at TEXT,
  last_edited_by TEXT,
  last_edited_at TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO users_nova (
  id, name, username, password_hash, role, can_delete, whatsapp, document,
  address, birth_date, marital_status, person_type, lgpd_accepted_at,
  lgpd_version, email, email_verified_at, email_verification_code_hash,
  email_verification_expires_at, email_verification_attempts,
  email_code_last_sent_at, password_reset_code_hash,
  password_reset_expires_at, password_reset_attempts,
  password_reset_last_sent_at, session_version, birth_date_locked_at,
  marital_status_locked_at, person_type_locked_at, email_change_used_at,
  pending_email, pending_email_code_hash, pending_email_expires_at,
  pending_email_attempts, pending_email_last_sent_at, last_edited_by,
  last_edited_at, created_at
)
SELECT
  id, name, username, password_hash, role, can_delete, whatsapp, document,
  address, birth_date, marital_status, person_type, lgpd_accepted_at,
  lgpd_version, email, email_verified_at, email_verification_code_hash,
  email_verification_expires_at, email_verification_attempts,
  email_code_last_sent_at, password_reset_code_hash,
  password_reset_expires_at, password_reset_attempts,
  password_reset_last_sent_at, session_version, birth_date_locked_at,
  marital_status_locked_at, person_type_locked_at, email_change_used_at,
  pending_email, pending_email_code_hash, pending_email_expires_at,
  pending_email_attempts, pending_email_last_sent_at, last_edited_by,
  last_edited_at, created_at
FROM users;

DROP TABLE users;
ALTER TABLE users_nova RENAME TO users;

-- Índices que existiam em users (V2, V5 e V7).
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users (role, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unico ON users (email) WHERE email IS NOT NULL;

PRAGMA foreign_keys = ON;
