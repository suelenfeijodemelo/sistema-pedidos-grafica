-- Notificações internas por perfil + índices de concorrência.
-- Nunca editar V1..V4. Só ADICIONA tabela/índices; não apaga dados.
--
-- Uma linha por destinatário: a visibilidade é decidida no servidor ao
-- gerar (admin vê tudo; atendente vê pedidos que atende ou sem atendente;
-- cliente só os próprios). dedupe_key evita duplicar o mesmo evento
-- (ex.: "atrasado" gerado várias vezes pelo polling) para o mesmo usuário.

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  order_id INTEGER,
  actor_name TEXT NOT NULL DEFAULT '',
  dedupe_key TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe
  ON notifications (user_id, dedupe_key);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
  ON notifications (user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_order
  ON notifications (order_id);

-- Índices para os fluxos quentes com muitos usuários simultâneos.
CREATE INDEX IF NOT EXISTS idx_orders_attendant ON orders (attendant_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_customers_user ON customers (user_id);
CREATE INDEX IF NOT EXISTS idx_customers_name_whatsapp ON customers (name, whatsapp);
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users (role, id);
