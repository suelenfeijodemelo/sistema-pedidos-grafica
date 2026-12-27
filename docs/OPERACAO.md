# Operação — backup, restauração e como rodar tudo

Guia prático da dona do projeto (Suelen) para **aplicar e rodar todo o
código e funcionar**, fazer backup do banco e dos arquivos e restaurar
sem depender de ninguém. Complementa a [instalação](INSTALACAO.md) e o
[manual](MANUAL.md) e segue as
[regras de trabalho](REGRAS.md): custo zero, branch/ambiente dev e
**produção somente quando a Suelen escrever `PUBLICAR`**.

> ⚠️ **Backup nunca vai para o GitHub nem para link público.** O arquivo
> de backup tem dados de clientes, pedidos e hashes de senha. Guarde em
> pasta privada (ex.: `~/backups-cardgraf/` no Linux Mint, ou pasta
> protegida no Windows), fora da pasta do projeto. Segredo também nunca
> vai para o GitHub nem para o chat: só `wrangler secret put` e arquivos
> locais `.dev.vars`/`.env` (já ignorados pelo Git).

## Mapa rápido

| Ambiente | Branch | Worker                 | Banco D1          | Bucket R2               | Link                                                 |
| -------- | ------ | ---------------------- | ----------------- | ----------------------- | ---------------------------------------------------- |
| dev      | `dev`  | `cardgraf-sistema-dev` | `cardgraf-db-dev` | `cardgraf-arquivos-dev` | https://cardgraf-sistema-dev.cardgraf-sg.workers.dev |
| produção | `main` | `cardgraf-sistema`     | `cardgraf-db`     | `cardgraf-arquivos`     | https://cardgraf-sistema.cardgraf-sg.workers.dev     |

Dev não envia e-mail nem WhatsApp e não tem dados de clientes. Testar
sempre no dev primeiro; produção só com a palavra `PUBLICAR`.

## 1. Instalar e rodar local (Linux Mint ou Windows)

Pré-requisitos gratuitos: Node.js 22 (ou 20+) e Git. No Windows, use o
PowerShell; no Linux Mint, o terminal.

```bash
git clone https://github.com/suelenfeijodemelo/sistema-pedidos-grafica.git
cd sistema-pedidos-grafica
git checkout dev
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

Edite `apps/api/.dev.vars` e troque o `JWT_SECRET` por um segredo seu,
gerado na sua máquina (nunca cole no chat nem commite):

```bash
openssl rand -hex 32   # Linux Mint: copie a saída para o .dev.vars
```

Depois, aplique as migrations locais e suba os dois lados:

```bash
npm run db:migrate:local   # banco SQLite local do Wrangler
npm run dev:api            # terminal 1: API em http://localhost:8787
npm run dev                # terminal 2: tela em http://localhost:5173
```

No primeiro acesso, crie o perfil administrador; o catálogo inicial de
produtos é criado junto.

Alternativas locais (detalhes no manual §14): Docker com PostgreSQL
(`cp .env.example .env`, trocar segredos, `docker compose up --build`)
ou SQLite em arquivo sem Cloudflare (`npm run build && npm run
dev:local`, tudo em http://localhost:8787).

Conferir que está tudo íntegro antes de qualquer entrega:

```bash
npm run check   # typecheck + lint + testes + build
```

## 2. Migrations (banco)

- Migration aplicada **não se edita**: crie a próxima com
  `npm run db:migration:nova -- descricao` (D1 em
  `apps/api/migrations/`, Postgres em `apps/api/migrations-postgres/`).
- Local: `npm run db:migrate:local`.
- Dev: `cd apps/api && npx wrangler d1 migrations apply cardgraf-db-dev --remote --env dev`.
- Produção: somente com `PUBLICAR`, e antes faça backup (seção 4):
  `cd apps/api && npx wrangler d1 migrations apply cardgraf-db --remote`.

## 3. Publicar

Dev (rotina, sem tocar produção):

```bash
npm run check
cd apps/api
npx wrangler deploy --env dev --dry-run   # conferir banco/bucket dev
npx wrangler deploy --env dev
```

O dry-run deve mostrar `cardgraf-db-dev` e `cardgraf-arquivos-dev`.
Depois abra o link dev e confira página, `/api/health` e login.

Registro da publicação da Rodada 7 no dev (22/12/2026, autorizada pela
dona): a tabela temporária `_deploy_staging_r7` deixada pela tentativa
de 21/12/2026 tinha 9 partes de 90.000 caracteres, mas o pacote gzip
estava incompleto e não foi reutilizado. O pacote atual foi recriado
em 11 partes conferidas por tamanho e hash, publicado somente no
Worker `cardgraf-sistema-dev` (versão
`5d79b732-433e-495e-837a-82b95c78dbc8`, 100% do tráfego do dev) e a
tabela temporária foi apagada e conferida ausente ao final. Migration
V18 não foi reaplicada; contagens do D1 dev preservadas (5 pedidos, 2
usuários, 6 atribuições vigentes). Bindings `DB`/`FILES`/`ASSETS`,
`APP_NAME` de dev, segredo `JWT_SECRET` (só pelo nome/binding), Cron
`*/30 * * * *`, observability/logs, `_headers`/SPA e canais de
e-mail/WhatsApp desligados foram conferidos antes/depois. Fumaça
verde com 21 conferências e rotas `stage-assignments` sem login em
401. Produção não foi tocada.

Produção (**somente** quando a Suelen escrever `PUBLICAR`):

```bash
npm run check
# 1) backup do banco de produção (seção 4) ANTES de qualquer migration
# 2) migrations de produção, se houver (seção 2)
npm run deploy
# 3) conferir /, um JS, um CSS (Content-Type), /api/health e login
```

Segredos de produção/dev entram só assim, digitados no terminal da
dona (nunca no chat, nunca no código):

```bash
cd apps/api
npx wrangler secret put JWT_SECRET            # produção
npx wrangler secret put JWT_SECRET --env dev  # dev (segredo próprio)
npx wrangler secret put EMAIL_API_KEY         # Brevo, só produção
```

Trocar o `JWT_SECRET` invalida todas as sessões: todo mundo entra de
novo. Nenhum dado é apagado.

## 4. Backup do banco D1 de produção

Com o Wrangler logado na conta da dona (`npx wrangler login`), na pasta
`apps/api`:

```bash
mkdir -p ~/backups-cardgraf
npx wrangler d1 export cardgraf-db --remote \
  --output=~/backups-cardgraf/cardgraf-db-producao-$(date +%F-%H%M).sql
ls -lh ~/backups-cardgraf/
```

- O nome leva a data/hora para não sobrescrever backup antigo.
- Guarde também uma cópia fora do computador (pendrive, HD externo ou
  nuvem **privada** da dona). Nunca GitHub, nunca link público nem
  compartilhado.
- O export é leitura: não altera nem apaga nada em produção.

### Rotina de backup (regra da Suelen, 14/12/2026)

- **Toda semana**: backup automático do D1 de **produção**, guardado na
  pasta privada **"CardGraf SG — Backups privados"** no Google Drive da
  dona, sem compartilhar e sem gerar link. Agendamento ativo: toda
  **segunda-feira de madrugada** (por volta das 3h, America/Recife),
  com aviso à dona quando terminar — e aviso honesto se falhar, sem
  fingir que foi feito. Para pausar ou cancelar, a dona pede ao
  assistente ("pausa o backup semanal" / "cancela o backup semanal") ou
  gerencia o agendamento `backup-semanal-cardgraf` nas tarefas
  agendadas.
- **Antes de cada mudança no banco de produção** (migration, publicação
  grande, qualquer alteração de dados): gerar backup novo e guardar na
  mesma pasta privada, antes de mexer.
- **Dev e local não têm backup**: os dados são falsos/de teste, então
  não vale guardar. Só produção entra na rotina.
- Antes de subir qualquer backup, conferir que a pasta do Drive
  continua privada (só a dona, sem compartilhamento). Se estiver
  compartilhada, **não subir** e avisar a dona.
- Backup antigo nunca é apagado sem a dona confirmar.

## 5. Copiar os arquivos do R2 (fotos, gabaritos, layouts, comprovantes)

O backup do D1 guarda os **registros**; os arquivos em si vivem no
bucket R2 `cardgraf-arquivos`. Copie os dois juntos, na mesma data.

Opção A — rclone (gratuito, recomendado para copiar tudo):

1. No painel da Cloudflare: **R2 → Manage R2 API Tokens → Create API
   Token**, permissão de leitura no bucket `cardgraf-arquivos`. Guarde
   as chaves só na sua máquina (nunca no chat/GitHub).
2. Instale o rclone (`sudo apt install rclone` no Mint) e configure um
   remote S3 apontando para o endpoint da sua conta R2
   (`https://<account-id>.r2.cloudflarestorage.com`), colando as chaves
   apenas no `rclone config` local.
3. Copie para a pasta privada, junto do backup do banco:

```bash
rclone copy r2:cardgraf-arquivos ~/backups-cardgraf/r2-$(date +%F) --progress
```

Opção B — Wrangler, arquivo a arquivo (serve para poucos arquivos):

```bash
npx wrangler r2 object list cardgraf-arquivos
npx wrangler r2 object get cardgraf-arquivos/<chave-do-arquivo> --file=<destino>
```

Para devolver arquivos a um bucket (restauração), o caminho inverso:
`rclone copy ~/backups-cardgraf/r2-<data> r2:cardgraf-arquivos` ou
`npx wrangler r2 object put cardgraf-arquivos/<chave> --file=<origem>`.

> Nesta rodada a cópia do R2 **não foi executada** (só documentada):
> ela exige token R2 criado pela dona. O backup do banco foi gerado e
> a restauração foi testada (seção 6).

## 6. Restaurar e testar a restauração

Nunca restaure direto por cima da produção sem testar antes num banco
temporário separado e gratuito:

```bash
cd apps/api
npx wrangler d1 create cardgraf-db-backup-teste
npx wrangler d1 execute cardgraf-db-backup-teste --remote \
  --file=~/backups-cardgraf/cardgraf-db-producao-<data>.sql
npx wrangler d1 execute cardgraf-db-backup-teste --remote \
  --command "SELECT (SELECT COUNT(*) FROM orders) AS pedidos, (SELECT COUNT(*) FROM customers) AS clientes, (SELECT COUNT(*) FROM users) AS usuarios, (SELECT COUNT(*) FROM products) AS produtos"
```

Compare com as mesmas contagens em produção (só leitura):

```bash
npx wrangler d1 execute cardgraf-db --remote \
  --command "SELECT (SELECT COUNT(*) FROM orders) AS pedidos, (SELECT COUNT(*) FROM customers) AS clientes, (SELECT COUNT(*) FROM users) AS usuarios, (SELECT COUNT(*) FROM products) AS produtos"
```

Bateu? A restauração está provada. O banco temporário só é apagado com
confirmação explícita da dona:

```bash
npx wrangler d1 delete cardgraf-db-backup-teste   # só com OK da Suelen
```

**Erro real encontrado em 14/12/2026:** importar o export direto no D1
temporário falhou com `no such table: main.users`, porque o export cria
tabelas que referenciam `users` antes de criar `users`. O arquivo está
íntegro (restaura num SQLite local sem erro). Contorno que funcionou:
importar uma **cópia** do backup com o bloco `CREATE TABLE users` +
seus `INSERT`s movido para o início do arquivo (logo após o `PRAGMA`),
sem alterar o backup original guardado. Com essa cópia, a importação
completou e as contagens bateram com produção.

Restaurar em produção de verdade é operação com `PUBLICAR`, backup do
estado atual antes, e decisão da dona — nunca automático.

## 7. Registro do backup de 14/12/2026

- Arquivo: `cardgraf-db-producao-2026-12-14-1939.sql` (37.964 bytes),
  guardado em pasta privada fora do repositório, entregue à dona de
  forma privada e depois copiado para a pasta privada
  "CardGraf SG — Backups privados" no Google Drive dela (conferido:
  sem compartilhamento, só a dona, tamanho igual ao local).
  **Não** está no GitHub.
- Backup semanal automático ativo desde 14/12/2026 (segundas de
  madrugada, America/Recife; próxima execução 21/12/2026), com aviso
  à dona a cada execução, feita ou falha.
- Contagens produção × restaurado no temporário
  `cardgraf-db-backup-teste-20261214` (criado para o teste, apagar somente
  no próximo backup, por decisão da dona em 14/12/2026): usuários 2×2, clientes 7×7,
  pedidos 0×0, itens 0×0, produtos 16×16, migrations 12×12 — iguais.
- Produção só foi lida (export + contagens); health conferido depois.
- Não testado nesta rodada: cópia dos arquivos do R2 (seção 5) e
  restauração por cima da produção (não deve ser testada em produção).

## 8. Publicar em produção (só com `PUBLICAR`)

Passo a passo que a dona pode conferir/aplicar sozinha:

1. **Backup antes**: gerar o backup do D1 de produção (seção 4) e
   guardar na pasta privada "CardGraf SG — Backups privados" no
   Google Drive, conferindo que ela continua sem compartilhamento e
   sem link. Nunca no GitHub.
2. **CI verde**: conferir na aba **Actions** do GitHub que o job
   `check` da branch `dev` passou (Node 22, `npm ci`,
   `npm run check`, sem deploy no CI).
3. **Migrations**: listar as migrations pendentes para produção
   comparando `apps/api/migrations/` com a tabela `d1_migrations`
   do banco `cardgraf-db`; aplicar só as pendentes, nunca editar
   migration já aplicada.
4. **Pull request `dev` → `main`**: a `main` é protegida pelo ruleset
   criado pela dona (pull request obrigatório + status check `check`
   aprovado). Merge somente com o check verde.
5. **Publicar o Worker de produção** preservando bindings
   (`DB`, `FILES`, `ASSETS`) e segredos (`keep_bindings` de segredos
   ou `wrangler deploy` sem `--env`, conforme o `wrangler.toml`),
   sem apagar dados.
6. **Conferir no ar**: página inicial, `/api/health`, catálogo e
   canais de código; fechar com o relatório obrigatório (o que mudou,
   testado de verdade, não testado, link de teste) e `CHANGELOG.md`
   atualizado (`docs/REGRAS.md` regras 15 e 17).

O banco temporário `cardgraf-db-backup-teste-20261214` (cópia do teste
de restauração) só é apagado no próximo backup, por decisão da dona.

Registro da publicação dos Passos 8–10 (20/12/2026, autorizada pela
dona): backup novo `cardgraf-db-producao-2026-12-20-1442.sql`
(40.287 bytes) na pasta privada do Drive, sem compartilhamento/link,
com restauração local e contagens conferidas (2 usuários, 7 clientes,
0 pedidos, 16 produtos, 0 pagamentos, 16 migrations); migrations
V13–V16 já aplicadas, sem reaplicar; Worker publicado preservando
bindings `DB`/`FILES`/`ASSETS` e segredos, Brevo ativo, WhatsApp
desligado e Cron `*/30 * * * *` ligado; conferência no ar da home,
rota profunda, JS/CSS (Content-Type, cache e `nosniff`),
`/api/health`, catálogo público, canais de código e rota protegida
sem login (401); temporários de publicação apagados só depois da
conferência. O CI do GitHub não pôde ser lido pelo conector nesta
rodada: a evidência usada foi o `npm run check` local verde
(424 testes) e o PR #2 já mergeado na `main`. Não testado: leitura
visual/logada no aparelho da dona, envio real de e-mail e disparo
do Cron no horário.

Registro da publicação do cadastro menor e do Passo 12
(20/12/2026, autorizada pela dona, sem a Fase 1): backup novo
`cardgraf-db-producao-2026-12-20-2359.sql` (39.343 bytes) na pasta
privada do Drive, sem compartilhamento/link e mesmo tamanho,
restauração local com integridade e contagens conferidas
(2 usuários, 7 clientes, 0 pedidos, 16 produtos, 0 pagamentos,
16 migrations); nenhuma migration pendente (V1–V16 já aplicadas);
`npm run check` verde na árvore do fechamento do Passo 12
(430 testes), CI do PR #3 verde, merge na `main` e Worker de
produção publicado preservando bindings `DB`/`FILES`/`ASSETS`,
segredos existentes, Brevo ativo, WhatsApp desligado e Cron
`*/30 * * * *`. Conferência no ar: home e rota profunda 200,
JS/CSS com Content-Type, cache e `nosniff`, `/api/health` ok,
catálogo público, canais de código, rota protegida sem login
(401), cadastro sem WhatsApp recusado (400) nomeando o campo e
nenhum sinal da Fase 1 nos arquivos servidos. Temporários de
publicação apagados após a conferência. A Rodada 1 da Fase 1
continua só na branch `dev`. Não testado: visual/logado no
aparelho da dona e envio real do código de cadastro.

## Registro da publicação da Rodada 8A no dev (22/12/2026)

Publicação concluída só no dev em 22/12/2026: migration V19 aplicada
somente no D1 `cardgraf-db-dev` (antes/depois: 18 produtos, 5 pedidos,
5 itens e 2 usuários preservados; 0 faixas cadastradas; 5 pedidos e 5
itens com backfill conferido), Worker `cardgraf-sistema-dev` versão
`df8c5deb-2a04-4454-bc5a-85b764bb5d86`, deployment
`139c9261-996f-4050-bf30-1e5fe6ef1124`, 100% do tráfego do dev,
preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding, Cron
`*/30 * * * *`, observability/logs, assets/`_headers`, SPA e canais
de e-mail/WhatsApp desligados. Pacote conferido por tamanho/hash/
descompressão; tabela temporária de staging apagada e conferida
ausente. Fumaça verde com 21 conferências; bundle no ar contém
faixas/desconto/área cobrada, catálogo público com 18 produtos e
campos novos, e `/api/orders` sem login responde 401. Não testado
logada no aparelho da dona. Produção intocada.

## Registro da publicação da Rodada 8B + simplificação no dev (22/12/2026)

Publicado **somente no dev** em 22/12/2026, com a Suelen atenta aos
cartões: simplificação da compra (manual §60) e Fase 1 Rodada 8B,
acabamentos configuráveis (manual §59), juntas na branch `dev`.

1. Testes da rodada registrados: **511 testes** no total e **176 de
   integração** (84 rotas), além da fumaça abaixo.
2. Migration **V20 já estava aplicada somente no D1 dev**
   `cardgraf-db-dev` e não foi reaplicada. Contagens conferidas após
   a publicação: **18 produtos, 5 pedidos, 5 itens, 2 usuários e
   0 acabamentos** (sem seed, como decidido em 6A).
3. Worker `cardgraf-sistema-dev` publicado na versão
   `14d28844-f098-41d1-8378-b440d4409403`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   (`inherit`), Cron `*/30 * * * *`, observability/logs,
   assets/`_headers`, SPA (`run_worker_first` só `/api/*`) e canais
   de e-mail/WhatsApp desligados no dev.
4. Fumaça verde contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev (home, JS/CSS
   com Content-Type/cache/`nosniff`, favicon/manifest, rota profunda,
   `/api/health`, catálogo público com 18 produtos, canais desligados
   e `/api/orders` sem login 401). Rotas de acabamentos conferidas
   sem login: `GET /api/finishes` responde 401 e
   `GET /api/finishes/:id/photo` é pública (404 para id inexistente).
   As duas primeiras leituras de JS/CSS logo após publicar vieram de
   cache de borda antigo (SPA); repetida a fumaça, verde.
5. Tabela temporária de staging `_deploy_staging_simplificacao`
   (11 partes) apagada após a publicação e conferida ausente.
6. Não testado: visual/logada no aparelho da dona (cadastro agrupado,
   configurador, carrinho limpo e acabamentos). Produção intocada;
   produção só com a Suelen escrever `PUBLICAR`.

## Registro da publicação da segunda correção do Sair no dev (25/12/2026)

Publicado **somente no dev** em 25/12/2026, com a Suelen atenta aos
cartões: segunda correção do Sair no menu do celular (manual §61,
painel medido na viewport, `.cg-nav-itens` rolando e Sair como
rodapé fora da rolagem). Sem migration nova.

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **518 testes** e build), `npm run test:integracao` verde com
   **176 testes** em 20 arquivos e dry-run do dev conferindo
   `cardgraf-db-dev`, `cardgraf-arquivos-dev`, ASSETS e
   `APP_NAME = "CardGraf SG (dev)"`.
2. Worker `cardgraf-sistema-dev` publicado na versão
   `9cb963ef-74c8-4e4d-83c2-18fb91d57d14`, deployment
   `c402d91d-9a75-4d22-9452-164d8ead73d4`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   (`inherit`), Cron `*/30 * * * *`, observability/logs,
   assets/`_headers`, SPA (`run_worker_first` só `/api/*`) e canais
   de e-mail/WhatsApp desligados no dev. Contagens do D1 dev
   preservadas: 18 produtos, 5 pedidos, 2 usuários e 0 acabamentos.
3. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev; bundle ao
   vivo contém `cg-nav-itens` e o `.cg-nav-sair` sem `sticky`;
   `GET /api/finishes` sem login responde 401.
4. Tabela temporária de staging `_deploy_staging_sair2` (12 partes,
   pacote conferido por tamanho e SHA-256) apagada após a
   publicação e conferida ausente.
5. Não testado: reteste visual/logada no aparelho da dona (Sair
   visível sem rolar no menu do celular). Produção intocada;
   produção só com a Suelen escrever `PUBLICAR`.

## Registro da publicação da Fase 2 4.3+4.5+4.6 no dev (25/12/2026)

Publicado **somente no dev** em 25/12/2026, rodada aprovada pela
Suelen com todas as decisões A: status simplificado do cliente,
pedidos abandonados e recuperação automática (manual §62).

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **537 testes** e build), `npm run test:integracao` verde com
   **182 testes** em 21 arquivos (88 rotas) e dry-run do dev
   conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`, ASSETS e
   `APP_NAME = "CardGraf SG (dev)"`.
2. Migration **V21 aplicada somente no D1 dev** `cardgraf-db-dev`,
   aditiva e sem backfill. Contagens antes/depois preservadas:
   **18 produtos, 5 pedidos, 5 itens, 2 usuários, 0 acabamentos**;
   nenhum pedido carimbado como abandonado e nenhuma configuração de
   recuperação gravada ainda (o marco de estreia nasce na primeira
   leitura/Cron, sem mensagem para pedido antigo).
3. Worker `cardgraf-sistema-dev` publicado na versão
   `8c309bf9-3dce-4898-bd36-3191c2c2f06a`, deployment
   `bcc11ba5-4a2c-4f5e-8c5a-fcbb1e9edf69`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   herdado (`inherit` com conferência estrita), Cron `*/30 * * * *`,
   observability/logs, assets/`_headers`, SPA (`run_worker_first` só
   `/api/*`) e canais de e-mail/WhatsApp desligados no dev — nenhuma
   mensagem real foi enviada.
4. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev; bundle ao
   vivo contém “Pedidos abandonados” e “Recuperação de pedidos”; as
   4 rotas novas sem login respondem 401.
5. Tabela temporária de staging `_deploy_staging_fase2` (8 partes,
   pacote conferido por SHA-256) apagada após a publicação e
   conferida ausente.
6. Não testado: visual/logada no aparelho da dona (Meus pedidos
   simplificado, aba de abandonados, recuperar, opt-out e seção de
   recuperação no Personalizar). Produção intocada; produção só com
   a Suelen escrever `PUBLICAR`.

## Registro da publicação da Fase 3, Rodada 3A no dev (25/12/2026)

Publicado **somente no dev** em 25/12/2026, rodada aprovada pela
Suelen com todas as recomendações A: permissões por perfil
personalizado (manual §63). A primeira tentativa parou num cartão
de aprovação expirado com a implementação já commitada localmente;
na retomada, com a dona atenta aos cartões, conferiu-se o estado
real antes de qualquer escrita nova.

1. Testes antes de publicar: `npm run check` com 540/541 na primeira
   passada (1 timeout de instabilidade no teste de tentativas de
   login, verde isolado e na rerodada), `npm run test:integracao`
   verde com **186 testes** em 22 arquivos (92 rotas) e dry-run do
   dev conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`, ASSETS
   e `APP_NAME = "CardGraf SG (dev)"`.
2. Migration **V22 já estava aplicada somente no D1 dev**
   `cardgraf-db-dev` pela tentativa anterior e **não foi
   reaplicada**. Conferido ao vivo: tabelas `access_profiles`,
   `access_profile_permissions`, `user_permission_overrides` e
   `permission_audit_log`, colunas `access_profile_id`/
   `is_primary_admin`, seed Administradora 40 / Atendente 20 /
   Designer 20 / Cliente 0 permissões, 1 administradora principal,
   0 exceções e contagens preservadas (**18 produtos, 5 pedidos,
   5 itens, 2 usuários, 0 acabamentos**). Nenhuma tabela de staging
   da tentativa anterior existia.
3. Worker `cardgraf-sistema-dev` publicado na versão
   `d57e9df4-d09e-4b24-9c32-b762c6e5c8e5` (versão 43), deployment
   `89ace1a9-bfe3-4911-bd5b-dcd0125a72dc`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   herdado (`keep_bindings` de segredos), Cron `*/30 * * * *`,
   observability/logs, assets/`_headers`, SPA (`run_worker_first` só
   `/api/*`) e canais de e-mail/WhatsApp desligados no dev.
4. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev; bundle ao
   vivo contém “Perfis de acesso” e `access-profiles`; rotas novas
   sem login respondem 401 e canais de código seguem desligados.
5. Tabela temporária de staging `_deploy_staging_3a` (8 partes,
   pacote conferido por SHA-256) apagada após a publicação e
   conferida ausente.
6. Não testado: visual/logada no aparelho da dona (editar perfil
   personalizado, entrar como equipe e conferir menu/ações e
   anti-lockout). Produção intocada; produção só com a Suelen
   escrever `PUBLICAR`. Rodada 3B aprovada segue pendente.

## Registro da publicação da Fase 3, Rodada 3B no dev (27/12/2026)

Publicado **somente no dev** em 27/12/2026, rodada aprovada pela
Suelen com todas as recomendações A: senha temporária com troca
obrigatória e recibo de entrega assinado (manual §64). As tentativas
anteriores pararam em cartões de aprovação expirados; na retomada,
com a dona atenta aos cartões, conferiu-se o estado real antes de
qualquer escrita nova e o pacote foi retomado da parte 1, sem repetir
a parte 0 já gravada no staging.

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **547 testes** e build), `npm run test:integracao` verde com
   **192 testes** em 23 arquivos (98 rotas) e dry-run do dev
   conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`, ASSETS e
   `APP_NAME = "CardGraf SG (dev)"`.
2. Migration **V23 aplicada somente no D1 dev** `cardgraf-db-dev`,
   aditiva e sem backfill inventado: troca obrigatória de senha,
   campos de entrega no pedido, `order_receipts` e
   `security_audit_log`. A V21 já estava aplicada no schema e só o
   registro em `d1_migrations` foi completado, sem reaplicar V21 nem
   V22. Contagens preservadas: **18 produtos, 6 pedidos, 6 itens,
   2 usuários e 1 acabamento** (pedido/item/acabamento a mais são do
   teste da dona no dev).
3. Worker `cardgraf-sistema-dev` publicado na versão
   `bbf23df8-e644-4ba5-a034-7c2274250f95` (versão 44), deployment
   `65b807ef-fd09-461f-86a0-ef4b748cd1c5`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   herdado (`keep_bindings` de segredos, conferência estrita), Cron
   `*/30 * * * *`, observability/logs, assets/`_headers` (11 regras),
   SPA (`run_worker_first` só `/api/*`) e canais de e-mail/WhatsApp
   desligados no dev — nenhuma mensagem real foi enviada.
4. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev (a primeira
   leitura da raiz ainda veio de cache de borda antigo; repetida, os
   assets novos `index-DfebEXuM.js`/`index-JOJ49uwi.css` responderam
   com hash idêntico ao pacote); bundle ao vivo contém recibo e
   senha temporária/troca obrigatória; as 6 rotas novas sem login
   respondem 401 e canais de código seguem desligados.
5. Tabela temporária de staging `_deploy_staging_3b` (8 partes,
   pacote conferido por SHA-256) apagada após a publicação e
   conferida ausente, sem nenhuma `_deploy_staging*` restante.
6. Não testado: visual/logada no aparelho da dona (redefinir senha,
   entrar com temporária e trocar, marcar entregue assinando, baixar
   recibo, reenviar e-mail e corrigir para validar a v2). Produção
   intocada; produção só com a Suelen escrever `PUBLICAR`.

## Registro da publicação da correção do e-mail do cliente no dev (27/12/2026)

Publicado **somente no dev** em 27/12/2026, a pedido da Suelen após
relato com prints (manual §65): cliente cadastrado com e-mail
verificado, pedido da equipe sem e-mail e recibo dizendo
`SEM_CONTA_CLIENTE` com `[object Object]` no aviso.

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **551 testes** em 59 arquivos e build), `npm run test:integracao`
   verde com **195 testes** em 23 arquivos (98 rotas) e dry-run do
   dev conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`, ASSETS
   e `APP_NAME = "CardGraf SG (dev)"`.
2. Migration **V24 aplicada somente no D1 dev** `cardgraf-db-dev`,
   aditiva e sem backfill: `orders.client_email` nasce vazio e a
   leitura resolve o e-mail pela ficha/conta. Contagens preservadas
   antes/depois: **18 produtos, 7 pedidos, 7 itens, 2 usuários e 1
   acabamento** (pedidos a mais são dos testes da dona no dev).
3. Worker `cardgraf-sistema-dev` publicado na versão
   `c57d413b-ec30-4625-9480-e07e6d6884a0`, deployment
   `d7b11461-2da4-413a-8f0b-b4e0027c4d6c`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo
   nome/binding herdado (`keep_bindings` de segredos), Cron
   `*/30 * * * *`, observability/logs, assets/`_headers`, SPA
   (`run_worker_first` só `/api/*`) e canais de e-mail/WhatsApp
   desligados no dev — nenhuma mensagem real foi enviada. Uma
   primeira versão do pacote (`7669a042-fe05-4cea-b631-ff0ee67d2cf7`)
   serviu o `_headers` como arquivo comum e a fumaça apontou 8
   falhas de cache/nosniff; corrigido enviando as regras em
   `assets.config._headers` (fora do manifest, como o Wrangler faz)
   e republicado na versão acima.
4. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev; bundle ao
   vivo idêntico ao build local (SHA-256 conferido) com campo de
   e-mail, destino do recibo e motivo amigável; canais desligados e
   rota protegida sem login em 401.
5. Tabela temporária de staging `_deploy_staging_email` (13 partes,
   pacote conferido por SHA-256) apagada após a publicação e
   conferida ausente, sem nenhuma `_deploy_staging*` restante.
6. Não testado: visual/logada no aparelho da dona (selecionar cliente
   cadastrado e ver o e-mail preenchido, abrir o pedido antigo e ver
   e-mail/destino do recibo, reenviar no dev com canal desligado e
   balcão sem destino com botão desabilitado). Produção intocada;
   produção só com a Suelen escrever `PUBLICAR`.

## Registro da publicação da Rodada 4A no dev (27/12/2026)

Publicado **somente no dev** em 27/12/2026, com as recomendações A da
Fase 4 aprovadas pela Suelen (manual §66): editor visual do
Personalizar com prévia clicável por áreas, rascunho × publicado com
confirmação das áreas alteradas e histórico das últimas 20 versões.

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **562 testes** em 61 arquivos e build), `npm run test:integracao`
   verde com **201 testes** em 24 arquivos (**105 rotas**) e dry-run
   do dev conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`,
   ASSETS e `APP_NAME = "CardGraf SG (dev)"`.
2. Migration **V25 aplicada somente no D1 dev** `cardgraf-db-dev`,
   aditiva: tabela `appearance_versions` (rascunho único + versões
   publicadas com retrato/autor/origem). Contagens preservadas
   antes/depois: **18 produtos, 7 pedidos, 7 itens, 2 usuários, 1
   acabamento e 0 versões** (pedidos a mais são dos testes da dona).
3. Worker `cardgraf-sistema-dev` publicado na versão
   `995e4e98-aba8-428b-ad72-1b93f4c58110`, deployment
   `5fcc1631-283a-4ce4-9b35-783f8a65e755`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   herdado (`keep_bindings` de segredos), Cron `*/30 * * * *`,
   observability/logs, assets com `_headers` em
   `assets.config._headers` (fora do manifest), SPA
   (`run_worker_first` só `/api/*`) e canais de e-mail/WhatsApp
   desligados — nenhuma mensagem real foi enviada.
4. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev (a primeira
   leitura ainda pegou propagação/cache antigo do JS; repetida, tudo
   verde); bundle do Personalizar ao vivo com editor visual/rascunho/
   histórico; `GET /api/appearance/editor` sem login em 401 e imagem
   do rascunho sem token de prévia em 404; canais desligados.
5. Tabela temporária de staging `_deploy_staging_4a` (13 partes,
   pacote conferido por SHA-256) apagada após a publicação e
   conferida ausente, sem nenhuma `_deploy_staging*` restante.
6. Não testado: visual/logada no aparelho da dona (tocar em cada área
   da prévia no celular e no desktop, editar, salvar rascunho,
   recarregar, publicar conferindo as áreas, descartar, histórico/
   voltar versão e imagem do rascunho sem vazar). Produção intocada;
   produção só com a Suelen escrever `PUBLICAR`.

## Registro da publicação da Rodada 4B no dev (27/12/2026)

Publicado **somente no dev** em 27/12/2026, com as recomendações A da
Fase 4 aprovadas pela Suelen (manual §67): exportação de produtos
CSV/JSON, pedidos/clientes CSV com período/colunas e importação só de
produtos com prévia, novo inativo e preço sobrescrito protegido.

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **571 testes** em 63 arquivos e build), `npm run test:integracao`
   verde com **208 testes** em 25 arquivos (**111 rotas**) e dry-run
   do dev conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`,
   ASSETS e `APP_NAME = "CardGraf SG (dev)"`.
2. Migration **V26 aplicada somente no D1 dev** `cardgraf-db-dev`,
   aditiva: tabela `data_transfer_log` (registro sem conteúdo) e
   permissões `dados.exportar`/`dados.importar` só no perfil
   Administradora. Contagens preservadas antes/depois: **18 produtos,
   7 pedidos, 7 itens, 2 usuários, 1 acabamento e 0 registros**.
3. Worker `cardgraf-sistema-dev` publicado na versão
   `159de4c5-b183-46fe-afcb-377b32223e71`, deployment
   `a187a354-a54c-464e-96bc-ffa8eaaea8d6`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   herdado (`keep_bindings` de segredos), Cron `*/30 * * * *`,
   observability/logs, assets com `_headers` em
   `assets.config._headers` (fora do manifest), SPA
   (`run_worker_first` só `/api/*`) e canais de e-mail/WhatsApp
   desligados — nenhuma mensagem real foi enviada. A primeira
   publicação serviu HTML/JS/CSS como `application/octet-stream`
   (tipo errado no upload dos assets); corrigida republicando os
   assets com o tipo certo, fumaça final verde.
4. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev; bundle da
   tela Dados ao vivo com exportação/importação/LGPD;
   `GET /api/data/history` e exportação sem login em 401; canais
   desligados.
5. Tabelas temporárias de staging `_deploy_staging_4b` (14 partes) e
   `_deploy_staging_4b_assets` (6 partes), pacotes conferidos por
   SHA-256, apagadas após a publicação e conferidas ausentes, sem
   nenhuma `_deploy_staging*` restante.
6. Não testado: visual/logada no aparelho da dona (abrir a aba Dados
   no celular, baixar produtos CSV/JSON e abrir, exportar
   pedidos/clientes com período/colunas e abrir na planilha,
   escolher arquivo de importação, conferir a prévia/recusas,
   confirmar preço quando houver, importar e ver o produto novo
   inativo, histórico recente). Produção intocada; produção só com
   a Suelen escrever `PUBLICAR`.

## Registro da publicação da Rodada 4C no dev (27/12/2026)

Publicado **somente no dev** em 27/12/2026, com as recomendações A da
Fase 4 aprovadas pela Suelen (manual §68): webhooks de saída dos
eventos do pedido com assinatura HMAC, fila com anti-duplicação e
tentativas, e chaves de API somente leitura por escopo, com tela
Integrações só da administradora.

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **580 testes** em 65 arquivos e build), `npm run test:integracao`
   verde com **212 testes** em 26 arquivos (**121 rotas**) e dry-run
   do dev conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`,
   ASSETS e `APP_NAME = "CardGraf SG (dev)"`.
2. Migration **V27 aplicada somente no D1 dev** `cardgraf-db-dev`,
   aditiva: `webhook_endpoints`, `webhook_deliveries`, `api_keys` e
   permissão sensível `integracoes.gerenciar` só no perfil
   Administradora. Contagens preservadas antes/depois: **18 produtos,
   7 pedidos, 7 itens, 2 usuários, 1 acabamento, 0 webhooks e 0
   chaves** — nenhum webhook real foi cadastrado e nenhum envio
   externo foi feito em teste (só mock/local).
3. Worker `cardgraf-sistema-dev` publicado na versão
   `3f86915b-7074-4f71-995d-cebeebf261cc`, deployment
   `94d5d00b-7624-47f5-be36-a969b7fcd603`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   herdado (`keep_bindings` de segredos), Cron `*/30 * * * *`,
   observability/logs, assets com tipos corretos e `_headers` em
   `assets.config._headers` (fora do manifest), SPA
   (`run_worker_first` só `/api/*`) e canais de e-mail/WhatsApp
   desligados — nenhuma mensagem real foi enviada.
4. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev; bundle da
   tela Integrações ao vivo; `GET /api/integrations` sem login em 401
   e `GET /api/integrations/data/products` sem `X-Api-Key` em 401
   `CHAVE_API_INVALIDA`; canais desligados e catálogo com 18
   produtos.
5. Tabela temporária de staging `_deploy_staging_4c` (9 partes,
   pacote conferido por SHA-256) apagada após a publicação e
   conferida ausente, sem nenhuma `_deploy_staging*` restante.
6. Não testado: visual/logada no aparelho da dona (abrir Integrações,
   cadastrar webhook dela se quiser e guardar o segredo uma vez, ver
   entregas/falhas e reenviar, criar chave e guardar uma vez, testar
   leitura por escopo, revogar e conferir que atendente/designer não
   acessam). Produção intocada; produção só com a Suelen escrever
   `PUBLICAR`.

## Registro da publicação da Rodada 4D no dev (27/12/2026)

Publicado **somente no dev** em 27/12/2026, com as recomendações A da
Fase 4 aprovadas pela Suelen (manual §69): arquivo de produtos para a
OLX gerado do cadastro real, com seleção de produtos, ajuste
percentual opcional definido pela dona e conferência entra/fora com
motivo antes de baixar CSV/JSON. Não é integração automática com a
OLX, não informa estoque e não inventa taxa da plataforma. Com esta
rodada, a **Fase 4 fica completa no dev** (4A editor visual, 4B
exportação/importação, 4C webhooks/chaves e 4D feed OLX).

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **584 testes** em 67 arquivos e build), `npm run test:integracao`
   verde com **214 testes** em 27 arquivos (**124 rotas**) e dry-run
   do dev conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`,
   ASSETS e `APP_NAME = "CardGraf SG (dev)"` (o aviso de vars de
   e-mail ausentes no dev é o esperado: canais desligados).
2. **Sem migration nova**: seleção/ajuste do feed ficam em `settings`
   (`feed_olx_config_v1`) e o download é registrado no histórico da
   4B (`data_transfer_log`) sem guardar o conteúdo. Contagens do D1
   dev preservadas antes/depois: **18 produtos, 7 pedidos, 7 itens,
   2 usuários, 1 acabamento, 0 webhooks e 0 chaves**.
3. Worker `cardgraf-sistema-dev` publicado na versão 51
   (`da8abdf4-9ca0-4b05-a83f-203b38c45eaf`), deployment
   `56a47b52-5041-406d-837a-7de8b5dd225d`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   herdado (`keep_bindings` de segredos), Cron `*/30 * * * *`,
   observability/logs, assets com tipos corretos e `_headers` em
   `assets.config._headers` (fora do manifest), SPA
   (`run_worker_first` só `/api/*`) e canais de e-mail/WhatsApp
   desligados — nenhuma mensagem real foi enviada.
4. Fumaça verde com **21 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev (a primeira
   leitura pegou propagação/cache antigo do JS principal e repetida
   ficou verde); bundle da tela Dados ao vivo idêntico ao build local
   por SHA-256, com a seção do feed OLX; as 3 rotas novas
   (`GET/PUT/POST /api/data/marketplace/olx/*`) sem login em 401;
   canais desligados e catálogo com 18 produtos.
5. Tabela temporária de staging `_deploy_staging_4d` (11 partes,
   pacote conferido por SHA-256) apagada após a publicação e
   conferida ausente, sem nenhuma `_deploy_staging*` restante.
6. Não testado: visual/logada no aparelho da dona (abrir a aba Dados,
   selecionar produtos do feed, ajustar o percentual, conferir
   incluídos/excluídos e baixar CSV/JSON). Produção intocada;
   produção só com a Suelen escrever `PUBLICAR`.

## Registro da publicação da Rodada 5A no dev (27/12/2026)

Publicado **somente no dev** em 27/12/2026, com as recomendações A da
Fase 5 aprovadas pela Suelen (manual §70): identidade da instalação e
nascimento neutro — o mesmo código pode ser outra gráfica sem mostrar
CardGraf nem os contatos dela, com setup protegido por token
temporário e catálogo inicial por escolha. Nenhum piloto real foi
criado e nada foi cobrado.

1. Testes antes de publicar: `npm run check` verde (typecheck, lint,
   **592 testes** em 68 arquivos e build; a integração da rodada,
   223 testes e **129 rotas**, roda dentro do check) e dry-run do
   dev conferindo `cardgraf-db-dev`, `cardgraf-arquivos-dev`, ASSETS
   e `APP_NAME = "CardGraf SG (dev)"` (o aviso de vars de e-mail
   ausentes no dev é o esperado: canais desligados).
2. Migration **V28 aplicada somente no D1 dev** `cardgraf-db-dev`,
   aditiva (`installation_identity` + permissão sensível
   `site.identidade` só no perfil Administradora), registrada em
   `d1_migrations`. Retrato conferido: CardGraf SG, @cardgrafsg,
   Recife/PE, America/Recife, prefixo CG, setup concluído.
   Contagens preservadas antes/depois: **18 produtos, 7 pedidos,
   7 itens, 2 usuários, 1 acabamento, 0 webhooks e 0 chaves**.
3. Worker `cardgraf-sistema-dev` publicado na versão 53
   (`bfaa54d5-fca8-48e6-93f1-884f1ba72110`), deployment
   `d255d396-4648-4e85-bf22-0a9d16b1695c`, com **100% do tráfego do
   dev**, preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding
   herdado (`keep_bindings` de segredos), Cron `*/30 * * * *`,
   observability/logs, assets com tipos corretos e `_headers` em
   `assets.config._headers` (fora do manifest), SPA
   (`run_worker_first` só `/api/*`) e canais de e-mail/WhatsApp
   desligados — nenhuma mensagem real foi enviada. A primeira
   publicação (versão 52) serviu ícone/manifest dinâmicos sem
   `nosniff`; corrigido no servidor com teste de regressão e a
   fumaça atualizada para o ícone/manifest da identidade, e
   republicado na versão 53.
4. Fumaça verde com **20 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev (a primeira
   leitura pegou propagação/cache antigo do index e repetida ficou
   verde); `GET /api/installation` público com o retrato CardGraf,
   `GET /api/setup/status` com `needsAdmin:false`,
   ícone/manifest dinâmicos com tipo/cache/`nosniff` certos e
   `GET /api/installation/settings` e `PUT /api/installation` sem
   login em 401; canais desligados e catálogo com 18 produtos.
5. Tabela temporária de staging `_deploy_staging_5a` (14 partes,
   pacote conferido por SHA-256) apagada após a publicação e
   conferida ausente, sem nenhuma `_deploy_staging*` restante.
6. Não testado: visual/logada no aparelho da dona (Personalizar →
   identidade da instalação, salvar e ver topo/rodapé/aba; setup de
   instalação nova só num ambiente próprio, na Rodada 5B).
   Produção intocada; produção só com a Suelen escrever `PUBLICAR`.

## Rodada 5B — piloto isolado repetível (27/12/2026, somente dev)

Roteiro/script de simulação e pré-voo em `docs/PILOTOS.md` e
`scripts/provisionar-piloto.mjs`/`atualizar-instalacao.mjs`/
`pilotos-lib.mjs`; health com versão/schema. **Nenhum piloto, Worker,
D1 ou R2 real foi criado** e produção não foi tocada. Registro da
publicação no dev (se houver código) fica na entrada seguinte desta
rodada, após a fumaça.

## Registro da publicação da Rodada 5B no dev (27/12/2026)

Publicado **somente no dev** (manual §71, `docs/PILOTOS.md`): roteiro
manual assistido + script de simulação/pré-voo de piloto e health com
versão/schema. **Nenhum piloto, Worker, D1 ou R2 real foi criado**;
produção intocada.

1. `npm run check` verde (**599 testes**, 69 arquivos, build) e
   dry-run do dev conferindo `cardgraf-db-dev`,
   `cardgraf-arquivos-dev`, ASSETS e `APP_NAME` de dev.
2. Sem migration nova (schema segue V28) e sem rota nova (**129
   rotas**). Worker dev publicado preservando D1/R2 do dev,
   `JWT_SECRET` só pelo binding herdado (`keep_bindings`), Cron
   `*/30 * * * *`, observability/logs, assets com tipos corretos,
   `_headers` em `assets.config._headers`, SPA só `/api/*` e canais
   desligados.
3. Fumaça verde com **20 conferências**; `/api/health` ao vivo com
   `systemVersion 1.0.0` e `schemaVersion 28`; catálogo com 18
   produtos e canais desligados. Staging temporário
   `_deploy_staging_5b`/`_deploy_staging_5b_assets` apagado após a
   publicação.
4. Não testado: criar piloto real na Cloudflare (de propósito) e
   visual/logada no aparelho da dona. Produção só com `PUBLICAR`.

## Registro da publicação da Rodada 5C no dev (27/12/2026)

Publicado **somente no dev** (manual §72): planos teste/gratuito/pago
e licença assinada local (Ed25519, carência de 30 dias), tela **Plano
e licença** só da administradora e ferramenta local de emissão
(`scripts/emitir-licenca.mjs`). **Nenhuma chave real foi gerada**,
nenhum piloto criado, nada cobrado e produção intocada. Sem
`LICENSE_PUBLIC_KEY` configurada no dev, importar licença é recusado
com aviso honesto e a instalação atual segue sem trava (`legado`).

1. `npm run check` verde (**605 testes**, 70 arquivos, build),
   integração verde (**236 testes**, 30 arquivos, **131 rotas**) e
   dry-run do dev conferindo `cardgraf-db-dev`,
   `cardgraf-arquivos-dev`, ASSETS e `APP_NAME` de dev.
2. Migration **V29** aditiva (D1 + Postgres) aplicada **somente no
   D1 dev** e registrada em `d1_migrations`: `installation_license`
   (base `legado` no dev existente), `license_history`,
   `usage_counters` e permissão `site.licenca` só no perfil
   Administradora. Contagens preservadas antes/depois: 18 produtos,
   6 pedidos, 6 itens, 2 usuários, 1 acabamento, 0 webhooks e
   0 chaves de API.
3. Worker `cardgraf-sistema-dev` publicado (deployment
   `b28d468cb709499385faa0d0593c9d36`) preservando D1
   `cardgraf-db-dev`, R2 `cardgraf-arquivos-dev`, binding `ASSETS`,
   `APP_NAME = "CardGraf SG (dev)"`, `JWT_SECRET` herdado só pelo
   binding (`keep_bindings` de segredos, valor nunca lido), Cron
   `*/30 * * * *`, observability/logs, assets com tipos corretos,
   `_headers` em `assets.config._headers` (fora do manifest), SPA
   com `run_worker_first` só `/api/*` e canais de e-mail/WhatsApp
   desligados — nenhuma mensagem real foi enviada.
4. Fumaça verde com **20 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev;
   `/api/health` com `schemaVersion 29`, `GET /api/license` e
   `POST /api/license/import` sem login em 401, bundle da tela Plano
   e licença ao vivo, catálogo com 18 produtos e canais desligados.
   Staging temporário `_deploy_staging_5c` (14 partes, pacote
   conferido por SHA-256) apagado após a publicação e conferido
   ausente, sem nenhuma `_deploy_staging*` restante.
5. Não testado: visual/logada no aparelho da dona (abrir Plano e
   licença como administradora e conferir situação/uso/avisos).
   Importar licença real só quando houver chave pública configurada
   e token emitido para o ID da instalação. Produção só com a
   Suelen escrever `PUBLICAR`.

## Registro da publicação da Rodada 5D no dev (27/12/2026)

Publicado **somente o cliente heartbeat desligado** no dev (manual
§73, `docs/CENTRAL.md`): o painel central `apps/central` ficou
**somente local** (código, migration própria e dry-run), **sem
publicação e sem criar Worker, D1, R2, piloto ou cobrança real**.
O `database_id` do central é marcador inválido de propósito e não
há credencial real nem chave privada no repositório. Produção
intocada.

1. `npm run check` verde (**613 testes**, 72 arquivos, build),
   integração verde (**239 testes**, 31 arquivos, **131 rotas**),
   dry-run do dev conferindo `cardgraf-db-dev`,
   `cardgraf-arquivos-dev`, ASSETS e `APP_NAME` de dev, e dry-run
   local do central conferindo o único binding `CENTRAL_DB`.
2. Sem migration nova na instalação principal (schema segue V29) e
   sem rota nova. Worker `cardgraf-sistema-dev` publicado (versão
   `51f741a3-50ec-4339-abb7-b16b99aacc57`, deployment
   `1b3d0c0a-4d1f-4dc9-b166-924bbaf2af8c`, 100% do tráfego do dev)
   preservando D1 `cardgraf-db-dev`, R2 `cardgraf-arquivos-dev`,
   binding `ASSETS`, `APP_NAME = "CardGraf SG (dev)"`, `JWT_SECRET`
   herdado só pelo binding (`keep_bindings` de segredos, valor nunca
   lido), Cron `*/30 * * * *`, observability/logs, assets com tipos
   corretos, `_headers` em `assets.config._headers`, SPA com
   `run_worker_first` só `/api/*`, canais de e-mail/WhatsApp
   desligados e heartbeat do central desligado — nenhum heartbeat
   foi enviado.
3. Contagens preservadas antes/depois: 18 produtos, 6 pedidos,
   6 itens, 2 usuários, 1 acabamento, 0 webhooks e 0 chaves de API.
4. Fumaça verde com **20 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev (a primeira
   leitura do health ainda pegou propagação/cache antigo; repetida,
   verde); `/api/health` com `schemaVersion 29` e
   `centralHeartbeatEnabled: false`, catálogo com 18 produtos e
   canais desligados. Staging temporário `_deploy_staging_5d`
   (14 partes, pacote conferido por SHA-256) apagado após a
   publicação e conferido ausente, sem nenhuma `_deploy_staging*`
   restante.
5. Não testado: central real (não existe), login real da dona com
   TOTP, heartbeat ligado, cadastro real de instalação e visual no
   aparelho. Estrear o central exige decisão posterior da dona.
   Produção só com a Suelen escrever `PUBLICAR`.

## Registro da publicação da Rodada 5E no dev (27/12/2026)

Publicado **somente no dev** (manual §74, `docs/COMERCIAL.md`):
minuta de termos do piloto/plano e privacidade por papéis
(controladora/operadora, finalidade, retenção, subprocessadores
Cloudflare/Brevo/WAHA quando ativados, direitos e encerramento),
suporte com consentimento temporário da administradora e saída
limpa com exportação completa, prazo, checklist e confirmação de
apagamento. **Nenhum piloto, cobrança ou central real foi criado**;
o central continua somente local e sem conteúdo comercial.
Produção intocada.

1. `npm run check` verde (**617 testes**, 73 arquivos, build),
   integração verde (**242 testes**, 32 arquivos, **138 rotas**) e
   dry-run do dev conferindo `cardgraf-db-dev`,
   `cardgraf-arquivos-dev`, ASSETS e `APP_NAME` de dev.
2. Migration **V30** aditiva (D1 + Postgres) aplicada **somente no
   D1 dev** e registrada em `d1_migrations`: `support_grants`,
   `exit_requests`, `operation_audit_log` e permissão sensível
   `site.operacao` só no perfil Administradora. Contagens
   preservadas antes/depois: 18 produtos, 6 pedidos, 6 itens,
   2 usuários, 1 acabamento, 0 webhooks e 0 chaves de API;
   suportes e saídas nasceram vazios.
3. Worker `cardgraf-sistema-dev` publicado na versão 57
   (`916f727a-1e81-4a81-8710-85ce40cd0a95`, deployment
   `31fbe6ca-aa4b-406a-905f-165868c0d040`, 100% do tráfego do dev)
   preservando D1 `cardgraf-db-dev`, R2 `cardgraf-arquivos-dev`,
   binding `ASSETS`, `APP_NAME = "CardGraf SG (dev)"`,
   `JWT_SECRET` herdado só pelo binding (`keep_bindings` de
   segredos, valor nunca lido), Cron `*/30 * * * *`,
   observability/logs, assets com tipos corretos, `_headers` em
   `assets.config._headers` (fora do manifest), SPA com
   `run_worker_first` só `/api/*`, canais de e-mail/WhatsApp
   desligados e heartbeat do central desligado — nenhuma mensagem
   nem heartbeat foi enviado.
4. Fumaça verde com **20 conferências** contra
   https://cardgraf-sistema-dev.cardgraf-sg.workers.dev (a primeira
   leitura pegou index antigo em cache/propagação; repetida, verde);
   `/api/health` com `schemaVersion 30` e
   `centralHeartbeatEnabled: false`, `GET /api/operation` sem login
   em 401, conferência de código de suporte inválido em 403 sem
   devolver dado, bundle da tela Plano e licença com a operação
   5E, catálogo com 18 produtos e canais desligados. Staging
   temporário `_deploy_staging_5e` (15 partes, pacote conferido por
   SHA-256) apagado após a publicação e conferido ausente, sem
   nenhuma `_deploy_staging*` restante.
5. Não testado: visual/logada no aparelho da dona (Plano e licença
   → minuta, autorizar/revogar suporte e abrir/exportar saída).
   Venda real exige revisão profissional da minuta e aceite;
   apagar recursos de uma gráfica continua ação operacional
   separada após prazo/checklist. Produção só com `PUBLICAR`.
