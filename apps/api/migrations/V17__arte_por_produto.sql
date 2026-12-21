-- V17 — arte por produto (Fase 1/Fase 2, Rodada 5).
-- Migration versionada e imutável: depois de aplicada, nunca edite este
-- arquivo; para corrigir algo, crie a próxima migration.
--
-- Cada produto passa a ter seu valor de criação de arte, editável pela
-- administradora no painel/cadastro. Existentes nascem em R$ 40,00
-- (4000 centavos), o valor fixo anterior, para nenhum preço mudar
-- sozinho; 0 significa arte grátis. O retrato em order_items guarda o
-- valor cobrado em cada linha do carrinho: mudar o painel depois não
-- altera pedido antigo. Pedidos antigos ficam com retrato 0 e seguem
-- mostrando o total de arte já gravado em orders.art_fee_cents.
ALTER TABLE products ADD COLUMN art_fee_cents INTEGER NOT NULL DEFAULT 4000;
ALTER TABLE order_items ADD COLUMN art_fee_cents INTEGER NOT NULL DEFAULT 0;
