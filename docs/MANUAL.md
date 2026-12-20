# Manual de inicialização — Sistema de Pedidos CardGraf SG

Guia completo para instalar, rodar, testar e publicar o sistema, com e sem
Docker. Escrito para quem está aprendendo: cada passo explica o porquê.
O resumo do que mudou por data, o que foi testado e o que segue pendente
fica no [CHANGELOG](../CHANGELOG.md).

> **Produção é Cloudflare gratuita** (Workers + D1 + R2). O Docker deste
> projeto serve para **desenvolvimento local e portabilidade**: rodar o
> sistema igualzinho em qualquer computador, sem instalar cada peça na mão.

---

## 1. O que você precisa instalar (versões)

| Ferramenta       | Versão recomendada                          | Para quê                                         | Onde baixar             |
| ---------------- | ------------------------------------------- | ------------------------------------------------ | ----------------------- |
| Node.js          | **20 LTS ou mais novo** (testado com 22/24) | Rodar backend, frontend e ferramentas            | https://nodejs.org      |
| npm              | vem com o Node (10+)                        | Instalar bibliotecas e rodar scripts             | —                       |
| Git              | 2.40+                                       | Versionar e publicar no GitHub                   | https://git-scm.com     |
| Docker + Compose | Docker 24+ / Compose v2                     | Rodar tudo local sem instalar o resto (opcional) | https://www.docker.com  |
| Wrangler         | instalado pelo projeto (`npx wrangler`)     | Banco local, migrations e deploy na Cloudflare   | vem no `npm install`    |
| Postman          | qualquer recente (opcional)                 | Testar as rotas da API                           | https://www.postman.com |

Confira as versões:

```bash
node -v && npm -v && git --version && docker --version
```

## 2. Bibliotecas usadas e para quê

**Backend** (`apps/api`): **Hono** (framework web leve da API REST),
**Drizzle ORM** (consultas ao banco em TypeScript, sem SQL na mão),
**Zod** (validação dos DTOs de entrada), **Wrangler** (ferramenta da
Cloudflare: banco local, migrations, deploy).

**Frontend** (`apps/web`): **React 19** (telas), **Vite** (servidor de
desenvolvimento e compilação rápida), **Tailwind CSS 4** (visual).

**Qualidade** (raiz): **TypeScript** (tipos nos dois lados), **Vitest**
(testes unitários + cobertura), **ESLint** (regras de código),
**Prettier** (formatação).

Você não instala nada disso na mão: o `npm install` baixa tudo, nas versões
presas no `package-lock.json`.

## 3. Primeira execução SEM Docker

```bash
# 1. Entrar na pasta do projeto e instalar as dependências
npm install

# 2. Criar o arquivo de segredos locais do backend
cp apps/api/.dev.vars.example apps/api/.dev.vars
#    Edite apps/api/.dev.vars e troque o JWT_SECRET por um segredo seu.
#    Para gerar um:  openssl rand -hex 32
#    (Esse arquivo NUNCA vai para o GitHub — já está no .gitignore.)

# 3. Criar/atualizar o banco local aplicando as migrations versionadas
npm run db:migrate:local

# 4. Subir o backend (terminal 1) — http://localhost:8787
npm run dev:api

# 5. Subir o frontend (terminal 2) — http://localhost:5173
npm run dev
```

Abra **http://localhost:5173**. No **primeiro acesso**, o sistema pede para
criar o **perfil administrador** (nome, usuário e senha — guarde bem) e já
cria a tabela de preços simulada. Depois, na aba **Perfis**, você cria
atendentes e clientes; o cliente também pode criar a própria conta na tela
de entrada.

## 4. Primeira execução COM Docker

### Para que serve o Docker aqui?

Docker empacota cada parte do sistema (API e tela) numa "caixa" (contêiner)
com tudo o que ela precisa para rodar. Serve para:

- **Rodar igual em qualquer computador**, sem instalar Node/Wrangler na mão
  nem brigar com versão diferente na sua máquina e na de outra pessoa.
- **Isolar o ambiente**: o banco local e os arquivos ficam num volume do
  Docker, sem sujar seu computador.
- **Portabilidade**: se um dia quiser hospedar fora da Cloudflare, a base
  já está pronta.

Ele **não** substitui a produção: o sistema no ar continua na Cloudflare
gratuita, que já inclui banco e arquivos sem custo.

### Passo a passo

```bash
# 1. Criar o arquivo de ambiente a partir do exemplo
cp .env.example .env
#    Edite o .env e troque o JWT_SECRET (openssl rand -hex 32).

# 2. Subir API + tela (a primeira vez compila as imagens)
docker compose up --build
```

- Tela: **http://localhost:5173**
- API: **http://localhost:8787/api/health** (deve responder `{"data":{"ok":true,...}}`)
- As migrations são aplicadas automaticamente quando a API sobe.
- Banco e arquivos persistem no volume `api-data` entre reinícios.

Comandos do dia a dia:

```bash
docker compose up --build   # subir (recompila se algo mudou)
docker compose down         # parar (mantém os dados do volume)
docker compose down -v      # parar E apagar banco/arquivos locais (recomeçar do zero)
docker compose logs -f api  # ver os logs da API
npm run docker:up           # atalho para o primeiro comando
npm run docker:down         # atalho para parar
```

## 5. Variáveis de ambiente

| Variável     | Onde fica                                                                                  | Para quê                                                      |
| ------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `JWT_SECRET` | `apps/api/.dev.vars` (local), `.env` (Docker), `wrangler secret put JWT_SECRET` (produção) | Assinar o token de login. Segredo forte, nunca no código/Git. |
| `APP_NAME`   | `apps/api/wrangler.toml` (`[vars]`)                                                        | Nome exibido nos orçamentos. Não é segredo.                   |

Modelos prontos: `apps/api/.dev.vars.example` e `.env.example`.

## 6. Migrations de banco (estilo Flyway)

As mudanças de estrutura do banco são arquivos **numerados e imutáveis** em
`apps/api/migrations/`:

```
V1__inicial.sql                 # criação das tabelas
V2__indices_performance.sql     # índices de performance
V3__fase2_clientes_pagamento_personalizacao.sql
V4__banner_adesivo_por_m2.sql   # banner/adesivo por m² (seção 9.2)
```

Como funciona: as migrations são aplicadas **em ordem** e o banco guarda o
registro do que já foi aplicado (tabela `d1_migrations`, gerenciada pelo
Wrangler — o mesmo papel da tabela de histórico do Flyway). Rodar o comando
de novo só aplica o que falta. Vale igual para **local, Docker e D1 em
produção** (SQLite nos três).

Comandos:

```bash
npm run db:migrate:local          # aplicar no banco local (sem Docker)
npm run db:migrate:status         # ver o que falta aplicar (local)
npm run db:migrate:remote         # aplicar no D1 de produção (Cloudflare)
npm run db:migrate:status:remote  # status em produção
npm run db:migration:nova -- adicionar_coluna_x   # criar a próxima (V5__...)
```

No Docker, as migrations são aplicadas sozinhas ao subir a API.

**Regras:**

1. **Nunca edite uma migration já aplicada** (nem renomeie). Para corrigir
   algo, crie a próxima migration.
2. Toda mudança de tabela também atualiza `apps/api/src/db/schema.ts`
   (o Drizzle precisa conhecer a estrutura nova).
3. Migration nova entra no Git junto com o código que usa a mudança.
4. Antes de aplicar em produção, confira com `db:migrate:status:remote`.

**Erro de migration — o que fazer:**

- _"table X already exists"_: o banco local já tinha as tabelas de uma
  versão anterior dos arquivos. Em desenvolvimento, recomece o banco local:
  apague `apps/api/.wrangler/state` (ou `docker compose down -v`) e rode
  `npm run db:migrate:local` de novo. **Nunca** faça isso em produção.
- _Erro de sintaxe SQL_: corrija o arquivo **se ele ainda não foi aplicado
  em nenhum ambiente compartilhado**; se já foi, crie uma migration nova
  corrigindo.
- _Migration aplicada pela metade_: o SQLite aplica cada arquivo de forma
  transacional; confira o status e, se preciso, crie uma migration de
  correção. Não apague registros da tabela `d1_migrations` na mão em
  produção.

## 7. Testes

```bash
npm test               # testes unitários (Vitest): cálculo, desconto,
                       # permissões, aprovação, atrasado, status, DTOs, erros
npm run test:watch     # modo observação (re-roda ao salvar)
npm run test:coverage  # relatório de cobertura (terminal + coverage/index.html)
npm run check          # typecheck + lint + testes + build (antes de entregar)
```

Os testes ficam em `apps/api/src/__tests__/` e usam **mocks de
repositório**: testam as regras dos services sem precisar de banco.

## 8. Testar a API com o Postman

Na pasta `docs/postman/`:

- `cardgraf-api.postman_collection.json` — coleção com todas as rotas,
  exemplos de corpo e autenticação Bearer.
- `local.postman_environment.json` — ambiente local (`http://localhost:8787`).
- `producao.postman_environment.json` — ambiente de produção (troque
  `SUA-CONTA` pelo seu subdomínio `workers.dev`).

Como usar:

1. No Postman: **Import** → selecione os três arquivos.
2. Escolha o ambiente **CardGraf Local** (canto superior direito).
3. Rode **Saúde e autenticação → Login** (ou _Criar administrador_ no
   primeiro acesso): o token é salvo automaticamente na variável `{{token}}`
   e as outras requisições já vão autenticadas.
4. Ajuste as variáveis `orderId`, `productId` etc. conforme os IDs reais.

Sem Postman, dá para testar com `curl`:

```bash
curl http://localhost:8787/api/health
curl -X POST http://localhost:8787/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"suelen","password":"sua-senha"}'
```

Respostas: sucesso vem como `{ "data": ... }`; erro vem como
`{ "codigo": "ARTE_SEM_LAYOUT", "mensagem": "...", "detalhes": [...] }`,
com o HTTP correspondente (400 validação, 401 login, 403 permissão,
404 não encontrado, 409 conflito, 422 regra de negócio, 500 interno).

## 9. Publicar na Cloudflare (produção gratuita)

```bash
npx wrangler login                          # entrar na sua conta
npx wrangler d1 create cardgraf-db          # criar o banco (anote o database_id)
npx wrangler r2 bucket create cardgraf-arquivos
# Cole o database_id em apps/api/wrangler.toml
npm run db:migrate:remote                   # criar as tabelas na nuvem
cd apps/api && npx wrangler secret put JWT_SECRET && cd ../..
npm run deploy                              # compila a tela e publica
```

Correção depois: altere o código e rode `npm run deploy` de novo — o link
continua o mesmo. Se a mudança tiver migration, rode
`npm run db:migrate:remote` antes do deploy.

## 9.1 Fase 2 — o que mudou e como usar

- **Editar produto:** aba Produtos/Tabela → “Alterar / editar produto” (só
  admin). Dá para mudar nome, categoria, descrição, preço, tamanhos, cores,
  prazo de produção e **variações** (cor/tamanho/modelo) com foto, descrição
  e prazo próprios. Salve antes de enviar a foto de uma variação nova. O
  cálculo **unitário × quantidade** aparece no cadastro e no pedido.
- **Duas entradas:** no novo pedido, escolha “ainda não pagou” (1ª entrada
  zerada), “pago 50%” (metade em cada) ou “pago” (100% na 1ª, restante
  zerado). Cada entrada tem forma de pagamento própria e valor manual
  editável. “Parcela única” deixa uma forma só.
- **Cartão parcelado:** ao escolher cartão de crédito, informe as parcelas;
  o sistema simula juros de **2,99% ao mês** (1x sem juros) e mostra
  quantidade/valor das parcelas e o total com juros. Para trocar a taxa,
  edite `TAXA_JUROS_CARTAO_MENSAL` em `apps/api/src/domain/pagamento.ts` e o
  espelho em `apps/web/src/utils/format.ts`.
- **Cliente:** usa os dados do perfil (sem recadastrar), paga **50% de sinal**
  para finalizar, não tem “a combinar”, escolhe **entrega ou retirada** e
  **envia a arte ou contrata a criação por R$ 40,00**. Se o envio de arquivos
  (R2) estiver indisponível, aparece um pop-up com as saídas (contratar a arte
  ou enviar pelo WhatsApp) e o pedido continua.
- **Clientes:** no novo pedido a equipe seleciona cliente já cadastrado; na
  aba Clientes, clicar mostra dados, nº de pedidos e campos extras
  (nascimento/estado civil, nulos por padrão). Física/jurídica vem do
  CPF/CNPJ.
- **Personalizar (admin):** cores do dashboard, aviso, banner do topo com
  animações pré-definidas, logomarca do letreiro e **pontos de retirada**.
- **LGPD:** quem cria conta (e quem ainda não aceitou) vê o pop-up de Termos
  e Privacidade; o aceite fica registrado com data e versão.
- **Migration da Fase 2:** `V3__fase2_clientes_pagamento_personalizacao.sql`
  (nunca edite V1/V2). Local: `npm run db:migrate:local`; produção:
  `npm run db:migrate:remote` antes do deploy. Ela só adiciona colunas/tabelas
  e preenche clientes/entradas a partir dos dados existentes — não apaga nada.

## 9.2 Banner e adesivo por m² (largura × altura)

Banner e adesivo não são mais vendidos por unidade: o preço é **por metro
quadrado (m²)** e o sistema calcula pela área da peça.

**Como funciona no pedido** (equipe e cliente):

1. Ao escolher **Banner** ou **Adesivo**, aparecem os campos **Largura (m)**
   e **Altura (m)** — digite com vírgula, ex.: `1,20` × `0,80`.
2. A tela mostra na hora: `1,20 m × 0,80 m = 0,96 m² × R$ 60,00/m² =
R$ 57,60 por peça`, e a quantidade é em **peças**.
3. No **adesivo**, escolha **sem recorte** ou **com recorte**. O recorte
   soma um adicional **por m²** (não é valor fixo por peça): o padrão é
   **+R$ 20,00/m²**. Ex.: adesivo a R$ 80,00/m² sem recorte; com recorte,
   R$ 100,00/m². Uma peça de 1,00 × 0,50 m (0,50 m²) sai por R$ 40,00 sem
   recorte e R$ 50,00 com recorte.
4. O orçamento (tela, WhatsApp, PDF/imagem) mostra medidas, área em m²,
   preço do m² e o recorte explícito. Medidas e preços ficam guardados no
   pedido: mudar a tabela depois **não** altera pedidos já feitos.

**Editar os preços** (só administradora): aba **Produtos/Tabela** →
“Alterar / editar produto” → **Forma de cobrança: Por m²** → **Preço por
m² (R$/m²)** e, no adesivo, **Adicional do recorte (R$ por m²)** (padrão
20,00). Também dá para criar produto novo já por m² e transformar um
produto existente. Produto por m² sem preço do m² não salva (o sistema
avisa), para não gerar pedido de graça.

**Valores iniciais da migration V4** (confira e ajuste na tabela):

- **Banner:** o preço-base que já estava cadastrado virou o preço por m²
  (padrão R$ 60,00/m²).
- **Adesivo:** nasceu a **R$ 80,00/m² sem recorte** e **+R$ 20,00/m² com
  recorte** (o preço antigo era por unidade pequena e não servia por m²).
  O produto “Adesivo com recorte” passou a se chamar só **Adesivo**, porque
  agora o recorte é uma opção no pedido.

**Erros possíveis:** salvar sem largura/altura mostra o aviso de medidas
obrigatórias (código `MEDIDAS_OBRIGATORIAS`); preço do m² zerado mostra
`PRECO_M2_NAO_CONFIGURADO`. Na API/Postman, o item vai com
`widthMeters`, `heightMeters` (metros) e `cutOption`
(`com_recorte`/`sem_recorte`) — exemplos no grupo “Banner e adesivo por
m²” da coleção em `docs/postman/`.

**Migration:** `V4__banner_adesivo_por_m2.sql` (e a equivalente em
`migrations-postgres/`). Ela só adiciona colunas e configura
banner/adesivo; não apaga nem altera pedidos existentes. Local:
`npm run db:migrate:local`; produção: `npm run db:migrate:remote` antes do
deploy. Nunca edite V1–V4 já aplicadas.

## 10. Erros comuns e como resolver

| Sintoma                                     | Causa provável                                    | Solução                                                                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EADDRINUSE` / porta ocupada (5173 ou 8787) | Outro processo usando a porta                     | Feche o outro terminal/serviço, ou suba com outra porta: `npx wrangler dev --port 8788` e ajuste o proxy em `apps/web/vite.config.ts`. No Docker, pare com `docker compose down`. |
| Tela abre, mas tudo dá erro de rede         | Backend parado                                    | Suba `npm run dev:api` (ou confira `docker compose ps` e os logs da API). Teste `http://localhost:8787/api/health`.                                                               |
| `no such table: users`                      | Banco local sem migrations                        | Rode `npm run db:migrate:local` (no Docker, recrie com `docker compose up --build`).                                                                                              |
| Login sempre recusado / erro de token       | `JWT_SECRET` faltando ou trocado                  | Confira `apps/api/.dev.vars` (local) ou `.env` (Docker). Se trocou o segredo, faça login de novo. Em produção: `wrangler secret put JWT_SECRET`.                                  |
| Erro de CORS no navegador                   | Frontend chamando a API de outra origem sem proxy | Em desenvolvimento use o Vite (5173, com proxy `/api`) ou o Docker (nginx faz o proxy). Não chame a 8787 direto da tela.                                                          |
| Upload recusado                             | Formato/tamanho ou campo errado                   | Gabarito só CDR/PDF; layout aceita JPG/PNG/PDF/CDR e outros. O campo do formulário é `arquivo` (e `kind` nos anexos do pedido).                                                   |
| `table ... already exists` na migration     | Banco local de versão anterior                    | Ver seção 6 (recomeçar o banco **local**).                                                                                                                                        |
| Deploy pede login / conta errada            | Wrangler deslogado                                | `npx wrangler login` e confira `npx wrangler whoami`.                                                                                                                             |
| Docker: `JWT_SECRET` não definido           | `.env` não criado                                 | `cp .env.example .env` e troque o segredo.                                                                                                                                        |
| Esqueci a senha do admin                    | —                                                 | Crie outro admin direto no banco local ou peça ajuda; em produção, o reset é feito com acesso ao D1 (`wrangler d1 execute`). Não existe "esqueci minha senha" por e-mail.         |

## 11. Publicar no GitHub

```bash
git init
git add .
git commit -m "Sistema de Pedidos CardGraf em Node + TypeScript"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/cardgraf-sistema.git
git push -u origin main
```

O `.gitignore` já protege `node_modules`, builds, `.dev.vars`, `.env` e
`coverage/`. Nunca suba segredo nem dado real de cliente.

## 12. Windows e Linux Mint — instalação e comandos equivalentes

A Suelen usa **Linux Mint**; esta seção deixa o passo a passo dos dois
sistemas lado a lado. Os comandos do projeto (`npm ...`, `git ...`,
`npx wrangler ...`) são **os mesmos** nos dois — o que muda é como instalar
as ferramentas, o terminal e os caminhos.

### 12.1 Instalar as ferramentas

| Ferramenta            | Linux Mint (terminal)                                                                                                                                                               | Windows                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Node.js 20+ (com npm) | Baixe o instalador LTS em https://nodejs.org **ou** use o NodeSource: `curl -fsSL https://deb.nodesource.com/setup_22.x \| sudo -E bash -` e depois `sudo apt install -y nodejs`    | Baixe o instalador LTS (`.msi`) em https://nodejs.org e avance clicando em Next (marque "Add to PATH") |
| Git                   | `sudo apt update && sudo apt install -y git`                                                                                                                                        | Instalador em https://git-scm.com (aceite os padrões; ele traz o Git Bash)                             |
| Docker                | Docker Engine + Compose: siga https://docs.docker.com/engine/install/ubuntu/ (o Mint é baseado no Ubuntu) e depois `sudo usermod -aG docker $USER` (saia e entre de novo na sessão) | Docker Desktop em https://www.docker.com/products/docker-desktop/ (exige WSL2; o instalador orienta)   |
| Wrangler              | Não instala separado: vem no projeto (`npx wrangler`)                                                                                                                               | Igual: `npx wrangler`                                                                                  |
| Postman               | Baixe o `.deb`/tarball em https://www.postman.com/downloads/ ou `flatpak install flathub com.getpostman.Postman`                                                                    | Instalador em https://www.postman.com/downloads/                                                       |
| Editor (VS Code)      | `sudo apt install -y code` (ou baixe o `.deb` em https://code.visualstudio.com)                                                                                                     | Instalador em https://code.visualstudio.com                                                            |

Confira as versões (igual nos dois):

```bash
node -v && npm -v && git --version && docker --version
```

### 12.2 Terminal e caminhos — diferenças

- **Linux Mint:** terminal com `Ctrl+Alt+T`. Caminhos com `/`, pasta pessoal
  em `/home/seu-usuario`, atalho `~`. Exemplo:
  `cd ~/projetos/cardgraf-sistema-node`.
- **Windows:** use o **PowerShell** (menu Iniciar → PowerShell) ou o
  **Git Bash**. Caminhos com `\` e letra de unidade, ex.:
  `cd C:\Users\SeuNome\projetos\cardgraf-sistema-node`. No PowerShell,
  `~` também aponta para a pasta pessoal. Evite pastas com espaços/acentos
  no caminho do projeto (pode quebrar ferramentas).
- Copiar arquivo: Mint `cp apps/api/.dev.vars.example apps/api/.dev.vars`;
  Windows PowerShell `Copy-Item apps\api\.dev.vars.example apps\api\.dev.vars`
  (no Git Bash, o `cp` funciona igual ao Mint).
- Gerar segredo: Mint `openssl rand -hex 32`; Windows (PowerShell)
  `-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })`
  ou use o Git Bash com o mesmo `openssl rand -hex 32`.
- Variável de ambiente na sessão: Mint `export JWT_SECRET=...`;
  PowerShell `$env:JWT_SECRET="..."`.
- Apagar pasta: Mint `rm -rf apps/api/.wrangler/state`; PowerShell
  `Remove-Item -Recurse -Force apps\api\.wrangler\state`.

### 12.3 Rodar o projeto (igual nos dois, depois de instalar)

```bash
cd cardgraf-sistema-node        # ajuste o caminho (ver 12.2)
npm install
npm run db:migrate:local
npm run dev:api                 # terminal 1 — http://localhost:8787
npm run dev                     # terminal 2 — http://localhost:5173
npm run check                   # typecheck + lint + testes + build
```

Com Docker (igual nos dois, com o Docker aberto/rodando):

```bash
docker compose up --build       # tela 5173, API 8787
docker compose down             # parar mantendo os dados
```

Publicar (igual nos dois): `npx wrangler login`, `npm run db:migrate:remote`
e `npm run deploy` (seção 9).

### 12.4 Erros comuns por sistema

**Linux Mint**

- `EACCES: permission denied` ao instalar pacote global do npm: não use
  `sudo npm install -g`; instale o Node pelo NodeSource (12.1) ou use `npx`.
- Docker: `permission denied while trying to connect to the Docker daemon`:
  faltou `sudo usermod -aG docker $USER` e sair/entrar na sessão.
- Porta ocupada: veja quem usa com `ss -ltnp | grep 5173` e encerre com
  `kill <PID>` (ou suba em outra porta).

**Windows**

- `'node' não é reconhecido como comando`: feche e reabra o terminal depois
  de instalar; se persistir, reinstale marcando "Add to PATH".
- PowerShell bloqueia script (`npm.ps1 não pode ser carregado`): rode
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` uma vez, ou use o
  Git Bash/`cmd`.
- Docker Desktop não sobe: ative a virtualização/WSL2 conforme o instalador
  pede e reinicie; o Docker precisa estar **aberto** antes do
  `docker compose up`.
- Caminhos longos/com espaços quebram build: mova o projeto para algo como
  `C:\projetos\cardgraf-sistema-node`.
- Quebra de linha CRLF gerando diff estranho no Git: configure
  `git config --global core.autocrlf true` (no Mint, `input`).

## 13. Erros reais que já aconteceram neste projeto (e como resolver)

Registro dos problemas reais do desenvolvimento/publicação, para não repetir.
Formato: **sintoma → causa → solução**.

### 13.1 Prévia/Espaço bloqueia WhatsApp: `ERR_BLOCKED_BY_CSP`

- **Sintoma:** na prévia do arquivo/Espaço dentro da conversa, clicar nos
  botões de WhatsApp (`wa.me/...`) não abre nada; o console mostra
  `ERR_BLOCKED_BY_CSP` (ou o link externo simplesmente não responde).
- **Causa:** a prévia roda numa moldura (iframe) com política de segurança
  (CSP) que bloqueia navegação para sites externos.
- **Solução:** abrir a página **fora da prévia**: no navegador do celular/PC
  ou por link publicado (ex.: o sistema em
  https://cardgraf-sistema.cardgraf-sg.workers.dev). Não é erro do código dos
  botões — testando no navegador normal, os links funcionam.

### 13.2 Botões de WhatsApp/baixar/compartilhar orçamento "sem funcionar" na prévia

- **Sintoma:** orçamento gerado, mas "Enviar no WhatsApp", "Baixar
  PDF/imagem" e "Compartilhar" parecem mortos dentro da prévia/Espaço.
- **Causa:** a mesma moldura da prévia bloqueia links externos, downloads e
  a API de compartilhamento do navegador.
- **Solução:** 1) usar **"Copiar texto"** do orçamento e colar onde quiser; 2) usar o **menu de compartilhar** do próprio aparelho quando disponível; 3) **hospedar fora da prévia** (link publicado na Cloudflare) e abrir no
  navegador do celular — lá WhatsApp, PDF (imprimir), imagem e compartilhar
  funcionam normalmente. Vale no Windows e no Linux Mint: teste sempre no
  navegador, não só na prévia.

### 13.3 Pop-up do orçamento tudo preto, confundindo os pedidos

- **Sintoma:** ao salvar, abria um pop-up escuro que parecia erro e confundia
  qual pedido era qual.
- **Causa:** o modal do orçamento usava fundo/preto demais sem destacar o
  código do pedido e o cliente.
- **Solução:** o orçamento abre em cartão claro com a **logo CardGraf**, o
  código (`CG-0001`), o cliente, itens com unitário × quantidade e as duas
  entradas. Se voltar a confundir, confira primeiro o código no topo do
  orçamento antes de enviar.

### 13.4 Caixas de texto quebrando / layout não responsivo no celular

- **Sintoma:** campos estourando a tela, texto cortado e botões fora do lugar
  em telas estreitas.
- **Causa:** grades fixas sem quebra para celular e inputs sem largura
  máxima.
- **Solução:** layout em grade que vira uma coluna no celular
  (`grid-cols-1 sm:grid-cols-2`), inputs com `w-full` e textos com quebra
  (`truncate`/`min-w-0`). Ao mexer numa tela, teste em largura de celular
  (DevTools do navegador: `Ctrl+Shift+M` no Chrome/Edge, Windows e Mint).

### 13.5 Botão "adicionar foto" não abre o seletor de arquivos

- **Sintoma:** clicar em "Foto do produto"/"Adicionar" e nada acontecer.
- **Causa:** o `<input type="file">` escondido dentro de um `<label>` só abre
  se o clique cair no label; botão dentro de formulário também pode submeter
  o form em vez de abrir o seletor. Na prévia, o seletor pode ser bloqueado.
- **Solução:** usar `<label>` clicável envolvendo o input escondido (como
  está hoje) e `type="button"` nos botões que não salvam. Se não abrir na
  prévia, abra o link publicado no navegador. E lembre: sem R2 ativado, a
  foto é recusada com pop-up (13.6) — isso é diferente de o seletor não abrir.

### 13.6 R2 não ativado: erro 10042 e pop-up `ARMAZENAMENTO_INDISPONIVEL`

- **Sintoma:** anexar foto/gabarito/arte responde erro; no painel, criar o
  bucket R2 falha com **erro 10042** ("Please enable R2 through the Cloudflare
  Dashboard").
- **Causa:** o R2 precisa ser **ativado na conta** pelo painel da Cloudflare
  (pode pedir forma de pagamento mesmo no plano gratuito de 10 GB).
- **Solução:** 1) painel da Cloudflare → R2 → ativar; 2) criar o bucket
  `cardgraf-arquivos`; 3) recolocar o binding `[[r2_buckets]]` no deploy e
  republicar no mesmo link. Enquanto isso, o sistema mostra o pop-up
  `ARMAZENAMENTO_INDISPONIVEL` explicando, e o restante (login, catálogo,
  pedidos, cálculo, orçamento, status) funciona. Para a arte do cliente, há
  saída: contratar a criação por R$ 40 ou enviar pelo WhatsApp.

### 13.7 GitHub App sem permissão para criar repositório (403)

- **Sintoma:** ao tentar criar o repositório pelo assistente/integração:
  `403 Resource not accessible by integration`.
- **Causa:** o GitHub App conectado não tem permissão de **criar**
  repositórios na conta, só de acessar os selecionados.
- **Solução:** 1) criar o repositório **manualmente** em github.com (New
  repository, sem README se for enviar o snapshot); 2) nas configurações do
  GitHub App (Settings → Applications → Configure), **selecionar esse
  repositório** na lista de acesso; 3) só então enviar os arquivos. Commits
  separados por tema, mensagens em pt-BR (ver convenção no README/AGENTS.md).

### 13.8 Confirmação recusada para comando local do Wrangler

- **Sintoma:** um comando local (ex.: `wrangler dev`, migration local) não
  roda porque a confirmação de segurança foi recusada/expirou.
- **Causa:** comandos que mexem na máquina/conta pedem aprovação no cartão de
  permissão; sem o toque, nada executa (não é erro do Wrangler).
- **Solução:** rodar de novo e **aprovar no cartão**; conferir se o comando é
  o esperado (local × remoto: `--local` não toca produção; `--remote` toca).
  Aprovação antiga não vale para sempre — cada ação sensível pede a sua.

### 13.9 Docker não testado na máquina do assistente

- **Sintoma:** o `docker compose up` não foi validado de ponta a ponta no
  ambiente do assistente.
- **Causa:** aquela máquina não tinha Docker instalado.
- **Solução:** validar no **Linux Mint da Suelen** (seção 12.1/12.3):
  `docker compose up --build`, abrir http://localhost:5173 e
  http://localhost:8787/api/health. Produção continua na Cloudflare; Docker
  é só desenvolvimento local/portabilidade.

### 13.10 Status e etiqueta confundidos

- **Sintoma:** pedido com etiqueta/cor de um status, mas filtro/resumo
  contando em outro; ou "atrasado" parecendo status gravado.
- **Causa:** existem três coisas: status fixo, status personalizado
  (`custom:<id>`) e o **status efetivo** calculado ("atrasado" quando passa
  do prazo, sem apagar o status real).
- **Solução:** a etiqueta mostra o status efetivo; ao excluir um status
  personalizado (só admin), os pedidos voltam para "Orçamento enviado".
  Para conferir, abra o pedido: o seletor mostra o status real gravado.

### 13.11 Aprovação de arte sem layout anexado

- **Sintoma:** tentar aprovar a arte/ir para produção e o sistema recusar com
  `ARTE_SEM_LAYOUT` (ou `ARTE_NAO_APROVADA` ao mudar direto para produção).
- **Causa:** regra da Suelen: a arte **só aprova com o layout de aprovação
  anexado** ao pedido, registrando quem aprovou.
- **Solução:** abrir o pedido na lista → anexar o arquivo em "Layout da arte
  para aprovação" → "Aprovar arte e enviar para produção". Se o R2 estiver
  indisponível (13.6), o anexo falha com pop-up: ative o R2 ou combine o
  envio pelo WhatsApp até ativar — a trava continua valendo de propósito.

## 14. Instalação local completa (PostgreSQL ou SQLite, sem Cloudflare)

Além da produção na Cloudflare (Workers + D1 + R2), o sistema roda **100%
local**: API Node + tela + banco local + arquivos em pasta. A camada de
repositórios é a mesma; o que muda é o adaptador de banco em
`apps/api/src/local/d1-adapters.ts` (interface do D1 sobre SQLite ou
Postgres). **Produção não muda.**

| Modo             | Banco                                           | Precisa Docker? | Quando usar                                 |
| ---------------- | ----------------------------------------------- | --------------- | ------------------------------------------- |
| Local SQLite     | arquivo `apps/api/dados-locais/cardgraf.sqlite` | Não             | Testar/estudar rápido, um computador só     |
| Local PostgreSQL | Postgres (Docker ou instalado)                  | Recomendado     | Uso local mais "de verdade", vários acessos |
| Produção         | Cloudflare D1 + R2                              | Não             | Sistema no ar para clientes                 |

### 14.1 Com Docker + PostgreSQL (Windows e Linux Mint)

Pré-requisitos: Docker instalado e **aberto** (seção 12.1), Node 20+ e Git.

```bash
# Linux Mint
cp .env.example .env
# Windows (PowerShell)
Copy-Item .env.example .env
# Edite o .env: troque JWT_SECRET e POSTGRES_PASSWORD

docker compose up --build
```

- Tela: http://localhost:5173 · API: http://localhost:8787/api/health
- O serviço `db` é o PostgreSQL 16 (volume `pg-data`, healthcheck
  `pg_isready`); a API só sobe quando o banco está saudável, aplica as
  migrations de `apps/api/migrations-postgres/` (V1–V4, estilo Flyway) e
  o seed de status; a **tabela de preços** é semeada ao criar o administrador
  no primeiro acesso. Arquivos (fotos/artes) ficam no volume `api-arquivos`.
- Parar mantendo dados: `docker compose down`. Apagar tudo (banco+arquivos):
  `docker compose down -v` — **sem volta**, faça backup antes (14.4).
- Só o banco (para rodar a API fora do Docker):
  `npm run db:postgres:up` e depois `npm run dev:local` com `DATABASE_URL`
  descomentada no `.env`.

### 14.2 Sem Docker — SQLite local (mais simples)

```bash
npm install
cp .env.example .env        # Windows: Copy-Item .env.example .env
# No .env: troque JWT_SECRET e deixe DATABASE_URL comentada/vazia
npm run build               # compila a tela (apps/web/dist)
npm run dev:local           # API + tela em http://localhost:8787
```

Ou, para desenvolver com recarga da tela: `npm run dev:local` num terminal
(API 8787) e `npm run dev` em outro (tela 5173 com proxy). As migrations de
`apps/api/migrations/` são aplicadas sozinhas na subida; para aplicar/seed
sem subir o servidor: `npm run db:migrate:sqlite` (ou `db:seed:local`).
Arquivos ficam em `apps/api/arquivos-locais/` (ou `LOCAL_FILES_DIR`).

### 14.3 Sem Docker — PostgreSQL instalado na máquina

1. Instale o PostgreSQL: Linux Mint `sudo apt install -y postgresql`;
   Windows pelo instalador em https://www.postgresql.org/download/windows/
   (anote a senha do usuário `postgres`).
2. Crie banco e usuário:
   ```bash
   # Linux Mint
   sudo -u postgres psql -c "CREATE USER cardgraf WITH PASSWORD 'sua-senha';"
   sudo -u postgres psql -c "CREATE DATABASE cardgraf OWNER cardgraf;"
   ```
   No Windows, use o **pgAdmin** ou o `psql` do menu Iniciar com os mesmos
   comandos SQL.
3. No `.env`, descomente e ajuste:
   `DATABASE_URL=postgres://cardgraf:sua-senha@localhost:5432/cardgraf`
4. `npm run db:migrate:postgres` (migrations + seed de status) e
   `npm run dev:local`.

### 14.4 Trocar de banco, backup e restauração

- **Trocar de banco:** é só a variável `DATABASE_URL` no `.env` — com ela,
  Postgres; sem ela, SQLite. Os dados **não** migram sozinhos entre bancos:
  cada banco começa com suas migrations/seed e o primeiro acesso cria o
  administrador de novo.
- **Backup PostgreSQL (Docker):**
  `docker compose exec db pg_dump -U cardgraf cardgraf > backup-cardgraf.sql`
  (Windows PowerShell: mesmo comando; se o arquivo sair com codificação
  estranha, use `docker compose exec -T db pg_dump -U cardgraf cardgraf | Out-File -Encoding utf8 backup-cardgraf.sql`).
  Restaurar: `docker compose exec -T db psql -U cardgraf cardgraf < backup-cardgraf.sql`
  (Mint/Git Bash; no PowerShell, `Get-Content backup-cardgraf.sql | docker compose exec -T db psql -U cardgraf cardgraf`).
- **Backup SQLite:** pare a API e copie o arquivo
  `apps/api/dados-locais/cardgraf.sqlite` (e a pasta `arquivos-locais/`).
  Restaurar = colocar os arquivos de volta no mesmo lugar.
- **Arquivos:** nos dois modos, faça backup também da pasta/volume de
  arquivos (`arquivos-locais/` ou volume `api-arquivos`).

### 14.5 Erros comuns do modo local

- **`porta 5432 ocupada` / `bind: address already in use`:** já há um
  Postgres rodando na máquina. Pare o serviço local ou mude a porta no
  `docker-compose.yml` (`"5433:5432"`) e ajuste a `DATABASE_URL` para 5433.
- **`password authentication failed for user "cardgraf"`:** senha do `.env`
  (`POSTGRES_PASSWORD`/`DATABASE_URL`) diferente da que criou o volume.
  Trocar a senha no `.env` **não** troca a do banco já criado: ou volte à
  senha antiga, ou apague o volume (`docker compose down -v`, perde os
  dados) e suba de novo.
- **`connect ECONNREFUSED 127.0.0.1:5432` (conexão recusada):** o Postgres
  não está de pé. Com Docker: `npm run db:postgres:up` e confira
  `docker compose ps` (db precisa estar `healthy`). Sem Docker: inicie o
  serviço do PostgreSQL (Mint: `sudo systemctl start postgresql`; Windows:
  Serviços → postgresql → Iniciar).
- **Volume "sumiu" com os dados:** `docker compose down -v` apaga volumes.
  Para só parar, use `docker compose down` ou `docker compose stop`.
- **`JWT_SECRET` não definido:** copie o `.env.example` para `.env` e troque
  o segredo (seção 5). Sem ele a API local nem sobe, de propósito.
- **Tela abre mas API não responde:** confira http://localhost:8787/api/health
  e o terminal da API; em dev com Vite (5173), a API local precisa estar de
  pé na 8787.

### 14.6 O que foi testado (honestidade)

- **SQLite local: testado de verdade** neste ambiente (subiu API+tela,
  aplicou V1–V3, criou admin, seed de 16 produtos, cliente e pedido).
- **PostgreSQL: não testado de verdade neste ambiente** (sem Docker aqui).
  A camada tem testes unitários da tradução de SQL
  (`apps/api/src/__tests__/local-adapters.test.ts`) e migrations equivalentes
  versionadas, mas a primeira subida com Postgres deve ser validada na
  máquina da Suelen (Mint): `docker compose up --build` e conferir
  `/api/health`, primeiro acesso e um pedido de teste.

## 15. Notificações internas e muita gente ao mesmo tempo (10–100 usuários)

### 15.1 Central de notificações (sininho 🔔)

O sistema tem notificações **dentro dele mesmo**, sem depender de e-mail
ou WhatsApp. O sininho no topo mostra quantas estão **não lidas**;
tocando nele abre a central, dá para marcar uma como lida (tocando nela)
ou **todas** de uma vez. Tocar numa notificação de pedido leva para a
lista de pedidos (equipe).

Eventos que geram notificação: novo pedido, arte em aprovação, arte
aprovada, pagamento/entrada, mudança de status, orçamento enviado,
pedido **atrasado**, cliente novo, entrega/retirada e arquivo enviado
(layout/comprovante).

**Quem vê o quê (visibilidade por perfil, decidida no servidor):**

| Perfil        | Recebe                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| Administrador | Tudo                                                                                                        |
| Atendente     | Pedidos que ele atende + pedidos sem atendente (ex.: criado pelo cliente) + avisos da equipe (cliente novo) |
| Cliente       | Só os próprios pedidos                                                                                      |

Quem fez a ação não se autonotifica. A mesma notificação nunca duplica:
cada evento tem uma chave anti-duplicação no banco
(`user_id + dedupe_key` único), então polling e retry são seguros.

**Como a tela busca:** polling espaçado da contagem — **~60 segundos**
para a equipe e **~120 segundos** para a cliente, com variação
aleatória de ±20% (*jitter*, para as abas não buscarem todas no mesmo
segundo; Passo 10, Rodada A, §45). Aba escondida é **pausa de
verdade**: o relógio é cancelado e nenhuma requisição sai; ao voltar
para a aba, a busca é imediata. Poll que falha **não repete na hora**
(sem retry da tela): recua dobrando a espera (teto de 8 min) e
respeita o `Retry-After` do servidor. Quando o contador sobe depois
da primeira leitura, aparece o aviso (toast) de notificação nova. A
lista completa só carrega ao abrir o sininho. Sem WebSocket: para
este tamanho, polling é mais simples e cabe folgado no plano
gratuito. O aviso de **pedido atrasado** nasce no Cron de 30 min (o
mesmo do reenvio de e-mail/WhatsApp), não mais a cada poll — pode
levar até ~30 min depois da virada do prazo; os demais eventos
continuam imediatos, gerados na própria ação, sempre sem duplicar
(chave anti-duplicação no banco).

Rotas (também na coleção do Postman):

```text
GET   /api/notifications?page=1&limit=50&naoLidas=1
GET   /api/notifications/unread-count
PATCH /api/notifications/:id/read
POST  /api/notifications/read-all
```

### 15.2 O que foi feito para não cair com 10, 20, 50 ou 100 pessoas

- **Filtro de status no banco** (índices), paginado (máx. 100 por página).
  Antes o sistema buscava até 1000 pedidos e filtrava em memória.
- **Resumo e clientes agregados no banco** (uma consulta `GROUP BY`),
  sem carregar todos os pedidos para somar na aplicação.
- **Sem N+1**: itens/arquivos de vários pedidos numa consulta só.
- **Cache curto** de catálogo (30s) e aparência (60s) no navegador;
  foto de produto com cache longo.
- **Seed do catálogo** confirmado uma vez por isolate, sem consultar o
  banco a cada pedido.
- **Código temporário do pedido com UUID**: com muita gente criando
  pedido no mesmo milissegundo, o código antigo (`TMP-<timestamp>`)
  colidia. Agora não colide.
- **Rate limiting** (janela de 1 minuto): 600 requisições/min por
  usuário logado; 30/min por IP+usuário no login (força bruta numa
  conta é barrada, mas 100 pessoas da mesma rede logando juntas não se
  bloqueiam); 120/min no sininho. Excesso responde **429
  `MUITAS_REQUISICOES`** com pop-up amigável, em vez de derrubar.
- **Limite de corpo**: JSON até 1 MB (`413 CORPO_MUITO_GRANDE`),
  arquivo até 25 MB.
- **Cliente HTTP resiliente**: timeout de 15s; leitura (GET) tenta até
  3 vezes com espera crescente em erro de rede/429/503; escrita
  (criar pedido, pagar) **nunca** repete sozinha, para não duplicar —
  quem decide tentar de novo é a pessoa, vendo o pop-up com o motivo.
- **Falha ao notificar não derruba a ação**: se a notificação falhar,
  o pedido continua criado; o erro vai para o log do servidor.

### 15.3 Teste de carga (rodar você mesma, Windows e Linux Mint)

```bash
# 1. Suba o sistema local com banco vazio de teste (seção 14)
#    Linux Mint:
JWT_SECRET=teste-local npm run dev:local
#    Windows (PowerShell):
$env:JWT_SECRET="teste-local"; npm run dev:local

# 2. Em outro terminal, na pasta do projeto:
npm run test:carga            # níveis 10,20,50,100
node scripts/carga.mjs 10,50  # só alguns níveis
```

Cada usuário simulado faz login (usuários distintos), abre o catálogo,
lista pedidos, consulta o sininho e cria 1 pedido, todos ao mesmo
tempo. Resultado medido nesta rodada (Node + SQLite local, máquina do
assistente — o seu número varia):

```text
 10 usuários simultâneos:  50 requisições, 0 erros, p50 64ms,  p95 186ms
 20 usuários simultâneos: 100 requisições, 0 erros, p50 103ms, p95 341ms
 50 usuários simultâneos: 250 requisições, 0 erros, p50 109ms, p95 1016ms
100 usuários simultâneos: 500 requisições, 0 erros, p50 206ms, p95 1983ms
```

> Erro real encontrado por este teste: na primeira versão, o limite de
> login era **por IP** e 50/100 usuários do mesmo IP tomaram 429. A
> correção foi limitar por **IP+usuário**. Se você vir `429
MUITAS_REQUISICOES` em uso normal, é esse limite — aguarde 1 minuto;
> se persistir, confira se alguma tela ficou em loop de requisições.

### 15.4 Limites honestos do plano gratuito (Cloudflare)

Capacidade estimada para o uso da CardGraf: **10–100 pessoas logadas
usando normalmente cabem** no plano gratuito, com folga. O teto não é
"pessoas ao mesmo tempo" e sim volume por dia:

- **Worker:** 100 mil requisições/dia. Conta de guardanapo: 100 pessoas
  × 8h × ~1 ação a cada 30s ≈ 96 mil — ou seja, 100 pessoas o dia
  inteiro clicando sem parar encosta no teto; uso real de gráfica
  (abrir, registrar, conferir) fica bem abaixo. O polling do sininho
  soma ~2/min por pessoa com a aba visível.
- **D1:** 5 milhões de linhas lidas e 100 mil escritas por dia, 5 GB.
  Pedido criado escreve poucas linhas; leitura é paginada e indexada.
- **CPU por requisição:** 10 ms no plano gratuito (espera de banco não
  conta). Consultas pesadas foram tiradas do caminho quente justamente
  por isso.
- Se passar do teto num dia, o sistema **pausa até virar o dia**
  (meia-noite UTC) em vez de gerar cobrança surpresa. Degradação
  graciosa: pop-ups com o motivo, sem perder pedido já salvo.

**Se crescer além disso**, nesta ordem: (1) plano Workers Paid
(US$ 5/mês, limites muito maiores); (2) cache do catálogo/aparência na
borda; (3) fila para notificações/relatórios; (4) separar leitura
pesada (relatórios) do fluxo de pedidos. Nada disso exige reescrever o
sistema: as camadas já isolam onde mexer.

## 16. Tema modular, responsividade, carrinho, pagamento travado e CEP

### 16.1 Personalizar o visual (só administradora)

Em **Personalizar**, a administradora ajusta o tema inteiro do sistema,
com prévia ao vivo antes de salvar: cor da fonte do **título**, do texto
**geral** e da **descrição**; **tamanho** dos títulos (14–40) e das
descrições (11–24); cores dos **cards**, do **banner do topo**, do
**menu**, do **rodapé** e do **fundo**; além das cores principal e
secundária, aviso, banner e logomarca. O botão **Restaurar padrão
CardGraf** volta aos valores originais na prévia (só grava ao salvar).
O resumo do pedido é escuro com fontes **brancas** e um único destaque
(amarelo) — só 2 cores, para não poluir.

Por baixo: o tema é um JSON na tabela de configurações
(`GET/PUT /api/appearance`, PUT parcial e só admin) e a tela aplica
**CSS variables** (`--cg-*`, em `apps/web/src/utils/tema.ts` +
`index.css`). Tema antigo salvo sem os campos novos ganha os padrões na
leitura — nada quebra ao atualizar.

### 16.2 Responsividade (celular, tablet, notebook, PC e TV)

O container é fluido e cresce por faixa de tela (celular → notebook
~1216px → PC → TV até 1600px), com fonte escalando por `clamp`, grades
adaptativas (catálogo 1→2→3→4 colunas) e menu/filtros com rolagem
lateral em vez de quebrar no notebook. Para conferir: abra as
ferramentas do navegador (F12), alterne os tamanhos 360, 768, 1024,
1366, 1920 e veja que não aparece rolagem horizontal. No Linux Mint e
no Windows o caminho é o mesmo (Chrome/Edge/Firefox, F12 → modo
responsivo).

### 16.3 Carrinho: um item por vez, continuar escolhendo

No catálogo do cliente, **Adicionar ao carrinho** coloca **um** produto
por vez e fica no catálogo; a barra **Ver carrinho / finalizar (n)**
mostra quantos já foram. No formulário, **Continuar escolhendo** volta
ao catálogo **sem perder** os itens nem as configurações — o formulário
fica guardado. Cada item pode ser removido da lista do carrinho.
Carrinho vazio não salva (pop-up explica).

### 16.4 Pagamento: 50%, pago e parcela única (valores travados)

- **Pago 50%**: a 1ª entrada é preenchida com metade do total e
  **bloqueada**; a 2ª fica **zerada**. O restante aparece como valor a
  ser pago **na retirada ou antes da entrega do material**
  (`remainingCents` na API).
- **Pago**: 1ª entrada com 100% bloqueada, 2ª zerada.
- **Parcela única** (marque se o pagamento for de uma vez só, em uma
  única forma de pagamento): a 2ª entrada/forma some da tela, fica só
  **uma** forma visível.
- Para a equipe editar valores na mão, volte a opção para "ainda não
  pagou": aí as duas entradas manuais voltam. O servidor impõe a mesma
  regra (`domain/pagamento.ts`) — valor manual divergente com opção
  travada é ignorado, não é só a tela.

### 16.5 CEP puxando o endereço

No registro do pedido (entrega), digite o **CEP**: ao completar 8
dígitos o sistema consulta `GET /api/cep/:cep` (o servidor consulta o
ViaCEP com timeout de 5s; limite de 60 buscas/min por usuário) e
preenche logradouro, bairro, cidade/UF e complemento. Complete com
**número** e **ponto de referência**. Erros com código e pop-up:
`CEP_INVALIDO` (não são 8 dígitos), `CEP_NAO_ENCONTRADO`,
`CEP_INDISPONIVEL` (rede/serviço fora) — nesses casos o endereço
continua editável para preencher na mão. Os campos `cep`,
`addressNumber` e `addressReference` ficam gravados no pedido
(migration **V6**); o endereço composto segue em `address` para
orçamento/WhatsApp. No Postman, a pasta "CEP e tema" traz os exemplos.

> Erro real desta rodada: a regra antiga de "pago 50%" deixava a outra
> metade como 2ª entrada, o que confundia com valor já pago. A regra
> nova zera a 2ª e expõe o restante separado; pedidos antigos com
> metade na 2ª continuam mostrando o restante certo
> (`remainingCents = total − 1ª entrada`).

## 17. Boas-vindas do visitante, login para concluir, WhatsApp sem número e modais

### 17.1 Visitante vê a vitrine; só conclui logado

Quem abre o link **sem login** vê a tela de **boas-vindas** (logo, banner
e cores personalizados pela administradora), um **carrossel lateral** com
foto, nome e preço dos produtos deslizando (pausa ao passar o mouse/tocar;
botão pausar/retomar; quem prefere menos movimento no aparelho vê rolagem
manual) e o catálogo completo com busca e categorias. O visitante pode
**montar o carrinho** normalmente: ele fica guardado no aparelho
(`localStorage`, só os códigos dos produtos). Ao tocar em **finalizar**, o
sistema pede **login ou cadastro** — sem perder o carrinho: depois de
entrar como cliente, o formulário abre direto com os itens restaurados.
Pedido salvo limpa o carrinho. Equipe logada mantém o fluxo de sempre.

Por baixo: rotas públicas são só leitura e por método+caminho exato
(`GET /api/products`, `GET /api/appearance`, foto de produto/variação,
health, entrar/cadastrar). O visitante recebe um DTO público **sem**
gabarito nem campos internos; criar pedido, escrever produto e baixar
gabarito continuam exigindo login (401 `NAO_AUTENTICADO`). A vitrine tem
limite próprio de 600 requisições/min por IP. No Postman, a pasta
"Vitrine pública (visitante)" traz os exemplos (catálogo/aparência sem
token e a tentativa de criar pedido sem login, que deve dar 401).

### 17.2 WhatsApp sem exibir o número e sem botão duplicado

Os botões dizem só **"Fale conosco"** (ou "Fale conosco no WhatsApp" no
orçamento impresso); o número **não aparece** em tela, rodapé, login,
termos nem orçamento — o link continua abrindo o WhatsApp comercial. Cada
tela tem **um único** botão de contato (no topo), sem duplicados.

### 17.3 Sino de notificações

O sino é um ícone **vetorizado (SVG) branco** no **canto direito do topo**,
com contador de não lidas. Ao tocar, abre a central de notificações como
pop-up centralizado (fecha no fundo ou no ×).

### 17.4 Erro real: pop-ups maiores que a tela no notebook/PC

> Relato da dona testando: ao abrir um pop-up, ele ficava **maior que a
> tela** — só aparecia direito no celular; no notebook/PC estourava.
> Causa: alguns modais (termos/LGPD, imagem expandida) não tinham altura
> máxima, e o painel de notificações era posicionado de forma absoluta e
> vazava para o lado em telas baixas/estreitas.
>
> Correção: classe compartilhada de modal (`index.css`: `.cg-modal-fundo`,
> `.cg-modal` e tamanhos sm/md/lg/xl) aplicada em **todos** os pop-ups
> (notificações, erros, arte, orçamento, termos, imagem). Largura máxima
> relativa à tela (`min(tamanho, 100vw − margens seguras)`), altura
> máxima `100dvh − margens` com **rolagem interna**, e breakpoints para
> celular, tablet, notebook, PC e TV (na TV o modal cresce um pouco, sem
> virar tela cheia). Conferido nos tamanhos 360, 768, 1024, 1366 e
> 1920px: o painel sempre cabe na tela. Para testar no Linux Mint ou no
> Windows: F12 → modo responsivo → alternar esses tamanhos e abrir
> notificações, termos e um orçamento.

## 18. Ver como cliente, imagem do aparelho, tamanho do banner e menu hambúrguer

### 18.1 Ver como cliente (só administradora)

Na navegação da adm, **Ver como cliente** mostra o site como o cliente vê
(aparência salva); em **Personalizar**, o botão de mesmo nome usa o que está
no formulário, **mesmo sem salvar**. Uma barra amarela fixa avisa que é
pré-visualização, alterna **Visitante / Cliente logado** e tem **Voltar à
visão adm**. Nada na prévia cria pedido: adicionar/finalizar/registrar/meus
pedidos abrem pop-up explicando, e o carrinho real não é tocado. A conta adm
continua logada o tempo todo.

### 18.2 Imagem do banner e da logomarca pelo aparelho

Em **Personalizar**, **Escolher imagem do banner/logomarca do aparelho** abre
a galeria/arquivos do celular ou PC. A imagem é redimensionada e comprimida
no próprio aparelho (logo até 512px, banner até 1600px) e salva na hora, com
prévia; **Remover imagem enviada** volta ao padrão/URL. O campo por URL
continua existindo.

A imagem otimizada é gravada no **R2** (bucket de arquivos) e no banco
fica só um ponteiro pequeno (tabela de configurações, fora do JSON da
aparência) — Passo 10, Rodada C, §45. O teto rígido de **180 KiB por
imagem** continua, conferido no servidor pelo conteúdo real do arquivo
(só JPEG/PNG/WebP; SVG/HTML são recusados), e a leitura é pública com
cache. Imagem antiga guardada no banco continua exibindo e migra para o
R2 sozinha na primeira leitura/salvamento, sem mudar o endereço; sem R2,
a imagem volta a ficar no banco como reserva, sem quebrar a tela. Erros
com código e pop-up: `IMAGEM_TIPO_INVALIDO`, `IMAGEM_INVALIDA`,
`IMAGEM_MUITO_GRANDE`, `IMAGEM_NAO_ENCONTRADA`. Foto HEIC de iPhone pode
não abrir em alguns navegadores — o pop-up orienta usar JPG/PNG ou URL.
Rotas:
`GET|PUT|DELETE /api/appearance/images/logo|banner` (gravar/remover só adm;
no Postman, pasta "Personalização avançada").

### 18.3 Tamanho do banner e logo clicável

Em Personalizar, sliders de **altura do banner** (automática ou 120–560px) e
**largura** (60–100%), com prévia. No celular a altura encolhe sozinha e a
largura é sempre total; em telas maiores vale o valor escolhido, com tetos
relativos à tela para nunca estourar. **Clicar na logo** (topo, boas-vindas
ou login) volta ao início: visitante → boas-vindas, cliente → catálogo,
equipe → tela inicial dela, sem sair da conta.

### 18.4 Menu hambúrguer no celular

No celular, a navegação fica dentro do botão de **3 listras** no topo (vale
para visitante, cliente, atendente e adm): toque para abrir, escolha a opção
e o menu fecha; também fecha tocando fora ou com Esc. No tablet, notebook,
PC e TV as opções ficam visíveis em linha. É um único conjunto de botões —
só muda a apresentação, sem duplicados. Sino e "Fale conosco" ficam sempre
visíveis fora do menu.

## 19. Correções de teste real: CEP, vários itens, status, dias úteis e valor manual

Rodada a partir de testes da administradora no celular/notebook. Erros reais
relatados e o que foi feito em cada um:

### 19.1 CEP não buscava/preenchia

Sintoma: digitar o CEP não preenchia rua/bairro/cidade. Causa provável: a
consulta dependia de uma fonte só (ViaCEP consultado pelo servidor); qualquer
falha de rede/timeout a partir do Worker virava erro e nada preenchia.
Correção em camadas: (1) servidor tenta ViaCEP e, se falhar, **BrasilAPI**
(`GET /api/cep/:cep`, mesmos códigos `CEP_INVALIDO`/`CEP_NAO_ENCONTRADO`/
`CEP_INDISPONIVEL`); (2) a tela tem botão **Buscar CEP**, busca ao sair do
campo e ao colar, e se a nossa API falhar tenta o ViaCEP direto no navegador;
(3) mensagem clara de buscando/encontrado/não encontrado, foco vai para o
**Número** e o preenchimento manual continua sempre liberado.

### 19.2 Pedido com mais de 1 item não salvava/gerava orçamento

Sintoma: com vários itens no carrinho, salvar falhava. Causa: os itens eram
gravados num insert único; cada item tem 16 colunas e o D1 (banco da
Cloudflare) limita ~100 variáveis por consulta — a partir de ~7 itens o
pedido inteiro estourava (no SQLite local não há esse teto, por isso lá
salvava). Correção: itens gravados em **lotes sequenciais de 4**. Testado com
8 itens misturando unidade + banner/adesivo por m². A adm também ganhou
**página de início** (apresentação + catálogo) para adicionar vários itens ao
carrinho e finalizar como equipe; logo clicável volta ao início.

### 19.3 Cards compactos no novo pedido

Cada produto vira um card menor: foto, nome, **total do item** em destaque,
"Em até 3x de R$ X sem juros" e "Preço unitário: R$ Y". Os detalhes
(variação, tamanho, cores, medidas do m², quantidade, cálculo) só aparecem ao
tocar em **Detalhes/Editar**; item recém-adicionado já abre expandido. Os
blocos da arte foram corrigidos para não estourar no celular (perfil adm).

### 19.4 Status ao concluir o pedido

Precedência (regra no servidor, `statusInicialPedido`): contratou criação de
arte → **Pedido em verificação** (sempre, independente do valor pago;
atualizado na seção 25); pago/parcela única → **Pago**;
pago 50% → **Pago 50%**; valor manual zerado ou parcial abaixo de 50%
→ **Pagamento pendente de aprovação** (decisão da dona em 14/12/2026);
valor manual de 50% ou mais → **Pedido em verificação** (a equipe
confere valor/comprovante). Os status novos aparecem
em filtros (inclusive do cliente), seletor da equipe e notificações.

### 19.5 Prazo só em dias úteis

A previsão de entrega/retirada conta **dias úteis** (sábado e domingo não
contam): ex. pedido no domingo com prazo de 7 dias úteis prevê a terça da
semana seguinte. Vale para a data gravada no pedido e para a prévia na tela.

### 19.6 Criação de arte contratada

Ao marcar **Contratar criação de arte**, para o cliente some a opção de enviar
arquivo (no formulário e no detalhe do pedido) e aparece o informativo:
status **Pedido em verificação** (seção 25), envio para aprovação em **até 4 dias
úteis** e o designer responsável entra em contato no **WhatsApp em até 1 dia
útil** para receber os dados da arte. As datas vêm no pedido
(`artApprovalDueDate`/`designerContactDueDate`). A equipe continua podendo
anexar o layout para aprovação.

### 19.7 Valor manual, falta pagar, Pix e impressão

- A caixa de sinal tem **Valor manual / Pago 50% / Pago** ("pago 100%" virou
  só "Pago"). O comportamento de **Pago 50%** e **Pago** é o mesmo no perfil
  adm e no perfil cliente (mesmo formulário): seta e bloqueia os valores das
  entradas e usa os mesmos textos claros — no cliente, Pago 50% já vem
  selecionado, pois ele só finaliza pagando no mínimo metade. **Valor manual zera as duas entradas** para digitar quanto foi
  pago em cada uma — o sistema não completa sozinho.
- **Falta pagar** é sempre total − 1ª entrada e aparece em palavras simples:
  "Falta pagar: R$ 171,00 — deverá pagar na 2ª entrada: R$ 171,00 (na
  retirada ou antes da entrega)". Nunca consta como já pago o que ainda falta.
- Pagamento em **Pix**: aviso para enviar o **comprovante Pix pelo WhatsApp**
  (botão "Fale conosco") ou **anexar a imagem** no pedido (cliente anexa em
  "Meus pedidos"; enquanto o R2 não ativa, o pop-up orienta o WhatsApp).
- Aviso em novo pedido/resumo/orçamento/detalhe: **"O pedido só é colocado
  para impressão após o pagamento de no mínimo 50% do valor total."**
- Botão **Entrar** visível na página de boas-vindas para todos os perfis
  (visitante entra/cadastra; logado entra no sistema), sem duplicar no menu.

## 20. Erro real: link baixava um arquivo em vez de abrir o site

**Sintoma (13/12/2026):** ao clicar em
https://cardgraf-sistema.cardgraf-sg.workers.dev o navegador **baixava um
arquivo** (sem extensão, ex. `~/Downloads/Dy2QhQq9`) em vez de abrir o
sistema.

**Causa:** os arquivos do frontend (assets do Worker) estavam gravados com
`Content-Type: application/octet-stream` — inclusive o `index.html`, o JS e
o CSS. Com esse tipo, o navegador entende "arquivo para baixar", não
"página para mostrar". O tipo é definido no envio dos assets: se o upload
não informa o tipo de cada arquivo, fica `octet-stream`; e como o hash do
asset não muda quando só o tipo está errado, um novo deploy comum **não**
reenvia os arquivos e o erro continua.

**Solução aplicada (na raiz, em duas camadas):**

1. O Worker define o Content-Type pela extensão ao servir o frontend
   (`apps/api/src/http/static-assets.ts`, com testes em
   `__tests__/static-assets.test.ts`): rota sem extensão e `.html` →
   `text/html; charset=utf-8`, `.js` → `text/javascript`, `.css` →
   `text/css`, imagens/fontes idem, mais `x-content-type-options: nosniff`.
   Para isso valer sempre, `run_worker_first = true` no `[assets]` do
   `wrangler.toml` (o Worker roda antes dos assets).
2. Os assets foram reenviados com o tipo correto de cada arquivo (forçando
   hash novo), preservando bindings `APP_NAME/ASSETS/DB` e o segredo
   `JWT_SECRET` (`keep_bindings: ["secret_text"]`), sem apagar dados.

**Como conferir depois de qualquer deploy:**

```bash
curl -I https://cardgraf-sistema.cardgraf-sg.workers.dev/
# esperado: Content-Type: text/html; charset=utf-8
curl -I https://cardgraf-sistema.cardgraf-sg.workers.dev/assets/<arquivo>.js
# esperado: Content-Type: text/javascript; charset=utf-8
curl -I https://cardgraf-sistema.cardgraf-sg.workers.dev/assets/<arquivo>.css
# esperado: Content-Type: text/css; charset=utf-8
```

**Atualização (Passo 10, Rodada B, 16/12/2026, só no dev):** o
`run_worker_first = true` virou `run_worker_first = ["/api/*"]` no
`wrangler.toml` (dev e produção; produção só entra no `PUBLICAR`).
A tela passou a ser servida como asset na borda da Cloudflare, sem
gastar invocação do Worker, com `apps/web/public/_headers`:
`x-content-type-options: nosniff` em tudo, cache imutável de 1 ano
(`public, max-age=31536000, immutable`) só em `/assets/*` (JS/CSS
com hash no nome) e index revalidando a cada abertura
(`public, max-age=0, must-revalidate`, para não ficar preso em
versão velha). `/api/*` continua sempre no Worker. A correção por
extensão do item 1 continua no código como segunda camada
(servidor local/testes). Conferido no dev depois de publicar:
`/` e rota profunda da SPA `200 text/html` revalidando, JS
`200 application/javascript` e CSS `200 text/css` imutáveis, todos
com `nosniff`; `/api/health` ok e rota protegida sem login `401`
JSON. Detalhe e ganho de cota no §45.

Se voltar `application/octet-stream`, não adianta só republicar: é preciso
reenviar os assets com o tipo certo (ou manter a correção do item 1, que já
protege o site mesmo se o upload vier sem tipo). Atenção ao cache da borda:
logo após corrigir, o `/` pode responder o tipo antigo por alguns instantes
(`CF-Cache-Status: HIT`); teste também com `?v=1` no fim do link.

## 21. Fluxo do pedido, prazo após a arte, e-mail verificado, perfil e senha

### 21.1 Os dois fluxos (linha do tempo na tela)

Ao registrar o pedido, no detalhe e no orçamento aparece uma **linha do
tempo visual** com a etapa atual destacada:

- **Sem criação de arte:** 1 Aguardando pagamento → 2 Pago 50% →
  3 Pagamento confirmado → 4 Pedido em verificação → 5 Em produção →
  6 Pronto → 7 Pago → 8 Pagamento confirmado → 9 Entregue.
- **Com criação de arte:** 1 Aguardando pagamento → 2 Pago 50% →
  3 Pagamento confirmado → 4 Pedido em verificação →
  5 Arte em processo de criação → 6 Arte em aprovação →
  7 Arte aprovada → 8 Em produção → 9 Pronto → 10 Pago →
  11 Pagamento confirmado → 12 Entregue. (Etapa 4 incluída na seção 25.)

(Atualizado na seção 23: entraram as etapas **Pagamento confirmado** e,
no carrinho/registro, o fluxo começa do zero — nenhuma etapa marcada
antes de registrar o pedido.)

Status antigos continuam válidos (ex.: "pagamento pendente de aprovação"
conta como Aguardando pagamento na linha do tempo). Com **criação de arte
contratada**, o pedido nasce em **Pedido em verificação**, independente do
valor pago (seção 25). Sem arte contratada: valor manual zerado ou
parcial abaixo de 50% nasce em **Pagamento pendente de aprovação**
(decisão da dona em 14/12/2026); valor manual de 50% ou mais vai para
**Pedido em verificação**; pago total nasce **Pago**.

### 21.2 Prazo de produção (atualizado na seção 23)

O prazo (dias úteis, sábado/domingo fora) **só começa a contar** quando um
atendente ou a administradora altera o status para **Arte aprovada** — o
que exige o layout de aprovação anexado, como antes. Antes disso a tela
mostra "começa a contar após a aprovação da arte (X dias úteis)", sem data
enganosa, e o pedido nunca fica "atrasado". Ao aprovar, o sistema grava
quem aprovou, quando, e calcula a data prevista somando os dias úteis de
produção a partir da aprovação. Só então a equipe pode ajustar a data
manualmente ou mudar para **Em produção**.

### 21.3 Notificações para todos, com link para o pedido

Cliente realizou um pedido ⇒ **administradora e todos os atendentes** são
notificados. Mudou o status (incluindo arte aprovada e status
personalizado) ⇒ notificação para **administradora, atendentes e o cliente
dono** — quem fez a ação não recebe aviso de si mesmo. Tocar na
notificação marca como lida e **abre o pedido** direto no detalhe.

### 21.4 Cadastro com e-mail verificado (código de 6 dígitos)

Cadastro público (cliente e primeira administradora) pede **e-mail válido
e único**. A conta só passa a valer depois de digitar o **código de 6
dígitos enviado ao e-mail** (vale 30 minutos, no máximo 5 tentativas,
reenvio com espera de 60 segundos; o código fica guardado só como hash).
Login aceita **usuário ou e-mail**; conta pendente recebe o erro
`EMAIL_NAO_VERIFICADO` e a tela abre a verificação/reenvio.

Transição segura: **contas que já existiam** antes desta rodada (sem
e-mail) continuam entrando normalmente — ninguém fica trancado fora. A
administradora pode cadastrar o e-mail delas em Perfis (com código no
e-mail novo, como qualquer troca). Perfis criados pela administradora
nascem com e-mail confirmado por ela. **Só a administradora altera
e-mail** — o dela e o de qualquer outra pessoa (decisão da Suelen em
15/12/2026): a troca exige código no e-mail novo, avisa o e-mail antigo
e só vale depois que a pessoa confirma o código em **Meu perfil**.
Cliente/atendente/designer só **adicionam** o primeiro e-mail, uma única
vez, com código; tentar alterar recebe `EMAIL_SOMENTE_ADMIN`.

**Meu perfil** (todos os perfis, no menu): mostra todos os dados da conta
e permite editar os campos permitidos e **alterar a senha** (senha atual +
nova). **Esqueci minha senha** na tela de login: código de 6 dígitos no
e-mail verificado + nova senha; a resposta é sempre genérica (não revela
se o e-mail existe) e trocar a senha **revoga as outras sessões**.

### 21.5 Ligar o envio de e-mail (passo único da administradora)

Honestidade: **sem provedor configurado, nenhum e-mail é enviado** — a
tela avisa isso e a conta fica aguardando verificação. O envio gratuito
da própria Cloudflare (Workers Free) só entrega para endereços verificados
da própria conta, não para clientes quaisquer; por isso o sistema usa um
**adaptador plugável** para provedor transacional gratuito:

- **Brevo** (recomendado sem domínio próprio): conta gratuita, verificar
  um remetente, criar chave de API v3. Plano gratuito de 300 e-mails/dia
  (conferido em dez/2026; a conta pode passar por validação inicial).
- **Resend**: plano gratuito de 100 e-mails/dia e 3.000/mês, mas exige
  **domínio próprio verificado** (SPF/DKIM no DNS) para enviar a clientes.

Passo a passo (produção, na pasta do projeto):

```bash
# 1. Crie a conta gratuita no provedor e gere a chave de API.
# 2. Guarde a chave como SEGREDO na Cloudflare (nunca no código/GitHub):
cd apps/api
npx wrangler secret put EMAIL_API_KEY
# 3. Configure provedor e remetente (vars não secretas) — edite o
#    wrangler.toml descomentando o exemplo, ou pelo painel da Cloudflare:
#    EMAIL_PROVIDER = "brevo"   (ou "resend")
#    EMAIL_FROM = "remetente-verificado@exemplo.com"
#    EMAIL_FROM_NAME = "CardGraf SG"
# 4. Republique e teste cadastrando um cliente com seu e-mail.
```

Local (Windows e Linux Mint): copie `.env.example` para `.env` (ou
`apps/api/.dev.vars.example` para `.dev.vars`) e preencha
`EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` — esses arquivos estão no
`.gitignore` e **nunca** vão para o GitHub. Erros comuns: código não chega
(caixa de spam; remetente não verificado no provedor; conta Brevo ainda em
validação; domínio Resend sem SPF/DKIM), `EMAIL_ENVIO_FALHOU` (chave ou
remetente recusados pelo provedor — confira sem colar a chave em chat),
código expirado/inválido (peça reenvio após 60s).

### 21.6 Clientes → pedidos → detalhe

Em **Clientes** (atendente e administradora), tocar num cliente abre os
**pedidos dele**; tocar num pedido abre o **detalhe completo** (itens,
pagamento, fluxo, prazo, arte, anexos), com botão para voltar aos
clientes sem perder o contexto.

### 21.7 Rodapé completo (todas as telas)

O rodapé aparece para visitante, cliente, atendente, administradora e na
tela de login, nas cores do tema: **Institucional** (Início, Fale conosco,
Políticas de uso e privacidade, Balcões/pontos de retirada), **Minha
conta** (Meus dados, Pagamentos, Meus pedidos, Carrinho), **Fale com a
gente** (endereço e horário editáveis em **Personalizar → Rodapé**, botão
verde "Fale por WhatsApp" sem exibir o número e Instagram @cardgrafsg),
**Pagamento** (selos das formas que o sistema aceita: Pix, dinheiro,
cartão de crédito/débito, transferência e boleto, com ícones genéricos),
**Entrega** (retirada/entrega, texto editável) e linha final com logo,
aviso de prazo/impressão e © CardGraf SG. No celular as colunas empilham.
Os links levam às telas reais de cada perfil (visitante é levado ao login
onde precisa); políticas abrem os termos existentes e balcões mostram os
pontos de retirada cadastrados (leitura pública só dos pontos ativos).
Endereço/horário começam vazios — preencha em Personalizar; nenhum dado de
outra gráfica foi copiado da foto de referência, só o estilo.

## 22. Vitrine da página inicial: faixa, banners, seções, categorias e selos

A página inicial (boas-vindas do visitante e início do cliente) tem uma
**vitrine editável pela administradora**, sem mexer em código: faixa de
mensagens no topo, banners, seções rolantes de produtos, categorias
redondas e selos de confiança. Tudo fica guardado junto da aparência
(mesmo JSON de configurações do tema, seção 16.1) — **sem tabela nova e
sem migration**. Visitante e cliente só veem o resultado; atendente não
edita.

### 22.1 Onde fica, prévia e o botão Salvar (leia primeiro)

1. Entre como administradora e abra **Personalizar**.
2. Role até **“Vitrine da página inicial”** (fica antes da prévia ao vivo
   de menu/banner/card/resumo).
3. Edite à vontade: **tudo mexe só no formulário desta tela**. Nada muda
   para o cliente enquanto você não salvar.
4. Para conferir antes, toque em **“Ver como cliente”** (topo da tela de
   Personalizar): a prévia usa as alterações **ainda não salvas**, do
   jeito que o visitante/cliente veria (seção 18.1). Volte à visão adm
   para continuar editando — as alterações continuam no formulário.
5. Gostou? Toque em **“Salvar personalização”**, no fim do formulário.
   Só aí a vitrine nova vale para todo mundo. Se der erro, aparece
   pop-up/toast com a mensagem (e o código, quando houver) e nada é
   gravado pela metade: corrija e salve de novo.

Única exceção parcial: a **imagem escolhida do aparelho** (banner ou
categoria) é otimizada e enviada na hora, para gerar o endereço dela —
mas esse endereço só entra na página depois do **Salvar
personalização**, igual ao resto. Se você sair da tela sem salvar, a
página continua como estava.

### 22.2 Faixa de mensagens do topo

Mensagens curtinhas que passam no topo da página (ex.: “Atendimento pelo
WhatsApp”, “Pague 50% de sinal e o resto na retirada”).

1. Marque/desmarque **“Mostrar a faixa de mensagens”** para ligar/desligar
   a faixa inteira (desligada, as mensagens ficam guardadas para depois).
2. Edite o texto de cada mensagem direto no campo.
3. **“+ Adicionar mensagem”** cria uma nova (e já liga a faixa).
4. **↑ Subir / ↓ Descer** mudam a ordem em que elas passam; **Remover**
   apaga a mensagem.
5. Limite: **8 mensagens** (o botão desliga ao atingir). Apague mensagens
   vazias antes de salvar — mensagem vazia não aparece para o cliente.

### 22.3 Banners da página inicial

- **Sem nenhum banner editável**, vale o **banner principal** configurado
  mais acima em Personalizar (título, texto, imagem, animação e tamanho —
  seções 16.1 e 18.3). Nada muda para quem já usava assim.
- Para ter **vários banners** (ou reordenar), toque em **“Transformar o
  banner principal em banner editável”**: título, texto, imagem e animação
  do banner principal são copiados para a lista e você edita tudo ali.
  (A animação antiga “letreiro” vira “rolagem contínua”.)
- **“+ Adicionar banner”** cria um banner novo em branco. Limite: **6
  banners**.
- Em cada banner: **título**, **texto**, **imagem** (URL pública ou do
  aparelho — seção 22.7), **animação** (seção 22.6) e **“Mostrar este
  banner”** (desmarcado = banner guardado, mas escondido do cliente).
- **↑ Subir / ↓ Descer** definem a ordem; **Remover** apaga o banner.
  Removendo todos, a página volta a usar o banner principal de cima.

### 22.4 Seções rolantes de produtos (o botão “+” grande)

Fileiras de produtos que andam sozinhas na página inicial (ex.: “Mais
pedidos”, “Sacolas em destaque”).

- **Sem nenhuma seção**, a página mostra o padrão **“Nossos produtos”**,
  com todos os produtos do catálogo. Criar a primeira seção troca esse
  padrão pelas suas seções.
- Toque no botão grande **“+ Adicionar seção”** (limite: **10 seções**).
  Cada seção nova já nasce ligada, rolando para a esquerda.
- **Título da seção**: o nome da fileira (vazio vira “Nossos produtos”).
- **Direção da rolagem**: para a **esquerda** ou para a **direita**.
  Alternar a direção entre seções vizinhas deixa a página mais viva.
- **Animação**: ver seção 22.6. Para fileira de produtos, o normal é
  **“Rolagem contínua”**.
- **Quantidade de produtos** (1 a 60): quantos produtos da sua seleção a
  vitrine mostra, começando pelos primeiros marcados.
- **“Mostrar esta seção”**: desmarcado esconde a seção sem apagar a
  configuração.
- **Produtos da seção**: marque as caixinhas **na ordem que você quer
  mostrar** — o número ao lado do produto marcado (1º, 2º, 3º…) é a
  posição dele na fileira. Desmarcar e marcar de novo joga o produto para
  o fim da fila.
  - O **contador** (“X selecionados de Y”) mostra quantos estão marcados.
  - A **busca** filtra a lista por nome ou categoria para achar rápido;
    produto marcado fora da busca continua marcado.
  - **“Selecionar todos”** marca todos os produtos (os que faltavam entram
    no fim, na ordem do catálogo); **“Limpar seleção”** desmarca tudo.
  - Seção **sem nenhum produto marcado** não tem o que mostrar: o painel
    avisa em vermelho. Marque pelo menos um ou desligue a seção.
  - Produto excluído do catálogo depois de marcado simplesmente não
    aparece; o painel avisa quantos marcados saíram do catálogo.
- **↑ Subir / ↓ Descer** mudam a ordem das seções na página; **Remover**
  apaga a seção (os produtos continuam no catálogo, claro).

A rolagem **não para quando o cliente toca ou arrasta** a fileira — ela
continua andando (é vitrine, não carrossel de arrastar). A única pausa é
para quem pediu **“reduzir movimento”** nas acessibilidade do aparelho:
para essa pessoa, a vitrine fica parada e legível (seção 22.6).

### 22.5 Categorias redondas

Bolinhas com as categorias dos produtos; tocar numa categoria filtra o
catálogo naquela categoria (o mesmo filtro do menu/dropdown de categorias
do catálogo).

1. Marque/desmarque **“Mostrar as categorias redondas”** para ligar ou
   desligar o bloco inteiro.
2. A lista vem das **categorias reais dos produtos cadastrados** — não dá
   para inventar categoria aqui. Categoria nova nasce ao cadastrar/editar
   um produto com essa categoria; categoria sem produto some da lista.
3. Em cada categoria: **“Mostrar a categoria …”** liga/desliga só ela,
   **↑ Subir / ↓ Descer** definem a ordem das bolinhas e a **imagem** pode
   ser URL pública ou do aparelho (seção 22.7). Sem imagem escolhida, a
   bolinha usa a foto de um produto da categoria, se houver.
4. Se um produto novo trouxer uma **categoria nova** e já existir uma
   ordem guardada, o painel avisa e oferece o botão **“Incluir
   categoria(s) nova(s) no fim da ordem”** — inclua e salve para ela
   aparecer na página (editar qualquer categoria também inclui).

### 22.6 Selos de confiança e animações

**Selos**: cartõezinhos curtos sob o banner (ex.: “Sinal de 50% — o resto
na retirada ou antes da entrega”).

1. **“Mostrar os selos de confiança”** liga/desliga o bloco inteiro.
2. Cada selo tem **título**, **texto**, **ícone** (entrega, preço/
   pagamento, segurança ou qualidade) e **“Mostrar este selo”**.
3. **“+ Adicionar selo”** (limite: **6 selos**), **↑/↓** para ordenar e
   **Remover** para apagar. Os selos padrão já vêm preenchidos; edite os
   textos para a realidade da gráfica em vez de prometer o que não faz.

**Animações** (banners e seções): **rolagem contínua** (anda sem parar),
**deslizar ao abrir**, **pulso leve**, **zoom lento na imagem**, **brilho
pulsante** ou **sem animação**. Todas são leves e **respeitam o
“reduzir movimento”** (`prefers-reduced-motion`) do aparelho do cliente:
quem ativou essa opção vê a vitrine parada, sem precisar fazer nada.
Use com moderação: tudo se mexendo ao mesmo tempo cansa e esconde o
produto.

### 22.7 Imagem por URL ou do aparelho (teto de 180 KiB, arquivo no R2)

Em banner e categoria redonda, a imagem pode vir de dois jeitos:

- **URL pública**: cole o endereço de uma imagem já publicada na internet
  (começando com `https://`). Se o endereço estiver errado ou a imagem
  sair do ar, a vitrine mostra o espaço sem foto — confira na prévia
  (“Ver como cliente”) antes de salvar.
- **Do aparelho**: toque em **“Escolher imagem … do aparelho”** e escolha
  da galeria/arquivos. A imagem é **otimizada no próprio aparelho**
  (banner até 1600px, categoria até 600px) e enviada para gerar o
  endereço; a prévia aparece na hora no formulário. **“Tirar imagem”**
  limpa o campo (volta a valer URL vazia/foto do produto, conforme o
  item).

Cada imagem do aparelho é gravada no **R2** (seção 18.2), com teto
rígido de **180 KiB por imagem**, conferido pelo servidor pelo conteúdo
real do arquivo (só JPEG/PNG/WebP). Imagem de banner/categoria que sai
da vitrine é limpa sozinha ao salvar a personalização (com folga de 1 h
do envio, para nunca apagar imagem recém-enviada ou em uso). Na prática: foto comum de celular
cabe depois da otimização automática; imagem muito detalhada pode não
caber e aí aparece pop-up explicando (`IMAGEM_MUITO_GRANDE`,
`IMAGEM_TIPO_INVALIDO` ou `IMAGEM_INVALIDA`) **sem alterar nada** — use
uma imagem menor/mais simples ou uma URL pública. Foto **HEIC** de iPhone
às vezes não abre no navegador: o pop-up orienta usar JPG/PNG ou URL.
Os endereços das imagens não mudaram com a ida ao R2.

Lembrete: enviar a imagem do aparelho **não publica sozinho** — ela entra
no formulário e só aparece na página depois de **Salvar
personalização** (seção 22.1).

### 22.8 Limites, erros e conferência rápida

| O quê                | Limite                            |
| -------------------- | --------------------------------- |
| Mensagens da faixa   | 8 (texto curto; apague as vazias) |
| Banners editáveis    | 6                                 |
| Seções rolantes      | 10                                |
| Quantidade por seção | 1 a 60 produtos mostrados         |
| Selos de confiança   | 6                                 |
| Imagem do aparelho   | 180 KiB por imagem (arquivo no R2) |

Erros e situações reais:

- **Botão de adicionar desligado**: limite da tabela acima atingido.
  Remova um item para adicionar outro.
- **“Nenhum produto carregado ainda”** nas seções/categorias: a lista de
  produtos ainda está carregando (aguarde um instante) ou a busca de
  produtos falhou — nesse caso aparece toast de erro ao abrir a tela e o
  resto da personalização continua funcionando. Suas seções já salvas
  **não** são apagadas por isso; feche e abra Personalizar para tentar de
  novo.
- **Seção desligada / banner desligado / selo desligado**: continuam
  guardados no painel, só não aparecem para o cliente. Confira as
  caixinhas “Mostrar …” se algo “sumiu” da página.
- **Salvei e não mudou**: confira se salvou mesmo (toast “Dashboard
  personalizado salvo!”) e recarregue a página inicial; a prévia “Ver como
  cliente” mostra o formulário, a página real mostra o que foi salvo.
- **Um único botão de contato**: a vitrine não cria botão de WhatsApp
  novo — o contato continua sendo o “Fale conosco”/rodapé de sempre, sem
  exibir o número e sem duplicar (regra da seção 17.2).

Conferência rápida depois de salvar: abra a página inicial como visitante
(ou “Ver como cliente”), veja faixa, banners, bolinhas, selos e seções na
ordem certa, toque numa categoria para filtrar e confira no celular e no
computador — a vitrine se adapta sem rolagem horizontal.

## 23. Rodapé editável, perfil com edição única, pagamento confirmado e e-mail que não chega

### 23.1 Rodapé 100% editável no Personalizar (adm)

Em **Personalizar → Rodapé**, a administradora edita **todos os textos e
cores** do rodapé: títulos das colunas (Institucional, Minha conta, Fale
com a gente, Pagamento, Entrega), rótulo e visibilidade de cada link,
texto/endereço/horário de contato, texto do botão de WhatsApp (o número
continua **sem ser exibido**), Instagram, formas de pagamento exibidas
(adicionar/remover), textos de entrega e de prazo, nome da marca, avisos
da linha final, texto de direitos (aceita `{ano}`) e as cores de fundo,
texto, título e link. A prévia e o **Ver como cliente** mostram antes de
salvar; **Restaurar padrão do rodapé** volta aos textos originais. Os
destinos dos links são fixos (telas reais do sistema) para nunca virar
link morto. Por baixo, é o JSON `rodape` dentro da aparência
(`domain/rodape.ts`), sem tabela nova; aparência antiga ganha os padrões
e aproveita endereço/horário/cor já salvos.

### 23.2 Meu perfil: primeira vez, maioridade e até 2 endereços

- **Data de nascimento, estado civil e tipo de pessoa**: o cliente define
  **uma única vez** em Meu perfil; depois o campo trava (erro
  `CAMPO_TRAVADO`) e só a administradora corrige no painel de perfis.
  Repetir o mesmo valor (enviar o formulário inteiro) continua permitido.
- **Maioridade**: nascimento informado precisa dar **18 anos ou mais**
  (cadastro, Meu perfil e painel da adm), senão `MENOR_DE_IDADE` com
  pop-up claro. No cadastro público o campo é opcional; se preencher e
  for menor, o cadastro é recusado.
- **Endereços**: até **2 cadastrados** (`ENDERECOS_LIMITE`), editáveis
  sempre — rótulo, endereço, CEP, número e referência, com um principal.
  O principal vira o endereço padrão do pedido. Endereço antigo em texto
  virou o principal na migration, sem perder nada.
- **E-mail**: quem ainda não tem e-mail **adiciona** uma **única vez**,
  com código de confirmação (`POST /auth/me/email-change` + `/confirm`).
  Alterar e-mail já cadastrado é **só a administradora** (decisão de
  15/12/2026), inclusive o dela: a troca pedida em Perfis **não vale na
  hora** — código vai para o e-mail novo, o antigo recebe aviso e a
  pessoa confirma o código em Meu perfil. Atendente/designer/cliente
  tentando alterar recebe `EMAIL_SOMENTE_ADMIN`. Sem o envio de e-mail
  ativado, nada é fingido: erro `EMAIL_NAO_CONFIGURADO` e o e-mail atual
  continua valendo (confirmar manualmente o e-mail **atual** continua
  possível em Perfis).
- **Painel da administradora (Perfis)**: edita qualquer informação de
  cada usuário — nome, usuário, e-mail, confirmação manual do e-mail,
  perfil/permissão, WhatsApp, documento, nascimento, estado civil, tipo
  de pessoa, endereços e nova senha. Toda edição grava **auditoria**
  (quem alterou e quais campos, sem valores) e a tela mostra a última
  edição.

### 23.3 Fluxo com Pagamento confirmado e prazo de produção

Fluxos oficiais (linha do tempo no registro, detalhe e orçamento, com
concluída/atual/a seguir):

- **Sem criação de arte:** Aguardando pagamento → Pago 50% →
  **Pagamento confirmado** → Pedido em verificação → Em produção →
  Pronto → Pago → **Pagamento confirmado** → Entregue.
- **Com criação de arte:** Aguardando pagamento → Pago 50% →
  **Pagamento confirmado** → **Pedido em verificação** → Arte em
  processo de criação → Arte em aprovação → Arte aprovada → Em
  produção → Pronto → Pago → **Pagamento confirmado** → Entregue.

No carrinho/registro, o fluxo **começa do zero**: nenhuma etapa concluída
ou atual marcada antes de registrar; só depois do registro o status/etapa
anda conforme pagamento e arte.

**Pagamento confirmado** é a equipe conferindo o dinheiro (status
`pagamento_confirmado` para o sinal e `pagamento_confirmado_final` para o
total — na tela os dois leem "Pagamento confirmado"). Exige o mínimo
registrado (50% / total), senão `PAGAMENTO_NAO_CONFIRMADO`. Avançar o
pedido para arte/produção/pronto/pago/entregue com o sinal mínimo já
registrado confirma implicitamente; equipe registrando pedido com sinal
também já confirma. Mudança de status continua notificando todos.

**O prazo de produção conta após a aprovação da arte e confirmação de
pagamento.** Antes das duas confirmações não há data (a tela diz o que
falta: aprovação da arte ou confirmação de pagamento) e o pedido nunca
fica "atrasado". Quando a segunda confirmação chega, a data prevista
nasce somando os dias úteis de produção a partir dela. **Em produção**
exige arte aprovada + pagamento confirmado. Pedidos antigos que já
passaram da confirmação foram carimbados na migration V9, sem voltar de
etapa.

### 23.4 Erro real: "o código de confirmação demorou demais e não chegou no e-mail"

**Sintoma:** cliente se cadastra, espera o código e ele nunca chega.
**Causa:** o envio de e-mail ainda **não está ativado** (nenhum provedor/
chave configurados — seção 21.5). Não é demora: sem provedor, o código
não sai. **O que a tela faz agora:** avisa com todas as letras que o
código não vai chegar, desabilita o reenvio nesse caso e mostra o caminho
alternativo — a **administradora confirma o e-mail manualmente em
Perfis** (botão "Confirmar e-mail manualmente"), sem código. **Solução
definitiva (passo único da administradora):** criar a conta gratuita no
**Brevo**, verificar o remetente, gerar a chave de API e cadastrá-la como
segredo `EMAIL_API_KEY` + `EMAIL_PROVIDER=brevo` + `EMAIL_FROM` (passo a
passo na seção 21.5; nunca colar a chave no chat nem no código). Com o
envio ligado, o código vale **30 minutos**, com reenvio após 60 segundos
(a tela mostra a espera). Não há forma legítima de enviar e-mail para
clientes sem provedor/chave da própria conta: o gratuito da Cloudflare só
entrega para endereços verificados da conta dela.

### 23.5 Cliente sem valor manual

O pagamento do cliente é **igual ao do perfil adm** nos textos e valores:
**Pago 50%** e **Pago** setam e bloqueiam as entradas, com falta pagar e
aviso do comprovante Pix iguais. A única diferença: o cliente **não tem a
opção "Valor manual"** — valor manual é só adm/atendente, e o servidor
recusa valor manual vindo de cliente (`VALOR_MANUAL_SOMENTE_EQUIPE`).

### 23.6 Caixas do pagamento: total, 1ª e 2ª entrada

Em todos os perfis (adm, atendente e cliente), o pagamento aparece em
**três caixas lado a lado**: **valor total do pedido**, **1ª entrada** e
**2ª entrada** — no pago 50%, cada metade do total já vem setada na sua
caixa, com o texto explicativo **embaixo** de cada uma ("1ª entrada
(sinal) — metade do total, paga agora"; "2ª entrada — a pagar na retirada
ou antes da entrega (ainda não pago)"). A caixa da 2ª entrada mostra o
valor devido (ex.: R$ 85,50), nunca 0,00 no pago 50%, e nenhum texto diz
"zerado". Valores bloqueados no pago 50%/pago; no valor manual (só
equipe) as caixas das entradas são editáveis. No registro a 2ª entrada
continua sem constar como paga; quem carrega o devido é o restante
(`remainingCents`). Resumo, orçamento, detalhe e WhatsApp mostram a linha
"A pagar na 2ª entrada…" e o "Falta pagar" sem duplicar o mesmo valor.

### 23.7 Carrinho no topo: total do pedido e clique abre o carrinho

Em **todos os perfis** (visitante, cliente, atendente e administradora),
o valor do carrinho é a **soma do valor total do pedido** em montagem —
o total de cada item (unitário × quantidade; por m², área × preço do
m² × peças), com desconto por quantidade e criação de arte quando
houver — **nunca a soma dos preços unitários**. É a mesma conta do
formulário/resumo (`calcularTotaisCarrinho` em
`apps/web/src/utils/carrinho.ts`); antes de o formulário montar
(visitante), vale a estimativa com a configuração padrão de cada item
(100 peças; 1 peça de 1,00 × 1,00 m). No ícone: **celular** mostra só o
número de itens (selo); **computador** mostra itens + valor total, sem
poluir a tela pequena.

**Clicar no carrinho abre o carrinho de compras** (pedido em montagem)
em todos os perfis logados, **inclusive administradora/atendente** —
correção de teste real: antes, a equipe caía na página de catálogo.
O link "Carrinho" do rodapé faz o mesmo. Visitante com itens vai ao
login para concluir, sem perder o carrinho guardado; visitante sem
itens vai ao catálogo escolher.

### 23.8 WhatsApp no cadastro e integrações futuras (WAHA/n8n/gateway)

O cadastro pede **WhatsApp com DDD** (máscara `(81) 99999-9999`,
validação brasileira) e salva **normalizado só com dígitos e código do
país** (`5581999999999`). Editável em Meu perfil e no painel da adm;
visível só para a própria conta e a equipe — nunca para outros clientes.

**Preparado, não implementado** (sem credenciais agora): quando a
automação entrar, os pontos naturais de integração são os eventos que o
sistema já gera — pedido novo, mudança de status, pagamento confirmado,
arte em aprovação/aprovada, pronto para retirada — via webhook de saída
para o **n8n**, que chamaria o **WAHA** para avisar o cliente no WhatsApp
cadastrado; e o **gateway de pagamento/cartão** entraria na confirmação
do sinal/total (webhook do gateway marcando `pagamento_confirmado`),
sem mudar as regras de fluxo/prazo. Nada disso está ligado hoje.

## 24. Funcionários separados de clientes e perfil designer gráfico

Pedido da Suelen: *"Precisamos dividir funcionários de clientes"* e um
perfil novo de **designer gráfico** com as **mesmas permissões do
atendente**.

- **Funcionário** é quem trabalha na CardGraf: **administradora**,
  **atendente** e **designer gráfico**. **Cliente** é quem compra.
- No painel **Perfis** (só administradora), as contas aparecem em duas
  seções separadas, com contagem: **Funcionários** e **Clientes**. Ao
  criar ou editar uma conta, o seletor de perfil vem agrupado do mesmo
  jeito (Funcionários: atendente, designer gráfico, administrador;
  Clientes: cliente). Trocar o perfil de alguém move a conta de seção.
- **Designer gráfico** (`role = 'designer'`): mesmas permissões do
  atendente — vê e registra pedidos de todos os clientes, mexe no fluxo
  da arte (em criação, em aprovação, aprovada com layout anexado),
  recebe
  as notificações da equipe (pedido novo, mudança de status etc.) e só
  exclui pedido cancelado se a administradora liberar a permissão.
  O que muda é a função e o rótulo ("Designer gráfico" no topo, em Meu
  perfil, no painel e na auditoria). Não cadastra produto, não
  personaliza e não gerencia perfis — igual ao atendente.
- A **lista de Clientes** (fichas de quem compra) nunca mistura
  funcionário: ficha ligada a uma conta de funcionário não aparece
  nela, e cliente não vê dados de funcionário além do necessário.
  Ficha de cliente (cadastro de compra) e conta de acesso continuam
  sendo coisas distintas, ligadas quando a pessoa tem login.
- **Migration V10** (`V10__perfil_designer_funcionarios_clientes.sql`):
  amplia o `CHECK` de `users.role` para aceitar `designer`. No
  SQLite/D1 a tabela é recriada copiando todas as linhas e colunas
  (ids preservados, nenhum dado apagado); no PostgreSQL local é só
  trocar a constraint. Contas existentes não mudam e ninguém é
  deslogado. Rode `npm run db:migrate:remote` antes do deploy, como
  nas outras migrations.
- Na API, `GET /api/users` (só admin) devolve também `grupo`
  (`funcionario` ou `cliente`) e `rotuloPerfil` em cada perfil;
  `POST/PATCH /api/users` aceitam `role: "designer"`. Coleção do
  Postman tem o exemplo "Criar designer gráfico".

## 25. Criação de arte: pedido entra em verificação

Pedido da Suelen: *"no fluxo de trabalho em todos os perfis, na opção
contratar criação de artes, independente do valor pago no pedido, entra
em pedidos com o status 'pedido em verificação', ficando depois da etapa
3 'pagamento confirmado'."*

- **Fluxo com criação de arte (12 etapas):** 1 Aguardando pagamento →
  2 Pago 50% → 3 Pagamento confirmado → **4 Pedido em verificação** →
  5 Arte em processo de criação → 6 Arte em aprovação → 7 Arte
  aprovada → 8 Em produção → 9 Pronto → 10 Pago → 11 Pagamento
  confirmado → 12 Entregue.
- Ao registrar um pedido com **contratar criação de arte** — em qualquer
  perfil (cliente, atendente, designer gráfico ou administradora) e
  **independente do valor pago** (pago 50%, pago total/parcela única,
  valor manual parcial ou zerado) — o status inicial é **Pedido em
  verificação**, a etapa atual destacada na linha do tempo. Contratar a
  arte depois, num pedido já criado, também leva a **Pedido em
  verificação** (pedido com arte já aprovada não volta de etapa).
- A equipe avança manualmente para **Arte em processo de criação**
  quando o designer começar. Notificações de pedido novo/verificação
  citam o status e os prazos do designer (contato em até 1 dia útil,
  arte para aprovação em até 4 dias úteis).
- O fluxo **sem** criação de arte não muda. Pedidos antigos não são
  reescritos: quem já estava em arte em criação/aprovação continua na
  sua etapa. Prazo de produção continua contando só após arte aprovada
  **e** pagamento confirmado.

## 26. Lista de pedidos: seleção em massa, ordenação e cards compactos

Pedido da Suelen: *"em pedidos, adicionar a opção para selecionar todos
os pedidos de um status selecionado e ter as opções de excluir, ordenar
por data, nome, e diminuir mais um pouco os cards para caber mais em
página"*.

- **Selecionar todos de um status:** filtre pelo status desejado e marque
  **"Selecionar todos de '<status>'"** — marca todos os pedidos exibidos
  na página daquele filtro (até 50 por página). Também dá para marcar um
  a um na caixinha de cada card. O contador mostra quantos estão
  selecionados, com **Limpar seleção**. Trocar busca/filtro limpa da
  seleção quem saiu da lista. Só vê as caixinhas quem pode excluir algum
  pedido (administradora, ou atendente/designer com permissão de
  exclusão liberada); cliente não seleciona nem exclui.
- **Excluir selecionados:** pede confirmação e exclui em massa no
  servidor (`POST /api/orders/bulk-delete`, até 100 ids por vez, em
  lotes seguros p/ o limite de variáveis do D1). A permissão é conferida
  **pedido a pedido**: administradora exclui qualquer status;
  atendente/designer com permissão só exclui **cancelado**. Quem não
  pode ser excluído é **pulado** e o aviso mostra quantos foram e
  quantos não, com os códigos. A equipe recebe notificação da exclusão
  em massa (sem link, pois os pedidos não existem mais).
- **Ordenar por:** data (mais recentes/mais antigos) ou nome do cliente
  (A a Z / Z a A), no seletor acima da lista. A ordenação é feita no
  servidor (SQL, `GET /api/orders?ordenar=data_desc|data_asc|nome_asc|nome_desc`)
  e combina com busca, filtro de status e paginação.
- **Cards menores:** padding e textos reduzidos e mais colunas em telas
  maiores (1 no celular, 2 do tablet/notebook, 3 em telas bem largas),
  cabendo mais pedidos por página sem perder código, cliente, itens,
  total, falta pagar, status e data. Detalhe ao clicar continua igual.

## 27. Limpar carrinho e limpar notificações lidas

Pedido da Suelen: *"precisamos adicionar a opção de limpar pedidos do
carrinho e notificação do sininho após ler mensagem"*.

- **Limpar carrinho:** botão **"Limpar carrinho"** ao lado de
  "Seu carrinho / Itens do pedido" no formulário (cliente, atendente,
  designer e administradora) e também para o visitante no catálogo.
  Pede confirmação, remove **todos os itens de uma vez**, zera o
  contador e o total do topo e apaga o carrinho guardado no aparelho.
  **Pedidos já registrados não são afetados** — é só o pedido em
  montagem.
- **Limpar notificações lidas:** na central do sininho, **"Limpar
  lidas (N)"** apaga de uma vez as já lidas e a lixeira em cada
  notificação lida remove só aquela. **Não lidas ficam** e o contador
  continua conferido pelo servidor. Cada pessoa limpa **só as suas**:
  a regra é no servidor (`DELETE /api/notifications/read` e
  `DELETE /api/notifications/:id`, sempre filtrando pelo dono e por
  já lida) — tentar remover uma ainda não lida devolve
  `NOTIFICACAO_NAO_LIDA` ("Leia a notificação antes de removê-la") e a
  de outra pessoa devolve 404, sem apagar nada alheio.

## 28. Selecionar itens do carrinho, valor do pedido, R2 e código por e-mail/WhatsApp

Pedidos da Suelen: *"antes de tudo, coloque opção de selecionar
adicionados para remover do carrinho"*, *"vamos fazer esse passo a passo
comigo para ativar o R2 — já cadastrei o R2"*, *"um pedido não pode ser
registrado se for igual ou menor que 0"* e *"vamos configurar o e-mail
para chegar os códigos de verificação, e também com opção para chegar o
código por WhatsApp utilizando WAHA"*.

### 28.1 Selecionar itens adicionados para remover do carrinho

Cada item do carrinho tem uma **caixinha de seleção** no card. Marque os
itens que quer tirar e toque em **"Remover selecionados (N)"** (pede
confirmação; os demais itens e suas configurações ficam). **"Selecionar
todos"** marca tudo de uma vez. Continuam valendo **"Remover item"**
(um a um) e **"Limpar carrinho"** (tudo). Contador, total do topo e
carrinho guardado no aparelho acompanham na hora.

### 28.2 Pedido com valor igual ou menor que zero não registra

Regra em todos os perfis: se o **valor total do pedido** calculado for
**R$ 0,00 ou menos** (produto sem preço, desconto que zera etc.), o
pedido **não é registrado**. A tela avisa antes de enviar e o servidor
confere de novo, devolvendo pop-up com o código
**`PEDIDO_VALOR_INVALIDO`** (422). Confira itens, quantidades e preços
na tabela de produtos e tente de novo.

### 28.3 R2 ativado: anexos de verdade (foto, gabarito, layout, comprovante)

Passo a passo do que foi feito (dez/2026), para repetir numa conta nova:

1. **Painel da Cloudflare** (dash.cloudflare.com) → **R2 Object Storage**
   → ativar o R2 na conta (a Suelen fez esta parte; o plano gratuito tem
   10 GB/mês e a ativação pode pedir forma de pagamento mesmo sem cobrar
   dentro do limite).
2. Criar o bucket **`cardgraf-arquivos`** (pela API/painel ou
   `npx wrangler r2 bucket create cardgraf-arquivos`).
3. Ligar o bucket ao Worker: binding **`FILES`** em
   `apps/api/wrangler.toml` (`[[r2_buckets]]`) e **republicar** o Worker
   preservando os demais bindings e o segredo de login.
4. Testar de verdade: anexar foto/gabarito num produto e layout/
   comprovante num pedido, abrir o arquivo de volta e conferir que o
   pop-up `ARMAZENAMENTO_INDISPONIVEL` não aparece mais.

Sem o passo 1, criar o bucket falha com o erro 10042 (seção 13.6) e os
anexos respondem `ARMAZENAMENTO_INDISPONIVEL` sem quebrar o resto.
Com o R2 ativo, foto/gabarito do produto, layout/produção/comprovante
do pedido e a imagem de logo/banner/vitrine do aparelho salvam no
bucket (esta com o teto de 180 KiB e ponteiro no banco — Rodada C,
§45); sem R2, a imagem de aparência usa a reserva em base64.

### 28.4 Código de verificação por e-mail (Brevo) ou WhatsApp (WAHA)

O cadastro e o "esqueci minha senha" aceitam **dois canais** para o
código de 6 dígitos (mesmas regras nos dois: vale 30 minutos, máx. 5
tentativas, reenvio após 60s, só o hash fica no banco). Na tela, a
pessoa escolhe **"Receber o código por: E-mail / WhatsApp"** — canal
ainda não ativado aparece desabilitado com "(ainda não ativado)", e
nenhum envio é fingido. `GET /api/auth/canais-codigo` diz quais canais
estão ativos (só booleanos). Se o canal escolhido não estiver ativo, o
sistema usa o outro canal ativo; sem nenhum, a conta fica pendente e a
**confirmação manual em Perfis** continua sendo a reserva.

**E-mail (Brevo gratuito)** — conta criada, remetente
`suelenfeijodesigner@gmail.com` confirmado e chave de API gerada pela
administradora (dez/2026). As vars não secretas já estão no
`wrangler.toml`/Worker: `EMAIL_PROVIDER="brevo"`,
`EMAIL_FROM="suelenfeijodesigner@gmail.com"` e
`EMAIL_FROM_NAME="CardGraf SG"`. Falta **um clique dela**: colar a chave
como segredo no painel da Cloudflare — **Workers & Pages →
cardgraf-sistema → Settings → Variables and Secrets → Add → tipo
Secret → nome `EMAIL_API_KEY` → colar a chave do Brevo → Deploy/Save**.
(Alternativa por terminal: `npx wrangler secret put EMAIL_API_KEY`.)
Enquanto o segredo não existe, `GET /api/auth/canais-codigo` responde
`email:false` e a tela mostra "(ainda não ativado)" — nenhum envio é
fingido. Depois de salvar o segredo, confira a mesma rota: deve virar
`email:true` sem republicar código. **Nunca cole a chave no chat, no
código ou no GitHub.** A chave MCP do Brevo é outra coisa (conectar IA
ao Brevo) e **não** é usada pelo sistema.

**WhatsApp (WAHA)** — o WAHA roda **fora** da Cloudflare, num servidor
da dona, com um número de WhatsApp conectado por QR code. Passo a
passo:

1. Subir o WAHA (ex.: Docker num VPS/servidor sempre ligado, seguindo a
   documentação oficial do WAHA) com uma **chave de API** forte e a
   sessão padrão (`default`), e conectar o número da CardGraf lendo o
   QR code no painel do WAHA. O endereço precisa ser **público e com
   HTTPS** (o Worker da Cloudflare não alcança `localhost` da sua casa;
   para testar em casa, use um túnel HTTPS).
2. Cadastrar no Worker, **sem colar segredo no código/chat**:
   `WAHA_BASE_URL` (endereço público do WAHA) e `WAHA_SESSION` como
   vars, e a chave como segredo: `npx wrangler secret put WAHA_API_KEY`.
3. Republicar e testar: criar uma conta de cliente escolhendo
   "WhatsApp" e conferir a mensagem com o código chegando no número
   cadastrado (o número do cadastro, com DDD, já fica salvo normalizado
   `55DDD9XXXXXXXX`).

Erros comuns: `WHATSAPP_ENVIO_FALHOU` (WAHA fora do ar, sessão
desconectada — leia o QR de novo —, chave errada ou número sem
WhatsApp) e canal "(ainda não ativado)" (faltam `WAHA_BASE_URL`/
`WAHA_API_KEY` no Worker). Atenção: automação de WhatsApp fora da API
oficial pode violar os termos do WhatsApp e o número pode ser banido —
use um número dedicado da loja, nunca o pessoal.

## 29. Editar endereço de retirada (só administradora)

Em **Personalizar → Pontos de retirada**, a administradora cria, **edita**
(botão **Editar**: nome, endereço de retirada e observações/horário, com
**Salvar edição** ou Cancelar), ativa/desativa e exclui os
balcões/pontos de retirada. É só no perfil **adm**: o servidor recusa
criar/editar/desativar/excluir para atendente, designer e cliente
(`SEM_PERMISSAO`, 403) — eles apenas **veem e selecionam** os pontos
ativos ao registrar o pedido (visitante vê os ativos no rodapé). Ponto
desativado some para o cliente, mas continua visível para a adm
reativar/editar. Rotas: `GET/POST /api/pickup-points`,
`PATCH/DELETE /api/pickup-points/:id` (coleção do Postman).

## 30. Correções de perfil: editar, excluir, nascimento obrigatório e usuário sem espaços

Rodada de correções de erros reais relatados testando (código por e-mail
via Brevo já ativado e funcionando). Sintoma → causa → solução:

1. **Editar cliente dava `VALIDACAO` ("Dados inválidos.")** — a tela de
   Perfis sempre envia todos os campos, com `email: null` para conta
   antiga sem e-mail, mas o DTO de atualização só aceitava e-mail válido
   ou campo ausente. Correção: `email` aceita `null` (sem e-mail ou adm
   removendo o e-mail, o que também limpa a verificação), o endereço
   legado `address` entrou no DTO e o rótulo de endereço aceita os mesmos
   60 caracteres da tela. Além disso, a mensagem de validação agora diz
   **qual campo** está inválido (ex.: "Dados inválidos. E-mail: Informe
   um e-mail válido."), com os detalhes em `detalhes[].campo`.
2. **Excluir cliente/funcionário dava `ERRO_INTERNO`** — pedidos
   (`client_user_id`/`attendant_id`), ficha de cliente (`customers.user_id`)
   e aceite LGPD apontam para `users(id)` com chave estrangeira, e a
   exclusão apagava a conta direto: o banco recusava com "FOREIGN KEY
   constraint failed". Correção (exclusão segura): a **conta de acesso
   sai e o histórico fica** — pedidos preservados e desvinculados (nome
   do cliente/atendente em texto continuam), ficha de cliente preservada
   sem conta, aceite LGPD anonimizado, notificações/auditoria da conta e
   endereços apagados, auditoria feita pela pessoa em outras contas
   mantida sem o vínculo. Vale para cliente e funcionário; a tela avisa
   isso na confirmação.
3. **Data de nascimento é obrigatória no cadastro** (antes a tela dizia
   "opcional"): rótulo "(obrigatória, só maiores de 18 anos)", campo
   `required`, validação na tela e no servidor (DTO exige `birthDate`;
   sem ela, `VALIDACAO` dizendo que é obrigatória; menor de 18 continua
   `MENOR_DE_IDADE`). A data já nasce travada, como antes.
4. **Usuário de entrada não pode ter espaços**: cadastro de cliente,
   primeiro acesso e perfil criado pela adm recusam espaço na tela e no
   servidor ("O usuário não pode ter espaços. Use letras, números, ponto
   ou underline, sem espaços (ex.: maria.silva)."). Transição segura:
   conta antiga já criada com espaço **continua entrando** (o login não
   aplica a regra) e continua editável mantendo o mesmo usuário; só a
   troca para um usuário novo com espaço é recusada.

## 31. Avisos ao cliente por e-mail e WhatsApp (pedido e status)

Pedido da dona: quando um pedido é feito e registrado, o cliente recebe
o **orçamento em PDF no e-mail** e um aviso no **WhatsApp**; depois,
**cada atualização de status** também vai por e-mail e WhatsApp.

Como funciona:

- **E-mail (Brevo, já ativado)**: no registro do pedido, e-mail com o
  resumo (itens, total, entradas, falta pagar, etapa do fluxo, próximo
  passo) e o **PDF do orçamento anexo** (`orcamento-CG-XXXX.pdf`),
  gerado no servidor a partir dos mesmos dados do orçamento da tela
  (`domain/notificacoes-externas.ts`, sem biblioteca pesada, poucos KB).
  A cada mudança de status (inclusive arte aprovada e contratar arte),
  e-mail de atualização com etapa atual, falta pagar e próximo passo.
  O número de WhatsApp da loja **não** aparece no corpo — só o link
  "Fale conosco", como no resto do sistema.
- **WhatsApp (WAHA, ainda não ativado)**: mesma lógica pelo adaptador
  existente — no registro, tenta mandar o **PDF como arquivo**
  (`POST /api/sendFile`) com o resumo na legenda; se o WAHA recusar o
  arquivo, cai para texto com resumo + link do sistema. Status vai em
  texto. Enquanto o WAHA não estiver conectado (servidor + QR +
  `WAHA_API_KEY`, §28), **nada é fingido**: a fila registra
  `nao_enviado`/`WHATSAPP_NAO_CONFIGURADO`.
- **Quem recebe**: só o cliente do pedido, nunca cópia para a equipe.
  Com conta: e-mail só se **verificado** e com aceite LGPD registrado;
  WhatsApp do cadastro (ou do pedido). Sem conta (equipe registrou):
  WhatsApp informado no pedido é o contato transacional e não há
  e-mail na ficha. Sem destino válido/consentimento, registra
  `nao_enviado` com o motivo (`SEM_EMAIL_VERIFICADO`,
  `SEM_WHATSAPP_VALIDO`, `SEM_CONSENTIMENTO_LGPD`).
- **Ligar/desligar**: Personalizar → "Avisos ao cliente (e-mail e
  WhatsApp)" (padrão: ligados). Desligado registra
  `DESLIGADO_NO_PERSONALIZAR` nos próximos eventos; pedido e sininho
  interno continuam normais.
- **Anti-duplicação e retry (migration V11)**: tabela
  `external_notifications`, uma linha por evento/canal com
  `dedupe_key` único — repetir o evento não reenvia. Tentativa
  imediata; falha do provedor vira `pendente` com backoff
  (5/10/20/40 min, máx. 5 tentativas, depois `falhou`), processada de
  forma oportunista nos próximos eventos de pedido (sem cron, plano
  gratuito). **Falha de notificação nunca derruba o pedido.**
- **Limite do Brevo gratuito**: 300 e-mails/dia no total (códigos de
  verificação contam). A partir de 290 avisos enviados no dia
  (America/Recife), o restante espera o dia seguinte
  (`LIMITE_DIARIO_EMAIL`) em vez de estourar a cota.
- Erros: `EMAIL_ENVIO_FALHOU`/`WHATSAPP_ENVIO_FALHOU` ficam gravados
  em `last_error` da fila (não viram pop-up para o cliente, porque o
  pedido já foi registrado com sucesso).

## 32. Cliente excluído fora da lista de seleção (migration V12)

Erro real relatado pela Suelen: no perfil adm, em **Registrar pedido**,
a lista "Cliente já cadastrado" mostrava clientes já deletados do
sistema.

- **Causa**: a exclusão segura (§30) preserva a ficha de cliente para
  histórico com `user_id` nulo — exatamente igual a um cliente de
  balcão cadastrado pela equipe sem conta de acesso. Sem um marcador,
  a lista de seleção não tinha como distinguir "cliente ativo sem
  conta" de "ficha de conta excluída".
- **Correção**: excluir a conta carimba `customers.archived_at`
  (migration V12, SQLite/D1 e Postgres). A seleção de Registrar
  pedido usa `GET /api/customers?selecionavel=1`, que o servidor
  filtra sem fichas arquivadas (não é só esconder na tela); registrar
  pedido com `customerId` arquivado é recusado com
  `CLIENTE_ARQUIVADO` (422), e o cadastro automático por nome+WhatsApp
  também ignora ficha arquivada (não "ressuscita" excluído).
- **Histórico preservado**: a aba **Clientes** continua mostrando a
  ficha arquivada, com o selo "conta excluída — só histórico" e os
  pedidos dela. Se a exclusão foi engano, a **administradora** clica
  em **Reativar cliente** no detalhe (`POST /api/customers/:id/reativar`,
  só adm): a ficha volta à seleção como cliente de balcão, sem conta.
- **Fichas órfãs antigas** (excluídas antes da V12, sem carimbo): não
  há como distingui-las de cliente de balcão legítimo só pelos dados;
  na produção da CardGraf elas foram arquivadas na entrega desta
  correção (reversível pelo Reativar), porque eram contas de teste já
  excluídas e nenhum pedido apontava para elas.

## 33. Incidente de segurança: `.dev.vars` no histórico do GitHub e rotação do `JWT_SECRET`

No primeiro envio do código ao GitHub (dez/2026), o arquivo local
`apps/api/.dev.vars` — que guarda o `JWT_SECRET` de **desenvolvimento** —
foi junto por engano. Ele foi removido do repositório no commit
seguinte e o `.gitignore` já o protege (`.dev.vars`, `.env`, `.env.*`),
mas **continua no histórico público**: qualquer pessoa pode ver a chave
local antiga. Trate-a como exposta para sempre; apagar o arquivo da
versão atual não apaga o histórico.

- **Segredo de produção é outro e foi girado**: o `JWT_SECRET` de
  produção vive só como segredo na Cloudflare (somente escrita — não dá
  para ler o valor de volta para comparar com o vazado). Como não é
  possível confirmar a diferença lendo o valor, em 14/12/2026 ele foi
  **substituído por um novo segredo forte** (equivalente a
  `wrangler secret put JWT_SECRET`), sem o valor passar por chat, código
  ou commit. Efeito prático: **todas as sessões abertas foram
  invalidadas** e cada pessoa entra de novo com usuário/e-mail e senha;
  nenhum dado (pedidos, clientes, produtos, arquivos) é apagado.
- **Na sua máquina (Linux Mint ou Windows)**: troque também a chave
  local antes de rodar o sistema — gere uma nova (ex.:
  `openssl rand -hex 32`) e coloque em `apps/api/.dev.vars`
  (ou no `.env` do Docker). Nunca reutilize a chave que vazou, nem
  copie segredo de produção para o arquivo local.
- **Regra daqui para frente**: segredo só em `.dev.vars`/`.env` locais
  (fora do Git) e em `wrangler secret` na produção. Antes de qualquer
  commit, confira o diff: nenhum `.env`/`.dev.vars` pode aparecer.
  Se um segredo vazar de novo, gire-o primeiro (produção e local) e
  só depois limpe o repositório.

## 34. Regras de trabalho, branch dev e ambiente dev

Em 14/12/2026 a Suelen definiu as regras permanentes de trabalho em
[`docs/REGRAS.md`](REGRAS.md), referenciadas no `AGENTS.md`: custo zero,
máximo de 3 itens por rodada, repetir o entendimento antes de começar,
trabalhar na branch `dev`, publicar só no ambiente dev e **produção
somente quando ela escrever `PUBLICAR`**.

Ambiente dev criado na Cloudflare gratuita, separado da produção:

| Recurso | Dev | Produção |
| --- | --- | --- |
| Worker | `cardgraf-sistema-dev` | `cardgraf-sistema` |
| Banco D1 | `cardgraf-db-dev` | `cardgraf-db` |
| Bucket R2 | `cardgraf-arquivos-dev` | `cardgraf-arquivos` |
| Segredo | `JWT_SECRET` próprio do dev | `JWT_SECRET` próprio de produção |
| E-mail/WhatsApp | desligados | conforme a dona |
| Dados | sem clientes/pedidos | dados reais |

- Link dev: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev
- Configuração: `[env.dev]` em `apps/api/wrangler.toml`, sem
  `EMAIL_PROVIDER`/`EMAIL_FROM` e sem `WAHA_*`; por isso
  `GET /api/auth/canais-codigo` responde `email:false, whatsapp:false`.
- Migrations V1–V12 foram aplicadas **somente** no D1 dev e registradas
  em `d1_migrations`. Migration aplicada não se edita: a próxima entra
  como novo arquivo no D1 e no Postgres.
- Antes de publicar no dev, conferir com dry-run:

  ```bash
  cd apps/api
  npx wrangler deploy --env dev --dry-run
  ```

  O dry-run deve mostrar `env.DB (cardgraf-db-dev)`,
  `env.FILES (cardgraf-arquivos-dev)`, `env.ASSETS` e
  `env.APP_NAME ("CardGraf SG (dev)")`. O aviso de que as vars de e-mail
  do topo não existem em `env.dev.vars` é esperado: e-mail fica
  desligado no dev.
- Publicar no dev: `npx wrangler deploy --env dev`. Nunca usar o deploy
  sem `--env dev` sem a palavra `PUBLICAR` da Suelen.
- O catálogo padrão de produtos pode ser semeado pelo próprio sistema no
  primeiro acesso ao dev; isso não é dado de cliente. Usuários, clientes
  e pedidos começam vazios, e a primeira administradora do dev é criada
  pelo fluxo de primeiro acesso.

## 35. Integração contínua (CI) no GitHub Actions

O arquivo `.github/workflows/ci.yml` roda automaticamente em:

- push nas branches `main` e `dev`;
- abertura e atualização de pull request.

O único job se chama **`check`** e usa Node.js 22:

```bash
npm ci
npm run check
```

`npm run check` executa typecheck, lint, testes unitários e build. O CI
**não faz deploy**, não acessa Cloudflare e não usa segredo do projeto:
ele apenas confere se o código enviado continua íntegro. Publicar no
ambiente dev ou em produção continua sendo uma ação separada, seguindo
`docs/REGRAS.md` (produção somente quando a Suelen escrever `PUBLICAR`).

Se o `check` falhar, abra a execução na aba **Actions** do GitHub e leia
a primeira etapa vermelha. Não corrija no escuro: primeiro identifique a
causa no log (instalação, typecheck, lint, teste ou build).

### Proteção recomendada da branch `main`

Para impedir push direto e merge sem validação, a dona do repositório pode
ativar em **Settings → Branches → Add branch protection rule** (ou
**Settings → Rules → Rulesets**, conforme a tela do GitHub):

1. Nome/padrão da branch: `main`.
2. Exigir pull request antes do merge.
3. Exigir status checks aprovados antes do merge.
4. Selecionar o check **`check`** (ele só aparece na lista depois da
   primeira execução do workflow).
5. Salvar a regra.

Com isso, mudanças entram na `main` por pull request e somente com o
`check` verde. A proteção da branch não publica nada sozinha.

## 36. Backup do banco, cópia do R2 e restauração testada

O passo a passo completo e reproduzível está em
[`docs/OPERACAO.md`](OPERACAO.md): instalar e rodar tudo (local, dev e
produção só com `PUBLICAR`), backup do D1 com
`wrangler d1 export cardgraf-db --remote --output=<arquivo com a data>.sql`
guardado em pasta privada (**nunca no GitHub**), como copiar os arquivos
do R2 `cardgraf-arquivos` com rclone (gratuito, token criado pela dona)
ou Wrangler arquivo a arquivo, e como testar a restauração num banco
temporário comparando contagens antes de qualquer restauração real.

Registro de 14/12/2026: backup de produção gerado (37.964 bytes) e
entregue de forma privada; restauração testada no banco temporário
`cardgraf-db-backup-teste-20261214`, com contagens iguais às de
produção (usuários 2, clientes 7, pedidos 0, produtos 16, migrations
12). O temporário aguarda confirmação da dona para ser apagado.
Produção só foi lida (export e contagens).

**Erro real:** a primeira importação do export no D1 temporário falhou
com `no such table: main.users`, porque o export cria tabelas que
referenciam `users` antes de criar `users`. O backup está íntegro
(restaura num SQLite local). Contorno comprovado: importar uma cópia
com o bloco de `users` movido para o início do arquivo, sem alterar o
backup original. Não testado: cópia dos arquivos do R2 (documentada,
exige token da dona) e restauração sobre produção.

## 37. Backup semanal privado no Google Drive

Regra da dona (14/12/2026, `docs/REGRAS.md` regra 14 e
[`docs/OPERACAO.md`](OPERACAO.md) §4): backup do D1 de **produção**
toda semana e antes de cada mudança no banco de produção, guardado na
pasta privada **"CardGraf SG — Backups privados"** no Google Drive da
Suelen, sem compartilhar e sem gerar link — nunca no GitHub. Banco de
teste (dev ou local) não tem backup, porque os dados são falsos.

Registro de 14/12/2026: o backup
`cardgraf-db-producao-2026-12-14-1939.sql` (37.964 bytes) foi copiado
para essa pasta e conferido privado (sem compartilhamento, só a dona
nas permissões, tamanho e checksum iguais aos do arquivo local).
Agendamento semanal ativo: segundas-feiras de madrugada (por volta das
3h, America/Recife; próxima execução 21/12/2026), com aviso à dona
quando terminar e aviso honesto se falhar. Para pausar/cancelar, a
dona pede ao assistente ou gerencia o agendamento
`backup-semanal-cardgraf`. Não testado ainda: a primeira execução
automática do agendamento (só acontece na data marcada).

## 38. Relatório final, proteção da main e publicação

Regras da dona (14/12/2026, `docs/REGRAS.md` regras 15–17): ao final de
todo pedido com alterações no sistema, o assistente diz o que mudou, o
que foi testado de verdade, o que não foi testado e o link de teste, e
atualiza o `CHANGELOG.md`. O banco temporário do teste de restauração
(`cardgraf-db-backup-teste-20261214`) só é apagado no próximo backup.
A branch `main` foi protegida pela dona com ruleset no GitHub (pull
request obrigatório + status check `check` aprovado, sem force push e
sem exclusão). Publicação em produção só com a palavra `PUBLICAR`:
antes, backup privado, CI verde conferido e migrations pendentes
listadas; depois, sistema conferido no ar. Passo a passo completo em
[`docs/OPERACAO.md`](OPERACAO.md) §8, para a dona aplicar/rodar sozinha.

## 39. Testes de integração da API (Rodadas 1–3: todas as 69 rotas)

Pedido da dona (14/12/2026): testes de integração de **todas** as rotas
da API, chamando a aplicação Hono de verdade com **banco SQLite real**
(adaptadores de `apps/api/src/local`), sem mocks de repositório. O mapa
completo — método, rota, perfis, regra e casos das **69 rotas** — fica em
[`docs/TESTES.md`](TESTES.md); esta seção é o resumo de como rodar e do
que já entrou.

Como rodar (Linux Mint e Windows, na raiz do projeto):

```bash
npm run test:integracao  # só integração
npm test                 # unitários + integração (é o que o CI roda)
npm run check            # typecheck + lint + testes + build
npm run test:fumaca      # fumaça só leitura do link dev (ver abaixo)
```

O que a Rodada 1 entregou:

- **Base** em `apps/api/src/__tests__/integracao/ajuda.ts`: app real
  (middlewares, rotas, services, repositories) sobre SQLite real em
  memória com as migrations versionadas; só dados falsos; e-mail e
  WhatsApp desligados, igual ao ambiente dev — nenhum envio é fingido.
  Quando o fluxo precisa do código de 6 dígitos, o teste grava o hash
  do código direto no banco, como o envio faria.
- **Guarda-chuva de cobertura** (`cobertura-rotas.test.ts`): lê as rotas
  do código e **falha se existir rota sem teste** ou fora do
  `docs/TESTES.md`. Inclui a varredura sem login das 69 rotas: protegida
  responde 401, pública não barra o visitante.
- **Conta e acesso completos** (`conta-acesso.test.ts`): setup, canais
  de código, cadastro público, verificação/reenvio/recuperação, login,
  troca de senha, meu perfil, troca única de e-mail, aceite LGPD e
  painel de perfis — sucesso, sem login, cada perfil sem permissão,
  dados inválidos, registro inexistente e cliente tentando mexer no
  dado de outro.

O que a Rodada 2 entregou:

- **Catálogo/produtos e status completos** (`catalogo-produtos.test.ts`):
  vitrine pública sem gabarito/internos, só adm cadastra/edita/exclui,
  produto por unidade e por m² (banner/adesivo, recorte no cadastro),
  foto/gabarito/foto de variação com upload multipart real, status
  personalizados (equipe cria/edita, só adm exclui e pedidos voltam
  para `orcamento_enviado`).
- **Pedidos/pagamento completos** (`pedidos-pagamento.test.ts`):
  registro com cálculo no servidor, 50%/100%, valor manual só da
  equipe, falta pagar, total zero recusado, m²/recorte com snapshot,
  lista/detalhe com cliente só vendo os próprios, atualização de
  status/pagamento/entrega, produção só com arte aprovada + pagamento
  confirmado, anexos por perfil, contratar arte uma única vez,
  exclusão individual/em lote por permissão, armazenamento, clientes
  agregados e resumo.
- **Fluxos completos** (`fluxo-completo.test.ts`): cadastro →
  verificação → pedido → arte → aprovação → pagamento → produção →
  entrega → exclusão, com e sem criação de arte, e o fluxo da equipe
  no balcão — prazo só contando após arte aprovada + pagamento
  confirmado.

O resultado esperado vem das regras (`docs/REGRAS.md`, `AGENTS.md` e
este manual), não do código atual. Divergência vira **erro conhecido**
com `it.fails` e linha no `docs/TESTES.md` §8 — na Rodada 1 foram 3
(aceite LGPD engolindo corpo inválido; PATCH deixando cliente com
`canDelete=true`; rebaixar perfil sem derrubar a permissão do token
antigo) e na Rodada 2 mais 6 (produto inativo ou opção fora do
cadastro aceitos no pedido; status personalizado inexistente gerando
500; editar retirada para ponto inválido aceito; aprovar arte de
pedido entregue voltando a etapa; contratar arte em pedido cancelado
cobrando de novo). Corrigir é rodada própria, com o OK da dona; nunca
ajustar o teste para passar.

O que a Rodada 3 entregou:

- **Personalização, pontos e clientes completos**
  (`personalizar-pontos-clientes.test.ts`): aparência pública com
  padrões, só adm salva (PUT parcial preservando o resto — Personalizar
  nunca quebra), imagem do aparelho com leitura pública/ETag e
  validações `IMAGEM_*`, pontos de retirada só adm gerencia com
  `todos=1` só dela, fichas de cliente da equipe com funcionário fora,
  arquivado fora da seleção e reativação só adm.
- **Notificações e CEP completos** (`notificacoes-cep.test.ts`):
  sininho por perfil gerado por ações reais (cadastrar cliente,
  registrar pedido, mudar status), marcar lida/todas e limpar lidas só
  as próprias, alheia como 404 e não lida recusada; CEP autenticado
  com endereço normalizado, inválido/não encontrado/indisponível e a
  reserva funcionando — a consulta externa é substituída por resposta
  falsa no teste, sem rede real.
- **Teste de fumaça do dev** (`npm run test:fumaca`,
  `scripts/fumaca.mjs`): depois de cada publicação no ambiente dev,
  poucas requisições **só de leitura** no link
  https://cardgraf-sistema-dev.cardgraf-sg.workers.dev — página inicial
  e JS/CSS com Content-Type certo (o erro da seção 20), saúde da API,
  vitrine pública, canais de e-mail/WhatsApp desligados e rota
  protegida barrando visitante. Não cria dado nenhum, não faz login,
  não envia e-mail/WhatsApp e **recusa rodar contra produção**. Ele
  prova que o link publicado responde e serve a tela; regra de negócio
  quem prova é a integração local. Para outro endereço (ex.: local):
  `FUMACA_BASE_URL=http://localhost:8787 npm run test:fumaca`.
- **Decisão da dona registrada**: valor manual zerado/parcial abaixo de
  50% nasce em **Pagamento pendente de aprovação** (seções 19.4/21.1,
  `docs/REGRAS.md` regra 18). Na época o código ainda nascia em
  Aguardando pagamento (erro conhecido nº 10 no `docs/TESTES.md` §8);
  corrigido na Rodada 4 de correções, abaixo.

**Rodada 1 de correções — segurança e permissão (14/12/2026, com OK
da dona):** os erros conhecidos nº 1, 2 e 3 foram corrigidos na raiz e
os testes passaram a valer sem `it.fails`: (1) aceite LGPD com corpo
inválido responde 400 `VALIDACAO` e não registra aceite (saiu o
`.catch` que engolia o erro); (2) editar perfil nunca deixa cliente
com `canDelete=true` — a edição força igual à criação, inclusive ao
rebaixar funcionário com a permissão ligada; (3) perfil e `canDelete`
são relidos do banco a cada requisição (`sessaoAtual`), então
rebaixar atendente/designer para cliente derruba a permissão do token
antigo na hora, sem esperar expirar e sem deslogar a pessoa.

**Rodada 2 de correções — pedido só aceita o que existe (14/12/2026,
com OK da dona):** os erros conhecidos nº 4, 5 e 6 foram corrigidos na
raiz, no servidor, e os testes passaram a valer sem `it.fails`:
(4) produto inativo não entra em pedido novo nem pela API direta —
`POST /api/orders` responde 422 `PRODUTO_INATIVO` e não cria pedido;
(5) tamanho, cores ou variação informados fora das opções cadastradas
do produto respondem 422 `OPCAO_PRODUTO_INVALIDA`, sem calcular com
fator 1 silencioso (opção válida segue calculando igual; tamanho vazio
continua sendo "não informado" por compatibilidade da API); (6)
`PATCH /api/orders/:id` com status personalizado inexistente confere a
existência antes de gravar e responde 404 `STATUS_NAO_ENCONTRADO`,
nunca 500 de chave estrangeira.

**Rodada 3 de correções — pedido fechado não reabre sozinho
(14/12/2026, com OK da dona):** os erros conhecidos nº 7, 8 e 9 foram
corrigidos na raiz, no servidor, e os testes passaram a valer sem
`it.fails`: (7) editar entrega/retirada valida o estado final antes de
gravar — retirada só com ponto existente e ativo; ponto
inexistente/inativo ou retirada sem ponto responde 422
`PONTO_RETIRADA_INVALIDO` e não altera o pedido, e voltar para entrega
limpa ponto/nome; (8) aprovar arte de pedido entregue ou cancelado
responde 422 `PEDIDO_ENCERRADO`, sem voltar a etapa nem trocar
quem/quando aprovou; (9) contratar criação de arte em pedido cancelado
ou entregue responde 422 `PEDIDO_ENCERRADO`, sem somar valor e sem
reabrir. O código novo também abre modal na tela.

**Rodada 4 de correções — status do valor manual (14/12/2026, com OK
da dona):** o erro conhecido nº 10, último da lista, foi corrigido na
raiz, no servidor: valor manual zerado ou parcial abaixo de 50% do
total nasce em **Pagamento pendente de aprovação**
(`statusInicialPedido`, decisão da dona registrada na regra 18 de
`docs/REGRAS.md`), com a prévia da tela (`statusAoConcluir`) e a
notificação inicial alinhadas ao mesmo status. Os casos vizinhos não
mudaram: manual de 50% ou mais segue em **Pedido em verificação**,
arte contratada sempre em verificação independente do valor, Pago 50%
e Pago iguais. As duas marcações `it.fails` viraram testes normais e a
**lista de erros conhecidos do `docs/TESTES.md` §8 ficou zerada**
(itens 1–10 corrigidos).

Com a Rodada 3, **todas as 69 rotas** têm casos completos de integração
e o guarda-chuva continua falhando se rota nova entrar sem teste. Não
há teste com D1/R2 reais da Cloudflare, consulta de CEP real
(ViaCEP/BrasilAPI) nem leitura visual no aparelho nesta rodada.
Nenhuma dependência nova foi instalada (custo zero) e produção não foi
tocada: é só teste e documentação, na branch `dev`.

**Rodada agendada de 19/12/2026:** a conferência das rotas do dia
confirmou **73 rotas**, sem rota nova ou alterada e sem erro conhecido
novo. Rodaram de verdade: `npm run test:integracao` (**127 testes** em
11 arquivos), `npm run check` (typecheck, lint, **424 testes** e build)
e `npm run test:fumaca` no link dev, só leitura, com canais de
e-mail/WhatsApp desligados e rota protegida barrando visitante. Não
foram testados nesta rodada: leitura visual/logada no aparelho, D1/R2
reais além da fumaça pública do dev, consulta real de CEP e envio real
de e-mail/WhatsApp. Nenhum código mudou, nada foi publicado e produção
não foi tocada.

**Rodada agendada de 17/12/2026:** a conferência das rotas do dia
confirmou **73 rotas** (as 69 acima mais as 4 de pagamentos do Passo 8),
sem rota nova ou alterada e sem erro conhecido novo. Rodaram de verdade:
`npm run test:integracao` (**127 testes** em 11 arquivos),
`npm run check` (typecheck, lint, **424 testes** e build) e
`npm run test:fumaca` no link dev, só leitura, com canais de
e-mail/WhatsApp desligados e rota protegida barrando visitante. Não
foram testados nesta rodada: leitura visual/logada no aparelho, D1/R2
reais além da fumaça pública do dev, consulta real de CEP e envio real
de e-mail/WhatsApp. Nenhum código mudou, nada foi publicado e produção
não foi tocada.


## 40. Passo 7 — correções pequenas (15/12/2026)

Três correções aprovadas pela Suelen, publicadas só no ambiente dev:

1. **Contratar arte não marca valor como pago.** Antes, contratar a
   criação de arte num pedido já criado recalculava as entradas travadas
   (Pago 50%/Pago) sobre o total novo e marcava metade ou tudo da arte
   como já pago, sem pagamento nenhum. Agora a 1ª entrada (o que já foi
   pago) fica exatamente igual e os R$ 40,00 da arte entram inteiros no
   **falta pagar**. Exemplo: pedido de R$ 100,00 pago 50% (1ª entrada
   R$ 50,00, falta R$ 50,00) vira total R$ 140,00, 1ª entrada R$ 50,00 e
   falta pagar R$ 90,00. Pedido já pago de R$ 100,00 passa a dever os
   R$ 40,00 da arte. A opção travada deixa de valer nesse pedido.
2. **Só a administradora altera e-mail** (decisão dela em 15/12/2026:
   "só quem pode alterar email é o adm"), o dela e o de qualquer outra
   pessoa. Atendente/designer/cliente tentando alterar recebe
   `EMAIL_SOMENTE_ADMIN`. A troca pedida pela adm em Perfis **não vale na
   hora**: o e-mail atual continua valendo, um código de 6 dígitos vai
   para o e-mail novo, o e-mail antigo recebe aviso da troca pedida e a
   troca só se completa quando a pessoa confirma o código em **Meu
   perfil**. Sem envio de e-mail ativado, a troca responde
   `EMAIL_NAO_CONFIGURADO` e nada muda. Adicionar o **primeiro** e-mail
   (conta ainda sem e-mail) continua valendo uma única vez, com código —
   interpretação registrada no `docs/REGRAS.md` para ela confirmar.
   Remover o e-mail (`email: null`) continua sendo ato só da adm e vale
   na hora; confirmar manualmente o e-mail **atual** também continua.
3. **Mudar perfil ou permissão de exclusão derruba a sessão antiga.**
   Ao mudar `role` ou `canDelete` de alguém no painel, a versão da
   sessão (`sessionVersion`) incrementa: qualquer acesso aberto antes
   da mudança deixa de valer (401) e a pessoa entra de novo já com o
   perfil novo. Vale também para senha trocada pela adm.

## 41. Passo 8, Rodada 1 — status de produção e de pagamento separados (15/12/2026)

Antes, um status só misturava produção e pagamento: "em produção"
escondia que só metade estava paga, e "pago 50%" escondia em que etapa
a produção estava. Agora o pedido tem **dois status independentes**
(migration V13, publicada só no dev nesta rodada):

- **Status de produção**: orçamento enviado → pedido em verificação →
  arte em processo de criação → arte em aprovação → arte aprovada → em
  produção → pronto → entregue (ou cancelado). Status personalizado da
  equipe continua sendo um rótulo sobre a produção.
- **Status de pagamento**: aguardando pagamento, pagamento pendente de
  aprovação, pago 50% ou pago. A confirmação pela equipe continua
  registrada à parte (sinal e total, com quem/quando).

Exemplo: pedido de R$ 200,00 com sinal de R$ 100,00 confirmado e arte
aprovada pode estar **em produção** e **pago 50%** ao mesmo tempo, com
falta pagar de R$ 100,00 na retirada ou antes da entrega. Na lista e no
detalhe aparecem dois selos (Produção e Pagamento) e dois seletores
separados para a equipe, além dos botões de confirmar o sinal e o
pagamento total. Mudar um eixo **não apaga o outro**: registrar o
restante não volta a produção, e avançar a produção não marca nada
como pago.

A **linha do tempo** continua a mesma (9 etapas sem criação de arte,
12 com criação), montada a partir dos dois status e das confirmações.
As regras vivas continuam valendo: arte só aprova com layout anexado;
impressão só após o mínimo de 50% pago e confirmado; prazo só conta
após arte aprovada **e** pagamento confirmado; arte contratada entra em
pedido em verificação independente do valor pago; valor a pagar nunca
aparece zerado nem como já pago; contratar arte nunca marca valor como
pago (o eixo de pagamento é recalculado sobre o total novo: pago 50% de
R$ 100,00 que contrata arte vira pendente de aprovação no total de
R$ 140,00, devendo R$ 90,00).

**Pedidos que já existiam** foram convertidos pela migration V13 de
forma determinística, sem apagar o histórico (a coluna antiga `status`
é preservada como projeção de compatibilidade para filtros e clientes
antigos da API). A tabela completa de conversão está em
`docs/REGRAS.md` (Tabela 3) e no cabeçalho da migration
`apps/api/migrations/V13__status_producao_pagamento.sql` (equivalente
Postgres em `migrations-postgres/`). Resumo: status antigo de produção
vira o eixo de produção e o pagamento é derivado dos valores/carimbos;
status antigo de pagamento vira o eixo de pagamento com produção em
orçamento enviado; "pago" com arte aprovada vira pronto + pago;
confirmação final vira pronto + pago.

Na API, o pedido expõe `productionStatus`, `paymentStatus` e os rótulos
(`productionStatusLabel`, `paymentStatusLabel`), além do `status`
legado. O PATCH aceita `productionStatus` e `paymentStatus` (juntos ou
separados) e continua aceitando o `status` legado, traduzido para o
eixo certo. A lista filtra pelo legado ou pelos dois eixos combinados
(`?productionStatus=em_producao&paymentStatus=pago_50`), e o resumo
agrega `byProductionStatus` e `byPaymentStatus`. Notificações internas,
e-mail/WhatsApp e orçamento mostram produção e pagamento.

A tabela de pagamentos entrou na Rodada 2 (§42) e a tela "Registrar
pagamento" com histórico e estorno na Rodada 3 (§43).
Produção continua com o comportamento antigo até a Suelen escrever
`PUBLICAR` (aí: backup antes, CI verde, migrations V13/V14 listadas e
conferência no ar).


## 42. Passo 8, Rodada 2 — tabela de pagamentos (15/12/2026)

Antes, o pagamento do pedido morava só nas duas entradas gravadas no
próprio pedido. Agora cada pagamento é uma linha da tabela `payments`
(migration **V14**, D1 e Postgres, publicada só no dev nesta rodada),
com pedido, valor em centavos, forma de pagamento, parcelas e juros do
cartão, situação (**pendente**, **confirmado** ou **estornado**), origem,
datas de criação/confirmação/estorno e quem confirmou ou estornou. Um
pedido aceita **várias parcelas e formas misturadas**: por exemplo,
R$ 100,00 no Pix hoje e R$ 100,00 em dinheiro na retirada.

A regra central é simples: **só pagamento confirmado conta como pago**.

- O que o **cliente informa** (ao registrar o pedido ou depois) nasce
  **pendente**, aguardando confirmação da equipe, e não abate do falta
  pagar. Exemplo: pedido de R$ 200,00 com R$ 100,00 informados pelo
  cliente mostra pago R$ 0,00, aguardando confirmação R$ 100,00 e falta
  pagar R$ 200,00. Quando a equipe confirma, vira pago R$ 100,00,
  falta pagar R$ 100,00 e o status de pagamento vira Pago 50%.
- O que a **equipe registra** já nasce confirmado. As entradas do
  formulário atual continuam funcionando e cada uma vira uma linha de
  `payments`; editar entrada pela equipe sincroniza a linha dela e
  zerar uma entrada estorna a linha ativa, sem apagar o histórico.
- **Estorno** tira o valor da conta sem apagar a linha: fica registrado
  quem estornou, quando e a nota. Se o estorno derrubar a soma abaixo
  de 50% ou do total, os carimbos de confirmação e o prazo deixam de
  valer, porque o prazo só conta com pagamento confirmado.
- O **status de pagamento** é calculado da soma confirmada: total
  confirmado = Pago; 50% ou mais = Pago 50%; confirmado abaixo do
  sinal, valor pendente informado ou manual zerado = Pagamento pendente
  de aprovação; nada consta = Aguardando pagamento. Falta pagar e o
  "a receber" do resumo também saem só dos confirmados.
- As regras vivas continuam: impressão só após no mínimo 50%
  **confirmado**; valor a pagar nunca aparece zerado nem como já pago;
  contratar arte nunca marca valor como pago (o total sobe e o falta
  pagar recalcula sobre os confirmados); cliente só finaliza informando
  no mínimo 50% e não tem valor manual; prazo só após arte aprovada e
  pagamento confirmado.

**Pedidos que já existiam** foram convertidos pela V14 sem inventar
pagamento: cada entrada registrada maior que zero virou uma linha de
pagamento confirmado preservando valor, forma, parcelas e juros
(origem `migracao`, entrada legada 1 ou 2); entrada zerada não virou
nada. Exemplo: pedido de R$ 200,00 com entradas de R$ 30,00 e
R$ 50,00 vira dois pagamentos confirmados, pago R$ 80,00, falta pagar
R$ 120,00 e status pendente de aprovação. As colunas de entrada do
pedido continuam como projeção legada para a tela atual.

Na API, a base da tela (§43) é esta:

- `GET /api/orders/:id/payments` — histórico + pago confirmado,
  aguardando confirmação e falta pagar (equipe ou cliente dono).
- `POST /api/orders/:id/payments` — cliente informa (pendente) ou
  equipe registra (confirmado), com valor em centavos conferido no
  servidor e sem passar do falta pagar.
- `POST /api/orders/:id/payments/:paymentId/confirm` — só equipe.
- `POST /api/orders/:id/payments/:paymentId/reverse` — só equipe,
  com nota opcional: estorna o confirmado ou recusa o pendente.

Erros próprios: `PAGAMENTO_NAO_ENCONTRADO` (404),
`PAGAMENTO_VALOR_INVALIDO`, `PAGAMENTO_JA_CONFIRMADO` e
`PAGAMENTO_JA_ESTORNADO` (422). Produção continua com o comportamento
antigo até a Suelen escrever `PUBLICAR` (aí: backup antes, CI verde,
migrations V13/V14 listadas e conferência no ar).

## 43. Passo 8, Rodada 3 — tela "Registrar pagamento" (15/12/2026)

Ao abrir um pedido na lista, o bloco **Pagamentos** mostra o total do
pedido, o **pago (confirmado)**, o valor **aguardando confirmação**
(quando houver) e o **falta pagar** — sempre calculados pelo servidor
só dos pagamentos confirmados da tabela `payments` (§42). Valor a
pagar nunca aparece zerado nem como já pago: zerado só quando o pedido
está pago de verdade.

**Registrar (equipe) × informar (cliente).** No formulário do bloco,
valor, forma de pagamento (Pix, dinheiro, cartão de crédito com
parcelas, cartão de débito, transferência, boleto; "a combinar" só
para a equipe) e observação opcional. O teto é o que falta pagar menos
o já informado e aguardando confirmação, conferido de novo no
servidor em centavos.

- **Equipe** (administradora, atendente e designer) registra e o
  pagamento já nasce **confirmado**, porque a equipe viu o dinheiro.
  Várias parcelas e formas no mesmo pedido: por exemplo, R$ 100,00 no
  Pix hoje e R$ 100,00 em dinheiro na retirada.
- **Cliente** só **informa** o pagamento que fez, e só nos próprios
  pedidos: nasce **pendente**, não conta como pago, o falta pagar não
  abate e a equipe recebe o aviso "Pagamento informado" no sininho.
  Cliente nunca confirma nem recusa/estorna o próprio pagamento, e
  tentar informar em pedido de outro cliente é recusado.

**Histórico completo.** Cada pagamento aparece com valor, forma,
parcelas/juros do cartão, situação (**aguardando confirmação**,
**confirmado**, **estornado** ou **recusado**), quem registrou, quem
confirmou/estornou/recusou e as datas. Nada é apagado.

**Confirmar, recusar e estornar (só equipe, com confirmação na tela).**

- Pagamento **pendente**: **Confirmar pagamento** faz o valor contar
  como pago e recalcula falta pagar e status de pagamento (ex.:
  confirmar o sinal de R$ 100,00 num total de R$ 200,00 vira Pago 50%,
  falta pagar R$ 100,00). **Recusar** mantém o registro no histórico
  como recusado, sem contar como pago, e libera o cliente a informar
  de novo.
- Pagamento **confirmado**: **Estornar** tira o valor da conta — o
  falta pagar volta a mostrar o valor e o status recalcula; se a soma
  cair abaixo de 50% ou do total, os carimbos de confirmação e o prazo
  deixam de valer, porque o prazo só conta após arte aprovada e
  pagamento confirmado. A linha continua no histórico com quem
  estornou e quando.

As regras vivas continuam: impressão só após no mínimo 50%
**confirmado**; contratar arte nunca marca valor como pago; valor
manual zerado/parcial abaixo de 50% nasce em pagamento pendente de
aprovação. Sem migration nova nesta rodada — a tela usa a tabela e as
rotas da Rodada 2. Produção continua com o comportamento antigo até a
Suelen escrever `PUBLICAR` (aí: backup antes, CI verde, migrations
V13/V14 listadas e conferência no ar).

## 44. Confiabilidade: pedido sem duplicar, avisos em segundo plano e feriados (Passo 9)

Três correções de bastidor, sem mudar o jeito de usar o sistema:

**Pedido gravado de uma vez só, sem duplicar.** Ao finalizar, a tela
gera uma **chave de idempotência** para aquela tentativa. Se a pessoa
tocar duas vezes em finalizar, ou a internet cair e ela tentar de
novo com o mesmo formulário, o servidor reconhece a chave e devolve
o **mesmo pedido** já criado — nunca cria um segundo pedido nem um
segundo pagamento. Se ela mudar o formulário, nasce uma chave nova e
aí sim é um pedido novo. Por baixo, pedido, itens e pagamento
inicial gravam num **batch transacional** (migration V15): ou entra
tudo junto, ou não entra nada — falha no meio não deixa pedido sem
itens nem pagamento sem pedido. A chave também pode vir no cabeçalho
`Idempotency-Key` da API e tem escopo de quem registrou: a chave de
outra conta nunca alcança o pedido alheio.

**E-mail e WhatsApp não travam a resposta.** Registrar ou atualizar
um pedido responde na hora; o aviso ao cliente (e-mail com PDF do
orçamento e WhatsApp) sai em segundo plano com `ctx.waitUntil` do
Worker. Se o envio falhar, ele fica na fila com espera crescente e
um **Cron a cada 30 minutos** reenvia os pendentes (48 invocações por
dia, folgado na cota gratuita). Aviso já enviado nunca é reenviado —
a fila tem chave anti-duplicação por evento/canal. No ambiente dev
os canais continuam desligados: o Cron só marca o pendente como
`nao_enviado` com o motivo, sem enviar nada real. Falha de aviso
continua sem derrubar o pedido.

**Datas no fuso de Recife, com feriados.** A virada do dia, o "hoje"
do prazo e a contagem de dias úteis seguem **America/Recife** — às
21h30 na loja o pedido com prazo de hoje ainda não está atrasado,
mesmo o servidor (UTC) já tendo virado o dia. Dia útil agora pula
sábado, domingo e **feriado nacional** (01/01, Sexta-feira Santa,
21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11 e 25/12). Exemplo:
arte aprovada e pagamento confirmado na quarta 24/12/2026, prazo de
1 dia útil: a previsão é segunda 28/12, porque 25/12 é feriado e
26–27 são fim de semana. Carnaval e Corpus Christi são ponto
facultativo (não feriado nacional) e feriados municipais/estaduais
de Recife, Jaboatão e PE ainda **não** entram — fica para a Suelen
confirmar quais dias a gráfica fecha. O prazo continua contando só
após arte aprovada **e** pagamento confirmado; antes das duas
confirmações não há data nem "atrasado".

Produção continua com o comportamento antigo até a Suelen escrever
`PUBLICAR` (aí: backup antes, CI verde, migrations V13/V14/V15
listadas e conferência no ar).

## 45. Limites do plano gratuito: medições no dev e propostas (Passo 10)

Rodada de **medir e propor**, sem aplicar correção. Os logs do Worker
foram ligados **somente no dev** (`[env.dev.observability]` no
`apps/api/wrangler.toml`, amostragem de 100%, traces desligados) e
conferidos de volta na Cloudflare com os bindings do dev preservados
(`cardgraf-db-dev`, `cardgraf-arquivos-dev`, segredo próprio, sem
e-mail/WhatsApp). Para desligar: `enabled = false` na seção
`env.dev.observability` e publicar só no dev. A cota de ingestão de
logs é da **conta toda**: no plano gratuito são **0,5 GB/dia**
(500.000.000 bytes, conferido na API de uso em 16/12/2026), então
logs em 100% servem para medir no dev e devem ser reduzidos ou
desligados depois, para não disputar cota com produção.

Medição feita em 15–16/12/2026 (noite de Recife) só no dev, com
usuário e pedidos falsos criados para isso e **apagados ao final**
(voltou a 2 usuários, 4 pedidos e 0 notificações). Tempos de parede
incluem rede até a Cloudflare; CPU é a métrica da Cloudflare
(microssegundos convertidos para ms). Consultas por requisição foram
contadas localmente com o mesmo código sobre SQLite real (o D1 não
expõe essa contagem por rota); linhas lidas/escritas do dia vieram
das métricas do D1.

| O que foi medido | Resultado | Teto gratuito | Leitura |
| --- | --- | --- | --- |
| Login (10 logins seguidos no dev) | CPU p50 **39,7 ms**, p90 57,4 ms, p99 64,9 ms; parede mediana ~0,70 s no lote e 220 ms nos 5 primeiros | CPU **10 ms/invocação** | ⚠️ **Acima do teto**: PBKDF2 de 100 mil iterações. Funcionou (0 erros), mas a Cloudflare admite só alguma folga ocasional; é o primeiro limite a apertar. 2 consultas D1 por login |
| Requisições do dev no dia da medição | 177 com sucesso + 4 desconectadas pelo cliente; CPU geral p50 4,4 ms, p99 57,4 ms | **100 mil/dia na conta toda** | Folga enorme hoje; o risco é crescimento (sininho/assets), não o uso atual |
| Consultas por requisição (local, mesmo código) | login 2; aparência 1; produtos 2; lista de pedidos 3 (vazia) a 6 (com pedido de 50 itens); resumo 2; clientes 4; sininho 3; lista de notificações 5; detalhe do pedido grande 5; pagamentos 3 | D1: **5 milhões de linhas lidas/dia** e **100 mil escritas/dia** (conta toda) | Sem N+1 nas telas principais. Autenticação relê o usuário no D1 em toda chamada logada (revogação imediata) e entra nessa conta |
| Pedido com 50 itens | dev: **825 ms** de parede, resposta de 20.407 bytes; local: 29 consultas, 1 batch com 16 comandos | CPU 10 ms; D1 linhas escritas 100 mil/dia | Grava de uma vez (Passo 9). Itens em lotes de 4 pelo limite de variáveis do D1 |
| PDF do orçamento com 50 itens | **4,3–6,0 ms** locais, 5.282 bytes (função pura, sem biblioteca) | CPU 10 ms/invocação | Barato; somado ao registro do pedido e ao envio, ajuda a passar dos 10 ms em pedidos grandes |
| Excluir 100 pedidos de uma vez | dev: **1.722 ms** de parede, 100 excluídos, 0 pulados; local: 24 consultas | CPU 10 ms; escritas 100 mil/dia | Funciona em lotes; é operação rara da equipe, não caminho da cliente |
| Sininho (aba aberta e visível) | poll a cada 30 s = **120 requisições/hora por usuário**; parede mediana 164 ms, 3 consultas por poll | 100 mil/dia na conta toda | 10 usuários/8 h = 9.600; **100 usuários/8 h = 96.000 (96% da cota)** antes de qualquer clique. Aba escondida não busca; erro tem backoff até 240 s |
| Arquivos da tela (`run_worker_first = true`) | `/` 422 bytes, JS 372.328 bytes, CSS 48.341 bytes — cada um é 1 invocação do Worker | 100 mil/dia na conta toda | Abertura da tela gasta ~3 invocações + chunks por tela, antes da API. Bots em assets também contam |
| D1 do dev no dia | 3.152 linhas lidas, 1.747 escritas (a medição incluiu inserir os 100 pedidos falsos: 1.401 escritas); banco com 774.144 bytes | 5M lidas/dia, 100 mil escritas/dia, 500 MB/banco e 5 GB na conta | Folga grande. Imagens de aparência no banco: 4 linhas somando ~432 mil caracteres em `settings` no dev |
| R2 do dev | 23 objetos, 1.526.860 bytes; no dia, 18 puts, 18 gets e 18 deletes (publicações/temporários) | **10 GB-mês**, 1 milhão de operações classe A e 10 milhões classe B/mês (excedente é cobrado, não bloqueado) | Folga grande; mover imagens de aparência para cá custa troco |
| Cron de reenvio (Passo 9) | a cada 30 min = **48 invocações/dia** por ambiente | 100 mil/dia na conta toda | Desprezível; em produção e dev somam 96/dia |

### Erros conhecidos de cota (listados, sem corrigir sem OK)

1. **CPU do login acima dos 10 ms gratuitos** (p50 39,7 ms medido).
   Não quebrou na medição, mas login é a rota mais cara e pública.
   A Rodada D **não** baixou as iterações do PBKDF2 para caber na cota
   (enfraqueceria a senha): manteve 100 mil, versionou o formato do
   hash para poder ajustar o custo no futuro e atacou o abuso com
   atraso progressivo por conta/IP. A CPU por login continua a mesma;
   o que cai é quantas tentativas um atacante consegue fazer.
2. ~~**Sininho em escala**~~ **CORRIGIDO na Rodada A do Passo 10
   (16/12/2026, só no dev)**: polling de ~60 s (equipe) / ~120 s
   (cliente) com jitter de ±20%, pausa real com a aba escondida
   (relógio cancelado, zero requisições; busca imediata ao voltar),
   poll sem retry da tela com recuo e respeito ao `Retry-After`, e
   geração de avisos de atrasados movida do poll para o Cron de
   30 min que já existia. 100 usuários/8 h caem de ~96 mil para
   ~48 mil (equipe) / ~24 mil (cliente) requisições, e some a
   consulta de atrasados a cada poll. Toast e contador preservados;
   aviso de atraso pode levar até ~30 min após a virada do prazo.
3. **Retry de GET em 429**: a tela repete leitura até 3× em erro,
   inclusive quando o servidor já está limitando, ignorando o
   `Retry-After` — amplifica consumo justamente no aperto. (O poll
   do sininho saiu desse retry na Rodada A; as demais leituras
   continuam repetindo.)
4. **Rate limit só segura rajada, não o dia**: 600/min por usuário
   permite a um usuário em loop queimar as 100 mil/dia em ~2,8 h.
5. ~~**Imagens de aparência**~~ **CORRIGIDO na Rodada C do Passo 10
   (16/12/2026, só no dev)**: arquivo no R2 com ponteiro em `settings`,
   órfãs de vitrine coletadas ao salvar a aparência (folga de 1 h, em
   uso nunca) e 304 decidido pelo ponteiro, sem baixar do R2. Resta:
   qualquer `?v=` ganha cache imutável de 1 ano (a versão é hash do
   conteúdo, então o risco é só de URL montada à mão).
6. **Notificações antigas lidas nunca são apagadas** (a limpeza existe
   no repositório, mas ninguém chama): a tabela cresce sem limite.

### Propostas (uma rodada cada, só com OK da Suelen)

1. ~~**Sininho**~~ **APLICADA na Rodada A do Passo 10 (16/12/2026,
   só no dev)**, exatamente como proposto: 60 s (equipe) / 120 s
   (cliente) com jitter de ±20%, relógio pausado com a aba escondida,
   poll sem retry da tela (recuo + `Retry-After`) e atrasados
   gerados pelo Cron de 30 min. Testes novos em
   `sininho-passo10.test.ts` (ritmo, recuo, Retry-After, toast, poll
   sem retry e poll sem gerar atrasado) e integração do Cron
   gerando atrasado uma vez, sem duplicar.
2. ~~**`run_worker_first` restrito**~~ **APLICADA na Rodada B do
   Passo 10 (16/12/2026, só no dev)**: `run_worker_first =
   ["/api/*"]` no `wrangler.toml` (dev e produção; produção só
   entra no `PUBLICAR`) e `apps/web/public/_headers` com `nosniff`
   em tudo, cache imutável de 1 ano só em `/assets/*` (nomes com
   hash) e index revalidando (`max-age=0, must-revalidate`).
   Abertura da tela deixa de gastar invocações do Worker (index,
   JS e CSS na borda; repetidas nem chegam à borda pelo cache
   imutável). Conferido no dev com `curl -I` e fumaça: `/` e rota
   profunda `200 text/html` revalidando, JS `application/javascript`
   e CSS `text/css` imutáveis, `nosniff` em todos, `/api/health`
   ok, `/api/orders` sem login `401` JSON e `/api/*` inexistente
   respondendo JSON do Worker (nunca `index.html`). A correção por
   extensão em `http/static-assets.ts` ficou como segunda camada.
   Guarda de configuração em `assets-borda-passo10.test.ts` (10
   testes: lista só `/api/*` nos dois ambientes, fallback da SPA,
   dev isolado, regras do `_headers`). Falta a abertura real no
   celular/PC da Suelen antes de qualquer produção.
3. ~~**Imagens de aparência no R2**~~ **APLICADA na Rodada C do
   Passo 10 (16/12/2026, só no dev)**: URLs e Personalizar como
   estavam; o servidor grava o arquivo no R2 (`aparencia/<destino>/
   <versão>.<ext>`) e guarda em `settings` só o ponteiro (chave, tipo,
   tamanho, versão). Ordem segura: arquivo gravado e conferido (head)
   antes do ponteiro; objeto antigo só sai depois do ponteiro novo.
   Base64 antigo continua sendo lido (reserva) e migra na primeira
   leitura da imagem ou ao salvar a aparência — migração única,
   idempotente e conferida (o base64 só sai depois de confirmar o
   objeto no R2; falha mantém o base64 e a imagem no ar). Sem binding
   R2 ou com falha ao gravar, imagem nova volta à reserva em base64,
   sem quebrar Personalizar nem a vitrine. Órfãs de vitrine (fora de
   uso na aparência salva, só `vitrine-*`, folga de 1 h do envio) são
   coletadas ao salvar a aparência; imagem em uso e logo/banner nunca
   são coletados. Teto de 180 KiB e validação por conteúdo preservados;
   ETag igual responde 304 sem baixar do R2. Conferido no dev: as 4
   imagens existentes (banner, 2 banners da vitrine e 1 órfã) migraram
   na leitura — `settings` caiu de 431.885 para 663 caracteres nas 4
   linhas, objetos no `cardgraf-arquivos-dev` com os mesmos tamanhos
   servidos (200, `image/webp`, `nosniff`) e fumaça verde. Em produção
   nada mudou: a migração acontece sozinha no primeiro salvamento/
   leitura depois do `PUBLICAR`, com o backup de antes (regra 17).
4. ~~**Tentativas de login**~~ **APLICADA na Rodada D do Passo 10
   (16/12/2026, só no dev)**, exatamente como proposto, com migration
   **V16** (`login_attempt_counters`, D1 e Postgres; aplicada só no
   dev nesta rodada):
   - **Só falhas contam**, por conta — usuário e e-mail caem no mesmo
     balde (`conta:<id>`); identificador inexistente usa balde com
     hash (`ident:<HMAC>`), com o mesmo comportamento, para a resposta
     não revelar se a conta existe. Login certo **não grava nada** e,
     ao entrar, limpa o contador da conta (sucesso comum não queima
     escrita do D1).
   - **Atraso progressivo após 5 falhas**: 5 s dobrando a cada falha
     nova (5, 10, 20, 40, 80, 160) com **teto de 5 min**. Durante o
     atraso a resposta é `429 LOGIN_AGUARDE` com mensagem clara em
     pt-BR (“Aguarde X segundos…”) e cabeçalho `Retry-After` — mesmo
     para a senha certa, senão o atraso não frearia a adivinhação.
     Tentativa recusada pelo atraso **não conta nem estende** o
     atraso. Passado o atraso, a senha certa entra: **nunca bloqueio
     duro** por conta (bloquear viraria negação de serviço contra a
     dona/clientes). 1 h sem falha nova zera a contagem da conta.
   - **Teto agregado por IP contando só falhas**: 100 falhas em 1 h
     do mesmo IP ligam atraso de 5 s dobrando com **teto de 60 s**
     (balde `ip:<HMAC>`, IP nunca em claro). Rede compartilhada
     (loja/escola, muita gente no mesmo IP) logando certo nunca conta
     nem é bloqueada — regra 18 do `AGENTS.md`: nunca só por IP. A
     trava de rajada do middleware (30/min por IP+usuário) continua.
   - **Contador persistente fora do isolate** (tabela no banco),
     gravando só falhas, com expiração de 24 h após a última falha e
     limpeza no Cron de 30 min que já existia — a tabela não cresce
     sem limite. Se o contador falhar (ex.: migration ainda não
     aplicada), o login segue sem ele e só avisa no log: a dona nunca
     fica trancada fora por causa do contador.
   - **Hash de senha versionado**: formato novo
     `pbkdf2-sha256$v1$<iterações>$<salt>$<hash>`. Senha antiga
     (`pbkdf2$<salt>$<hash>`) continua entrando e é regravada no
     formato novo, de forma transparente, no login bem-sucedido;
     custo abaixo do alvo sobe, custo acima nunca é rebaixado. O alvo
     continua **100 mil iterações** de propósito: baixar para caber
     nos 10 ms de CPU enfraqueceria a senha — o formato versionado
     deixa o caminho pronto para **subir** o custo quando o
     plano/CPU permitir, sem nova migração de senhas. Sessão/JWT e
     troca de senha não mudaram.
   - Testes: `login-tentativas-passo10.test.ts` (13: atraso/tetos,
     janela/expiração, hash novo/antigo/custo, service com relógio
     controlado, contador quebrado não tranca) e integração
     `login-tentativas.test.ts` (6: só falhas gravam, mesmo balde
     usuário/e-mail, 429 + `Retry-After`, senha certa após o atraso
     limpa, inexistente igual, rede compartilhada com 12 pessoas,
     teto do IP e janela vencida, limpeza de expirados, hash antigo
     migrando). Turnstile só após muitas falhas continua sendo
     decisão da dona, se um dia quiser.

Produção não foi tocada nesta rodada e continua sem os Passos 8–10
até a Suelen escrever `PUBLICAR`.

**Atualização (20/12/2026):** com autorização da Suelen, a publicação
dos Passos 8–10 foi concluída em produção, retomando de onde tinha
parado. Backup novo do D1 de produção foi guardado na pasta privada
do Drive (sem compartilhamento/link) e restaurado localmente para
conferência; as migrations V13–V16 já estavam aplicadas e não foram
reaplicadas; o Worker foi publicado preservando bindings e segredos,
com Brevo ativo, WhatsApp desligado e Cron de 30 min ligado. A
conferência no ar cobriu home, rota profunda, JS/CSS com
Content-Type/cache/`nosniff`, `/api/health`, catálogo público, canais
de código e rota protegida sem login. Detalhe em `docs/OPERACAO.md`
§8 e no CHANGELOG. Continua pendente o teste visual/logado da Suelen
no aparelho dela; o Passo 11 não começou nesta rodada.
