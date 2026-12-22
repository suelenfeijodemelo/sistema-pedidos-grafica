-- V18 — responsáveis por etapa do pedido (Fase 1, Rodada 7).
-- Migration versionada e imutável: depois de aplicada, nunca edite este
-- arquivo; para corrigir algo, crie a próxima migration.
--
-- Cada linha é um evento do histórico de uma etapa interna
-- (atendimento/verificação, arte, produção, entrega ou pagamento).
-- A linha com is_current = 1 é a atribuição vigente daquela etapa;
-- trocar/remover encerra a linha anterior (is_current = 0 + ended_at)
-- e grava uma nova, sem apagar o histórico. Remover grava uma linha
-- vigente sem responsável, para a remoção também ficar registrada.
-- Nome/papel são retratos: excluir ou mudar o perfil da pessoa não
-- apaga quem era responsável nem quem fez a troca.
--
-- Pedidos antigos: quem lançou (attendant_id válido de funcionário)
-- vira responsável de atendimento/verificação e pagamento. Nenhuma
-- outra etapa é inventada. Em pedido cancelado a linha nasce só como
-- histórico (is_current = 0), porque cancelado não tem responsável atual.
CREATE TABLE order_stage_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  stage TEXT NOT NULL CHECK (
    stage IN ('atendimento_verificacao', 'arte', 'producao', 'entrega', 'pagamento')
  ),
  responsible_user_id INTEGER REFERENCES users(id),
  responsible_name TEXT NOT NULL DEFAULT '',
  responsible_role TEXT NOT NULL DEFAULT '',
  previous_user_id INTEGER REFERENCES users(id),
  previous_name TEXT NOT NULL DEFAULT '',
  previous_role TEXT NOT NULL DEFAULT '',
  assigned_by_id INTEGER REFERENCES users(id),
  assigned_by_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT 'atribuicao' CHECK (
    action IN ('criacao', 'migracao', 'atribuicao', 'assumiu', 'troca', 'remocao')
  ),
  is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  created_at TEXT NOT NULL,
  ended_at TEXT
);

CREATE UNIQUE INDEX idx_order_stage_assignments_current_unique
  ON order_stage_assignments (order_id, stage)
  WHERE is_current = 1;
CREATE INDEX idx_order_stage_assignments_order_stage_current
  ON order_stage_assignments (order_id, stage, is_current);
CREATE INDEX idx_order_stage_assignments_responsible_current
  ON order_stage_assignments (responsible_user_id, is_current, stage);
CREATE INDEX idx_order_stage_assignments_order_created
  ON order_stage_assignments (order_id, created_at, id);

INSERT INTO order_stage_assignments (
  order_id, stage, responsible_user_id, responsible_name, responsible_role,
  assigned_by_name, action, is_current, created_at, ended_at
)
SELECT
  o.id,
  etapa.stage,
  u.id,
  u.name,
  u.role,
  'Migração V18',
  'migracao',
  CASE WHEN o.production_status = 'cancelado' THEN 0 ELSE 1 END,
  o.created_at,
  CASE WHEN o.production_status = 'cancelado' THEN o.updated_at ELSE NULL END
FROM orders o
JOIN users u ON u.id = o.attendant_id
CROSS JOIN (
  SELECT 'atendimento_verificacao' AS stage
  UNION ALL
  SELECT 'pagamento' AS stage
) etapa
WHERE u.role IN ('admin', 'atendente', 'designer');
