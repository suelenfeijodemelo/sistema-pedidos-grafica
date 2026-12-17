-- V16 — Passo 10, Rodada D: limite de tentativas de login.
--
-- Contador persistente (fora do isolate) gravando SÓ falhas:
-- - uma linha por balde: conta:<id> (usuário e e-mail da mesma conta no
--   mesmo balde), ident:<hash HMAC> para identificador inexistente (a
--   resposta não revela se a conta existe) e ip:<hash HMAC> para o teto
--   agregado alto por IP. Identificador e IP nunca ficam em claro.
-- - login certo não cria linha e limpa a linha da conta (sucesso não
--   queima escritas do D1);
-- - atraso progressivo após 5 falhas com teto de 5 min, nunca bloqueio
--   duro por conta (regras em domain/login-tentativas.ts, manual §45);
-- - expires_at (24 h após a última falha) + limpeza no Cron de 30 min:
--   a tabela não cresce sem limite.
-- Hash de senha versionado não precisa de migration: o formato novo
-- (pbkdf2-sha256$v1$<iterações>$salt$hash) cabe na coluna atual e o
-- antigo continua sendo aceito, migrando no login bem-sucedido.
CREATE TABLE login_attempt_counters (
  bucket_key TEXT PRIMARY KEY,
  failure_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL,
  last_failure_at TEXT NOT NULL,
  next_allowed_at TEXT,
  expires_at TEXT NOT NULL
);

CREATE INDEX idx_login_attempt_counters_expires
  ON login_attempt_counters (expires_at);
