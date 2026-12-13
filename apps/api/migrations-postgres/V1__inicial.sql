-- PostgreSQL local — equivalente à V1 do D1/SQLite (produção).
-- Valores monetários em CENTAVOS (inteiro).
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'atendente', 'cliente')),
  can_delete INTEGER NOT NULL DEFAULT 0,
  whatsapp TEXT,
  created_at TEXT NOT NULL DEFAULT (now() at time zone 'utc')::text
);
CREATE TABLE products (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Geral',
  description TEXT NOT NULL DEFAULT '',
  base_price_cents INTEGER NOT NULL DEFAULT 0,
  sizes TEXT NOT NULL DEFAULT '[]',
  color_options TEXT NOT NULL DEFAULT '[]',
  photo_key TEXT,
  template_key TEXT,
  template_name TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  simulated INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (now() at time zone 'utc')::text
);
CREATE TABLE custom_statuses (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#7c3aed',
  created_at TEXT NOT NULL DEFAULT (now() at time zone 'utc')::text
);
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  client_user_id INTEGER REFERENCES users(id),
  client_name TEXT NOT NULL,
  whatsapp TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  document TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'A combinar',
  status TEXT NOT NULL DEFAULT 'arte_em_aprovacao',
  custom_status_id INTEGER REFERENCES custom_statuses(id),
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  deposit_percent INTEGER NOT NULL DEFAULT 50,
  paid_option TEXT NOT NULL DEFAULT '',
  due_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  attendant_id INTEGER REFERENCES users(id),
  attendant_name TEXT NOT NULL DEFAULT '',
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (now() at time zone 'utc')::text,
  updated_at TEXT NOT NULL DEFAULT (now() at time zone 'utc')::text
);
CREATE TABLE order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id),
  product_name TEXT NOT NULL,
  size TEXT NOT NULL DEFAULT '',
  colors INTEGER NOT NULL DEFAULT 1,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE order_files (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  uploaded_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (now() at time zone 'utc')::text
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_client ON orders(client_user_id);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_files_order ON order_files(order_id);
