-- PostgreSQL local — equivalente à V7 do D1/SQLite.
-- E-mail com verificação por código, recuperação de senha e versão de
-- sessão (revogar tokens ao trocar a senha). Nunca editar V1..V6.
-- Só ADICIONA colunas: contas existentes são preservadas e NÃO são
-- trancadas — ficam sem e-mail (email NULL) e com email_verified_at
-- preenchido a partir do created_at (grandfather). O login só bloqueia
-- conta NOVA com e-mail preenchido e ainda não verificado.
-- Os códigos de 6 dígitos nunca são guardados em texto puro: só o hash
-- HMAC (com o JWT_SECRET), com validade de 15 minutos e máx. 5 tentativas.

ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
ALTER TABLE users ADD COLUMN email_verification_code_hash TEXT;
ALTER TABLE users ADD COLUMN email_verification_expires_at TEXT;
ALTER TABLE users ADD COLUMN email_verification_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN email_code_last_sent_at TEXT;
ALTER TABLE users ADD COLUMN password_reset_code_hash TEXT;
ALTER TABLE users ADD COLUMN password_reset_expires_at TEXT;
ALTER TABLE users ADD COLUMN password_reset_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN password_reset_last_sent_at TEXT;
ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;

-- E-mail único quando informado (contas antigas sem e-mail não colidem).
CREATE UNIQUE INDEX idx_users_email_unico ON users (email) WHERE email IS NOT NULL;

-- Grandfather: quem já tinha conta antes do e-mail existir não precisa
-- verificar nada para continuar entrando.
UPDATE users SET email_verified_at = created_at WHERE email IS NULL;
