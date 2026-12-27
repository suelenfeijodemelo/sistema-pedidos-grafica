-- V24 (PostgreSQL local) — retrato do e-mail do cliente no pedido.
-- Mesmo conteúdo da V24 do D1: pedido antigo fica '' e a leitura
-- resolve o e-mail pela ficha/conta vinculada, sem backfill inventado.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_email TEXT NOT NULL DEFAULT '';
