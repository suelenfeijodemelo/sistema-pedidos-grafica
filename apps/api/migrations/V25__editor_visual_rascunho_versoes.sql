-- V25 — editor visual do Personalizar (Fase 4, Rodada 4A).
-- Rascunho único + histórico das últimas 20 versões publicadas da
-- aparência. A aparência publicada continua em settings
-- (aparencia_fase2): visitante/cliente nunca leem esta tabela.
-- image_records_json guarda o retrato dos ponteiros das imagens
-- (logo/banner/vitrine-*) de cada retrato, inclusive null quando a
-- imagem foi removida no rascunho, para publicar/voltar versão sem
-- perder arquivo nem vazar imagem ainda não publicada.
CREATE TABLE IF NOT EXISTS appearance_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('draft', 'published')),
  appearance_json TEXT NOT NULL,
  image_records_json TEXT NOT NULL DEFAULT '{}',
  author_id INTEGER,
  author_name TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT 'publicacao',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_appearance_versions_draft
  ON appearance_versions (kind) WHERE kind = 'draft';
CREATE INDEX IF NOT EXISTS idx_appearance_versions_kind_created
  ON appearance_versions (kind, created_at DESC, id DESC);
