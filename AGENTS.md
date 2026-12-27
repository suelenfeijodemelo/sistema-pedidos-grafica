# AGENTS.md — instruções para assistente de IA de código (Codex e similares)

Este arquivo orienta um assistente de IA de código (Codex, Muse, Cursor
etc.) a revisar, testar e evoluir o **Sistema de Pedidos CardGraf SG** sem
quebrar as regras já validadas pela dona do projeto (Suelen). Não há nenhuma
integração automática: é documentação de processo. Leia também o
[README.md](README.md), o [manual/índice](docs/MANUAL.md), a
[instalação](docs/INSTALACAO.md) e, antes de qualquer
rodada, as [regras de trabalho da Suelen](docs/REGRAS.md) — custo zero,
máximo de 3 itens por rodada, branch/ambiente dev e produção somente
quando ela escrever `PUBLICAR`. Se um pedido contradisser
`docs/REGRAS.md`, avise antes de executar.

## Como conduzir a rodada

1. Confirme o pedido, os limites e a autorização com Suelen. Leia a
   [governança](docs/REGRAS.md#governança-da-rodada) e as 18 regras de trabalho.
2. Confira o checkout, a referência remota de `dev` e os commits paralelos.
   Registre o SHA inicial. Preserve o trabalho alheio e comunique sobreposições.
3. Consulte as regras abaixo pelo identificador. A regra 18 é de concorrência.
   A antiga segunda regra 18 agora é 18B, sobre visitantes. Os números 19–66
   permanecem estáveis. Contagens e publicações datadas descrevem cada rodada.
4. Compare a validação com a [baseline](docs/TESTES.md#baseline-cloud-da-rodada-01).
   Registre pendências no [roadmap](README.md#roadmap) e relate a entrega pela regra 15.

## O projeto em uma frase

Pedidos e orçamentos de uma gráfica online (Recife/PE): registra o pedido,
calcula o valor sozinho, gera o orçamento (WhatsApp/PDF/imagem), controla
produção com status, aprovação de arte com layout anexado, perfis com
permissões e visão do cliente com catálogo. Produção: **Cloudflare gratuita**
(Workers + D1/SQLite + R2). Docker é só para desenvolvimento local.

## Comandos (rode antes de entregar qualquer mudança)

```bash
npm ci                 # instalação pelo lockfile em checkout novo
npm run typecheck      # TypeScript backend + frontend
npm run lint           # ESLint
npm test               # unitários + integração (Vitest) — regras críticas
npm run test:integracao # só integração: Hono real + SQLite real (docs/TESTES.md)
npm run test:fumaca    # fumaça só leitura do link dev (nunca produção)
npm run test:coverage  # cobertura (domínio deve ficar perto de 100%)
npm run build          # compila o frontend e confere o backend
npm run check          # typecheck, lint, test e build, nessa ordem
npm run format:check   # Prettier em modo de leitura
npm run format         # reescreve arquivos, só no escopo autorizado
```

Rodar local: `npm run db:migrate:local`, `npm run dev:api` (8787) e
`npm run dev` (5173) — ou `docker compose up --build`. Detalhes em
`docs/INSTALACAO.md`.

## Nunca faça

- Colocar segredo no código (`JWT_SECRET`, senhas, tokens). Segredos ficam
  em `.dev.vars` (local), `.env` (Docker) e `wrangler secret` (produção) —
  todos fora do Git.
- Editar migration já aplicada (`apps/api/migrations/V<N>__*.sql` é
  imutável): crie a próxima com `npm run db:migration:nova -- descricao`.
- Enfraquecer permissão/autenticação "para facilitar o teste".
- Trocar a hospedagem de produção sem combinar: é Cloudflare gratuita.
- Remover/renomear rota, campo de DTO ou código de erro sem atualizar
  frontend, testes, coleção do Postman (`docs/postman/`) e manual.

## Convenção de commits no GitHub (pedido da Suelen)

Cada parte pedida vira **um commit separado por tema**, com mensagem clara em
pt-BR no estilo convencional — nada de commit gigante genérico:

```
feat: parcelas e duas entradas de pagamento
feat: catálogo do cliente com busca e categorias
fix: editar produto não zera mais o preço
docs: manual Windows e Linux Mint
test: regras de sinal de 50% e arte de R$ 40
chore: migration V3 da Fase 2
```

- Prefixos: `feat` (novidade), `fix` (correção), `docs` (documentação),
  `test` (testes), `chore` (manutenção/migration/configuração).
- A descrição diz **o que mudou**; quando ajudar, uma segunda linha explica
  **por quê**. Ex.: `feat: cliente só finaliza pagando 50% de sinal`.
- Vale para esta rodada e para as próximas: ao entregar uma alteração,
  separe os commits por tema (pagamento, catálogo, clientes, personalização,
  LGPD, docs, testes...) na ordem em que foram feitos.

## Checklist de revisão (para o assistente e para a Suelen)

- [ ] `npm run check` verde (typecheck + lint + testes + build)
- [ ] Regra nova/alterada tem teste unitário (domínio ou service com mock)
- [ ] Rota nova/alterada entra no inventário de integração (`__tests__/integracao/rotas.ts`) e no `docs/TESTES.md` — o guarda-chuva falha sem isso; erro conhecido = `it.fails` listado, nunca ajustar o teste
- [ ] Entrada nova tem DTO com Zod; saída nova não vaza campo interno
- [ ] Erro novo tem código no catálogo + mensagem pt-BR + toast/modal na tela
- [ ] Listagem nova é paginada e sem N+1; filtro novo tem índice (migration)
- [ ] Mudança de banco veio como nova migration `V<N>__...sql` + schema Drizzle
- [ ] README/manual/Postman atualizados se rota, comando ou fluxo mudou
- [ ] Nenhum segredo, dado de cliente real ou arquivo `.env`/`.dev.vars` no diff

## Como pedir uma revisão ao assistente

Exemplo de prompt: "Leia o AGENTS.md e o README. Revise meu diff procurando
quebra das regras de negócio, vazamento em DTO, erro sem código/toast e
N+1. Rode `npm run check` e corrija o que falhar, explicando em pt-BR."

## Arquitetura e onde mexer

Backend (`apps/api/src`), em camadas — respeite a direção das dependências:

```
routes/        controllers finos: validam DTO, chamam service, devolvem envelope
services/      regras de negócio (permissões, cálculo, aprovação, status)
repositories/  acesso a dados (Drizzle/D1) e arquivos (R2) — interfaces + impl.
domain/        regras puras do servidor (permissions, catálogo, vitrine…)
packages/regras/ regras puras compartilhadas tela × servidor (@cardgraf/regras:
               datas, pagamento, pricing, status — Passo 12, Rodada 1)
dto/           DTOs de entrada (Zod) e saída (mapeadores sem campos internos)
http/          exceções, catálogo de códigos de erro, envelope, paginação
middleware/    autenticação JWT
db/schema.ts   tabelas Drizzle (espelha as migrations)
container.ts   injeção de dependências (repositories -> services)
local/         instalação local sem Cloudflare: adaptadores D1 sobre
               SQLite/Postgres + servidor Node + arquivos em pasta.
               NÃO entra no bundle do Worker; produção segue D1+R2.
               Migrations Postgres em apps/api/migrations-postgres/
```

Frontend (`apps/web/src`): `pages/` (telas), `components/` (reutilizáveis,
inclui Toasts/modal de erro), `hooks/`, `services/` (chamadas tipadas à API —
telas nunca montam URL/JSON na mão), `types/` (espelham os DTOs), `utils/`.
Abas pesadas são carregadas com `React.lazy` (code splitting).

## Convenções

- **API REST**: verbos e status HTTP corretos; sucesso `{ data, meta? }`;
  erro `{ codigo, mensagem, detalhes? }` com código estável do catálogo em
  `apps/api/src/http/errors.ts` e mensagem amigável em pt-BR. Nunca devolva
  stack trace nem dado sensível.
- **DTOs**: toda entrada é validada com Zod na borda; saída nunca expõe
  `passwordHash`, `photoKey`, `templateKey`, `r2Key` nem campos internos.
- **Dinheiro em centavos** (inteiro). Cálculo sempre no servidor.
- **Erros no frontend**: nunca silenciosos — use `useToasts()` (toast ou
  modal para erro importante), mostrando a mensagem/código vindos da API.
- **Performance**: listagens paginadas, consultas em lote (sem N+1),
  índices nas colunas de filtro/busca, cache curto do catálogo, imagens com
  `loading="lazy"`. Não adicione biblioteca pesada sem necessidade.
- Idioma do código e das mensagens: **português brasileiro**, comentários
  explicando o porquê (a dona está aprendendo com o código).

## Regras de negócio que NÃO podem quebrar

Aplique as decisões posteriores ao ler o histórico. Para prazos, veja o
manual §23.3 e a regra 35. Para permissões personalizadas, veja a regra 55.
Os contatos da regra 9 descrevem a CardGraf. Outras instalações usam a
identidade configurada na regra 62, sem embutir a marca no código.

1. Só o **administrador** cadastra/edita/exclui produtos e exclui status.
2. Admin exclui pedido em qualquer status; atendente **com** permissão só
   exclui pedido **cancelado**; sem permissão/cliente nunca exclui.
3. Cliente só vê/cria os próprios pedidos; nome e atendente são forçados
   pelo login quando o cliente registra.
4. Pedido nasce com status inicial por precedência (`statusInicialPedido`:
   arte contratada → `pedido_em_verificacao` SEMPRE, independente do
   valor pago e do perfil (etapa 4 do fluxo com arte, após a etapa 3
   `pagamento_confirmado`; manual §25); pago/única → `pago`; `pago_50`;
   valor manual zerado ou parcial abaixo de 50% →
   `pagamento_pendente_aprovacao` (decisão da Suelen em 14/12/2026;
   manual de 50% ou mais → `pedido_em_verificacao`); a arte **só aprova com layout de
   aprovação anexado**, registrando quem aprovou e quando, e vai para
   `em_producao`. Mudar direto para produção sem aprovação é bloqueado.
5. Passou do prazo sem entregar/cancelar ⇒ status efetivo `atrasado`
   automático (sem apagar o status real), com caixa de entrega colorida.
6. Status personalizados (nome/cor) aparecem no seletor, filtros e resumo;
   ao excluir um status, os pedidos dele voltam para `orcamento_enviado`.
7. Foto e gabarito (CDR/PDF) ficam no **cadastro do produto**; foto aparece
   ao escolher o produto no pedido. Anexos do pedido (layout, produção,
   comprovante) só aparecem ao abrir o pedido na lista compacta.
8. Produtos: sacola camiseta **só fundo branco**; kraft com **1–4 cores**;
   tags **sem cordinha/ilhós, cantos arredondados**; sacolas de papel
   PP/P/M/G; **nenhuma tela menciona quantidade mínima**.
9. Contato **sem exibir número**: botões dizem só "Fale conosco" (link
   wa.me/5581996587414) e orçamento/rodapé/login/termos **não mostram**
   número de WhatsApp; Instagram @cardgrafsg pode aparecer. Um único
   botão de contato por tela, sem duplicados.
10. Fase 2 — pagamento em **duas entradas** (1ª = sinal: não pago zerada,
    50% metade, pago 100%/restante zerado), forma própria e valor manual em
    cada uma; parcela única = uma forma só. Cartão parcelado: juros simulado
    de **2,99% a.m.** (1x sem juros), constante única em
    `packages/regras/src/pagamento.ts` (Passo 12, Rodada 1: tela e
    servidor importam da mesma fonte, sem espelho).
11. Cliente só finaliza pagando **50% na 1ª entrada**, sem "a combinar",
    enviando a arte **ou** contratando criação pelo valor de cada
    produto (regra 47; somado ao total). Com R2 indisponível, pop-up claro + saída (contratar/WhatsApp);
    nunca travar o cliente. Cliente usa dados do perfil logado e **não**
    escolhe prazo: prazo vem do produto/variação.
12. Variações têm foto/descrição/prazo próprios; produto tem prazo de
    produção. Sem tarja "simulado". Logo nos orçamentos (SVG em
    `apps/web/src/assets/`). LGPD: aceite registrado (data+versão) é
    obrigatório para cliente novo e exibido a quem ainda não aceitou.
13. Só admin personaliza dashboard/banners/logo e cadastra pontos de
    retirada. Catálogo do cliente tem busca + menu de categorias; "Meus
    pedidos" só com os filtros combinados (ver `FILTROS_CLIENTE`).
14. **Banner e adesivo por m²** (`pricingMode='m2'`, migration V4): no
    pedido, largura × altura (metros) dão a área em m²; valor da peça =
    área × preço do m² do produto (editável na tabela). Adesivo tem
    com/sem recorte: o adicional é **por m²** (padrão **+R$ 20,00/m²**,
    `cutExtraPerM2Cents` editável), nunca valor fixo por peça. Medidas,
    área e preços ficam em snapshot no item; sem medidas ⇒
    `MEDIDAS_OBRIGATORIAS`. Cálculo em `packages/regras/src/pricing.ts`
    (`calcularPrecoPorM2`), fonte única da tela e do servidor; a prévia
    `calcularItemPorM2` da tela ficou local (manual §47).

15. **Notificações** (migration V5): geração no servidor, uma linha por
    destinatário, visibilidade por perfil em `domain/notifications.ts`
    (admin, atendentes e designers nos eventos de pedido; cliente só
    os próprios — ver rodada fluxo/e-mail abaixo). `dedupe_key` único por usuário — polling/retry nunca
    duplica. Falha ao notificar **não** derruba a ação principal.
    Polling da tela (Passo 10, Rodada A): ~60s equipe / ~120s cliente
    com jitter ±20% (`apps/web/src/utils/sininho.ts`), pausa real com
    aba escondida (relógio cancelado, zero requisições, busca imediata
    ao voltar), poll sem retry da tela (`semRetry` no apiClient) com
    recuo dobrando até 8 min e respeito ao `Retry-After`. Aviso de
    atrasado nasce no Cron de 30 min (`gerarAtrasados` em
    notifications.service, chamado em index.ts), nunca no poll.
16. **Tema modular + responsividade**: aparência é JSON em configurações
    (`dto/config.dto.ts`, defaults na leitura, PUT parcial só admin) e a
    tela aplica CSS variables `--cg-*` (`utils/tema.ts`). Resumo do
    pedido escuro = fontes brancas + 1 destaque (2 cores). Layout sem
    rolagem horizontal de celular a TV (container até 1600px).
17. **Carrinho/pagamento/CEP**: cliente adiciona um item por vez e
    continua escolhendo sem perder o formulário. `pago_50` trava a 1ª
    entrada em 50% e zera a 2ª (`remainingCents` = restante p/ retirada
    ou antes da entrega); `pago`/parcela única trava 100% e zera a 2ª —
    regra em `packages/regras` (a prévia `montarEntradas` da tela
    difere no `amountDueCents` do manual — manual §47). CEP via
    `GET /api/cep/:cep` (ViaCEP no servidor, erros `CEP_*`), campos
    `cep/addressNumber/addressReference` no pedido (migration V6).
18. **Concorrência**: listagem sempre paginada (teto 100) e filtrada no
    SQL; resumo/clientes agregados no banco; nada de `listarTodos`.
    Rate limit em `middleware/rate-limit.ts` (login por IP+usuário —
    nunca só por IP, senão 100 pessoas da mesma rede se bloqueiam) +
    camada persistente do login (Passo 10, Rodada D, migration V16):
    só falhas contam por conta (usuário/e-mail no mesmo balde) e no
    teto agregado por IP, atraso progressivo após 5 falhas com teto
    de 5 min (`429 LOGIN_AGUARDE` + `Retry-After`), nunca bloqueio
    duro, sucesso limpa o contador sem gravar quando não há linha,
    expiração/limpeza no Cron e hash de senha versionado mantendo
    100 mil iterações (`domain/login-tentativas.ts`,
    `security/auth.ts`, manual §45).
    Retry no cliente só em GET; escrita nunca repete sozinha.
    `npm run test:carga` valida 10/20/50/100 usuários locais.

### 18B. Visitante só conclui logado

Boas-vindas + carrossel + catálogo
públicos (somente leitura, DTO público sem gabarito/campos internos,
rotas por método+caminho exato em `middleware/auth.ts`); carrinho do
visitante persiste no aparelho e é restaurado após login do cliente.
Criar pedido sem login = 401 sempre. Sino de notificações é SVG
branco no canto direito do topo. **Todo** pop-up/modal usa a classe
compartilhada `.cg-modal*` (largura/altura máximas em vw/dvh, rolagem
interna) — nunca `fixed inset-0` solto sem limite de altura.

### 19. Ver como cliente / imagem do aparelho / banner / hambúrguer

A prévia da adm nunca cria pedido nem toca o carrinho real (ações bloqueadas com
pop-up). Imagem de logo/banner do aparelho é comprimida no cliente e
gravada no R2 (binding `FILES`, chave `aparencia/<destino>/<versão>`)
com ponteiro em `settings`, teto de 180 KiB e validação por conteúdo
(Passo 10, Rodada C, manual §45; `domain/imagem-aparencia.ts`, códigos
`IMAGEM_*`); base64 antigo é reserva de leitura e migra na primeira
leitura/salvamento conferindo o objeto antes de remover o base64; sem
R2, imagem nova volta à reserva em base64 sem quebrar o Personalizar;
URL
externa continua válida. Tamanho do banner (`bannerAlturaPx` 0=auto ou
120–560, `bannerLarguraPercentual` 60–100) sempre com tetos relativos à
tela. Logo clicável volta ao início do perfil. Navegação é um único
conjunto de itens: hambúrguer <768px, linha visível ≥768px.

## Interface e vitrine

20. **Correções de teste real (manual §19)**: CEP com fallback BrasilAPI no
    servidor + ViaCEP direto no navegador e botão Buscar; itens gravados em
    lotes de 4 (limite de variáveis do D1); equipe tem página de início com
    catálogo/carrinho multi-itens; cards de produto compactos (total, 3x sem
    juros, unitário; detalhes ao clicar); prazo só em **dias úteis**;
    contratar arte esconde enviar arquivo p/ cliente (aprovação em 4 dias
    úteis, designer no WhatsApp em 1 dia útil); **valor manual** zera as duas
    entradas sem auto-completar; falta pagar = total − 1ª entrada, exibido
    como devido na 2ª entrada; comprovante Pix por WhatsApp/anexo; aviso
    "só imprime após mínimo de 50% pago"; botão Entrar na boas-vindas p/
    todos os perfis, sem duplicar no menu.

21. **Content-Type do frontend**: assets já foram servidos como
    `application/octet-stream` e o navegador baixava o site (manual §20).
    Passo 10, Rodada B (16/12/2026, só no dev): o `wrangler.toml` usa
    `run_worker_first = ["/api/*"]` (dev e produção; produção só entra
    no PUBLICAR) — a tela é servida como asset na borda, com
    `apps/web/public/_headers` (`nosniff` em tudo, cache imutável de
    1 ano só em `/assets/*` com hash, index revalidando com
    `max-age=0, must-revalidate`) e `/api/*` sempre no Worker (sem
    isso o fallback da SPA devolve `index.html` para a API). A
    correção por extensão em `http/static-assets.ts` continua como
    segunda camada (servidor local/testes). Não remova nenhuma das
    camadas; guarda em `__tests__/assets-borda-passo10.test.ts`.
    Depois de deploy, confira `curl -I` em `/`, num JS e num CSS
    (tipo certo, cache e `nosniff`) e rode a fumaça no dev.
22. **Vitrine da página inicial** (manual §22): configuração é JSON dentro
    da aparência (`Aparencia.vitrine`: `faixaAtiva/faixaMensagens`,
    `banners`, `secoes`, `categoriasRedondasAtiva/categorias`,
    `selosAtivos/selos`; defaults `VITRINE_PADRAO` + normalização
    defensiva em `utils/tema.ts`, tetos validados na borda — faixa 8,
    banners 6, seções 10, quantidade 1–60, selos 6 — sem tabela/migration
    nova). Só admin edita, em Personalizar (`components/EditorVitrine.tsx`),
    mexendo só no formulário local: grava no "Salvar personalização" e o
    "Ver como cliente" pré-visualiza sem salvar. Banners vazios ⇒ vale o
    banner principal legado; seções vazias ⇒ padrão "Nossos produtos" com
    todos. Categorias redondas são as categorias reais dos produtos
    (imagem URL ou aparelho via `vitrine-cat-<slug>`, banner via
    `vitrine-banner-<id>`; teto de 180 KiB, arquivo no R2 — regra 19) e
    tocar numa filtra o catálogo, igual ao dropdown/menu de categorias —
    não crie filtro paralelo. **Loop de rolagem não para ao tocar/arrastar**
    (vitrine, não carrossel); a única pausa é `prefers-reduced-motion`,
    que toda animação da vitrine (`rolagem/deslizar/pulso/zoom/brilho`)
    respeita. Vitrine não cria CTA novo: **um único botão de contato por
    tela**, sem exibir número (regra 9).

### Rodada fluxo/e-mail/perfil (não quebrar)

- **Fluxo do pedido e prazo após a arte**: dois fluxos oficiais em
  `packages/regras/src/status.ts` (sem/com criação de arte, com `arte_aprovada`);
  linha do tempo visual no registro/detalhe/orçamento. `dueDate` nasce
  `null` e exige **arte aprovada e pagamento confirmado** (layout anexado, quem/quando,
  dias úteis a partir da segunda confirmação, manual §23.3); antes disso DTO expõe `dueDate=null`,
  o estado indica o que falta (`aguardando_aprovacao_arte` se falta a arte) e nada fica "atrasado".
  Status inicial: valor manual zerado/parcial abaixo de 50% →
  `pagamento_pendente_aprovacao` (decisão da Suelen em 14/12/2026).
- **Notificações**: pedido novo de cliente → admin + atendentes e designers;
  mudança de status → equipe + cliente dono, sem autonotificar; clique
  abre o pedido (`orderId`/`link` no DTO).
- **E-mail verificado**: cadastro público exige e-mail único + código de
  6 dígitos (hash HMAC, 15 min, 5 tentativas, cooldown 60s); login por
  usuário ou e-mail; legado sem e-mail entra (grandfather V7). Só a administradora altera e-mail (decisão 15/12/2026), com código no
  e-mail novo e aviso ao antigo; adicionar o 1º e-mail uma vez com código
  continua valendo; admin criando perfil nasce
  verificado. Adaptador Brevo/Resend via `EMAIL_PROVIDER/EMAIL_FROM` +
  secret `EMAIL_API_KEY`; sem provedor, **não fingir envio**
  (`emailDeliveryConfigured:false`). Esqueci/alterar senha revoga sessões
  (`session_version`/JWT `sv` conferido no banco). Manual §21.
- **Meu perfil** para todos os perfis; **Clientes → pedidos → detalhe**
  para atendente/admin (`customerId`/`clientUserId` em `GET /api/orders`).
- **Rodapé completo** (`components/Rodape.tsx`) em todas as telas: colunas
  Institucional/Minha conta/Fale com a gente/Pagamento/Entrega, endereço/
  horário/texto de entrega editáveis na aparência (`rodapeEndereco`,
  `rodapeHorario`, `rodapeTextoEntrega`), botão verde de WhatsApp sem
  número como único CTA de contato por tela, links reais por perfil,
  políticas = termos existentes, balcões = pontos ativos (GET público só
  leitura). Não copiar dados de empresa de foto de referência.

## Perfis, pedidos e notificações

23. **Rodapé editável / perfil / pagamento confirmado** (manual §23,
    migration V9): rodapé é JSON na aparência (`Aparencia.rodape`,
    `domain/rodape.ts`, destinos de link fixos, legado sincronizado).
    Nascimento (18+ `MENOR_DE_IDADE`) e tipo de pessoa: definição
    única do usuário, depois `CAMPO_TRAVADO` (adm corrige no painel,
    com auditoria em `user_audit_log`). Estado civil saiu da coleta na
    Rodada 4 da Fase 1 (regra 46). Até 2 endereços
    (`user_addresses`, principal espelha `users.address`). Adicionar o 1º e-mail é uma única vez e com reverificação; alterar e-mail
    já cadastrado é só a adm, com código no novo e aviso ao antigo
    (`/auth/me/email-change` + `/confirm`, `pending_email`); sem
    provedor, `EMAIL_NAO_CONFIGURADO` sem consumir a troca nem fingir
    envio — adm confirma manualmente em Perfis. Código vale 30 min.
    Fluxo oficial tem **Pagamento confirmado** após Pago 50% e após
    Pago (`pagamento_confirmado`/`pagamento_confirmado_final`, mesmo
    rótulo); no carrinho/registro o fluxo começa do zero (nenhuma
    etapa marcada). **Prazo de produção só conta após arte aprovada E
    pagamento confirmado** (`estadoPrazo`, `payment_confirmed_at`);
    produção exige os dois; arte aprovada sozinha NÃO infere
    confirmação (legado carimbado na V9).
    Cliente não tem valor manual (só adm/atendente; servidor recusa
    com `VALOR_MANUAL_SOMENTE_EQUIPE`); pago 50%/pago iguais ao adm.

24. **Carrinho no topo (manual §23.7)**: valor exibido = soma do **total
    do pedido** em montagem em todos os perfis — mesma conta do
    formulário (`calcularTotaisCarrinho`/`totalEstimadoCarrinhoCents`
    em `apps/web/src/utils/carrinho.ts`), nunca soma de unitários.
    Clicar no carrinho (topo ou rodapé) abre o carrinho/pedido em
    montagem também p/ adm/atendente; visitante com itens vai ao login
    sem perder o carrinho, sem itens vai ao catálogo.

25. **Funcionários × clientes + designer gráfico** (manual §24, migration
    V10): funcionário = `admin`/`atendente`/`designer` (`ehFuncionario`/
    `grupoDoPerfil`/`rotuloPerfil` em `domain/permissions.ts`); cliente é
    quem compra. Designer tem **exatamente** as permissões do atendente
    (equipe em pedidos/arte/notificações, excluir só cancelado com
    permissão; e-mail só a adm altera) — nunca trate designer como
    cliente nem como admin. Painel Perfis lista Funcionários e Clientes
    em seções separadas; `GET /api/customers` exclui ficha ligada a
    conta de funcionário. `PerfilDto` expõe `grupo`/`rotuloPerfil`.

26. **Lista de pedidos — seleção em massa/ordenação** (manual §26):
    selecionar todos do status filtrado (página exibida) + individual,
    contador e limpar; exclusão em lote via `POST /api/orders/bulk-delete`
    (máx. 100 ids, lotes de 20 no D1) conferindo `podeExcluirPedido`
    pedido a pedido — sem permissão é pulado e contado no retorno
    (`excluidos`/`naoExcluidos`), nunca derruba os demais; equipe é
    notificada (`pedido_excluido`, sem link). Ordenação
    `?ordenar=data_desc|data_asc|nome_asc|nome_desc` no SQL com desempate
    por id. Cards compactos (1/2/3 colunas); caixinhas só p/ quem pode
    excluir algum pedido.

27. **Limpar carrinho / limpar notificações lidas** (manual §27): botão
    "Limpar carrinho" com confirmação no formulário (todos os perfis) e
    no catálogo do visitante zera itens, contador/total do topo e o
    carrinho guardado (`limparCarrinhoSalvo`), sem tocar pedidos
    registrados. Sininho: "Limpar lidas" + remover individual só de
    **já lida do próprio usuário** — regra no servidor
    (`DELETE /api/notifications/read`, `DELETE /api/notifications/:id`;
    não lida ⇒ `NOTIFICACAO_NAO_LIDA`, alheia ⇒ 404), não lidas e
    contador preservados.

28. **Seleção no carrinho / valor do pedido / R2 / canais de código**
    (manual §28): caixinhas nos itens do carrinho + "Remover
    selecionados" (`removerSelecionadosDoCarrinho` em
    `utils/carrinho.ts`), além de remover um a um e limpar tudo.
    Pedido com total **<= 0 não registra** em nenhum perfil: tela avisa
    e servidor devolve `PEDIDO_VALOR_INVALIDO` (422) em
    `OrdersService.criar`. R2 ativo em produção: bucket
    `cardgraf-arquivos` ligado como binding `FILES` — anexos salvam de
    verdade; sem binding, `ARMAZENAMENTO_INDISPONIVEL` sem quebrar o
    resto. Código de verificação/recuperação por **e-mail ou WhatsApp
    (WAHA)**: `canalCodigo` no cadastro/reenvio/esqueci,
    `GET /api/auth/canais-codigo` (só booleanos), adaptador em
    `services/whatsapp-codigo.service.ts` (`WAHA_BASE_URL`/`WAHA_SESSION`
    vars, `WAHA_API_KEY` segredo), mesmas regras do e-mail (30 min, 5
    tentativas, cooldown 60s, hash no banco); canal inativo nunca finge
    envio e a confirmação manual em Perfis é a reserva.

29. **Pontos de retirada só adm** (manual §29): criar/editar (nome,
    endereço, observações)/ativar/desativar/excluir ponto de retirada é
    só da administradora — servidor recusa os demais perfis com
    `SEM_PERMISSAO` (`exigirAdminPontos` em `config.service.ts`);
    cliente/atendente/designer apenas veem/selecionam os ativos, e
    visitante vê os ativos no rodapé. Edição inline em
    Personalizar → Pontos de retirada.
30. **Correções de perfil** (manual §30): `PATCH /api/users/:id` aceita
    `email: null` (conta antiga sem e-mail / adm removendo) e `address`
    legado; mensagem de `VALIDACAO` nomeia o campo inválido
    (`http/validate.ts`). Excluir usuário é exclusão segura no
    repositório: desvincula pedidos (`client_user_id`/`attendant_id`),
    ficha de cliente e LGPD (histórico preservado), apaga
    notificações/auditoria da conta/endereços — nunca apagar `users`
    direto (FK ⇒ `ERRO_INTERNO`). Nascimento é **obrigatório** no
    cadastro público (DTO + tela, 18+). Usuário de entrada novo **sem
    espaços** (`usernameSemEspacoSchema`); login e edição mantendo o
    usuário antigo com espaço continuam liberados (transição segura).

31. **Notificações externas ao cliente** (manual §31, migration V11):
    pedido registrado ⇒ e-mail Brevo com orçamento em PDF anexo +
    WhatsApp WAHA (PDF via `/api/sendFile`, reserva texto+link); cada
    mudança de status (atualizar/aprovar arte/contratar arte) ⇒ e-mail
    - WhatsApp com etapa atual, falta pagar e próximo passo. Fila
    `external_notifications` com `dedupe_key` único (anti-duplicação),
    retry com backoff processado oportunisticamente, teto de 290
    e-mails/dia (Brevo gratuito = 300 c/ códigos). Só o cliente do
    pedido recebe (conta: e-mail verificado + LGPD; sem conta:
    WhatsApp do pedido); equipe sem cópia. Interruptores
    `notificacoesEmailAtivas`/`notificacoesWhatsappAtivas` na aparência
    (Personalizar, padrão ligado). Canal inativo/sem destino/desligado
    = linha `nao_enviado` com motivo, nunca fingir envio; falha externa
    **nunca** derruba o pedido. PDF gerado no servidor em
    `domain/notificacoes-externas.ts` (sem biblioteca pesada); número
    da loja não aparece no corpo, só o link "Fale conosco".

32. **Cliente arquivado fora da seleção** (manual §32, migration V12):
    excluir conta carimba `customers.archived_at`; a ficha vira só
    histórico (aba Clientes mostra com selo `arquivado`, adm reativa
    via `POST /api/customers/:id/reativar`). A seleção de Registrar
    pedido usa `GET /api/customers?selecionavel=1` (servidor filtra
    arquivados); pedido com `customerId` arquivado ⇒
    `CLIENTE_ARQUIVADO`; auto-cadastro por nome+WhatsApp ignora
    arquivado. Cliente de balcão sem conta e sem carimbo continua
    selecionável normalmente.

## Operação, testes e arquitetura

33. **Regras de trabalho e ambiente dev** (`docs/REGRAS.md`, manual §34):
    custo zero e nenhuma dependência/serviço pago sem OK da Suelen;
    Personalizar sempre funcionando; no máximo 3 itens por rodada, só o
    pedido; repetir o entendimento antes de começar; usar `dev` como base de integração
    (branches autorizadas conforme regra de trabalho 5) e publicar só no ambiente dev (`cardgraf-sistema-dev`, D1
    `cardgraf-db-dev`, R2 `cardgraf-arquivos-dev`, segredo próprio, sem
    e-mail/WhatsApp e sem dados de clientes); produção (`main` /
    `cardgraf-sistema`) só quando a Suelen escrever `PUBLICAR`; nunca
    apagar banco/bucket/dados/segredos sem confirmação; nunca gravar
    senha/chave/backup no GitHub ou no chat; migration aplicada não se
    edita (criar a próxima no D1 e no Postgres); dinheiro em centavos no
    servidor; erro corrigido ganha teste; relatar testes reais e o que
    não foi testado.

34. **Testes de integração completos e fumaça do dev** (manual §39,
    `docs/TESTES.md`): as 84 rotas daquela etapa têm casos completos de integração
    (Hono real + SQLite real, sem mocks de repositório; Rodadas 1–3) e o
    guarda-chuva falha se existir rota sem teste. Esperado vem das
    regras, não do código: divergência é `it.fails` listado no
    `docs/TESTES.md` §8, nunca ajustar o teste para passar. Depois de
    publicar no dev, rodar `npm run test:fumaca` (só leitura, poucas
    requisições, sem dado nenhum, canais desligados conferidos e
    recusa explícita de rodar contra produção). Erros conhecidos
    nº 1–3 (LGPD corpo inválido, cliente com `canDelete` na edição e
    token antigo após rebaixar perfil) foram **corrigidos** na Rodada 1
    de correções (14/12/2026): perfil/`canDelete` são relidos do banco
    a cada requisição (`sessaoAtual` em `auth.service.ts` — nunca
    voltar a confiar no perfil gravado no token) e a edição de perfil
    força `canDelete` igual à criação. Erros conhecidos nº 4–6 (pedido
    só aceita o que existe) também foram **corrigidos** na Rodada 2 de
    correções (14/12/2026): produto inativo ⇒ 422 `PRODUTO_INATIVO` sem
    criar pedido; tamanho/cores/variação informados fora das opções
    cadastradas ⇒ 422 `OPCAO_PRODUTO_INVALIDA` no servidor, nunca fator
    1 silencioso; status personalizado inexistente no PATCH confere
    existência antes de gravar ⇒ 404 `STATUS_NAO_ENCONTRADO`, nunca 500. Erros conhecidos nº 7–9 (pedido fechado não reabre sozinho)
    foram **corrigidos** na Rodada 3 de correções (14/12/2026): editar
    entrega/retirada valida o estado final antes de gravar (retirada só
    com ponto existente/ativo ⇒ 422 `PONTO_RETIRADA_INVALIDO` sem
    alterar o pedido; entrega limpa ponto/nome); aprovar arte ou
    contratar criação de arte em pedido entregue/cancelado ⇒ 422
    `PEDIDO_ENCERRADO` (`pedidoEncerrado` em `packages/regras/src/status.ts`), sem
    voltar etapa, sem cobrar e sem notificar — nunca remover essa
    trava nem tratar entregue/cancelado como etapa reabrível por ação
    de arte. Erro conhecido nº 10 também foi **corrigido** na Rodada 4
    de correções (14/12/2026): valor manual zerado/parcial abaixo de
    50% nasce em `pagamento_pendente_aprovacao` no servidor
    (`statusInicialPedido`), com espelho na tela (`statusAoConcluir`) e
    notificação própria; manual ≥50% segue em verificação, arte
    contratada sempre em verificação, pago 50%/pago inalterados. Com
    isso, a lista de erros conhecidos do `docs/TESTES.md` §8 ficou
    zerada (itens 1–10 corrigidos).

35. **Status de produção × pagamento** (manual §41, migration V13, Passo 8
    Rodada 1): `productionStatus` e `paymentStatus` são eixos
    independentes (`STATUS_PRODUCAO`/`STATUS_PAGAMENTO`/`eixosDoPedido`
    em `packages/regras/src/status.ts`); a coluna antiga `status` é só projeção de
    compatibilidade e status personalizado é rótulo da produção. Editar
    um eixo nunca apaga o outro; PATCH aceita os dois eixos e o legado
    traduzido; linha do tempo de 9/12 etapas sai de `etapaFluxoEixos`.
    Conversão de pedidos antigos é determinística (`migrarStatusLegado`
    espelha o SQL da V13, tabela em `docs/REGRAS.md`). **Pagamentos**
    (manual §42, migration V14, Passo 8 Rodada 2): cada pagamento é uma
    linha em `payments` (pendente/confirmado/estornado, várias
    parcelas/formas); só confirmado conta como pago — pendente informado
    pelo cliente não abate, estorno sai da conta sem apagar histórico e
    `paymentStatus`/falta pagar/a receber/carimbos/prazo recalculam da
    soma confirmada (`resumirPagamentos`,
    `statusPagamentoPorConfirmado`, `sincronizarPagamentoDoPedido`).
    Cliente informa pendente; equipe registra confirmado e é quem
    confirma/estorna. Entradas legadas viraram pagamentos confirmados na
    V14, sem inventar onde era zerado. **Tela "Registrar pagamento"**
    (manual §43, Passo 8 Rodada 3): bloco Pagamentos no detalhe
    (`components/PagamentosPedido.tsx`) com resumo, formulário e
    histórico; equipe confirma/recusa/estorna com confirmação na tela
    (recusado = estornado nunca confirmado, histórico preservado e teto
    liberado); cliente só informa nos próprios pedidos, pendente, com
    aviso no sininho da equipe — nunca confirmar o próprio pagamento.

36. **Confiabilidade** (manual §44, migration V15, Passo 9): pedido +
    itens + pagamento inicial gravam num batch transacional só
    (`criarPedidoCompleto` — tudo junto ou nada; adaptadores locais
    SQLite/Postgres fazem BEGIN/COMMIT/ROLLBACK no `batch`). A tela
    gera `idempotencyKey` por tentativa de finalizar (reenvio com a
    mesma chave devolve o pedido já criado, sem duplicar
    pedido/pagamento/aviso; chave com escopo `u<id>:` de quem
    registrou e índice único parcial na V15; também aceita o
    cabeçalho `Idempotency-Key`). E-mail/WhatsApp externos rodam com
    `ctx.waitUntil` (sem contexto, inline como antes) e o Cron
    Trigger de 30 min (`[triggers]` no `wrangler.toml`, produção e
    dev) reenvia só pendentes da fila — aviso enviado nunca reenvia;
    no dev os canais seguem desligados. Datas/virada do dia/prazo em
    dias úteis seguem **America/Recife** e pulam feriado nacional
    (`packages/regras/src/datas.ts`, fonte única da tela e do servidor);
    Carnaval/Corpus Christi (ponto facultativo) e feriados
    municipais/estaduais aguardam confirmação da Suelen.

37. **Limites do plano gratuito** (manual §45, Passo 10): cota é da
    conta toda (produção + dev). Medido no dev em 15/12/2026: CPU do
    login p50 de 39,7 ms (teto gratuito: 10 ms/invocação — erro
    conhecido, PBKDF2 de 100 mil iterações — **Rodada D (16/12/2026,
    só no dev)**: hash versionado sem baixar o custo, só falhas por
    conta/IP com atraso progressivo e teto, contador persistente V16
    com expiração/limpeza no Cron, nunca bloqueio duro; a CPU por
    login segue a mesma); sininho a cada 30 s
    = 120 req/h por usuário e cada poll gerava avisos de atrasados
    (100 usuários/8 h ≈ 96 mil das 100 mil req/dia) — **corrigido na
    Rodada A (16/12/2026, só no dev)**: ~60 s equipe / ~120 s cliente
    com jitter, pausa real com aba escondida, poll sem retry e
    atrasados pelo Cron (regra 15); assets da tela **não** passam
    mais pelo Worker (**corrigido na Rodada B, 16/12/2026, só no
    dev**: `run_worker_first = ["/api/*"]` + `_headers` de cache,
    regra 21, Content-Type/cache conferidos no dev); imagens de
    aparência em base64 em `settings` (**corrigido na Rodada C,
    16/12/2026, só no dev**: arquivo no R2, ponteiro em `settings`,
    migração conferida das 4 imagens do dev e coleta de órfãs de
    vitrine ao salvar a aparência, com folga de 1 h e em uso nunca;
    produção migra sozinha após o PUBLICAR); D1/R2/Cron com folga
    grande. Logs
    (`observability`) ligados **só no dev** para medir, amostragem de
    100% — cota de ingestão de 0,5 GB/dia é da conta; reduzir/desligar
    depois de medir. As 4 propostas do manual §45 foram aplicadas uma
    por rodada com OK da Suelen (Rodadas A–D, só no dev); produção só
    no PUBLICAR, com backup e migrations V13–V16 listadas.

38. **Cadastro menor do cliente** (manual §46, 20/12/2026, só no dev):
    cadastro público com 5 campos (nome, e-mail, senha, WhatsApp
    **obrigatório** e nascimento 18+); usuário gerado no servidor da
    parte do e-mail antes do @ (`domain/usuario.ts`), com número se
    já existir, editável em Meu perfil sem espaços e sem repetir;
    endereço/CPF só no pedido/perfil; conta antiga com espaço entra e
    mantém o usuário ao salvar. Equipe/adm seguem com usuário
    escolhido pela dona.

39. **Regras puras com fonte única** (manual §47, Passo 12 Rodada 1,
    20/12/2026, só no dev): `packages/regras` (`@cardgraf/regras`,
    workspace sem dependência) guarda datas/dias úteis, pagamento/
    juros, pricing/m²/desconto e status/fluxo/prazo — tela e servidor
    importam da mesma fonte, sem espelho em `utils/format.ts` (que só
    re-exporta). Regra pura nova compartilhada nasce no pacote, não
    copiada nos dois lados. Ficaram na tela, aguardando decisão da
    dona por **não** serem idênticas ao servidor: `montarEntradas`
    (`amountDueCents` do manual parcial), `statusAoConcluir` (total
    zerado), `calcularItemPorM2` (medida zerada/decimal × milímetros)
    e `ehCartaoCredito` (só com acento) — não unificar sem OK dela,
    porque muda o número/texto da prévia. Docker/local precisam da
    pasta `packages/` (Dockerfiles já copiam).
40. **Pedidos divididos por assunto** (manual §48, Passo 12 Rodada 2,
    20/12/2026, só no dev): `orders.service.ts` é só a fachada
    `OrdersService` (mesma API pública); as operações moram em
    `pedidos-criar/status/arte/pagamento.service.ts` sobre a base
    compartilhada `pedidos-base.ts` (dependências, montar DTO,
    sincronização de pagamentos, trava de pedido encerrado). Regra nova
    de pedido nasce no arquivo do assunto, não na fachada.
41. **Formulário de pedido dividido por blocos** (manual §49, Passo 12
    Rodada 3, 20/12/2026, só no dev): `FormularioPedido.tsx` (834
    linhas) guarda estado, cálculo/prévia, CEP, validações e envio; a
    apresentação mora em `FormularioPedidoItens/Entrega/Arte/
    Pagamento.tsx` sobre `formulario-pedido-base.ts`, recebendo tudo
    por props, com JSX/textos/classes idênticos aos de antes. Bloco
    novo de tela do pedido nasce no arquivo do assunto, sem voltar a
    inchar o formulário; as 4 prévias divergentes do §47 seguem sem
    unificar até a dona decidir.
42. **App dividido por telas e casca** (manual §50, Passo 12 Rodada 4,
    20/12/2026, só no dev): `App.tsx` (567 linhas) guarda estado e
    navegação; a apresentação mora em `components/TopoApp.tsx` (415,
    topo/logo/busca/carrinho/sininho/hambúrguer/categorias/prévia),
    `components/TelasApp.tsx` (303, telas por perfil com o mesmo
    `React.lazy`), `components/ModaisApp.tsx` (70) e
    `components/CascaLogin.tsx` (55), sobre `components/app-base.ts`
    (21), recebendo tudo por props, com JSX/textos/classes idênticos.
    Tela/casca nova nasce no arquivo do assunto, sem voltar a inchar o
    `App.tsx`. Passo 12 fechado (manual §47–§50); as 4 prévias
    divergentes do §47 seguem sem unificar até a dona decidir.

## Fase 1 e experiência de compra

43. **Fase 1, Rodada 1 — contato e acesso básico** (manual §51,
    20/12/2026, só no dev): pedido sem WhatsApp/telefone válido
    (digitado, do perfil ou da ficha) é recusado no servidor com
    `CONTATO_PEDIDO_OBRIGATORIO`, sem gravar pedido nem ficha nova;
    editar não apaga/invalida o contato. DTO do pedido expõe
    `clientEmail` (conta do cliente, em lote sem N+1; null no balcão)
    e o detalhe da equipe tem links de WhatsApp/ligação/e-mail.
    Mostrar/ocultar senha (`components/CampoSenha.tsx`) no
    login/cadastro/redefinição e em Meu perfil — só no aparelho de
    quem digita.

44. **Fase 1, Rodada 2 — clientes duplicados** (manual §52,
    20/12/2026, só no dev): WhatsApp compara normalizado
    (`domain/duplicidade-cliente.ts`) e e-mail sem caixa; equipe
    cadastrando/editando ficha ou lançando pedido com WhatsApp de
    outra ficha ativa recebe `CLIENTE_DUPLICADO` (409) com
    `detalhes.clienteExistente` e a tela oferece usar o cadastro
    existente; mesma pessoa (nome+WhatsApp) reaproveita a ficha;
    nunca mesclar automaticamente. Cadastro público com WhatsApp
    compartilhado não bloqueia (decisão da dona) — sem índice único
    de WhatsApp na ficha; e-mail único continua na conta (V7) e
    duplicidade no painel da adm devolve a referência
    (`EMAIL_JA_CADASTRADO` com detalhes, público sem detalhes).

45. **Fase 1, Rodada 3 — produto indisponível** (manual §53,
    21/12/2026, só no dev): listagem de produtos traz ativos e
    inativos (`listarTodos`); DTO público expõe só `active`, sem
    gabarito/internos. Inativo aparece marcado **Indisponível**
    (vitrine/carrossel/destaques/dropdown/catálogo/editor da
    vitrine), preço apagado e sem botão/fluxo de compra
    (`produtoDisponivel`/`SeloIndisponivel`). Item já no carrinho
    fica visível, fora de subtotal/desconto/prazo/total
    (`calcularTotaisCarrinho` ignora `active=false`) e bloqueia a
    finalização até remover; seletor do pedido desabilita o
    indisponível. Adm vê todos e desativa/reativa em Produtos;
    servidor mantém `PRODUTO_INATIVO` sem gravar nada e pedido
    antigo é preservado (edição de pedido não troca itens).

46. **Fase 1, Rodada 4 — favicon CG e cadastro limpo** (manual §54,
    21/12/2026, só no dev): aba/atalho usam o símbolo simplificado
    **CG** aprovado (`apps/web/public/favicon.svg` + PNG
    16/32/180/192/512 + `site.webmanifest`, tema `#111111`, cache de
    1 dia sem `immutable`); logo completa continua no site/orçamento.
    Cadastro público segue com 5 campos. Estado civil não é mais
    coletado nem exibido (Meu perfil/Clientes/Perfis e DTOs sem
    `maritalStatus`); envio antigo é aceito e ignorado, sem gravar
    valor novo nem apagar coluna/histórico — sem migration. Ficha
    nova nasce sem estado civil e não copia o antigo do perfil.

47. **Fase 1, Rodada 5 — arte por produto editável** (manual §55,
    21/12/2026, só no dev, migration V17): `products.art_fee_cents`
    padrão 4000 (existente/novo em R$ 40,00, 0 = grátis), editável só
    pela administradora no painel Produtos/Tabela (um por um) e no
    cadastro/edição; negativo recusado nomeando o campo. Cobrança uma
    vez por linha/item do carrinho (`somarArteItensCentavos`):
    quantidade não multiplica, mesmo produto em duas linhas cobra
    duas vezes, indisponível fora. Retrato em
    `order_items.art_fee_cents`, total em `orders.art_fee_cents`;
    enviar arte = 0; grátis = 0 com fluxo de verificação; contratar
    depois usa valores atuais, não duplica nem grátis já contratada
    (distingue por `artOption`) e não marca pago. Orçamento/detalhe/
    e-mail/PDF com arte por item + total; antigo sem retrato mantém o
    total. `VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS` é só o padrão.

48. **Fase 1, Rodada 6 — restaurar padrão do Personalizar** (manual §56,
    21/12/2026, só no dev): confirmação modal listando todo o visual;
    servidor guarda cópia em `settings`
    (`aparencia_copia_restauracao`, sem migration/exposição) da tela
    inclusive não salva + retrato dos registros de imagem, aplica o
    padrão completo preservando interruptores de avisos/pontos e
    oferece desfazer exato (status/restaurar/desfazer só adm:
    `GET/POST /api/appearance/restore-backup`,
    `POST /api/appearance/restore-default`; sem cópia =
    `APARENCIA_SEM_COPIA_RESTAURACAO`). Nova restauração substitui a
    cópia, desfazer limpa; faxina/troca/remoção não apaga imagem da
    cópia e cópia ilegível para a faxina. Rodapé restaura só na prévia
    com confirmação e desfazer local. São **76 rotas** no inventário.

49. **Fase 1, Rodada 7 — responsáveis por etapa** (manual §57,
    21/12/2026, só no dev, migration V18): etapas internas
    atendimento/verificação, arte, produção, entrega e pagamento
    paralelo, sem mudar status do cliente/preço/pagamento/prazo/arte.
    `order_stage_assignments` guarda histórico com retratos de
    nome/papel e uma vigente por pedido/etapa (índice único parcial);
    trocar/remover encerra a anterior sem apagar. Só equipe
    (admin/atendente/designer) vê/altera (`GET/PUT
    /api/orders/:id/stage-assignments[/:stage]`); DTO do cliente e
    mensagens externas nunca levam responsáveis/histórico. Equipe
    lançando nasce responsável por atendimento+pagamento no batch
    atômico; cliente lançando nasce sem; V18 migra `attendant_id`
    válido só p/ essas duas (cancelado só histórico). “Meus pedidos”
    = etapa atual minha ou pagamento pendente meu, sem duplicar;
    “Sem responsável” = etapa atual/pagamento pendente sem válido;
    filtros no SQL. Falta não trava status; sininho
    `responsavel_etapa` só p/ a nova pessoa, sem autonotificar nem
    e-mail/WhatsApp novo. Excluído/rebaixado = `isValid=false`
    precisando trocar, nome preservado. São **78 rotas**.

50. **Fase 1, Rodada 8A — faixas de preço e área mínima** (manual §58,
    22/12/2026, só no dev, migration V19): decisões 1A/2A/3A/4A/5A/9A.
    Faixa é percentual (0–90%, centésimos em
    `discount_percent_x100`) sobre unitário/peça já com
    tamanho/cores/variação ou área cobrada+m²+recorte; só adm edita por
    produto/variação, ativa/vigência America/Recife/simulação, variação
    vigente substitui produto e sem faixa nada muda. Quantidade soma
    linhas mesmo produto+variação+configuração; arte por linha;
    indisponível fora. Item com faixa >0 sai do desconto geral salvo
    `global_discount_with_price_tiers`; sem faixa mantém
    100/300/500/1.000=5/7/10/15%. Área/largura/altura mínimas são
    cobrança mínima por peça sem recusar medida; recorte sobre área
    cobrada; área exata e prévia m² igual ao servidor. Visitante vê só
    vigentes; adm vê todas. Retrato em `order_items` e separação
    `tier/global_discount_cents`; antigo preservado. Nunca falar em
    quantidade mínima. São **78 rotas** (sem rota nova). A 8B
    (decisões 6A/7A/8A) é a regra 51; a decisão 10 (cartão) segue
    pendente.

51. **Fase 1, Rodada 8B — acabamentos configuráveis** (manual §59,
    22/12/2026, publicada só no dev, migration V20): decisões
    6A/7A/8A — estrutura vazia sem seed, preços só do painel da
    administradora (nenhum grátis inventado; zero só explícito, no
    cadastro ou no vínculo) e prazo pelo maior adicional. Área
    Acabamentos só adm em Produtos/Tabela (servidor confere): cadastro
    reutilizável nome/descrição/foto R2 (sem expor `photoKey`)/ativo/
    ordem, cobrança `linha|unidade|m2|pedido` (m² sobre a área
    cobrada exata), preço obrigatório, prazo adicional e quantidade
    própria opcional min/max/padrão; excluir = desativar. Vínculo
    produto/variação (`finishes` no produto substitui a lista) com
    `priceOverrideCents` opcional, obrigatório, seleção
    única/múltipla+grupo, ativo/ordem; variação substitui produto,
    produto sem vínculo (tag) não oferece nada e inativo só a adm vê.
    Visitante vê preços públicos no catálogo; equipe/cliente escolhem
    no carrinho; escolha desativada visível fora do total bloqueia até
    remover/trocar; recorte junto na base, sem converter. Cálculo
    base/faixa → acabamentos fora da faixa e do desconto geral →
    arte; `pedido` repetido cobra maior preço uma vez (`chargedOnce`
    só nela); prazo item = base + maior adicional. Retrato
    `order_item_finishes` + `finishesTotalCents` item/pedido em
    orçamento/WhatsApp/PDF/e-mail; antigo preservado. V20 D1/Postgres
    sem seed; 6 rotas novas de `finishes` (só a foto é pública), são
    **84 rotas**. 28 testes novos (16 unitários + 12 integração;
    suíte de 511 total/176 integração, publicada só no dev em
    22/12/2026 com fumaça verde). Decisão 10 (cartão) pendente;
    produção só com `PUBLICAR`.

52. **Simplificação da compra** (manual §60, 22/12/2026, branch dev):
    cadastro agrupado por características (m² sem tamanhos/cores na
    tela), configurador do produto em botões com total sempre visível
    e escolhas guardadas junto do carrinho salvo (`config` em
    `utils/carrinho.ts`, validadas contra o produto ao restaurar) e
    carrinho do cliente sem seleção em massa (equipe mantém). Não
    mudar cálculo de preço nesta rodada: combinação × adicional segue
    pendente da dona; 50%/100% não foram removidos.

53. **Sessão expirada / Sair no celular** (manual §61, 22/12/2026,
    branch dev): 401 `NAO_AUTENTICADO` com token guardado limpa a
    sessão uma vez no `apiClient` e o App vai ao login — nunca voltar
    a empilhar toast de erro repetido (dedupe + teto de 3 em
    `utils/sessao-expirada.ts`) nem esconder o Sair no menu mobile:
    painel fixo **medido** contra a viewport (`utils/menu-mobile.ts`,
    começa abaixo do topo real e cabe inteiro na tela), só os itens
    rolam (`.cg-nav-itens`) e o Sair é o rodapé fora da rolagem —
    sticky no fim da lista já falhou no aparelho (reteste 22/12/2026
    21:11) porque o painel passava do fim da viewport; teste de menu
    precisa medir geometria, não procurar palavra no CSS.

## Fases 2 e 3

54. **Fase 2, 4.3+4.5+4.6 — status do cliente, abandonados e
    recuperação** (manual §62, 25/12/2026, só no dev, migration V21):
    cliente vê Recebido/Arte/Produção/Pronto/Entregue com subtexto e
    pagamento separado pelas somas reais (`statusCliente` em
    `packages/regras/src/status.ts`); cancelado fora da timeline,
    atrasado é aviso e personalizado/interno nunca vaza p/ cliente,
    orçamento, PDF, e-mail ou WhatsApp; filtro `clientStatus` no SQL
    e equipe detalhada intacta. Abandonado = etapa inicial
    (orçamento/verificação/arte), sem sinal ≥50% confirmado, sem
    pendente em conferência e ciclo (criação/recuperação) >5 dias
    corridos; aba própria com contador fora da lista principal,
    Cron carimba uma vez + sininho `pedido_abandonado` com dedupe,
    só adm recupera (quem/quando, relógio reinicia) e cliente vê o
    pedido normal. Recuperação após 1 dia, 1 mensagem/ciclo, 1 canal
    (WhatsApp se WAHA do sistema ativo, senão Brevo), seg–sáb 8h–18h
    Recife, só conta LGPD (e-mail verificado p/ e-mail) e só pedido
    criado depois do marco de estreia gravado em
    `settings.recuperacao_pedidos_v1` (chave própria: restaurar visual
    não apaga; religar reinicia o marco); texto editável no
    Personalizar com `{nome}`/`{codigo}`/`{valor}`/`{link}`,
    interruptor geral, opt-out registrado por pedido/ficha/conta e
    revalidação completa antes do envio (fora do horário adia; sinal/
    cancelado/pendente/opt-out/canal registram `nao_enviado` sem
    fingir). Contexto ficha/conta monta em consultas em lote sem JOIN
    (coluna `id` repetida já deslocou valores no adaptador local).
    São **88 rotas**; 19 testes novos (13 unitários + 6 integração).
    Produção só com `PUBLICAR`.

55. **Fase 3, Rodada 3A — permissões por perfil personalizado**
    (manual §63, 25/12/2026, só no dev, migration V22): tipo-base
    (`users.role`) continua sendo a trava estrutural — cliente só nos
    próprios pedidos e perfil personalizado nunca vira equipe — e os
    perfis de acesso editáveis ficam por cima, só para a equipe.
    Seed exato do comportamento anterior (administradora 40,
    atendente/designer as mesmas 20, cliente 0); `canDelete` antigo
    vira exceção individual de excluir cancelado. Catálogo único em
    `packages/regras/src/permissoes.ts`; tela importa o mesmo catálogo
    e só esconde — servidor confere rota por rota e campo a campo
    (produto geral × preços × acabamentos; pedido geral × status ×
    pagamentos, incluindo efeitos de confirmar pendente em aprovar
    arte/PATCH). Permissão relida do banco a cada requisição: tirar
    vale com token antigo. Sensíveis (gerenciar permissões, redefinir
    senha, alterar e-mail) só funcionam com `role='admin'`, mesmo
    gravadas em perfil de atendente/designer. Administradora
    principal protegida contra exclusão/rebaixamento/perda de
    controle e sempre resta administradora capaz; perfil
    inválido/inativo nega. Auditoria antes/depois sem senha/segredo.
    Matriz das **92 rotas** em
    `integracao/permissoes-rotas.ts`: rota nova sem permissão/regra
    fixa nomeada faz teste falhar. Produção só com `PUBLICAR`.
56. **Fase 3, Rodada 3B — senha temporária e recibo assinado**
    (manual §64, 25/12/2026, publicada só no dev em 27/12/2026,
    migration V23 só no D1 dev): recuperação
    por e-mail verificado com canal escolhido estrito (WhatsApp sem
    número/inativo nunca cai p/ e-mail e vice-versa), canal inativo
    honesto e ativo genérico sem revelar conta/promete entrega.
    Redefinição administrativa é rota própria sensível só da
    administradora, com identidade+motivo, temporária definida por
    ela, sessões revogadas, aviso sem senha, auditoria visível sem
    senha e troca obrigatória antes de usar o sistema (middleware
    libera só `GET /api/me` + `POST /api/auth/change-password`, 403
    `SENHA_TEMPORARIA_TROCA_OBRIGATORIA`); conta criada pela adm
    nasce temporária, PATCH geral recusa `password` e a principal
    não é redefinida por outra pessoa. Entregue só pelo fluxo de
    entrega com recebedor+assinatura em traços vetoriais validados;
    documento só mascarado; snapshot congelado + PDF determinístico
    com assinatura e código de conferência, R2 endereçado por
    conteúdo, hash conferido antes de baixar/anexar, um vigente por
    pedido com idempotência/unicidade (clique duplo/concorrência não
    duplicam), correção = nova versão sem sobrescrever assinado,
    pedido com recibo não exclui. E-mail do recibo pela fila com
    dedupe pedido+versão+canal e payload pinado em
    receiptId/versão/hash; sem e-mail verificado/LGPD/canal =
    `nao_enviado` com motivo; reenvio manual é nova tentativa.
    Pedido antigo entregue gera retroativo sem inventar
    data/recebedor. São **98 rotas**; produção só com `PUBLICAR`.
57. **Correção 27/12/2026 — e-mail do cliente cadastrado no
    pedido/recibo** (manual §65, publicada só no dev em
    27/12/2026, migration V24 só no D1 dev): pedido lançado pela equipe para ficha vinculada a
    conta de cliente grava `client_user_id` e o retrato
    `orders.client_email` (e-mail explicitamente informado vence;
    selecionar cadastrado na tela preenche sem sobrescrever o que
    a equipe digitou). Pedido antigo sem retrato/vínculo resolve o
    e-mail pela ficha (`customer_id -> customers.user_id`) no
    detalhe, no recibo e no reenvio, em lote sem N+1
    (`emailsDosClientes`/`contaClienteDoPedido` em
    `pedidos-base.ts`). Destino do e-mail do recibo continua
    exigindo conta com e-mail verificado + LGPD + canal ativo;
    retrato digitado sozinho não vira destino e balcão sem conta
    fica sem destino, sem inventar. Tela nunca mostra código
    técnico da fila nem objeto cru: motivo traduzido por
    `motivoAmigavelEmailRecibo`/`textoResultadoReenvioRecibo`
    (`packages/regras/src/recibo.ts`) e botão de reenviar
    desabilitado com o motivo quando não há destino. Produção só
    com `PUBLICAR`.
## Fase 4

58. **Editor visual do Personalizar (Fase 4, Rodada 4A, manual
    §66, só no dev, migration V25 só no D1 dev)**: publicado continua
    em `settings.aparencia_fase2`; rascunho único e últimas 20
    versões publicadas moram em `appearance_versions` com retrato,
    registros de imagem, autor, origem e datas. Rascunho nunca vaza
    para visitante/cliente; imagem do rascunho só sai com token de
    prévia (`GET /api/appearance/draft/images/:destino?preview=`) e
    só vira URL pública ao publicar; faxina protege imagens de
    rascunho/versões/cópia de restauração. Publicar confirma as
    áreas alteradas (`alteracoesPorAreaAparencia` compartilhado
    tela×servidor); avisos/pontos/recuperação são operação fora do
    rascunho; restaurar/desfazer operam o publicado, registram
    versão e descartam o rascunho. `site.personalizar` edita e
    publica; voltar versão exige `site.restaurar_padrao`, conferido
    no servidor. São **111 rotas**; produção só com `PUBLICAR`.

59. **Dados: exportar/importar com permissão e prévia (Fase 4, Rodada
    4B; manual §67).** `dados.exportar`/`dados.importar` nascem só da
    administradora e o servidor confere em cada rota (perfil
    personalizado sem elas = 403). Download só logado, sem link
    público, com aviso LGPD e registro de quem/quando/filtros/
    contagens sem guardar o conteúdo (`data_transfer_log`, V26).
    CSV com BOM + ponto e vírgula (Excel BR), centavos e célula de
    fórmula neutralizada. Importar só produtos, sempre com prévia
    que não grava; confirmação exige o mesmo arquivo (hash), com
    recusa não grava nada, produto novo nasce inativo, duplicidade
    recusa sem mesclar e sobrescrever preço exige confirmação
    explícita separada. Limites de tamanho/linhas/colunas/célula
    nomeando o problema.

60. **Integrações: webhooks assinados e chaves somente leitura (Fase
    4, Rodada 4C; manual §68, só no dev, migration V27 só no D1 dev).**
    `integracoes.gerenciar` é sensível: nasce só da administradora e
    só funciona para `role=admin`, mesmo gravada em perfil
    personalizado; servidor confere antes de validar o corpo.
    Webhook só para HTTPS público (sem rede interna/localhost/
    metadata, sem redirect, timeout/resposta limitados), segredo
    exibido uma vez e guardado cifrado, payload mínimo sem documento/
    endereço/contato/assinatura/senha/segredo, HMAC `t=...,v1=...`
    sobre `timestamp.corpo`, fila com dedupe, até 5 tentativas com
    espera, Cron e reenvio manual sem travar o pedido. Chave de API
    só lê por escopo, aparece uma vez, prefixo+hash no banco,
    60/min por chave, último uso e revogação imediata; nenhuma
    escrita com chave. São **121 rotas**; produção só com `PUBLICAR`.

61. **Feed OLX é arquivo conferido, não integração (Fase 4, Rodada
    4D; manual §69).** Preço do feed é o mesmo “a partir de” do
    catálogo pela conta compartilhada `menorPrecoProdutoCentavos`
    (unidade/m², só faixa vigente), com ajuste percentual opcional da
    dona; taxa de plataforma não se inventa e quantidade mínima não
    se menciona. Seleção/ajuste ficam em `settings`, sem migration.
    Download CSV/JSON só com `dados.exportar`, depois da conferência
    entra/fora com motivo e amarrado ao hash dela (mudou catálogo ou
    regra = 409, conferir de novo); registro no histórico da 4B sem
    conteúdo. Disponibilidade é produto ativo + prazo, sem estoque
    inventado; descrição só com fatos do cadastro (tag sem vínculo
    não anuncia acabamento). Não prometer API/publicação automática
    na OLX. São **124 rotas**; só no dev, produção só com `PUBLICAR`.

## Fase 5

62. **Identidade da instalação e nascimento neutro (Fase 5, Rodada
    5A; manual §70).** Nome/contatos/cidade/fuso/prefixo/dados legais
    moram em `installation_identity` (V28 aditiva, D1 + Postgres, só
    no D1 dev); nenhum fluxo (e-mail, WhatsApp, orçamento, recibo,
    rodapé, login, termos, favicon/manifest, erro) carrega marca ou
    contato fixo de outra gráfica — contato vazio é omitido.
    Instalação existente migra com o retrato dela e setup concluído;
    banco novo nasce neutro. Setup exige token temporário (hash +
    expiração, uso único, reivindicação atômica; expirado/repetido
    recusado) e a administradora é criada pela gráfica, escolhendo
    catálogo vazio, exemplo **inativo/marcado** (preço de exemplo
    nunca ativo) ou importar depois pela tela Dados. Configurar
    exige `site.identidade` (sensível, só administradora, servidor
    confere); prefixo/fuso novos só valem para o futuro. São **129
    rotas**; só no dev, produção só com `PUBLICAR`. Piloto real é a
    Rodada 5B, não esta.

63. **Piloto isolado repetível, manual primeiro (Fase 5, Rodada 5B;
    manual §71, `docs/PILOTOS.md`).** Script de piloto só simula e faz
    pré-voo: não cria Worker/D1/R2, não chama a Cloudflare, recusa
    segredo na entrada, slug de produção/dev/CardGraf e recurso de
    outro dono; repetir não duplica etapa. Piloto real é manual
    assistido, etapa por etapa com confirmação, recursos próprios,
    canais nascendo desligados e aceite com backup/exportação
    testados. Atualização: health com versão/schema, backup D1+R2
    antes de migration, piloto primeiro, aditiva preferida,
    conferência e registro só de metadados; rollback aditivo volta só
    o Worker. **129 rotas**; só no dev, produção só com `PUBLICAR`.

64. **Planos e licença local sem trancar (Fase 5, Rodada 5C; manual
    §72).** Token Ed25519 conferido localmente com
    `LICENSE_PUBLIC_KEY`; privada nunca na instalação/repo/chat,
    nenhuma chave real gerada nesta rodada e nenhuma consulta
    central no login/pedido. Atual sem licença = legado sem trava;
    nova sem licença = gratuito. Carência de 30 dias; depois só
    recurso novo pago pausa (nova integração/chave, equipe acima do
    gratuito). Login, leitura, pedidos, cliente novo e exportação
    sempre; volume/armazenamento só avisam e nada é apagado.
    `site.licenca` sensível só da administradora, V29 aditiva,
    **131 rotas**; só no dev, sem piloto/cobrança, produção só com
    `PUBLICAR`.

65. **Painel central só de metadados (Fase 5, Rodada 5D; manual §73,
    `docs/CENTRAL.md`).** `apps/central` separado, D1 próprio em
    código/migration, único binding `CENTRAL_DB`; nunca adicionar
    binding/credencial/login para D1/R2 de instalação nem campo
    comercial ao heartbeat (lista fechada em
    `packages/regras/src/heartbeat.ts`, assinada, nonce anti-replay,
    desligado por padrão). Licença no central é preparar/registrar
    sem privada; pagamento manual, suporte anotado, encerrar e
    auditoria. Auth da dona sem credencial real (PBKDF2/sessão/TOTP).
    Central **não publicado**, nenhum recurso/piloto real; cliente
    heartbeat desligado só no dev; **131 rotas**; produção só com
    `PUBLICAR`.

66. **Operação comercial/LGPD/suporte/saída (Fase 5, Rodada 5E;
    manual §74, `docs/COMERCIAL.md`).** Termos são minuta, não parecer
    jurídico; venda real exige revisão profissional e aceite. Gráfica
    controladora, fornecedora operadora; subprocessadores
    Cloudflare/Brevo/WAHA só quando ativados. Suporte sem conta
    permanente: administradora autoriza escopo/motivo/1–72 h, código
    uma vez com hash no banco, revogação imediata e expirado não
    entra. Cobrança fora do sistema, central só metadados. Saída com
    exportação completa, prazo de download, checklist e recusa de
    apagamento antes do prazo/sem checklist; instalação/central só
    contagens/hash, nunca conteúdo. V30 aditiva, `site.operacao`
    sensível, **138 rotas**; sem piloto/cobrança/central real,
    produção só com `PUBLICAR`.
