-- V30 — operação comercial, suporte consentido e saída (Fase 5, 5E).
-- Aditiva. Código de suporte guarda só hash; exportação de saída guarda
-- só contagens/hash, nunca o conteúdo exportado.
CREATE TABLE IF NOT EXISTS support_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  support_name TEXT NOT NULL,
  support_contact TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL CHECK (scope IN ('diagnostico','configuracao','dados')),
  reason TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by_id INTEGER,
  revoked_by_name TEXT NOT NULL DEFAULT '',
  last_used_at TEXT,
  use_count INTEGER NOT NULL DEFAULT 0,
  granted_by_id INTEGER NOT NULL,
  granted_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_grants_expires ON support_grants(expires_at, revoked_at);

CREATE TABLE IF NOT EXISTS exit_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','exportada','encerrada','cancelada')),
  reason TEXT NOT NULL DEFAULT '',
  requested_by_id INTEGER NOT NULL,
  requested_by_name TEXT NOT NULL DEFAULT '',
  requested_at TEXT NOT NULL,
  download_until TEXT NOT NULL,
  deletion_not_before TEXT NOT NULL,
  exported_at TEXT,
  export_counts_json TEXT NOT NULL DEFAULT '{}',
  export_sha256 TEXT NOT NULL DEFAULT '',
  checklist_json TEXT NOT NULL DEFAULT '{}',
  deletion_confirmed_at TEXT,
  deletion_confirmed_by_id INTEGER,
  deletion_confirmed_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_exit_requests_status ON exit_requests(status, requested_at);

CREATE TABLE IF NOT EXISTS operation_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  actor_id INTEGER,
  actor_name TEXT NOT NULL DEFAULT '',
  subject_id INTEGER,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_operation_audit_created ON operation_audit_log(created_at, id);

INSERT OR IGNORE INTO access_profile_permissions (profile_id, permission_key) VALUES
  (1, 'site.operacao');
