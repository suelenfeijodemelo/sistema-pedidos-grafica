-- V15 — Passo 9 (confiabilidade): pedido atômico e sem duplicar.
--
-- A tela gera uma chave de idempotência por tentativa de finalizar e
-- reenvia a MESMA chave se a internet cair ou a pessoa tocar duas
-- vezes. O servidor guarda a chave com o escopo de quem registrou
-- (formato interno "u<id-do-usuario>:<chave>") e o índice único abaixo
-- garante no banco que a mesma tentativa nunca vira dois pedidos:
-- o reenvio devolve o pedido já criado.
--
-- Pedidos antigos e registros sem chave ficam com NULL — índice
-- parcial ignora NULL, então nada muda para eles.
-- A gravação em si (pedido + itens + pagamento inicial) passa a ser
-- um único batch transacional no código (D1 batch / transação local):
-- tudo junto ou nada, sem pedido pela metade.
ALTER TABLE orders ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX idx_orders_idempotency_key
  ON orders (idempotency_key)
  WHERE idempotency_key IS NOT NULL;
