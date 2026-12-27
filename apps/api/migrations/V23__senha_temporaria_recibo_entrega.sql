-- V23 — senha temporária/redefinição pela administradora e recibo de
-- entrega/retirada (Fase 3, Rodada 3B).
-- Aditiva e sem backfill inventado: conta/pedido antigos nascem com
-- must_change_password = 0 e campos de entrega nulos. Depois de
-- aplicada, nunca edite este arquivo; crie a próxima migration.

-- Senha definida por outra pessoa (criação administrativa ou
-- redefinição no painel) é temporária: a conta só usa o sistema
-- depois de trocar por uma senha própria. password_changed_at guarda
-- quando a senha atual foi definida (nulo nas contas antigas).
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0
  CHECK (must_change_password IN (0, 1));
ALTER TABLE users ADD COLUMN password_changed_at TEXT;

-- Recibo de entrega/retirada: cada versão é um retrato imutável do
-- pedido no momento da entrega (snapshot_json + hash), com assinatura
-- e PDF guardados por referência (R2). Correção gera nova versão e
-- aponta supersedes_id para a anterior; só uma versão fica 'vigente'
-- por pedido (índice único parcial abaixo). idempotency_key única
-- impede recibo duplicado no reenvio da mesma tentativa.
CREATE TABLE order_receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  version INTEGER NOT NULL CHECK (version >= 1),
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  request_hash TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  snapshot_hash TEXT NOT NULL,
  verification_code TEXT NOT NULL,
  signature_json TEXT,
  signature_hash TEXT,
  pdf_r2_key TEXT,
  pdf_hash TEXT,
  pdf_size_bytes INTEGER CHECK (pdf_size_bytes IS NULL OR pdf_size_bytes >= 0),
  -- Nulo = não registrado (recibo retroativo sem data informada).
  delivered_at TEXT,
  delivered_by_id INTEGER REFERENCES users(id),
  delivered_by_name TEXT NOT NULL DEFAULT '',
  -- Nulo = não registrado (recibo retroativo sem recebedor).
  receiver_name TEXT,
  receiver_document_masked TEXT,
  delivery_type TEXT NOT NULL,
  pickup_point_name TEXT,
  pickup_point_address TEXT,
  signed_at TEXT,
  generated_at TEXT NOT NULL,
  supersedes_id INTEGER REFERENCES order_receipts(id),
  correction_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_order_receipts_order_version
  ON order_receipts (order_id, version);
CREATE UNIQUE INDEX idx_order_receipts_vigente
  ON order_receipts (order_id) WHERE status = 'vigente';
CREATE INDEX idx_order_receipts_order_status
  ON order_receipts (order_id, status);
CREATE INDEX idx_order_receipts_verification_code
  ON order_receipts (verification_code);

-- Retrato da entrega vigente no próprio pedido (leitura rápida da
-- lista/detalhe sem abrir o recibo). Documento só mascarado.
ALTER TABLE orders ADD COLUMN delivered_at TEXT;
ALTER TABLE orders ADD COLUMN delivered_by_id INTEGER REFERENCES users(id);
ALTER TABLE orders ADD COLUMN delivered_by_name TEXT;
ALTER TABLE orders ADD COLUMN receiver_name TEXT;
ALTER TABLE orders ADD COLUMN receiver_document_masked TEXT;
ALTER TABLE orders ADD COLUMN delivery_receipt_current_id INTEGER
  REFERENCES order_receipts(id);
CREATE INDEX idx_orders_delivered_at ON orders (delivered_at);

-- Auditoria de segurança (ex.: redefinição de senha pela
-- administradora): SEM chave estrangeira de propósito, para o
-- histórico sobreviver à exclusão de contas. Nunca guarda senha nem
-- documento — só quem fez, em quem, como confirmou a identidade e o
-- motivo informado.
CREATE TABLE security_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  actor_name TEXT NOT NULL DEFAULT '',
  target_id INTEGER,
  target_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  identity_method TEXT,
  reason TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_security_audit_created
  ON security_audit_log (created_at, id);
CREATE INDEX idx_security_audit_target
  ON security_audit_log (target_id, created_at);
CREATE INDEX idx_security_audit_action
  ON security_audit_log (action, created_at);
