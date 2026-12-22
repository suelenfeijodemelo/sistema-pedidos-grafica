-- V19 — faixas de preço por quantidade e área mínima (Fase 1, Rodada 8A).
-- Migration versionada e imutável: depois de aplicada, nunca edite este
-- arquivo; para corrigir algo, crie a próxima migration.
--
-- Decisões da Suelen: faixa é percentual de desconto sobre o
-- unitário/peça já configurado (1A); linhas iguais somam para a faixa
-- (2A); item com faixa aplicada sai do desconto geral, salvo
-- interruptor do produto (3A); área mínima é cobrança mínima por peça,
-- sem recusar a medida (4A); área exata, sem arredondamento novo (5A).
-- Produto sem faixa e sem mínimo continua exatamente como antes.
-- Pedido antigo preserva valores: o desconto antigo era só o geral,
-- por isso ele é copiado para global_discount_cents.

CREATE TABLE product_price_tiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  -- Vazio = produto inteiro; preenchido = somente esta variação.
  variation_id TEXT NOT NULL DEFAULT '',
  min_quantity INTEGER NOT NULL CHECK (min_quantity >= 1),
  -- Centésimos de ponto percentual: 750 = 7,50%; teto de segurança 90%.
  discount_percent_x100 INTEGER NOT NULL CHECK (
    discount_percent_x100 >= 0 AND discount_percent_x100 <= 9000
  ),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  starts_on TEXT,
  ends_on TEXT,
  created_by_id INTEGER REFERENCES users(id),
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (starts_on IS NULL OR ends_on IS NULL OR starts_on <= ends_on)
);

CREATE INDEX idx_product_price_tiers_product_variation_quantity
  ON product_price_tiers (product_id, variation_id, min_quantity);
CREATE INDEX idx_product_price_tiers_active_validity
  ON product_price_tiers (active, starts_on, ends_on);

ALTER TABLE products ADD COLUMN min_area_m2_x10000 INTEGER;
ALTER TABLE products ADD COLUMN min_width_mm INTEGER;
ALTER TABLE products ADD COLUMN min_height_mm INTEGER;
ALTER TABLE products ADD COLUMN global_discount_with_price_tiers INTEGER NOT NULL DEFAULT 0;

ALTER TABLE orders ADD COLUMN tier_discount_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN global_discount_cents INTEGER NOT NULL DEFAULT 0;
UPDATE orders SET global_discount_cents = discount_cents;

ALTER TABLE order_items ADD COLUMN base_unit_price_cents INTEGER;
ALTER TABLE order_items ADD COLUMN price_tier_min_quantity INTEGER;
ALTER TABLE order_items ADD COLUMN price_tier_discount_percent_x100 INTEGER NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN price_tier_counted_quantity INTEGER;
ALTER TABLE order_items ADD COLUMN price_tier_discount_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN charged_area_m2_x10000 INTEGER;
ALTER TABLE order_items ADD COLUMN min_area_m2_x10000 INTEGER;
ALTER TABLE order_items ADD COLUMN min_width_mm INTEGER;
ALTER TABLE order_items ADD COLUMN min_height_mm INTEGER;

UPDATE order_items
SET base_unit_price_cents = unit_price_cents,
    charged_area_m2_x10000 = area_m2_x10000;
