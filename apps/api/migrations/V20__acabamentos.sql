-- V20 — acabamentos (Fase 1, Rodada 8B).
-- Migration versionada e imutável: depois de aplicada, nunca edite este
-- arquivo; para corrigir algo, crie a próxima migration.
--
-- Decisões da Suelen: 6A estrutura vazia, sem seed de acabamentos;
-- 7A preço só do painel da administradora (nenhum grátis inventado:
-- zero só se ela cadastrar zero); 8A prazo do item soma o MAIOR prazo
-- adicional entre os acabamentos selecionados. Acabamento fica fora
-- da faixa por quantidade e fora do desconto geral: o total do pedido
-- é subtotal − desconto + acabamentos + arte. Pedido antigo não tem
-- retrato de acabamento e continua exatamente como estava (totais 0).
-- Excluir acabamento é desativação segura; o retrato no pedido não
-- muda quando o cadastro/vínculo muda ou é desativado depois.

CREATE TABLE finishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  -- Chave interna do arquivo no R2; nunca sai em DTO.
  photo_key TEXT,
  -- URL externa opcional informada no painel (foto enviada vence).
  photo_url TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  -- linha = por linha do carrinho; unidade = por peça; m2 = por área
  -- cobrada; pedido = uma única vez no pedido.
  pricing_mode TEXT NOT NULL DEFAULT 'linha' CHECK (
    pricing_mode IN ('linha', 'unidade', 'm2', 'pedido')
  ),
  -- Obrigatório no cadastro (>= 0): nenhum preço nasce inventado.
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  additional_days INTEGER NOT NULL DEFAULT 0 CHECK (additional_days >= 0),
  quantity_enabled INTEGER NOT NULL DEFAULT 0 CHECK (quantity_enabled IN (0, 1)),
  min_quantity_per_unit INTEGER CHECK (
    min_quantity_per_unit IS NULL OR min_quantity_per_unit >= 1
  ),
  max_quantity_per_unit INTEGER CHECK (
    max_quantity_per_unit IS NULL OR max_quantity_per_unit >= 1
  ),
  default_quantity_per_unit INTEGER CHECK (
    default_quantity_per_unit IS NULL OR default_quantity_per_unit >= 1
  ),
  created_by_id INTEGER REFERENCES users(id),
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (
    max_quantity_per_unit IS NULL
    OR min_quantity_per_unit IS NULL
    OR max_quantity_per_unit >= min_quantity_per_unit
  ),
  CHECK (
    default_quantity_per_unit IS NULL
    OR min_quantity_per_unit IS NULL
    OR default_quantity_per_unit >= min_quantity_per_unit
  ),
  CHECK (
    default_quantity_per_unit IS NULL
    OR max_quantity_per_unit IS NULL
    OR default_quantity_per_unit <= max_quantity_per_unit
  )
);

CREATE INDEX idx_finishes_active_sort_name
  ON finishes (active, sort_order, name);

CREATE TABLE product_finishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  finish_id INTEGER NOT NULL REFERENCES finishes(id),
  -- Vazio = produto inteiro; preenchido = somente esta variação
  -- (e substitui o vínculo do produto inteiro p/ o mesmo acabamento).
  variation_id TEXT NOT NULL DEFAULT '',
  -- Nulo = vale o preço do acabamento; preenchido = preço neste
  -- produto/variação (zero só se a administradora cadastrar zero).
  price_override_cents INTEGER CHECK (
    price_override_cents IS NULL OR price_override_cents >= 0
  ),
  required INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0, 1)),
  selection_mode TEXT NOT NULL DEFAULT 'multipla' CHECK (
    selection_mode IN ('unica', 'multipla')
  ),
  -- Grupo da seleção única; vazio = obrigatório individual, sem grupo.
  group_key TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX idx_product_finishes_product_finish_variation
  ON product_finishes (product_id, finish_id, variation_id);
CREATE INDEX idx_product_finishes_product_variation_sort
  ON product_finishes (product_id, variation_id, sort_order);
CREATE INDEX idx_product_finishes_finish
  ON product_finishes (finish_id);
CREATE INDEX idx_product_finishes_active
  ON product_finishes (active);

ALTER TABLE orders
  ADD COLUMN finishes_total_cents INTEGER NOT NULL DEFAULT 0
  CHECK (finishes_total_cents >= 0);
ALTER TABLE order_items
  ADD COLUMN finishes_total_cents INTEGER NOT NULL DEFAULT 0
  CHECK (finishes_total_cents >= 0);

-- Retrato do acabamento no item: nome/modo/preço/quantidades/área/
-- total/prazo do momento da compra. finish_id e product_finish_id são
-- referências históricas SEM chave estrangeira de propósito: mudar,
-- desativar ou excluir acabamento/vínculo/produto nunca apaga nem
-- trava o histórico do pedido já feito.
CREATE TABLE order_item_finishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  finish_id INTEGER NOT NULL,
  product_finish_id INTEGER,
  name TEXT NOT NULL,
  pricing_mode TEXT NOT NULL CHECK (
    pricing_mode IN ('linha', 'unidade', 'm2', 'pedido')
  ),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  quantity_per_unit INTEGER NOT NULL DEFAULT 1 CHECK (quantity_per_unit >= 1),
  total_quantity INTEGER NOT NULL DEFAULT 1 CHECK (total_quantity >= 0),
  -- Área cobrada total do acabamento (m² × 10.000); nula fora do m².
  charged_area_m2_x10000 INTEGER CHECK (
    charged_area_m2_x10000 IS NULL OR charged_area_m2_x10000 >= 0
  ),
  total_cents INTEGER NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  additional_days INTEGER NOT NULL DEFAULT 0 CHECK (additional_days >= 0),
  -- 1 só na ocorrência que carrega a cobrança única "por pedido".
  charged_once INTEGER NOT NULL DEFAULT 0 CHECK (charged_once IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE INDEX idx_order_item_finishes_item
  ON order_item_finishes (order_item_id);
CREATE INDEX idx_order_item_finishes_order
  ON order_item_finishes (order_id);
CREATE INDEX idx_order_item_finishes_finish
  ON order_item_finishes (finish_id);
