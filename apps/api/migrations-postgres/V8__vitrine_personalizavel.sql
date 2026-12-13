-- PostgreSQL local — equivalente à V8 do D1/SQLite.
-- Vitrine personalizável da página inicial (faixa de mensagens, banners,
-- seções de produtos, categorias redondas e selos de confiança).
-- Nunca editar V1..V7.
--
-- A configuração da vitrine NÃO ganha tabela nova: ela mora como JSON no
-- campo `vitrine` da aparência já salva em `settings`
-- (chave `aparencia_fase2`), com padrões/tetos/normalização no código
-- (domain/vitrine.ts + dto/config.dto.ts). Aparência antiga sem o campo
-- continua válida e ganha os padrões na leitura — nenhum dado é apagado
-- ou reescrito por esta migration. As imagens enviadas do aparelho para
-- a vitrine também reusam `settings` (chaves `aparencia_imagem_vitrine-*`,
-- teto de 180 KiB por imagem em domain/imagem-aparencia.ts).
--
-- O único DDL é o índice que acelera a montagem da vitrine e o seletor
-- de produtos/categorias da personalização: produtos ATIVOS agrupados
-- por categoria e ordenados por nome, sem varrer a tabela inteira.
-- Sintaxe válida nos dois bancos (CREATE INDEX IF NOT EXISTS ...).

CREATE INDEX IF NOT EXISTS idx_products_active_category_name
  ON products (active, category, name);
