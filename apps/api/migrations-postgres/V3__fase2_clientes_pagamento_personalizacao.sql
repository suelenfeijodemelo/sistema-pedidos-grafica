-- PostgreSQL local — equivalente à V3 do D1/SQLite. Fase 2: clientes cadastrados, duas entradas, parcelas, arte, entrega/retirada,
-- variações com foto/descrição/prazo, personalização, LGPD. Nunca editar V1/V2.
ALTER TABLE users ADD COLUMN document TEXT;
ALTER TABLE users ADD COLUMN address TEXT;
ALTER TABLE users ADD COLUMN birth_date TEXT;
ALTER TABLE users ADD COLUMN marital_status TEXT;
ALTER TABLE users ADD COLUMN person_type TEXT;
ALTER TABLE users ADD COLUMN lgpd_accepted_at TEXT;
ALTER TABLE users ADD COLUMN lgpd_version TEXT;

ALTER TABLE products ADD COLUMN production_days INTEGER NOT NULL DEFAULT 7;
ALTER TABLE products ADD COLUMN variations TEXT NOT NULL DEFAULT '[]';
-- Retirar a tarja "simulado" dos produtos/tabela (pedido da Suelen).
UPDATE products SET simulated = 0;

CREATE TABLE customers (
  id SERIAL PRIMARY KEY,
  user_id INTEGER UNIQUE REFERENCES users(id),
  name TEXT NOT NULL,
  whatsapp TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  document TEXT NOT NULL DEFAULT '',
  birth_date TEXT,
  marital_status TEXT,
  person_type TEXT,
  created_at TEXT NOT NULL DEFAULT ((now() at time zone 'utc')::text),
  updated_at TEXT NOT NULL DEFAULT ((now() at time zone 'utc')::text)
);
CREATE INDEX idx_customers_name ON customers(name);
CREATE INDEX idx_customers_whatsapp ON customers(whatsapp);

CREATE TABLE pickup_points (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT ((now() at time zone 'utc')::text)
);

CREATE TABLE lgpd_acceptances (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  version TEXT NOT NULL,
  accepted_at TEXT NOT NULL DEFAULT ((now() at time zone 'utc')::text)
);
CREATE INDEX idx_lgpd_user ON lgpd_acceptances(user_id);

ALTER TABLE orders ADD COLUMN customer_id INTEGER REFERENCES customers(id);
ALTER TABLE orders ADD COLUMN entry1_amount_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN entry1_method TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN entry1_installments INTEGER NOT NULL DEFAULT 1;
ALTER TABLE orders ADD COLUMN entry1_interest_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN entry2_amount_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN entry2_method TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN entry2_installments INTEGER NOT NULL DEFAULT 1;
ALTER TABLE orders ADD COLUMN entry2_interest_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN interest_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN amount_due_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN delivery_type TEXT NOT NULL DEFAULT 'entrega';
ALTER TABLE orders ADD COLUMN pickup_point_id INTEGER REFERENCES pickup_points(id);
ALTER TABLE orders ADD COLUMN pickup_point_name TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN art_option TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN art_fee_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN production_days INTEGER;
CREATE INDEX idx_orders_customer ON orders(customer_id);

ALTER TABLE order_items ADD COLUMN variation_label TEXT NOT NULL DEFAULT '';
ALTER TABLE order_items ADD COLUMN production_days INTEGER;

-- Backfill seguro (sem apagar nada): clientes a partir de usuários cliente e
-- dos pedidos existentes; entradas a partir do sinal/opção já pagos.
INSERT INTO customers (user_id, name, whatsapp, document, address, birth_date, marital_status, person_type)
  SELECT id, name, COALESCE(whatsapp,''), COALESCE(document,''), COALESCE(address,''), birth_date, marital_status, person_type
  FROM users WHERE role='cliente' ON CONFLICT (user_id) DO NOTHING;
INSERT INTO customers (name, whatsapp, address, document)
  SELECT client_name, whatsapp, MAX(address), MAX(document) FROM orders o
  WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.name=o.client_name AND c.whatsapp=o.whatsapp)
  GROUP BY client_name, whatsapp;
UPDATE orders SET customer_id = (SELECT id FROM customers WHERE customers.user_id = orders.client_user_id)
  WHERE client_user_id IS NOT NULL AND customer_id IS NULL;
UPDATE orders SET customer_id = (SELECT id FROM customers WHERE customers.name=orders.client_name AND customers.whatsapp=orders.whatsapp LIMIT 1)
  WHERE customer_id IS NULL;
UPDATE orders SET
  entry1_amount_cents = CASE WHEN paid_option='pago' THEN total_cents WHEN paid_option='pago_50' THEN CAST(ROUND(total_cents/2.0) AS INTEGER) ELSE 0 END,
  entry2_amount_cents = CASE WHEN paid_option='pago' THEN 0 WHEN paid_option='pago_50' THEN total_cents - CAST(ROUND(total_cents/2.0) AS INTEGER) ELSE total_cents END,
  entry1_method = CASE WHEN paid_option='' THEN '' ELSE payment_method END,
  entry2_method = CASE WHEN paid_option='pago' THEN '' ELSE payment_method END,
  amount_due_cents = total_cents;
