-- V11 — Notificações externas ao cliente (e-mail Brevo + WhatsApp WAHA).
--
-- Uma linha por evento/canal, com dedupe_key ÚNICO: retry/repetição do
-- mesmo evento (pedido registrado, mudança de status) nunca duplica o
-- e-mail nem a mensagem. A linha também é o registro honesto do envio:
-- 'enviado', 'pendente' (fila/retry), 'falhou', 'nao_enviado' (canal
-- inativo, sem destinatário válido, sem consentimento ou desligado no
-- Personalizar) — sem fingir envio. `payload` guarda o retrato da
-- mensagem p/ o retry reenviar o mesmo conteúdo (inclui o orçamento).
-- Sem FK para orders/users de propósito: excluir pedido/conta não pode
-- travar nem apagar o histórico de envio (manual §30/§31).
CREATE TABLE external_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
CREATE INDEX idx_external_notifications_fila
  ON external_notifications (status, next_attempt_at);
CREATE INDEX idx_external_notifications_order
  ON external_notifications (order_id, created_at);
CREATE INDEX idx_external_notifications_canal_enviado
  ON external_notifications (channel, status, sent_at);
