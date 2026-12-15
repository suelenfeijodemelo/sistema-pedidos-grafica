-- V13 (PostgreSQL local) — Passo 8, Rodada 1: status de produção e de
-- pagamento independentes. Espelha a V13 do D1/SQLite, inclusive a
-- conversão determinística dos pedidos existentes (ver comentários e
-- domain/status.ts `migrarStatusLegado`). A coluna antiga `status` é
-- preservada como projeção de compatibilidade.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS production_status TEXT NOT NULL DEFAULT 'orcamento_enviado';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'aguardando_pagamento';

UPDATE orders SET production_status = CASE
  WHEN status IN ('aguardando_pagamento', 'pagamento_pendente_aprovacao', 'pago_50', 'pagamento_confirmado')
    THEN 'orcamento_enviado'
  WHEN status = 'pago'
    THEN CASE WHEN approved_at IS NOT NULL THEN 'pronto' ELSE 'orcamento_enviado' END
  WHEN status = 'pagamento_confirmado_final' THEN 'pronto'
  WHEN status IN ('orcamento_enviado', 'pedido_em_verificacao', 'arte_em_criacao',
                  'arte_em_aprovacao', 'arte_aprovada', 'em_producao', 'pronto',
                  'entregue', 'cancelado')
    THEN status
  ELSE 'orcamento_enviado'
END;

UPDATE orders SET payment_status = CASE
  WHEN status IN ('aguardando_pagamento', 'pagamento_pendente_aprovacao', 'pago_50')
    THEN status
  WHEN status IN ('pago', 'pagamento_confirmado_final') THEN 'pago'
  WHEN payment_final_confirmed_at IS NOT NULL OR paid_option = 'pago'
       OR (total_cents > 0 AND entry1_amount_cents >= total_cents)
    THEN 'pago'
  WHEN payment_confirmed_at IS NOT NULL OR paid_option = 'pago_50'
       OR (total_cents > 0 AND entry1_amount_cents * 2 >= total_cents)
       OR status IN ('em_producao', 'pronto', 'entregue', 'pagamento_confirmado')
    THEN 'pago_50'
  WHEN entry1_amount_cents > 0 THEN 'pagamento_pendente_aprovacao'
  WHEN status = 'pedido_em_verificacao' THEN 'pagamento_pendente_aprovacao'
  ELSE 'aguardando_pagamento'
END;

CREATE INDEX IF NOT EXISTS idx_orders_production_status ON orders (production_status);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders (payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_production_payment ON orders (production_status, payment_status);
