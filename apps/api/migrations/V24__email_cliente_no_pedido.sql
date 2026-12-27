-- V24 — retrato do e-mail do cliente no pedido (correção 27/12/2026).
-- Pedido lançado pela equipe para cliente já cadastrado guardava só a
-- ficha (customer_id), sem client_user_id nem e-mail: o detalhe mostrava
-- "não informado" e o recibo dizia SEM_CONTA_CLIENTE mesmo com conta
-- verificada. A coluna guarda o e-mail informado/selecionado na criação;
-- pedido antigo fica '' e a leitura resolve pela ficha/conta vinculada.
ALTER TABLE orders ADD COLUMN client_email TEXT NOT NULL DEFAULT '';
