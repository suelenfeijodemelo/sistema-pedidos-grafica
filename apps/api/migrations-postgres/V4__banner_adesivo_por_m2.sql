-- PostgreSQL local — equivalente à V4 do D1/SQLite. Banner e adesivo por m²: largura × altura × preço do m².
-- Nunca editar V1/V2/V3. Esta migration só ADICIONA colunas e configura
-- banner/adesivo já cadastrados — não apaga nem altera pedidos existentes.
--
-- Decisão documentada: o adicional do adesivo com recorte é de
-- R$ 20,00 POR M² (não por peça), editável no cadastro do produto.
-- Valores iniciais (conferir/editar em Produtos/Tabela):
--   Banner:  o preço-base atual vira o preço por m² (padrão R$ 60,00/m²).
--   Adesivo: R$ 80,00/m² sem recorte; com recorte +R$ 20,00/m² = R$ 100,00/m²
--            (o preço antigo era por unidade pequena, não serve por m²).

ALTER TABLE products ADD COLUMN pricing_mode TEXT NOT NULL DEFAULT 'unidade';
ALTER TABLE products ADD COLUMN price_per_m2_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN supports_cut INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN cut_extra_per_m2_cents INTEGER NOT NULL DEFAULT 2000;

-- Snapshot das medidas/preços no item do pedido (pedidos antigos ficam
-- com nulo/vazio e continuam exibindo como antes). Medidas em milímetros
-- e área ×10.000 são inteiros: sem erro de arredondamento de decimal.
ALTER TABLE order_items ADD COLUMN width_mm INTEGER;
ALTER TABLE order_items ADD COLUMN height_mm INTEGER;
ALTER TABLE order_items ADD COLUMN area_m2_x10000 INTEGER;
ALTER TABLE order_items ADD COLUMN price_per_m2_cents INTEGER;
ALTER TABLE order_items ADD COLUMN cut_extra_per_m2_cents INTEGER;
ALTER TABLE order_items ADD COLUMN cut_option TEXT NOT NULL DEFAULT '';

-- Banner já cadastrado passa a ser vendido por m², herdando o preço-base
-- atual como preço do m² (se a administradora já tinha ajustado, preserva).
UPDATE products
SET pricing_mode = 'm2',
    price_per_m2_cents = base_price_cents,
    supports_cut = 0,
    cut_extra_per_m2_cents = 2000,
    sizes = '[]'
WHERE lower(name) LIKE '%banner%';

-- Adesivo já cadastrado passa a ser vendido por m², com opção de recorte.
UPDATE products
SET pricing_mode = 'm2',
    price_per_m2_cents = 8000,
    base_price_cents = 8000,
    supports_cut = 1,
    cut_extra_per_m2_cents = 2000,
    sizes = '[]'
WHERE lower(name) LIKE '%adesivo%';

-- O nome antigo embutia o recorte; agora recorte é opção no pedido.
UPDATE products
SET name = 'Adesivo',
    description = 'Adesivo personalizado vendido por m² (largura × altura). Com recorte no formato da arte: +R$ 20,00 por m².'
WHERE name = 'Adesivo com recorte';

UPDATE products
SET description = 'Banner em lona com impressão colorida, vendido por m² (largura × altura).'
WHERE lower(name) LIKE '%banner%' AND description LIKE '%simulado%';
