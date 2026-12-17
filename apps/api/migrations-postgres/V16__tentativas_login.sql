-- V16 (PostgreSQL local) — Passo 10, Rodada D: limite de tentativas
-- de login. Espelha a V16 do D1/SQLite: contador persistente gravando
-- só falhas, uma linha por balde (conta:<id>, ident:<hash>, ip:<hash>),
-- atraso progressivo com teto sem bloqueio duro, expiração em 24 h com
-- limpeza no Cron. Ver comentários da V16 do D1 e o manual §45.
CREATE TABLE IF NOT EXISTS login_attempt_counters (
  bucket_key TEXT PRIMARY KEY,
  failure_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL,
  last_failure_at TEXT NOT NULL,
  next_allowed_at TEXT,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_login_attempt_counters_expires
  ON login_attempt_counters (expires_at);
