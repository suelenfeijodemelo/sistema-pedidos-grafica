-- V12 (PostgreSQL local) — Ficha de cliente arquivada (conta excluída).
-- Espelha a V12 do D1/SQLite: `archived_at` distingue a ficha histórica
-- de conta excluída do cliente de balcão sem conta (manual §32).
ALTER TABLE customers ADD COLUMN IF NOT EXISTS archived_at TEXT;
CREATE INDEX IF NOT EXISTS idx_customers_archived ON customers (archived_at);
