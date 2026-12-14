-- V12 — Ficha de cliente arquivada (conta excluída).
--
-- Bug relatado pela Suelen (manual §32): em Registrar pedido, a lista
-- "Cliente já cadastrado" mostrava clientes já excluídos. Causa: a
-- exclusão segura (V10/§30) preserva a ficha p/ histórico com
-- user_id NULL — idêntica a um cliente de balcão sem conta — e nada
-- distinguia uma da outra. Agora, excluir a conta carimba
-- `archived_at` na ficha: ela continua na aba Clientes como histórico
-- (sinalizada, reativável pela adm), mas sai da seleção p/ novo
-- pedido e não recebe pedido novo.
ALTER TABLE customers ADD COLUMN archived_at TEXT;
CREATE INDEX idx_customers_archived ON customers (archived_at);
