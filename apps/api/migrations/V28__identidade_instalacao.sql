-- V28 — identidade da instalação (Fase 5, Rodada 5A).
-- Aditiva: linha única com nome/contatos/cidade/fuso/prefixo/dados de
-- termos/recibo/orçamento, versão e token temporário de setup só como
-- hash. Instalação que já tinha usuários/produtos recebe o retrato
-- atual da CardGraf SG e setup concluído (cliente não vê mudança);
-- banco novo nasce neutro, sem contato de outra gráfica, setup pendente.
CREATE TABLE IF NOT EXISTS installation_identity (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  installation_id TEXT NOT NULL,
  system_version TEXT NOT NULL DEFAULT '1.0.0',
  business_name TEXT NOT NULL DEFAULT 'Minha Gráfica',
  short_name TEXT NOT NULL DEFAULT 'Minha Gráfica',
  public_url TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  instagram TEXT NOT NULL DEFAULT '',
  sender_name TEXT NOT NULL DEFAULT 'Minha Gráfica',
  sender_email TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  order_prefix TEXT NOT NULL DEFAULT 'PED',
  legal_name TEXT NOT NULL DEFAULT '',
  document TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  terms_notes TEXT NOT NULL DEFAULT '',
  catalog_mode TEXT NOT NULL DEFAULT 'vazio'
    CHECK (catalog_mode IN ('vazio', 'exemplo', 'importar')),
  setup_completed_at TEXT,
  setup_token_hash TEXT,
  setup_token_expires_at TEXT,
  setup_token_used_at TEXT,
  setup_claim_id TEXT,
  setup_claim_expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO installation_identity (
  id, installation_id, system_version, business_name, short_name,
  public_url, whatsapp, instagram, sender_name, sender_email,
  city, state, timezone, order_prefix, legal_name, document, address,
  terms_notes, catalog_mode, setup_completed_at, created_at, updated_at
)
SELECT
  1,
  lower(hex(randomblob(16))),
  '1.0.0',
  CASE WHEN existente THEN 'CardGraf SG' ELSE 'Minha Gráfica' END,
  CASE WHEN existente THEN 'CardGraf SG' ELSE 'Minha Gráfica' END,
  CASE WHEN existente THEN 'https://cardgraf-sistema.cardgraf-sg.workers.dev' ELSE '' END,
  CASE WHEN existente THEN '5581996587414' ELSE '' END,
  CASE WHEN existente THEN '@cardgrafsg' ELSE '' END,
  CASE WHEN existente THEN 'CardGraf SG' ELSE 'Minha Gráfica' END,
  '',
  CASE WHEN existente THEN 'Recife' ELSE '' END,
  CASE WHEN existente THEN 'PE' ELSE '' END,
  CASE WHEN existente THEN 'America/Recife' ELSE 'America/Sao_Paulo' END,
  CASE WHEN existente THEN 'CG' ELSE 'PED' END,
  '', '', '', '', 'vazio',
  CASE WHEN existente THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE NULL END,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM (
  SELECT (EXISTS (SELECT 1 FROM users) OR EXISTS (SELECT 1 FROM products)) AS existente
);

INSERT OR IGNORE INTO access_profile_permissions (profile_id, permission_key) VALUES
  (1, 'site.identidade');
