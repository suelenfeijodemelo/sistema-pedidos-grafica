-- V26 — exportação/importação de dados (Fase 4, Rodada 4B).
-- Registro de auditoria de quem exportou/importou, quando, o quê e
-- quantas linhas; o CONTEÚDO do arquivo nunca é guardado aqui.
-- Permissões novas nascem só no perfil Administradora.
CREATE TABLE IF NOT EXISTS data_transfer_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  direction TEXT NOT NULL CHECK (direction IN ('exportacao', 'importacao')),
  entity TEXT NOT NULL CHECK (entity IN ('produtos', 'pedidos', 'clientes')),
  format TEXT NOT NULL CHECK (format IN ('csv', 'json')),
  actor_id INTEGER,
  actor_name TEXT NOT NULL DEFAULT '',
  filters_json TEXT NOT NULL DEFAULT '{}',
  columns_json TEXT NOT NULL DEFAULT '[]',
  row_count INTEGER NOT NULL DEFAULT 0,
  created_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  rejected_count INTEGER NOT NULL DEFAULT 0,
  file_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_data_transfer_log_created
  ON data_transfer_log (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_data_transfer_log_actor
  ON data_transfer_log (actor_id, created_at DESC);
INSERT OR IGNORE INTO access_profile_permissions (profile_id, permission_key) VALUES
  (1, 'dados.exportar'),
  (1, 'dados.importar');
