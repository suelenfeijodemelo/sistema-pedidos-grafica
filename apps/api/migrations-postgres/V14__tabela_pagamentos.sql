-- V14 (PostgreSQL local) — Passo 8, Rodada 2: tabela de pagamentos.
-- Espelha a V14 do D1/SQLite: cada pagamento é uma linha (pendente/
-- confirmado/estornado), só confirmado conta como pago/a receber, e
-- cada entrada já registrada vira pagamento confirmado sem inventar
-- pagamento onde a entrada era zerada. Ver comentários da V14 do D1.
--
-- Antes o pagamento morava em duas entradas fixas no pedido
-- (entry1/entry2). Agora cada pagamento é uma linha própria, com
-- valor em centavos, forma, parcelas/juros, situação
-- pendente/confirmado/estornado, datas e quem confirmou/estornou.
-- Um pedido aceita várias parcelas e formas misturadas (ex.: R$ 100,00
-- no Pix + R$ 100,00 em dinheiro na retirada).
--
-- Regra central: "pago" e "a receber"/falta pagar vêm SOMENTE dos
-- pagamentos confirmados. Pendente é o que o cliente informou e a
-- equipe ainda vai conferir (não conta como pago). Estornado sai da
-- conta, mas continua no histórico (nunca é apagado).
--
-- Migração dos pedidos atuais (antes/depois):
-- - cada entrada já registrada (entry1/entry2 > 0) vira UMA linha de
--   pagamento confirmado, com o mesmo valor, forma, parcelas e juros;
-- - entrada zerada NÃO vira pagamento (nada é inventado);
-- - as colunas entry1/entry2 são preservadas como projeção legada
--   para a tela atual continuar mostrando as duas entradas;
-- - payment_status é recalculado da soma confirmada: total = pago;
--   50% ou mais = pago_50; confirmado abaixo do sinal = pagamento
--   pendente de aprovação; sem pagamento, preserva pendente/aguardando
--   que o pedido já tinha;
-- - carimbos de confirmação acompanham a soma: sinal só com 50% ou
--   mais confirmado, confirmação final só com o total confirmado.
-- Exemplo: total R$ 200,00 com 1ª entrada R$ 30,00 e 2ª R$ 50,00 vira
-- dois pagamentos confirmados (30 + 50), pago R$ 80,00, falta pagar
-- R$ 120,00 e status pagamento pendente de aprovação (abaixo de 50%).
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  method TEXT NOT NULL DEFAULT 'Pix',
  installments INTEGER NOT NULL DEFAULT 1,
  interest_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'confirmado', 'estornado')),
  origin TEXT NOT NULL DEFAULT 'equipe',
  legacy_entry INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  created_by_id INTEGER,
  created_by_name TEXT NOT NULL DEFAULT '',
  confirmed_by_id INTEGER,
  confirmed_by_name TEXT,
  confirmed_at TEXT,
  reversed_by_id INTEGER,
  reversed_by_name TEXT,
  reversed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_order_status ON payments (order_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_order_created ON payments (order_id, created_at);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status);

-- 1ª entrada registrada -> pagamento confirmado.
INSERT INTO payments (
  order_id, amount_cents, method, installments, interest_cents, status,
  origin, legacy_entry, notes, created_by_name,
  confirmed_by_name, confirmed_at, created_at, updated_at
)
SELECT
  id,
  entry1_amount_cents,
  CASE WHEN entry1_method <> '' THEN entry1_method
       WHEN payment_method <> '' THEN payment_method
       ELSE 'Não informada' END,
  entry1_installments,
  entry1_interest_cents,
  'confirmado',
  'migracao',
  1,
  'Migrado da 1ª entrada do pedido (V14).',
  attendant_name,
  COALESCE(payment_confirmed_by, 'Migração das entradas (V14)'),
  COALESCE(payment_confirmed_at, created_at),
  created_at,
  updated_at
FROM orders
WHERE entry1_amount_cents > 0;

-- 2ª entrada registrada -> pagamento confirmado.
INSERT INTO payments (
  order_id, amount_cents, method, installments, interest_cents, status,
  origin, legacy_entry, notes, created_by_name,
  confirmed_by_name, confirmed_at, created_at, updated_at
)
SELECT
  id,
  entry2_amount_cents,
  CASE WHEN entry2_method <> '' THEN entry2_method
       WHEN payment_method <> '' THEN payment_method
       ELSE 'Não informada' END,
  entry2_installments,
  entry2_interest_cents,
  'confirmado',
  'migracao',
  2,
  'Migrado da 2ª entrada do pedido (V14).',
  attendant_name,
  COALESCE(payment_final_confirmed_by, payment_confirmed_by, 'Migração das entradas (V14)'),
  COALESCE(payment_final_confirmed_at, payment_confirmed_at, created_at),
  created_at,
  updated_at
FROM orders
WHERE entry2_amount_cents > 0;

-- Status de pagamento recalculado só da soma confirmada.
UPDATE orders SET payment_status = CASE
  WHEN total_cents > 0 AND COALESCE((
    SELECT SUM(amount_cents) FROM payments
    WHERE payments.order_id = orders.id AND payments.status = 'confirmado'
  ), 0) >= total_cents THEN 'pago'
  WHEN total_cents > 0 AND COALESCE((
    SELECT SUM(amount_cents) FROM payments
    WHERE payments.order_id = orders.id AND payments.status = 'confirmado'
  ), 0) * 2 >= total_cents THEN 'pago_50'
  WHEN COALESCE((
    SELECT SUM(amount_cents) FROM payments
    WHERE payments.order_id = orders.id AND payments.status = 'confirmado'
  ), 0) > 0 THEN 'pagamento_pendente_aprovacao'
  WHEN payment_status = 'pagamento_pendente_aprovacao'
    THEN 'pagamento_pendente_aprovacao'
  ELSE 'aguardando_pagamento'
END;

-- Carimbos acompanham a soma confirmada (prazo só conta com sinal
-- confirmado de verdade; confirmação final só com o total).
UPDATE orders SET
  payment_confirmed_at = CASE
    WHEN total_cents > 0 AND COALESCE((
      SELECT SUM(amount_cents) FROM payments
      WHERE payments.order_id = orders.id AND payments.status = 'confirmado'
    ), 0) * 2 >= total_cents
      THEN COALESCE(payment_confirmed_at, created_at)
    ELSE NULL
  END,
  payment_confirmed_by = CASE
    WHEN total_cents > 0 AND COALESCE((
      SELECT SUM(amount_cents) FROM payments
      WHERE payments.order_id = orders.id AND payments.status = 'confirmado'
    ), 0) * 2 >= total_cents
      THEN COALESCE(payment_confirmed_by, 'Migração das entradas (V14)')
    ELSE NULL
  END,
  payment_final_confirmed_at = CASE
    WHEN total_cents > 0 AND COALESCE((
      SELECT SUM(amount_cents) FROM payments
      WHERE payments.order_id = orders.id AND payments.status = 'confirmado'
    ), 0) >= total_cents
      THEN COALESCE(payment_final_confirmed_at, payment_confirmed_at, created_at)
    ELSE NULL
  END,
  payment_final_confirmed_by = CASE
    WHEN total_cents > 0 AND COALESCE((
      SELECT SUM(amount_cents) FROM payments
      WHERE payments.order_id = orders.id AND payments.status = 'confirmado'
    ), 0) >= total_cents
      THEN COALESCE(payment_final_confirmed_by, payment_confirmed_by, 'Migração das entradas (V14)')
    ELSE NULL
  END;
