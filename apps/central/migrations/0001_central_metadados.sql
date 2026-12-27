-- Painel central (Fase 5, Rodada 5D): SOMENTE metadados comerciais
-- e de saúde. Nenhuma tabela de cliente/pedido/produto/valor/arquivo
-- de gráfica existe aqui, e o central não tem binding/credencial
-- para D1/R2 de instalação nenhuma.
CREATE TABLE IF NOT EXISTS central_installations (
  installation_id TEXT PRIMARY KEY,
  business_name TEXT NOT NULL,
  commercial_contact TEXT NOT NULL DEFAULT '',
  public_url TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'gratuito' CHECK (plan IN ('teste','gratuito','pago','legado')),
  license_expires_at TEXT,
  system_version TEXT NOT NULL DEFAULT '',
  schema_version INTEGER NOT NULL DEFAULT 0,
  health TEXT NOT NULL DEFAULT 'unknown' CHECK (health IN ('unknown','ok','degraded')),
  database_bytes_approx INTEGER,
  files_bytes_approx INTEGER,
  last_backup_at TEXT,
  last_heartbeat_at TEXT,
  heartbeat_public_key TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')),
  ended_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS central_heartbeats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  installation_id TEXT NOT NULL REFERENCES central_installations(installation_id),
  nonce TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  system_version TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  health TEXT NOT NULL,
  plan TEXT NOT NULL,
  license_expires_at TEXT,
  database_bytes_approx INTEGER,
  files_bytes_approx INTEGER,
  last_backup_at TEXT,
  UNIQUE (installation_id, nonce)
);
CREATE INDEX IF NOT EXISTS idx_central_heartbeats_inst
  ON central_heartbeats(installation_id, received_at);
CREATE TABLE IF NOT EXISTS central_licenses_issued (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  installation_id TEXT NOT NULL REFERENCES central_installations(installation_id),
  license_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  grace_days INTEGER NOT NULL DEFAULT 30,
  token_sha256 TEXT NOT NULL,
  signature_verified INTEGER NOT NULL DEFAULT 0,
  issued_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (installation_id, license_id)
);
CREATE TABLE IF NOT EXISTS central_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  installation_id TEXT NOT NULL REFERENCES central_installations(installation_id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  method TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  paid_at TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS central_support_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  installation_id TEXT NOT NULL REFERENCES central_installations(installation_id),
  note TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS central_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  installation_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_central_audit_created
  ON central_audit_log(created_at, id);
CREATE TABLE IF NOT EXISTS central_login_attempts (
  attempt_key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  last_failure_at TEXT NOT NULL,
  blocked_until TEXT
);
