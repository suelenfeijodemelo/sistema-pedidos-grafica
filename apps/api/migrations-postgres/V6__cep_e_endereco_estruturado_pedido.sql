-- PostgreSQL local — equivalente à V6 do D1/SQLite.
-- CEP + endereço estruturado no pedido (consulta ViaCEP no servidor).
-- Nunca editar V1..V5. Só ADICIONA colunas com padrão vazio; pedidos
-- antigos continuam válidos (cep/número/referência vazios) e o texto
-- livre de `address` não é alterado.

ALTER TABLE orders ADD COLUMN cep TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN address_number TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN address_reference TEXT NOT NULL DEFAULT '';
