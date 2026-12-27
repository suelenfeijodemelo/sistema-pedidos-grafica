-- Seed opcional legado.
-- Instalação nova NÃO semeia catálogo automaticamente: no setup a
-- gráfica escolhe catálogo vazio, exemplo desativado ou importar
-- depois pela tela Dados. Este arquivo não cria produtos nem preços.
INSERT OR IGNORE INTO settings (key, value) VALUES ('catalogo', 'escolha-no-setup');
