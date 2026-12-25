-- V21 — status simplificado do cliente, pedidos abandonados e
-- recuperação de pagamento (Fase 2, itens 4.3 + 4.5 + 4.6).
-- Migration versionada e imutável: depois de aplicada, nunca edite
-- este arquivo; para corrigir algo, crie a próxima migration.
--
-- O status simplificado é derivado dos eixos existentes e não precisa
-- de coluna. Esta migration só guarda o carimbo auditável de abandono,
-- quem/quando recuperou manualmente e o opt-out de recuperação.
-- Nenhum backfill é inventado: pedido antigo nasce com os campos
-- nulos e é classificado pela data real de criação/recuperação.

ALTER TABLE orders ADD COLUMN abandoned_at TEXT;
ALTER TABLE orders ADD COLUMN abandoned_recovered_at TEXT;
ALTER TABLE orders ADD COLUMN abandoned_recovered_by_id INTEGER REFERENCES users(id);
ALTER TABLE orders ADD COLUMN abandoned_recovered_by_name TEXT;
ALTER TABLE orders ADD COLUMN recovery_opt_out_at TEXT;
ALTER TABLE orders ADD COLUMN recovery_opt_out_by_id INTEGER REFERENCES users(id);
ALTER TABLE orders ADD COLUMN recovery_opt_out_by_name TEXT;

ALTER TABLE customers ADD COLUMN recovery_opt_out_at TEXT;
ALTER TABLE customers ADD COLUMN recovery_opt_out_by_id INTEGER REFERENCES users(id);
ALTER TABLE customers ADD COLUMN recovery_opt_out_by_name TEXT;

ALTER TABLE users ADD COLUMN recovery_opt_out_at TEXT;
ALTER TABLE users ADD COLUMN recovery_opt_out_by_id INTEGER REFERENCES users(id);
ALTER TABLE users ADD COLUMN recovery_opt_out_by_name TEXT;

CREATE INDEX idx_orders_abandoned_recovery
  ON orders (abandoned_at, production_status, created_at);
CREATE INDEX idx_orders_recovery_candidates
  ON orders (production_status, payment_status, created_at);
