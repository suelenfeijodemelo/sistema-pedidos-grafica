-- 5E: saída no central guarda só datas/contagens/hash informados.
-- Nunca conteúdo exportado, cliente, pedido, produto ou arquivo.
ALTER TABLE central_installations ADD COLUMN exit_download_until TEXT;
ALTER TABLE central_installations ADD COLUMN exit_deletion_not_before TEXT;
ALTER TABLE central_installations ADD COLUMN exit_export_counts_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE central_installations ADD COLUMN exit_export_sha256 TEXT NOT NULL DEFAULT '';
ALTER TABLE central_installations ADD COLUMN exit_checklist_confirmed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE central_installations ADD COLUMN deletion_confirmed_at TEXT;
