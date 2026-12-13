-- Seed opcional da tabela de preços simulada.
-- Normalmente NÃO é necessário rodar: o sistema cria o catálogo simulado
-- automaticamente no primeiro acesso (ao criar o administrador).
-- Este arquivo existe para quem quiser popular o banco manualmente:
--   npm run db:seed:local --workspace=@cardgraf/api
-- Os valores completos (tamanhos e cores) ficam em src/catalogo.ts.
INSERT OR IGNORE INTO settings (key, value) VALUES ('catalogo', 'simulado-automatico');
