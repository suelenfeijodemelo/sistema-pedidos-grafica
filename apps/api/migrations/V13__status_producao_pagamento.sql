-- V13 — Passo 8, Rodada 1: separar status de produção do status de pagamento.
--
-- Antes um único `status` misturava as duas coisas: "em produção"
-- escondia "pago 50%" e vice-versa. Agora o pedido tem dois eixos
-- independentes:
--   production_status: orcamento_enviado, pedido_em_verificacao,
--     arte_em_criacao, arte_em_aprovacao, arte_aprovada, em_producao,
--     pronto, entregue, cancelado
--   payment_status: aguardando_pagamento,
--     pagamento_pendente_aprovacao, pago_50, pago
-- A coluna antiga `status` é PRESERVADA (histórico e compatibilidade
-- com filtros/notificações antigos) e passa a ser projeção dos eixos.
-- Status personalizado (custom_status_id) continua sendo rótulo da
-- equipe sobre a produção, sem apagar nenhum eixo.
--
-- Conversão dos pedidos existentes (determinística, espelhada em
-- domain/status.ts `migrarStatusLegado` e coberta por teste):
-- - status de produção antigo -> production_status; pagamento derivado
--   dos valores/carimbos: pago se confirmação final, opção "pago" ou
--   1ª entrada cobre o total; pago_50 se sinal confirmado/registrado
--   ou produção já passou da trava (em produção/pronto/entregue);
--   pendente de aprovação se há valor abaixo do sinal; aguardando se
--   nada consta;
-- - aguardando/pendente/pago_50 -> payment_status igual, produção em
--   orçamento enviado (ainda não entrou em verificação);
-- - pago -> payment_status pago; produção pronto se a arte já estava
--   aprovada (aguardando confirmação final), senão orçamento enviado;
-- - pagamento_confirmado (sinal) -> produção orçamento, pagamento
--   pago_50 (ou pago se o total já consta na 1ª entrada);
-- - pagamento_confirmado_final -> produção pronto, pagamento pago;
-- - pedido_em_verificacao mantém a produção e deriva o pagamento
--   (zerado vira pendente de aprovação: arte contratada/manual
--   aguardando conferência);
-- - cancelado/entregue mantêm a produção e derivam o pagamento dos
--   valores, sem inventar pagamento que não consta.
ALTER TABLE orders ADD COLUMN production_status TEXT NOT NULL DEFAULT 'orcamento_enviado';
ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'aguardando_pagamento';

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

CREATE INDEX idx_orders_production_status ON orders (production_status);
CREATE INDEX idx_orders_payment_status ON orders (payment_status);
CREATE INDEX idx_orders_production_payment ON orders (production_status, payment_status);
