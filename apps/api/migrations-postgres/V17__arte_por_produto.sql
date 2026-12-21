-- V17 (PostgreSQL local) — arte por produto. Espelha a V17 do
-- D1/SQLite: valor de criação de arte por produto (existentes em
-- R$ 40,00; 0 = grátis) e retrato do valor cobrado em cada item do
-- pedido, sem alterar pedidos antigos.
ALTER TABLE products ADD COLUMN IF NOT EXISTS art_fee_cents INTEGER NOT NULL DEFAULT 4000;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS art_fee_cents INTEGER NOT NULL DEFAULT 0;
