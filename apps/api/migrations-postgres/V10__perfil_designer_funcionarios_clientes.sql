-- V10 (PostgreSQL local) — Perfil "designer gráfico": funcionário com as
-- mesmas permissões do atendente. Só amplia o CHECK de role; nenhum
-- dado é apagado e contas existentes continuam iguais.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('admin', 'atendente', 'designer', 'cliente'));
