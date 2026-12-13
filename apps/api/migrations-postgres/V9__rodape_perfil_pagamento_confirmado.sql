-- PostgreSQL local — equivalente à V9 do D1/SQLite.
-- Rodapé editável, perfil com edição única/endereços, painel da adm com
-- auditoria e fluxo com "Pagamento confirmado". Nunca editar V1..V8.
-- Só ADICIONA colunas/tabelas: nenhum dado é apagado.
--
-- Rodapé: sem tabela nova — mora como JSON no campo `rodape` da
-- aparência em `settings` (domain/rodape.ts), com padrões na leitura.
--
-- Perfil: nascimento/estado civil/tipo de pessoa travam após a
-- primeira definição pelo próprio usuário (carimbos *_locked_at);
-- valor já existente nasce travado (foi a "primeira vez"), exceto o
-- tipo de pessoa, que era derivado do documento automaticamente e
-- continua editável uma vez. Troca de e-mail pelo usuário: uma única
-- vez, com reverificação — o novo e-mail fica em pending_email até o
-- código confirmar (hash, nunca o código em texto puro).

ALTER TABLE users ADD COLUMN birth_date_locked_at TEXT;
ALTER TABLE users ADD COLUMN marital_status_locked_at TEXT;
ALTER TABLE users ADD COLUMN person_type_locked_at TEXT;
ALTER TABLE users ADD COLUMN email_change_used_at TEXT;
ALTER TABLE users ADD COLUMN pending_email TEXT;
ALTER TABLE users ADD COLUMN pending_email_code_hash TEXT;
ALTER TABLE users ADD COLUMN pending_email_expires_at TEXT;
ALTER TABLE users ADD COLUMN pending_email_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN pending_email_last_sent_at TEXT;
ALTER TABLE users ADD COLUMN last_edited_by TEXT;
ALTER TABLE users ADD COLUMN last_edited_at TEXT;

UPDATE users SET birth_date_locked_at = created_at WHERE birth_date IS NOT NULL;
UPDATE users SET marital_status_locked_at = created_at WHERE marital_status IS NOT NULL;

-- Até 2 endereços por usuário (regra no service/domain), um principal.
-- users.address continua como espelho do principal (pedido usa ele).
CREATE TABLE IF NOT EXISTS user_addresses (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  cep TEXT NOT NULL DEFAULT '',
  number TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_addresses_user ON user_addresses (user_id);

-- Endereço antigo vira o principal (ninguém perde o que já tinha).
INSERT INTO user_addresses (user_id, label, address, cep, number, reference, is_primary, created_at, updated_at)
SELECT id, 'Principal', address, '', '', '', 1, created_at, created_at
FROM users WHERE address IS NOT NULL AND address <> '';

-- Auditoria básica de edição de perfil (quem alterou o quê — só nomes
-- de campos, nunca valores sensíveis nem senhas).
CREATE TABLE IF NOT EXISTS user_audit_log (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  actor_id INTEGER,
  actor_name TEXT NOT NULL DEFAULT '',
  fields TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_audit_user ON user_audit_log (user_id, created_at);

-- Fluxo com "Pagamento confirmado": carimbos da confirmação do sinal
-- (mínimo de 50%) e do pagamento total. O prazo de produção só conta
-- após a arte aprovada E a confirmação do pagamento.
ALTER TABLE orders ADD COLUMN payment_confirmed_at TEXT;
ALTER TABLE orders ADD COLUMN payment_confirmed_by TEXT;
ALTER TABLE orders ADD COLUMN payment_final_confirmed_at TEXT;
ALTER TABLE orders ADD COLUMN payment_final_confirmed_by TEXT;

-- Pedido antigo que já passou da confirmação não volta de etapa:
-- carimba a partir do updated_at quando o sinal mínimo já consta e o
-- status já é posterior à confirmação (ou entregue = total confirmado).
UPDATE orders
SET payment_confirmed_at = updated_at, payment_confirmed_by = 'equipe'
WHERE payment_confirmed_at IS NULL
  AND total_cents > 0 AND entry1_amount_cents * 2 >= total_cents
  AND status IN ('arte_em_criacao', 'arte_em_aprovacao', 'arte_aprovada',
                 'em_producao', 'pronto', 'entregue');
UPDATE orders
SET payment_final_confirmed_at = updated_at, payment_final_confirmed_by = 'equipe'
WHERE payment_final_confirmed_at IS NULL AND status = 'entregue';
