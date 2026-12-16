-- V15 — Passo 9 (confiabilidade): pedido atômico e sem duplicar.
-- Espelho Postgres da migration D1 de mesmo nome: chave de
-- idempotência por tentativa de finalizar, com escopo de quem
-- registrou ("u<id-do-usuario>:<chave>") e índice único parcial —
-- a mesma tentativa reenviada nunca vira dois pedidos.
ALTER TABLE orders ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX idx_orders_idempotency_key
  ON orders (idempotency_key)
  WHERE idempotency_key IS NOT NULL;
