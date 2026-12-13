# Manual de inicialização — Sistema de Pedidos CardGraf SG

Guia completo para instalar, rodar, testar e publicar o sistema, com e sem
Docker. Escrito para quem está aprendendo: cada passo explica o porquê.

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
V3__proxima_mudanca.sql         # (exemplo futuro)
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
npm run db:migration:nova -- adicionar_coluna_x   # criar a próxima (V3__...)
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
