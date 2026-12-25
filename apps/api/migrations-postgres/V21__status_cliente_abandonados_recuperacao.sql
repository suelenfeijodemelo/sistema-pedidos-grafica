-- V21 (PostgreSQL local) — status simplificado do cliente, pedidos
-- abandonados e recuperação de pagamento (Fase 2, itens 4.3 + 4.5 +
-- 4.6). Espelha a V21 do D1/SQLite: status do cliente derivado dos
-- eixos, carimbo auditável de abandono/recuperação e opt-out por
-- pedido, ficha e conta. Sem backfill inventado.

ALTER TABLE orders ADD COLUMN IF NOT EXISTS abandoned_at TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS abandoned_recovered_at TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS abandoned_recovered_by_id INTEGER REFERENCES users(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS abandoned_recovered_by_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS recovery_opt_out_at TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS recovery_opt_out_by_id INTEGER REFERENCES users(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS recovery_opt_out_by_name TEXT;

ALTER TABLE customers ADD COLUMN IF NOT EXISTS recovery_opt_out_at TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS recovery_opt_out_by_id INTEGER REFERENCES users(id);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS recovery_opt_out_by_name TEXT;

ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_opt_out_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_opt_out_by_id INTEGER REFERENCES users(id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_opt_out_by_name TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_abandoned_recovery
  ON orders (abandoned_at, production_status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_recovery_candidates
  ON orders (production_status, payment_status, created_at);
