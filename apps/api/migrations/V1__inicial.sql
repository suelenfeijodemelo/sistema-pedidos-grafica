-- Sistema de Pedidos CardGraf SG — estrutura inicial do banco (D1/SQLite)
-- Valores monetários são guardados em CENTAVOS (inteiro), para não ter
-- erro de arredondamento com número decimal. Ex.: R$ 66,50 = 6650.

CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'atendente', 'cliente')),
  can_delete INTEGER NOT NULL DEFAULT 0,
  whatsapp TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Geral',
  description TEXT NOT NULL DEFAULT '',
  -- Preço-base unitário em centavos (tamanho P / 1 cor, quando aplicável)
  base_price_cents INTEGER NOT NULL DEFAULT 0,
  -- Opções em JSON: tamanhos com multiplicador e cores com multiplicador
  -- Ex.: sizes = [{"label":"PP","factor":0.85},{"label":"P","factor":1},...]
  sizes TEXT NOT NULL DEFAULT '[]',
  color_options TEXT NOT NULL DEFAULT '[]',
  photo_key TEXT,
  template_key TEXT,
  template_name TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  simulated INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE custom_statuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#7c3aed',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  client_user_id INTEGER REFERENCES users(id),
  client_name TEXT NOT NULL,
  whatsapp TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  document TEXT NOT NULL DEFAULT '', -- CPF/CNPJ opcional
  payment_method TEXT NOT NULL DEFAULT 'A combinar',
  -- Status fixo OU personalizado (custom_status_id preenchido)
  status TEXT NOT NULL DEFAULT 'arte_em_aprovacao',
  custom_status_id INTEGER REFERENCES custom_statuses(id),
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  deposit_percent INTEGER NOT NULL DEFAULT 50,
  paid_option TEXT NOT NULL DEFAULT '', -- '', 'pago_50', 'pago'
  due_date TEXT, -- prazo de entrega (AAAA-MM-DD)
  notes TEXT NOT NULL DEFAULT '',
  attendant_id INTEGER REFERENCES users(id),
  attendant_name TEXT NOT NULL DEFAULT '',
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  -- layout_aprovacao | producao | comprovante
  kind TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  uploaded_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_client ON orders(client_user_id);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_files_order ON order_files(order_id);
