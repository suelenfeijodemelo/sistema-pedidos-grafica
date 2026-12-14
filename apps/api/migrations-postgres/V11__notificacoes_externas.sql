-- V11 (PostgreSQL local) — Notificações externas ao cliente
-- (e-mail Brevo + WhatsApp WAHA): fila anti-duplicação com dedupe_key
-- único e registro honesto do envio. Espelha a V11 do D1/SQLite.
CREATE TABLE IF NOT EXISTS external_notifications (
  id SERIAL PRIMARY KEY,
  order_id INTEGER,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  event_type TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  recipient_user_id INTEGER,
  destination TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'enviando', 'enviado', 'falhou', 'nao_enviado')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  next_attempt_at TEXT,
  payload TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_external_notifications_fila
  ON external_notifications (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_external_notifications_order
  ON external_notifications (order_id, created_at);
CREATE INDEX IF NOT EXISTS idx_external_notifications_canal_enviado
  ON external_notifications (channel, status, sent_at);
