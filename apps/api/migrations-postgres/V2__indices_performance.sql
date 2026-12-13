-- Índices para as consultas mais usadas (busca, filtros, listagens).
-- Sem índice, o SQLite lê a tabela inteira; com índice, vai direto ao registro.
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_due_date ON orders(due_date);
CREATE INDEX IF NOT EXISTS idx_orders_client_name ON orders(client_name);
CREATE INDEX IF NOT EXISTS idx_orders_custom_status ON orders(custom_status_id);
CREATE INDEX IF NOT EXISTS idx_orders_status_due ON orders(status, due_date);
CREATE INDEX IF NOT EXISTS idx_products_active_category ON products(active, category);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_order_files_order_kind ON order_files(order_id, kind);
