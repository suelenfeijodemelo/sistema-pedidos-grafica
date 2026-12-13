# Sistema de Pedidos CardGraf SG

Sistema de pedidos e orçamentos da gráfica online **CardGraf SG** (Recife/PE),
em **Node.js + TypeScript**, com API REST, DTOs validados, arquitetura em
camadas, testes automatizados e Docker para desenvolvimento local.
Produção: **Cloudflare gratuita** (Workers + D1/SQLite + R2). Código pronto
para o **GitHub**.

Ao registrar um pedido, o sistema calcula o valor automaticamente e gera o
orçamento formatado, pronto para enviar no WhatsApp do cliente, baixar em
PDF/imagem ou compartilhar.

> 📘 **Começando agora?** Leia o [Manual de inicialização](docs/MANUAL.md):
> instalações, primeira execução com e sem Docker, migrations, testes,
> Postman e erros comuns. Para assistente de IA de código (Codex etc.),
> veja o [AGENTS.md](AGENTS.md).

---

## O que o sistema faz

- **Login com perfis**: administrador (criado no primeiro acesso), atendente
  e cliente (cria a própria conta). O admin cria perfis e define quem pode
  excluir.
- **Permissões**: só o admin cadastra/edita/exclui produtos e exclui status;
  admin exclui pedido em qualquer status; atendente **com** permissão só
  exclui pedido **cancelado**; sem permissão não exclui; cliente só vê e
  cria os próprios pedidos.
- **Produtos / tabela de preços editável** (preços simulados iniciais:
  sacolas kraft 1–4 cores PP/P/M/G, offset fundo branco/chapado, saco
  delivery, boca de palhaço, camiseta só fundo branco, tags com cantos
  arredondados sem cordinha/ilhós, cartão, adesivo, banner, panfleto,
  pulseira, copo, caneca, camisa, ímã), desconto por quantidade, **foto do
  produto** (opcional, aparece ao escolher no pedido) e **gabarito CDR/PDF**
  no cadastro do produto. Nenhuma tela menciona quantidade mínima.
- **Registrar pedido**: cliente, WhatsApp, endereço, CPF/CNPJ opcional,
  forma de pagamento, itens, cálculo automático no servidor, sinal, opção
  "já pagou" (pago 50% / pago) e prazo. Ao salvar, gera o orçamento com os
  contatos da CardGraf (WhatsApps (81) 99658-7414 e (81) 99624-3106,
  @cardgrafsg): WhatsApp do cliente, baixar PDF/imagem, compartilhar, copiar.
- **Status** fixos (orçamento enviado, arte em aprovação, aguardando
  pagamento, pago 50%, pago, em produção, pronto, entregue, cancelado) +
  **status personalizados** (nome/cor) no seletor, filtros e resumo.
- **Atrasado automático** ao passar do prazo sem entregar, com caixa de
  entrega colorida de alerta.
- **Aprovação da arte**: pedido nasce em "arte em aprovação"; anexos
  (layout JPG/PNG/PDF/CDR e outros, produção, comprovante) só ao abrir o
  pedido; arte **só aprova com layout anexado**, registrando quem aprovou.
- **Clientes, resumo** de valores a receber e **visão do cliente** com
  catálogo, registro e acompanhamento dos próprios pedidos.
- **Erros amigáveis**: toast/modal na tela com o motivo em linguagem simples
  e o código do erro vindo da API — nada de erro silencioso.

## Arquitetura

```
Navegador (celular/PC)
        │
        ▼
Cloudflare Worker ── serve o frontend React compilado
        │          └─ API REST (Hono/TypeScript) em /api/*
        ├── Cloudflare D1 → banco SQLite (pedidos, produtos, usuários...)
        └── Cloudflare R2 → arquivos (fotos, gabaritos, artes, comprovantes)
```

**Backend em camadas** (`apps/api/src`): `routes/` (controllers finos) →
`services/` (regras de negócio) → `repositories/` (Drizzle/D1 e R2, com
interfaces), `domain/` (regras puras testáveis), `dto/` (entrada validada
com Zod; saída sem campos internos), `http/` (exceções e catálogo de
códigos de erro), `middleware/` (JWT), `container.ts` (injeção de
dependências simples).

**Frontend por componentes** (`apps/web/src`): `pages/`, `components/`
(inclui toasts/modal), `hooks/`, `services/` (chamadas tipadas à API),
`types/`, `utils/`. Abas pesadas com `React.lazy` (code splitting).

**API REST**: sucesso `{ data, meta? }`; erro
`{ codigo, mensagem, detalhes? }` com código estável (ex.:
`ARTE_SEM_LAYOUT`, `SEM_PERMISSAO`, `VALIDACAO`) e HTTP correto
(400/401/403/404/409/422/500), sem vazar stack nem dado sensível.
Listagens paginadas (`?page=&limit=`), consultas em lote (sem N+1),
índices nas colunas de busca/filtro e cache curto do catálogo/fotos —
tudo para a aplicação ficar rápida. Dinheiro sempre em **centavos**.

## Rodar local (resumo — detalhes no manual)

Sem Docker:

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # troque o JWT_SECRET
npm run db:migrate:local
npm run dev:api   # terminal 1: http://localhost:8787
npm run dev       # terminal 2: http://localhost:5173
```

Com Docker (desenvolvimento local/portabilidade; produção é Cloudflare):

```bash
cp .env.example .env   # troque o JWT_SECRET
docker compose up --build
# tela http://localhost:5173 · API http://localhost:8787/api/health
```

No primeiro acesso, crie o **perfil administrador**; a tabela de preços
simulada é criada junto.

## Testes e qualidade

```bash
npm test               # unitários (Vitest): cálculo/desconto, sinal/pago,
                       # permissões, aprovação, atrasado, status, DTOs, erros
npm run test:watch
npm run test:coverage  # cobertura (domínio ~100%)
npm run check          # typecheck + lint + testes + build
npm run format         # Prettier
```

## Migrations (estilo Flyway)

Arquivos numerados e imutáveis em `apps/api/migrations/`
(`V1__inicial.sql`, `V2__indices_performance.sql`, ...), aplicados em ordem
com registro do que já foi aplicado — igual no local, no Docker e no D1.

```bash
npm run db:migrate:local           # aplicar local
npm run db:migrate:status          # o que falta (local)
npm run db:migration:nova -- nome  # criar a próxima migration
npm run db:migrate:remote          # aplicar em produção
```

Nunca edite migration já aplicada; crie a próxima. Regras e erros comuns
no [manual](docs/MANUAL.md#6-migrations-de-banco-estilo-flyway).

## Publicar na Cloudflare (grátis) e no GitHub

Passo a passo completo no [manual](docs/MANUAL.md#9-publicar-na-cloudflare-produção-gratuita).
Resumo: `wrangler login`, criar D1 `cardgraf-db` e R2 `cardgraf-arquivos`,
colar o `database_id` no `apps/api/wrangler.toml`,
`npm run db:migrate:remote`, `wrangler secret put JWT_SECRET`,
`npm run deploy`. Correções: `npm run deploy` de novo, mesmo link.

> **Publicado em 13/12/2026:** https://cardgraf-sistema.cardgraf-sg.workers.dev
> (Worker `cardgraf-sistema`, D1 `cardgraf-db` com migrations V1/V2 aplicadas,
> `JWT_SECRET` como secret). Pendente: ativar o R2 no painel da Cloudflare e
> criar o bucket `cardgraf-arquivos` — até lá, anexos respondem
> `ARMAZENAMENTO_INDISPONIVEL` e o restante do sistema funciona normalmente.

Testar a API: coleção e ambientes do Postman em `docs/postman/`.

## Estrutura de pastas

```
cardgraf-sistema-node/
├── AGENTS.md               # instruções p/ assistente de IA (Codex etc.)
├── README.md · docker-compose.yml · .env.example · .dockerignore
├── docs/
│   ├── MANUAL.md           # manual de inicialização completo
│   └── postman/            # coleção + ambientes local/produção
├── scripts/nova-migration.mjs
└── apps/
    ├── api/                # backend (Cloudflare Worker)
    │   ├── Dockerfile · wrangler.toml · .dev.vars.example
    │   ├── migrations/     # V1__..., V2__... (imutáveis)
    │   └── src/            # app, container, routes, services,
    │                       # repositories, domain, dto, http, middleware,
    │                       # db, security, __tests__
    └── web/                # frontend (React)
        ├── Dockerfile · nginx.conf · vite.config.ts
        └── src/            # pages, components, hooks, services, types, utils
```

## Segurança e limites do plano gratuito

- `JWT_SECRET` fora do código (`.dev.vars`, `.env`, secret da Cloudflare);
  senhas só como hash PBKDF2; dados de clientes atrás de login/permissões.
- Cloudflare gratuita: 100 mil requisições/dia no backend, D1 com 5 GB,
  R2 com 10 GB/mês — folga grande para o volume atual, uso comercial
  permitido e sem cobrança surpresa ao passar do limite.
