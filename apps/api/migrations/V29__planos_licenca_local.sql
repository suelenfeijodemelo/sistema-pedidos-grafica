-- V29 — planos e licença assinada local (Fase 5, Rodada 5C).
-- Aditiva. Instalação que já tinha usuários/produtos nasce no modo
-- legado sem licença (nada trancado); banco novo, após o setup, vale
-- o gratuito até importar licença. Token assinado fica guardado para
-- reconferir a assinatura localmente; chave privada NUNCA entra aqui.
CREATE TABLE IF NOT EXISTS installation_license (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  base_mode TEXT NOT NULL DEFAULT 'gratuito' CHECK (base_mode IN ('legado','gratuito')),
  license_id TEXT,
  plan TEXT CHECK (plan IN ('teste','gratuito','pago')),
  payload_json TEXT,
  token TEXT,
  issued_at TEXT,
  starts_at TEXT,
  expires_at TEXT,
  grace_days INTEGER NOT NULL DEFAULT 30,
  imported_at TEXT,
  imported_by_id INTEGER,
  imported_by_name TEXT NOT NULL DEFAULT '',
  last_seen_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO installation_license (id, base_mode, grace_days, created_at, updated_at)
SELECT 1,
  CASE WHEN EXISTS (SELECT 1 FROM users) OR EXISTS (SELECT 1 FROM products) THEN 'legado' ELSE 'gratuito' END,
  30,
  strftime('%Y-%m-%dT%H:%M:%fZ','now'),
  strftime('%Y-%m-%dT%H:%M:%fZ','now');

CREATE TABLE IF NOT EXISTS license_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  license_id TEXT,
  plan TEXT,
  action TEXT NOT NULL,
  payload_hash TEXT NOT NULL DEFAULT '',
  actor_id INTEGER,
  actor_name TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_license_history_created ON license_history(created_at, id);

CREATE TABLE IF NOT EXISTS usage_counters (
  period_key TEXT PRIMARY KEY,
  team_users INTEGER NOT NULL DEFAULT 0,
  orders_this_month INTEGER NOT NULL DEFAULT 0,
  orders_total INTEGER NOT NULL DEFAULT 0,
  storage_bytes_approx INTEGER NOT NULL DEFAULT 0,
  integrations INTEGER NOT NULL DEFAULT 0,
  products INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO access_profile_permissions (profile_id, permission_key) VALUES
  (1, 'site.licenca');
