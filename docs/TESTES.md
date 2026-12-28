# Testes de integração da API — Sistema de Pedidos CardGraf SG

Documento de planejamento e controle dos testes de integração de **todas**
as rotas `/api`, criado na Rodada 1 junto com a base de integração e os
casos de conta/acesso; a Rodada 2 cobriu catálogo/produtos, status,
pedidos/pagamento/arte/anexos/exclusão e os fluxos completos; a Rodada 3
fechou personalização/pontos/clientes, notificações e CEP, criou o
teste de fumaça do ambiente dev e registrou a decisão da dona sobre o
status inicial do valor manual (seção 8, item 10). O Passo 8 separou
produção/pagamento (Rodada 1), criou a tabela de pagamentos com 4 rotas
novas (Rodada 2) e a tela "Registrar pagamento" sobre essa API
(Rodada 3, com recusa do informado). **Todas as 138 rotas têm casos completos.** Serve para ninguém esquecer uma rota e para o
resultado esperado de cada teste vir da **regra combinada**, não do
comportamento atual do código.

> **Contagem conferida no código em 27/12/2026:** são **138 rotas** `/api`.
> Eram 69 até o Passo 8, Rodada 2, que acrescentou as 4 rotas de
> pagamentos do pedido; a Fase 1, Rodada 6 acrescentou as 3 rotas de
> restaurar padrão/cópia/desfazer do Personalizar, a Rodada 7 as 2 de
> responsáveis por etapa, a Rodada 8B as 6 de acabamentos
> (`finishes`), a Fase 2 (4.3+4.5+4.6) as 4 de
> abandonados/recuperação, a Fase 3 Rodada 3A as 4 de perfis de acesso
> e a Rodada 3B as 6 de senha/recibo e a Fase 4 Rodada 4A as 7 do editor visual do Personalizar e a Rodada 4B as 6 de exportação/importação de dados e a Rodada 4C as 10 de integrações (webhooks/chaves) e a Rodada 4D as 3 do feed OLX e a Fase 5 Rodada 5A as 5 de identidade da instalação; a Rodada 5B não acrescenta rota (piloto em simulação, health com versão/schema, `integracao/fase5-rodada5b.test.ts`). `orders.routes.ts` tem **27**
> rotas (inclui `GET /api/storage/status`, `GET /api/clients`,
> `GET /api/summary`, as 4 de `payments`, as 2 de `stage-assignments`
> e as 5 de entrega/recibo). Este documento lista as 138.
>
> **Fase 1, Rodada 1 (20/12/2026):** contato obrigatório no pedido,
> e-mail do cliente no DTO e mostrar/ocultar senha (manual §51), sem
> rota nova. Novos casos em `integracao/fase1-rodada1.test.ts` (3):
> sem contato = 422 `CONTATO_PEDIDO_OBRIGATORIO` sem gravar nada,
> inválido = `VALIDACAO` nomeando o campo, perfil completa o contato
> e `clientEmail` sai no DTO/lista. `npm run check` verde com
> **433 testes**; integração com **133 testes** em 12 arquivos.
>
> **Fase 1, Rodada 2 (20/12/2026):** impedir clientes duplicados
> (manual §52), sem rota nova. Novos casos em
> `integracao/fase1-rodada2.test.ts` (5): mesmo WhatsApp em formatos
> diferentes não cria segunda ficha (409 `CLIENTE_DUPLICADO` com
> referência), pedido da equipe recusado sem gravar nada e concluído
> usando o cadastro existente, edição mantendo o próprio número livre
> e p/ o de outra recusada, e-mail com caixa diferente recusado
> (adm com detalhes, público sem) e conta pública com WhatsApp
> compartilhado liberada. `npm run check` verde com **438 testes**;
> integração com **138 testes** em 13 arquivos.
>
> **Fase 1, Rodada 3 (21/12/2026):** produto indisponível (manual
> §53), sem rota nova. Novos casos em
> `integracao/fase1-rodada3.test.ts` (3): pedido novo com inativo
> recusado p/ cliente e equipe sem gravar pedido/ficha/pagamento,
> reativar volta a comprar e não-adm não gerencia, desativar depois
> preserva pedido antigo e edição legítima. Catálogo atualizado:
> público/logado inclui inativo com `active=false` e sem internos.
> Total do carrinho sem indisponível em `carrinho-total.test.ts`.
> `npm run check` verde com **442 testes**; integração com **141
> testes** em 14 arquivos.
>
> **Fase 1, Rodada 4 (21/12/2026):** favicon CG/manifest e cadastro
> sem estado civil (manual §54), sem rota nova. Novos casos em
> `integracao/fase1-rodada4.test.ts` (2): cadastro público, Meu
> perfil, painel da adm e ficha da equipe ignoram `maritalStatus`
> enviado, respostas não expõem o campo, histórico antigo é
> preservado e conta antiga continua entrando. Favicon/manifest/
> tamanhos/cache em `assets-borda-passo10.test.ts` e na fumaça
> (24 conferências no dev). `npm run check` verde com **449 testes**;
> integração com **143 testes** em 15 arquivos.
>
> **Fase 1, Rodada 5 (21/12/2026):** arte por produto editável
> (manual §55), sem rota nova. Novos casos em
> `integracao/fase1-rodada5.test.ts` (5): padrão R$ 40 e catálogo
> público sem internos, adm edita/grátis e não-adm/negativo recusados
> nomeando o campo, soma por linha (vários itens, mesmo produto 2x,
> grátis, quantidade alta, enviar = 0), contratar depois com valores
> atuais sem duplicar nem marcar pago, grátis contratada não cobra
> depois, painel não altera pedido antigo e breakdown em
> orçamento/e-mail/PDF (antigo sem retrato mantém o total). Carrinho em
> `carrinho-total.test.ts`. `npm run check` verde com **455 testes**;
> integração com **148 testes** em 16 arquivos.
>
> **Fase 1, Rodada 6 (21/12/2026):** restaurar tudo do visual do
> Personalizar com confirmação e desfazer (manual §56), com 3 rotas
> novas. Novos casos em `integracao/fase1-rodada6.test.ts` (5):
> restauração completa a partir da tela (inclusive não salvo),
> interruptores de avisos/pontos preservados, desfazer exato e sem
> cópia = 409 `APARENCIA_SEM_COPIA_RESTAURACAO`; só adm
> consulta/restaura/desfaz e inválido não muda nada; nova restauração
> substitui a cópia; imagens da cópia sobrevivem à faxina de órfãs,
> troca e remoção até o desfazer; cópia ilegível não é exposta e para
> a faxina. Cancelar/Escape/clique fora, interruptor não salvo e
> desfazer local do rodapé em `restauracao-personalizar.test.ts` (4).
> `npm run check` verde com **464 testes**; integração com **153
> testes** em 17 arquivos. Publicado só no dev; `npm run test:fumaca`
> verde com **24 conferências** e as 3 rotas novas respondendo 401 sem
> login no ar, sem restaurar a personalização real do dev.
>
> **Fase 1, Rodada 7 (21/12/2026):** responsáveis por etapa
> (manual §57), com 2 rotas novas. Novos casos em
> `integracao/fase1-rodada7.test.ts` (5): criação por equipe/cliente e
> DTO do cliente sem internos, seletor só de funcionários e
> cliente/visitante barrados, atribuir/trocar/assumir/remover em cada
> etapa com histórico e sininho sem autonotificar, status acompanhando
> a etapa com falta sem travar e cancelado sem novo responsável,
> filtros “Meus pedidos”/“Sem responsável” combináveis sem duplicar e
> funcionário excluído/rebaixado precisando trocar. Mapeamento de
> etapas e migration V18 com pedido antigo em
> `responsaveis-etapa.test.ts` (2). `npm run check` verde com **471
> testes**; integração com **158 testes** em 18 arquivos. **Correção
> registrada na rodada agendada de 21/12/2026:** naquele momento a
> Rodada 7 ainda **não** tinha sido publicada no dev — o cartão de
> aprovação da Cloudflare expirou antes de publicar o Worker (a
> migration V18 já estava no banco dev e o código na branch `dev`).
> **Publicação concluída em 22/12/2026**, com nova autorização da
> dona e sem reaplicar a V18: `npm run check` e integração verdes
> (471/158), dry-run do dev, Worker publicado só no dev na versão
> `5d79b732-433e-495e-837a-82b95c78dbc8` (100% do tráfego do dev),
> staging temporário conferido/recriado/apagado e contagens do D1 dev
> preservadas (5 pedidos, 2 usuários, 6 atribuições vigentes).
> `npm run test:fumaca` verde com 21 conferências; as duas rotas
> `stage-assignments` sem login responderam 401 no ar e o bundle
> publicado contém card/filtros de responsáveis. Não foi alterado
> responsável real do dev na conferência. Continua fora da prova a
> leitura visual/logada no aparelho da dona; produção intocada.

> **Fase 1, Rodada 8A (22/12/2026):** faixas de preço e área mínima
> (manual §58), sem rota nova (78 rotas). Unitários em
> `fase1-rodada8a.test.ts` (6): fronteiras 99/100/101, variação
> substitui produto, inativa/futura/expirada fora, desconto geral
> excluído/religado/sem faixa, área mínima/largura/altura/recorte,
> prévia m² da tela igual ao servidor e carrinho somando linhas
> iguais sem somar configuração diferente nem indisponível.
> Integração em `integracao/fase1-rodada8a.test.ts` (6): só adm edita,
> visitante/cliente veem vigentes e adm vê futura/inativa, validações
> nomeando campo/sobreposição/queda de percentual com confirmação,
> retrato e soma de linhas iguais, configurações diferentes,
> interruptor do desconto geral, m² com área real/cobrada/mínimos e
> orçamento separado, painel depois sem alterar pedido antigo e
> pedido antigo sem retrato preservado. `npm run check` verde com
> **483 testes**; integração com **164 testes** em 19 arquivos.
> Publicado só no dev em 22/12/2026 (migration V19 no D1 dev com
> contagens preservadas, versão `df8c5deb-2a04-4454-bc5a-85b764bb5d86`,
> fumaça verde com 21 conferências, bundle/catálogo conferidos e
> `/api/orders` sem login 401); staging apagado e produção intocada.
>
> **Fase 1, Rodada 8B (22/12/2026):** acabamentos configuráveis
> (manual §59; decisões 6A/7A/8A), com 6 rotas novas de `finishes`
> (84 rotas no total; tabela na seção 7.10). Unitários em
> `fase1-rodada8b.test.ts` (16): quatro cobranças
> (linha/unidade/m²/pedido) com quantidade própria, m² sobre a área
> cobrada exata com área mínima e recorte juntos, cobrança por pedido
> repetida uma vez pelo maior preço, prazo pelo maior adicional,
> prévia do carrinho igual ao servidor (faixa/desconto geral não
> abatem acabamento; vínculo da variação substitui o do produto;
> obrigatório/grupo única/quantidade), preço obrigatório sem grátis
> inventado, preço da tela descartado, DTO sem `photoKey` e
> orçamento/PDF/WhatsApp/e-mail com retrato e pedido antigo sem linha
> nova. Integração em `integracao/fase1-rodada8b.test.ts` (12): só
> administradora lista/cria/edita/desativa/envia foto (visitante 401,
> demais perfis 403, foto pública), preço obrigatório/zero explícito,
> vínculos produto/variação com inativos só p/ a adm e recusas sem
> gravar, cobrança no pedido (linha/unidade/m²/pedido repetido com
> `chargedOnce`), faixa/desconto geral fora do acabamento,
> obrigatório/grupo única e recusas (duplicado, outro produto,
> inativo, quantidade fora) sem gravar, retrato imutável após
> mudar/desativar cadastro e vínculo e pedido antigo preservado.
> Suíte da rodada: **511 testes** no total e **176 de integração**.
> Publicada só no dev em 22/12/2026 junto da simplificação da compra
> (migration V20 só no D1 dev, versão
> `14d28844-f098-41d1-8378-b440d4409403`, fumaça verde; registro em
> `docs/OPERACAO.md`); produção intocada.
>
> **Rodada agendada de 25/12/2026:** as rotas do dia são as **98**
> (14 novas desde 23/12: 4 da Fase 2 abandonados/recuperação, 4 da
> Fase 3 Rodada 3A permissões e 6 da Rodada 3B senha/recibo, já com
> casos completos e no inventário) e nenhum erro conhecido novo
> apareceu (nenhum `it.fails` ativo). `npm run test:integracao`
> passou com **192 testes** em 23 arquivos; `npm run check` passou
> com typecheck, lint, **547 testes** em 58 arquivos e build;
> `npm run test:fumaca` passou no ambiente dev, só leitura (21
> conferências, canais desligados e `/api/orders` sem login 401).
> A fumaça prova o dev publicado até a Rodada 3A; a Rodada 3B
> (migration V23) está só na branch `dev`, aguardando publicação
> só no dev — o JS/Worker no ar ainda não é o da branch. Nesta
> rodada só documentação foi atualizada; nenhum código mudou, nada
> foi publicado e produção não foi tocada. Continuam fora desta
> prova a leitura visual/logada no aparelho, D1/R2 reais além da
> fumaça pública do dev, consulta real de CEP e envio real de
> e-mail/WhatsApp.
>
> **Rodada agendada de 23/12/2026:** as rotas do dia continuam as
> **84** (nenhuma rota nova ou alterada desde a Rodada 8B; o
> guarda-chuva de cobertura conferiu código × inventário × este
> documento) e nenhum erro conhecido novo apareceu (nenhum
> `it.fails` ativo). `npm run test:integracao` passou com **176
> testes** em 20 arquivos; `npm run check` passou com typecheck,
> lint, **518 testes** em 54 arquivos e build (os 7 testes a mais
> desde os 511 são da simplificação da compra e da correção
> sessão expirada/Sair no celular, manual §60–§61);
> `npm run test:fumaca` passou no ambiente dev, só leitura (21
> conferências, canais de e-mail/WhatsApp desligados e
> `/api/orders` sem login 401). A fumaça prova o dev publicado
> (Rodada 8B + simplificação + primeira correção do Sair); a
> segunda correção do Sair (painel medido na viewport, manual
> §61) está só na branch `dev`, aguardando a Suelen confirmar
> atenção aos cartões para publicar só no dev — por isso o JS no
> ar ainda não é o da branch. Nesta rodada só documentação foi
> atualizada (registro da rodada e correção do estado de
> publicação da Rodada 8B, que estava como pendente); nenhum
> código mudou, nada foi publicado e produção não foi tocada.
> Em 25/12/2026 a segunda correção do Sair foi publicada só no dev
> (check com 518 testes, integração com 176 e fumaça de 21
> conferências verdes; bundle ao vivo com `cg-nav-itens`).
> Continuam fora desta prova a leitura visual/logada no aparelho,
> D1/R2 reais além da fumaça pública do dev, consulta real de CEP
> e envio real de e-mail/WhatsApp.

> **Rodada agendada de 21/12/2026:** as rotas do dia são as **78**
> (5 novas desde 19/12: 3 da Rodada 6 e 2 da Rodada 7, já com casos
> completos e no inventário) e nenhum erro conhecido novo apareceu
> (nenhum `it.fails`). `npm run test:integracao` passou com **158
> testes** em 18 arquivos; `npm run check` passou com typecheck, lint,
> **471 testes** e build; `npm run test:fumaca` passou no ambiente dev,
> só leitura (21 conferências nesta execução). A fumaça prova o dev
> publicado (Rodada 6); a Rodada 7 segue sem publicar no dev (cartão
> da Cloudflare expirado, ver correção acima) — o JS no ar não contém
> `stage-assignments`. Nesta rodada só documentação foi corrigida
> (contagens 73→78, linhas duplicadas das rotas de responsáveis e o
> registro de publicação da Rodada 7); nenhum código mudou, nada foi
> publicado e produção não foi tocada. Continuam fora desta prova a
> leitura visual/logada no aparelho, D1/R2 reais além da fumaça
> pública do dev, consulta real de CEP e envio real de e-mail/WhatsApp.
>
> **Rodada agendada de 19/12/2026:** nenhuma rota nova ou alterada foi
> encontrada pelo guarda-chuva de cobertura e nenhum erro conhecido novo
> apareceu. `npm run test:integracao` passou com **127 testes** em 11
> arquivos; `npm run check` passou com typecheck, lint, **424 testes** e
> build; `npm run test:fumaca` passou no ambiente dev, só leitura. Não
> houve mudança de código nem publicação nesta rodada, e produção não foi
> tocada. Continuam fora desta prova a leitura visual/logada no aparelho,
> D1/R2 reais além da fumaça pública do dev, consulta real de CEP e envio
> real de e-mail/WhatsApp.
>
> **Rodada agendada de 17/12/2026:** nenhuma rota nova ou alterada foi
> encontrada pelo guarda-chuva de cobertura e nenhum erro conhecido novo
> apareceu. `npm run test:integracao` passou com **127 testes** em 11
> arquivos; `npm run check` passou com typecheck, lint, **424 testes** e
> build; `npm run test:fumaca` passou no ambiente dev, só leitura. Não
> houve mudança de código nem publicação nesta rodada, e produção não foi
> tocada. Continuam fora desta prova a leitura visual/logada no aparelho,
> D1/R2 reais além da fumaça pública do dev e consulta real de CEP.

## Baseline Cloud da Rodada 01

Referência anterior à implementação documental, aprovada por Suelen para
`dev` em `41a07c1`. Compare os nomes das falhas além das contagens.

| Verificação local | Resultado observado |
| --- | --- |
| SQLite | V1 a V30 aplicadas em ordem numérica pelo preparo do Cloud |
| TypeScript e ESLint | Ambos aprovados |
| Vitest | 612 aprovados e 2 reprovados em 614 testes de 72 arquivos |
| `npm run check` | Saída 1 em `npm test`. O encadeamento parou antes do build |
| `npm run build` independente | Aprovado |
| Fumaça no Node local | 15 aprovadas e 5 reprovadas em 20 verificações |

As duas falhas são testes ativos em
[`apps/api/src/__tests__/integracao/`](../apps/api/src/__tests__/integracao/).
Nenhuma foi marcada como `it.fails`.

- `fase5-rodada5a.test.ts` — “busca de fixos” esperava lista vazia e
  encontrou a marca no atributo `aria-label` de `logo-cardgraf.svg`.
- `pagamentos.test.ts` — “faixas do status pela soma confirmada e validações
  de valor/permissão” falhou na preparação. O pedido sem contato recebeu
  422 `CONTATO_PEDIDO_OBRIGATORIO` em vez de 201, antes das asserções financeiras.

O servidor Node não aplicou o cache de [`_headers`](../apps/web/public/_headers)
na raiz, no JS, no CSS, no favicon e em `/site.webmanifest`. Também faltou
`nosniff` na raiz e no favicon. A medição local não avalia a borda da Cloudflare.
O [registro da Rodada 5E](OPERACAO.md) permanece histórico. Acompanhe as
divergências no [roadmap](../README.md#roadmap).

## 1. O que é um teste de integração aqui

- Chama a aplicação Hono de verdade (`app.fetch(...)`, sem subir
  servidor nem abrir navegador), passando por middleware de autenticação,
  rate limit, validação de DTO (Zod), service, repository e banco.
- O banco é **SQLite real** (arquivo temporário ou em memória), ligado
  pelo adaptador local `SqliteD1Adapter` de
  `apps/api/src/local/d1-adapters.ts` — a mesma interface do D1 da
  Cloudflare, sem depender da Cloudflare. As migrations aplicadas são as
  versionadas em `apps/api/migrations/` (as mesmas do D1).
- **Sem mocks de repositório.** Os testes unitários atuais
  (`apps/api/src/__tests__/`, ver manual §7) usam mocks e continuam
  valendo para regras puras; os de integração provam que as camadas
  juntas (rota → service → banco → resposta) respeitam a regra.
- Só o mundo externo é substituído, porque não é o que está sendo
  testado: provedor de e-mail/WhatsApp (Brevo/WAHA), consulta de CEP
  (ViaCEP/BrasilAPI) e o armazenamento de arquivos (binding `FILES`/R2
  trocado por um falso em memória com a mesma interface). Nunca se finge
  envio: sem provedor configurado, o esperado é o aviso honesto
  (`emailDeliveryConfigured: false`, `EMAIL_NAO_CONFIGURADO` etc.).
- Dados são **falsos e criados pelo próprio teste** (usuários, produtos e
  pedidos de mentira). Nunca dado real de cliente, nunca segredo de
  verdade: o `JWT_SECRET` do teste é um valor descartável só do teste.
- Cada arquivo de teste começa de um banco limpo (migrations aplicadas do
  zero), para um teste não depender da sobra do outro.

## 2. De onde vem o resultado esperado

- Nas tabelas, as citações antigas ao `AGENTS.md` remetem à
  [referência numerada 1–58 e 18B](REFERENCIA.md) e às
  [regras 59–66](REGRAS.md#regras-59-a-66). Consulte também as
  [decisões da Rodada 01B](REGRAS.md#decisões-da-rodada-01b).
- O esperado vem das regras aprovadas, `docs/MANUAL.md` (seções citadas nas tabelas) e
  `docs/REGRAS.md` (regras de trabalho da Suelen — ex.: regra 11, erro
  corrigido ganha teste; regra 12, mostrar o resultado real e dizer o que
  não foi testado).
- **Nunca ajustar o teste para ele passar** quando o código discorda da
  regra. Se o comportamento atual quebra a regra, o caso entra como
  `it.fails(...)` com comentário citando a regra e o erro conhecido, e
  fica listado na seção 8 deste documento. Quando o erro for corrigido,
  o `it.fails` passa a falhar (porque o teste interno passou) e é trocado
  por `it(...)` normal — é o sinal de que a correção funcionou.
- Onde a permissão não está clara no código nem nas regras, a tabela marca
  **“confirmar com a Suelen”** em vez de inventar regra. Esses casos só
  viram teste depois da decisão dela (lista na seção 9).

## 3. Como rodar

```bash
npm run test:integracao  # só integração: rotas + conta + catálogo/pedidos + personalizar/notificações/CEP + fluxos
npm run test:fumaca      # fumaça só leitura do link dev, após publicar no dev (nunca produção)
npm test                 # Vitest completo: unitários + integração (CI roda este)
npm run test:coverage    # cobertura (domínio/services/dto/http)
npm run check            # typecheck + lint + testes + build
npx vitest run apps/api/src/__tests__/integracao/conta-acesso.test.ts  # um arquivo só
```

Onde fica cada peça (Rodada 1, sem dependência nova — custo zero,
`docs/REGRAS.md` regra 1):

- `apps/api/src/__tests__/integracao/ajuda.ts` — monta o app real sobre
  SQLite real em memória (`SqliteD1Adapter` de `apps/api/src/local/`),
  aplica as migrations versionadas, cria adm/perfis falsos e faz login
  pela API. E-mail/WhatsApp desligados, igual ao ambiente dev; quando o
  fluxo precisa do código de 6 dígitos, o teste grava o **hash** do
  código direto no banco real, como o envio faria.
- `apps/api/src/__tests__/integracao/rotas.ts` — inventário das 138 rotas
  com cobertura/rodada de cada uma.
- `apps/api/src/__tests__/integracao/cobertura-rotas.test.ts` — o
  guarda-chuva da seção 6 + varredura sem login de todas as rotas.
- `apps/api/src/__tests__/integracao/conta-acesso.test.ts` — casos
  completos de auth + users (Rodada 1).
- `apps/api/src/__tests__/integracao/catalogo-produtos.test.ts` — casos
  completos de products + statuses (Rodada 2), incluindo foto/gabarito
  com upload multipart real e preço por m² no cadastro.
- `apps/api/src/__tests__/integracao/pedidos-pagamento.test.ts` — casos
  completos de orders (Rodada 2): registro/pagamento 50% e 100%, valor
  manual só da equipe, m²/recorte, lista/detalhe, atualização, arte,
  anexos, contratar arte, exclusão individual/em lote, armazenamento,
  clientes agregados e resumo.
- `apps/api/src/__tests__/integracao/fluxo-completo.test.ts` — fluxos
  ponta a ponta (Rodada 2): cadastro → pedido → arte → aprovação →
  pagamento → entrega → exclusão, com e sem criação de arte, e o fluxo
  da equipe no balcão.
- `apps/api/src/__tests__/integracao/personalizar-pontos-clientes.test.ts`
  — casos completos de config (Rodada 3): aparência/imagens, pontos de
  retirada e fichas de cliente.
- `apps/api/src/__tests__/integracao/notificacoes-cep.test.ts` — casos
  completos de notificações e CEP (Rodada 3); a consulta externa de CEP
  é substituída por resposta falsa no `fetch`, sem rede real.
- `apps/api/src/__tests__/integracao/status-eixos.test.ts` — Passo 8,
  Rodada 1: combinações dos eixos de produção/pagamento (em produção +
  pago 50%, pagar o restante sem voltar a produção), arte contratada
  recalculando o eixo de pagamento sem marcar pago, filtros por eixo,
  resumo por eixo e a migration V13 aplicada sobre banco pré-V13 com um
  pedido por status antigo, conferindo o SQL contra o espelho
  `migrarStatusLegado`.
- `apps/api/src/__tests__/integracao/pagamentos.test.ts` — Passo 8,
  Rodadas 2–3: várias parcelas/formas no mesmo pedido, pagamento
  informado pelo cliente pendente sem contar como pago, aviso no
  sininho da equipe, confirmação e **recusa** pela equipe (recusado no
  histórico, teto liberado p/ informar de novo), estorno saindo da
  conta com histórico preservado, status de pagamento recalculado em
  cada faixa, permissões/inválidos/inexistentes das 4 rotas, resumo/a
  receber só de confirmados e a migration V14 sobre banco pré-V14
  convertendo as entradas atuais. A tela em si (bloco Pagamentos) não
  tem teste automatizado de navegador; vale o teste visual da Suelen.
- `apps/api/src/__tests__/integracao/fase1-rodada1.test.ts` até
  `fase1-rodada7.test.ts` — Fase 1, Rodadas 1–7 (contato obrigatório,
  clientes duplicados, produto indisponível, cadastro sem estado
  civil, arte por produto, restaurar padrão do Personalizar e
  responsáveis por etapa), mais `confiabilidade.test.ts` (Passo 9) e
  `login-tentativas.test.ts` (Passo 10, Rodada D). Rodada 8A em
  `fase1-rodada8a.test.ts` + `integracao/fase1-rodada8a.test.ts` e
  Rodada 8B em `fase1-rodada8b.test.ts` (16 unitários) +
  `integracao/fase1-rodada8b.test.ts` (12 de integração, incluindo as
  6 rotas de `finishes`).
- `scripts/fumaca.mjs` — teste de fumaça do ambiente dev (Rodada 3):
  poucas requisições só de leitura no link publicado (página/assets com
  Content-Type certo, cache da borda — `/assets/*` imutável, index
  revalidando, `nosniff` —, rota profunda da SPA servindo o index,
  saúde, vitrine, imagens de aparência referenciadas (200 + tipo de
  imagem + `nosniff`, Rodada C), canais desligados, `/api/*` inexistente respondendo
  JSON do Worker e rota protegida barrando visitante), sem criar dado,
  sem login, sem e-mail/WhatsApp e recusando rodar contra produção.
  Prova que o link responde; regra de negócio quem prova é a
  integração local. A configuração da Rodada B tem guarda própria em
  `assets-borda-passo10.test.ts` (10 testes sobre `wrangler.toml` e
  `_headers`); o comportamento no ar quem prova é a fumaça/`curl -I`.
- `login-tentativas-passo10.test.ts` — Rodada D (13 testes): atraso
  progressivo por conta (5 falhas livres, 5 s dobrando, teto de
  300 s) e por IP (100 falhas/h, teto de 60 s), janela/expiração do
  contador, hash versionado (novo confere, antigo entra e pede
  atualização, custo abaixo sobe e acima nunca rebaixa, formato
  desconhecido não confere) e o login no service com relógio
  controlado (só falhas gravam, usuário/e-mail no mesmo balde,
  `LOGIN_AGUARDE` com `Retry-After`, senha certa após o atraso entra
  e limpa, inexistente igual, hash antigo migra, contador quebrado
  não tranca a dona, limpeza só de expirados). Integração em
  `integracao/login-tentativas.test.ts` (6 testes, Hono + SQLite
  reais com a V16): só falhas gravam e sucesso não cria linha, 429 +
  `Retry-After` sem contar a recusa, outra conta do mesmo IP livre,
  rede compartilhada com 12 pessoas logando certo sem contador nem
  bloqueio, teto do IP só atrasando e janela vencida liberando,
  limpeza de expirados no repositório e hash antigo migrando no
  login. Não se martela o dev com tentativas reais: a prova é local.
- `imagens-r2-passo10.test.ts` — Rodada C (12 testes): upload novo vai
  ao R2 e `settings` guarda só o ponteiro; base64 antigo serve e migra
  na leitura; migração em lote idempotente com contagem; falha no R2
  preserva o base64 (nada se perde); sem binding, reserva em base64 e
  Personalizar funcionando; órfã de vitrine fora de uso coletada ao
  salvar a aparência, em uso/recente/logo preservados; só adm
  grava/remove; remover/trocar apaga o objeto antigo; ETag igual = 304
  sem baixar do R2; teto/validação por conteúdo; `R2Storage.existe`
  via head com reserva no get.

## 4. Convenções de casos por rota

Para **cada** rota, os casos mínimos são os que se aplicam desta lista
(nas tabelas, a coluna “Casos” resume com os códigos abaixo + os casos
específicos da rota):

| Código     | Caso                                                                                                                                                                                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S**      | Sucesso com o perfil permitido, conferindo status HTTP, envelope `{ data }` e o efeito no banco/resposta seguinte (não só o 200).                                                                                                                                                                       |
| **401**    | Sem login (visitante) em rota protegida ⇒ 401 `NAO_AUTENTICADO`. Em rota pública, visitante é o caso de sucesso — e o caso “logado” também é testado quando a resposta muda (ex.: catálogo).                                                                                                            |
| **403-X**  | Cada perfil **sem** permissão (admin/atendente/designer/cliente, conforme a rota) ⇒ 403 `SEM_PERMISSAO`, sem efeito colateral no banco. Nos perfis padrão, designer começa com as permissões do atendente (`AGENTS.md` regra 25): onde um pode, o outro é testado podendo; onde um não pode, o outro também é barrado. |
| **400**    | Dados inválidos (DTO): campo faltando, tipo errado, valor fora do limite ⇒ 400 `VALIDACAO` nomeando o campo (manual §30), sem gravar nada.                                                                                                                                                              |
| **404**    | Registro inexistente (id que não existe) ⇒ 404 com código do catálogo, nunca 500.                                                                                                                                                                                                                       |
| **ALHEIO** | Cliente tentando ver/alterar dado de **outro** cliente (pedido, arquivo, notificação) ⇒ barrado (403 ou 404, conforme a regra da rota) e sem vazar o dado na resposta.                                                                                                                                  |
| **DTO**    | Saída não vaza campo interno (`passwordHash`, `photoKey`, `templateKey`, `r2Key`, código de verificação etc. — convenções do `AGENTS.md`).                                                                                                                                                              |

Convenções gerais:

- Erro sempre no formato `{ codigo, mensagem, detalhes? }`, mensagem em
  pt-BR, sem stack trace nem dado sensível.
- Dinheiro sempre em centavos e calculado no servidor: teste confere o
  valor que o servidor calculou, mesmo se o corpo da requisição tentar
  mandar outro total.
- Token inválido/expirado, usuário excluído e sessão revogada
  (`session_version`) ⇒ 401 na rota protegida e tratamento de visitante
  na rota pública (`middleware/auth.ts`).
- Rate limit não é o foco de cada rota, mas login/código/CEP têm casos
  próprios de limite (manual §15.2, `AGENTS.md` regra 18: login por
  IP+usuário, nunca só por IP).

## 5. Fluxos completos planejados (ponta a ponta na API)

Além dos casos por rota, estes fluxos atravessam várias rotas na ordem em
que a pessoa usa o sistema:

1. **Cadastro e entrada:** setup do primeiro admin → `setup/status` muda
   → cadastro público de cliente (LGPD + nascimento 18+) → código de
   verificação → login → `GET /api/me`. Variações: sem provedor de
   e-mail/WhatsApp (não finge envio), código errado/expirado, reenvio com
   cooldown, esqueci/redefinir senha revogando sessões antigas.
2. **Pedido do cliente:** visitante vê catálogo/aparência/pontos ativos →
   criar pedido sem login é 401 → cliente logado cria pagando 50% na 1ª
   entrada (sem valor manual, sem escolher prazo) enviando arte **ou**
   contratando criação → status inicial pela precedência da regra 4 do
   `AGENTS.md` (arte contratada ⇒ `pedido_em_verificacao` sempre) →
   notificações para admin + todos os atendentes/designers.
3. **Pedido da equipe:** atendente/designer/admin registram para cliente
   de balcão ou cadastrado, com valor manual (zerado ou parcial abaixo
   de 50% ⇒ `pagamento_pendente_aprovacao`, decisão da dona em
   14/12/2026, corrigido na Rodada 4 de correções; manual de
   50% ou mais ⇒ `pedido_em_verificacao`),
   produto por m² (banner/adesivo, com/sem recorte), CEP preenchendo
   endereço, entrega ou retirada em ponto ativo.
4. **Arte e aprovação:** anexar layout de aprovação → aprovar só com
   layout (`ARTE_SEM_LAYOUT` sem ele) → registra quem/quando → prazo só
   conta com arte aprovada **e** pagamento confirmado (manual §21/§23);
   tentar ir direto para `em_producao` sem aprovação/pagamento é
   bloqueado; contratar arte depois soma R$ 40,00 uma única vez e volta
   para verificação (se ainda não aprovada).
5. **Pagamento:** confirmar pagamento exige mínimo de 50%
   (`PAGAMENTO_NAO_CONFIRMADO` sem ele); `pago_50` trava 1ª entrada em
   50% e zera a 2ª; pago/parcela única trava 100%; cartão parcelado com
   juros de 2,99% a.m. (1x sem juros); valor a pagar nunca zerado nem
   como já pago; pedido com total ≤ 0 não registra
   (`PEDIDO_VALOR_INVALIDO`, manual §28).
6. **Produção e entrega:** status avança notificando equipe + cliente
   dono (sem autonotificar); passou do prazo sem entregar/cancelar ⇒
   `atrasado` automático sem apagar o status real; entregue com total
   pago carimba confirmação final; status personalizado criado pela
   equipe e excluído pelo admin devolve os pedidos para
   `orcamento_enviado`.
7. **Exclusão:** admin exclui pedido em qualquer status;
   atendente/designer **com** permissão só cancelado; sem permissão e
   cliente nunca — inclusive na exclusão em lote, onde quem não pode é
   pulado e contado (`excluidos`/`naoExcluidos`), sem derrubar os demais
   (manual §26). Excluir usuário desvincula pedidos/ficha/LGPD sem apagar
   histórico e arquiva a ficha (manual §30/§32); reativar é só admin.
8. **Personalização:** só admin salva aparência/imagens/pontos de
   retirada; visitante continua vendo a vitrine; `todos=1` nos pontos só
   vale para admin (manual §29). A tela Personalizar nunca pode quebrar
   (`docs/REGRAS.md` regra 2): salvar parcial mantém o resto.

## 6. Teste de cobertura de rotas (nenhuma rota sem teste)

Implementado na Rodada 1 em `cobertura-rotas.test.ts`:

- Lê o código das rotas (`apps/api/src/routes/*.routes.ts` + health no
  `app.ts`), monta método+rota reais e compara com o inventário
  `integracao/rotas.ts`. Rota nova fora do inventário ⇒ **falha**
  nomeando a diferença (obrigando a decidir permissão/regra, entrar
  neste documento e ganhar casos).
- Este documento também é conferido: toda rota do inventário precisa
  aparecer nas tabelas da seção 7, senão o teste falha.
- **Varredura sem login de todas as 121 rotas:** rota protegida sem login
  responde 401 `NAO_AUTENTICADO`; rota pública não barra o visitante.
  É o caso mínimo de cada rota; os casos completos (sucesso, 403 por
  perfil, inválido, inexistente, dado de outro) entraram por rodada —
  conta/acesso na Rodada 1, catálogo/pedidos na 2 e
  personalização/pontos/clientes/notificações/CEP na 3 e pagamentos
  do Passo 8 na Rodada 2 e acabamentos na Fase 1, Rodada 8B. Todas as 121 rotas estão cobertas; rota nova sem casos completos deve ser barrada
  na revisão, além do guarda-chuva.
- Fora da conta, de propósito: o curinga `ALL /api/*` (404 de rota
  inexistente) e o curinga `ALL *` que serve o frontend (não é API).

## 7. Rotas, permissões, regras e casos

Legenda de perfis: **visitante** = sem login; **equipe** = admin +
atendente + designer (designer = mesmas permissões do atendente,
`AGENTS.md` regra 25); **dono** = o cliente dono do registro. Rotas
públicas são só as de `middleware/auth.ts` (método + caminho exato);
todas as outras exigem login antes de qualquer permissão.

**Status de cobertura:** Rodadas 1–3, Passo 8 (Rodadas 1–2) e Fase 1
(até a Fase 4, Rodada 4C) — **todas as 121 rotas** com casos completos:
conta/acesso (auth + users + health),
catálogo/status/pedidos/pagamentos (products + statuses + orders +
payments), personalização/pontos/clientes (config), notificações,
CEP, acabamentos (finishes), permissões, senha temporária e recibo assinado, mais fluxos ponta a ponta e a
varredura sem login das 121 rotas.

### 7.1 Conta e acesso — `auth.routes.ts` (15 rotas) · Rodada 1

| Método | Rota                                | Perfis permitidos                                 | Regra (referência)                                                                                                                                                                                                                                                                        | Casos                                                                                                                                                                                                                                         | Status   |
| ------ | ----------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| GET    | `/api/setup/status`                 | visitante e todos                                 | Primeiro acesso; manual §3/§21                                                                                                                                                                                                                                                            | S sem admin (`needsAdmin: true`) e com admin (`false`); logado também responde                                                                                                                                                                | Rodada 1 |
| POST   | `/api/setup`                        | visitante, só se ainda não há admin               | Cria o 1º admin; LGPD; manual §21                                                                                                                                                                                                                                                         | S 201 cria admin e devolve sessão/código conforme provedor; 2ª chamada ⇒ 409 `ADMIN_JA_CRIADO`; 400 inválido; LGPD recusada ⇒ `LGPD_NAO_ACEITA`; usuário repetido ⇒ 409                                                                       | Rodada 1 |
| GET    | `/api/auth/canais-codigo`           | visitante e todos                                 | Só booleanos de canal ativo; `AGENTS.md` regra 28, manual §28                                                                                                                                                                                                                             | S sem provedor (tudo falso, sem fingir) e com provedor falso de teste; DTO sem segredo                                                                                                                                                        | Rodada 1 |
| POST   | `/api/auth/login`                   | visitante e todos                                 | Login por usuário ou e-mail; e-mail não verificado barra; legado sem e-mail entra; manual §21                                                                                                                                                                                             | S por usuário e por e-mail; senha errada/usuário inexistente ⇒ erro sem dizer qual dos dois; não verificado ⇒ `EMAIL_NAO_VERIFICADO`; 400 inválido; rate limit por IP+usuário; Rodada D em `login-tentativas.test.ts` (atraso/`LOGIN_AGUARDE`/hash)                                                                 | Rodada 1 |
| POST   | `/api/auth/register-client`         | visitante e todos                                 | Cadastro público: LGPD, nascimento obrigatório 18+, e-mail único, código de verificação; `AGENTS.md` regras 12/23/30, manual §21/§30                                                                                                                                                      | S 201 nasce cliente pendente de verificação; menor de idade ⇒ `MENOR_DE_IDADE`; sem nascimento ⇒ 400; sem LGPD ⇒ `LGPD_NAO_ACEITA`; e-mail repetido ⇒ 409; mesmo prefixo gera usuário com número; sem WhatsApp ⇒ 400 nomeando o campo; sem provedor ⇒ `emailDeliveryConfigured: false` | Rodada 1 |
| POST   | `/api/auth/verify-email`            | visitante e todos                                 | Código de 6 dígitos, validade, 5 tentativas; manual §21/§28                                                                                                                                                                                                                               | S confirma e devolve sessão; código errado ⇒ `EMAIL_CODIGO_INVALIDO`; expirado ⇒ `EMAIL_CODIGO_EXPIRADO`; tentativas esgotadas barram; 400 inválido; e-mail inexistente não vaza existência                                                   | Rodada 1 |
| POST   | `/api/auth/resend-verification`     | visitante e todos                                 | Reenvio com cooldown de 60s, sem vazar se o e-mail existe; manual §21                                                                                                                                                                                                                     | S reenvia (provedor falso); cooldown respeitado; e-mail inexistente/já verificado responde igual, sem vazar; canal inativo não finge envio; 400 inválido                                                                                      | Rodada 1 |
| POST   | `/api/auth/forgot-password`         | visitante e todos                                 | Recuperação por código, sem vazar existência; manual §21/§28                                                                                                                                                                                                                              | S pede código; e-mail inexistente responde igual; cooldown; canal inativo não finge; 400 inválido                                                                                                                                             | Rodada 1 |
| POST   | `/api/auth/reset-password`          | visitante e todos                                 | Redefinir revoga sessões antigas (`session_version`); manual §21                                                                                                                                                                                                                          | S troca a senha e token antigo passa a dar 401; código errado/expirado/tentativas; 400 inválido (senha fraca/curta conforme DTO)                                                                                                              | Rodada 1 |
| POST   | `/api/auth/change-password`         | todos logados (própria conta)                     | Troca logado exige senha atual e devolve sessão nova; manual §21                                                                                                                                                                                                                          | S troca e sessão antiga cai; 401 visitante; senha atual errada ⇒ `SENHA_ATUAL_INVALIDA`; 400 inválido; cada perfil troca a própria                                                                                                            | Rodada 1 |
| GET    | `/api/me`                           | todos logados (próprio perfil)                    | Meu perfil para todos os perfis; `AGENTS.md` rodada fluxo/e-mail                                                                                                                                                                                                                          | S de cada perfil com grupo/rótulo certos; 401 visitante; DTO sem `passwordHash`/códigos                                                                                                                                                       | Rodada 1 |
| PATCH  | `/api/me`                           | todos logados (próprio perfil, com travas)        | Nascimento/tipo: define uma vez; estado civil legado é ignorado sem gravar/exibir (Rodada 4), depois `CAMPO_TRAVADO` (adm corrige no painel); até 2 endereços; cliente só adiciona e-mail uma vez com código; `AGENTS.md` regra 23, manual §23                                                                                            | S edita dados livres; 401; campo travado ⇒ `CAMPO_TRAVADO`; menor de idade ⇒ `MENOR_DE_IDADE`; 3º endereço ⇒ `ENDERECOS_LIMITE`; cliente trocando e-mail já definido ⇒ `EMAIL_SOMENTE_ADMIN`; 400 inválido nomeando campo                     | Rodada 1 |
| POST   | `/api/auth/me/email-change`         | todos logados (própria conta); sem e-mail adiciona uma vez; adm altera o próprio | Só a adm altera e-mail já cadastrado (decisão 15/12/2026), com código no novo e aviso ao antigo; sem provedor ⇒ `EMAIL_NAO_CONFIGURADO` sem consumir nada; `AGENTS.md` regra 23, manual §23/§40 | S pede código p/ e-mail novo; 401; cliente/atendente/designer que já tem e-mail ⇒ `EMAIL_SOMENTE_ADMIN`; mesmo e-mail atual ⇒ 400; e-mail de outra conta ⇒ 409; sem provedor ⇒ `EMAIL_NAO_CONFIGURADO` e troca não consumida                             | Rodada 1 |
| POST   | `/api/auth/me/email-change/confirm` | todos logados (própria conta)                     | Código de 30 min confirma a troca; manual §23                                                                                                                                                                                                                                             | S confirma e e-mail muda verificado; 401; sem troca pendente/código errado ⇒ `EMAIL_CODIGO_INVALIDO`; expirado ⇒ `EMAIL_CODIGO_EXPIRADO`; tentativas esgotadas                                                                                | Rodada 1 |
| POST   | `/api/me/lgpd-accept`               | todos logados                                     | Aceite LGPD registrado (data+versão), obrigatório p/ cliente novo; `AGENTS.md` regra 12. **Confirmar com a Suelen:** equipe também registra aceite por esta rota, ou é só cliente?                                                                                                        | S registra aceite e `GET /api/me` mostra; 401; repetir aceite não duplica/quebra; versão ausente usa a atual                                                                                                                                  | Rodada 1 |

### 7.2 Perfis de login — `users.routes.ts` (4 rotas) · Rodada 1

| Método | Rota             | Perfis permitidos                                                                              | Regra (referência)                                                                                                                                                            | Casos                                                                                                                                                                                                                                                                | Status   |
| ------ | ---------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| GET    | `/api/users`     | admin                                                                                          | Só admin gerencia perfis; funcionários e clientes separados, com grupo/rótulo; `AGENTS.md` regra 25, manual §24                                                               | S lista com grupo/rótulo; 401; 403-atendente, 403-designer, 403-cliente; DTO sem `passwordHash`                                                                                                                                                                      | Rodada 1 |
| POST   | `/api/users`     | admin                                                                                          | Perfil criado pelo admin nasce com e-mail verificado (confirmação manual); cliente nunca exclui pedido, admin sempre, atendente/designer conforme `canDelete`; manual §21/§24 | S cria cada perfil já verificado e logando; 401; 403-atendente/designer/cliente; usuário/e-mail repetidos ⇒ 409; menor de idade ⇒ `MENOR_DE_IDADE`; 400 inválido (usuário com espaço, perfil inexistente)                                                            | Rodada 1 |
| PATCH  | `/api/users/:id` | admin (tudo); atendente/designer/cliente nunca | Adm corrige campo travado com auditoria; troca de e-mail pela adm exige código no novo + aviso ao antigo e só vale ao confirmar; mudar role/canDelete incrementa `sessionVersion`; `email: null` remove e-mail; `AGENTS.md` regras 23/25/30, manual §23/§30                      | S admin edita tudo (inclusive travado, com auditoria); troca de e-mail sem provedor ⇒ 503 e e-mail atual continua; 403 `EMAIL_SOMENTE_ADMIN` atendente/designer/cliente em e-mail; 403-cliente; 401; 404 inexistente; usuário/e-mail de outra conta ⇒ 409; 400 nomeando campo | Rodada 1 |
| DELETE | `/api/users/:id` | admin (não a si mesmo)                                                                         | Exclusão segura: desvincula pedidos/ficha/LGPD, arquiva ficha, apaga notificações/endereços da conta; `AGENTS.md` regras 30/32, manual §30/§32                                | S exclui e histórico do pedido continua; ficha arquivada some da seleção; 401; 403-atendente/designer/cliente; excluir a si mesmo ⇒ 400; 404 inexistente; token do excluído passa a dar 401                                                                          | Rodada 1 |

### 7.3 Produtos — `products.routes.ts` (10 rotas) · Rodada 2

| Método | Rota                                              | Perfis permitidos                              | Regra (referência)                                                                                                                                                                                                                                                 | Casos                                                                                                                                                                                  | Status   |
| ------ | ------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| GET    | `/api/products`                                   | visitante (DTO público); logado (DTO completo) | Vitrine pública somente leitura, sem gabarito/internos, com indisponível marcado (`active=false`, Rodada 3); `AGENTS.md` regras 18/45, manual §17/§53. **Confirmar com a Suelen:** cliente logado recebe o DTO completo (com `hasTemplate`/`templateName`) igual à equipe — é isso mesmo, ou cliente deveria ver o DTO público? | S visitante sem `hasTemplate`/`templateName`/internos e com inativo `active=false`; S logado de cada perfil vendo ativo e indisponível; token inválido ⇒ visitante, não 401; DTO sem `photoKey`/`templateKey`                                  | Rodada 2 |
| POST   | `/api/products`                                   | admin                                          | Só admin cadastra produto; m² exige preço do m²; `AGENTS.md` regras 1/8/14                                                                                                                                                                                         | S cria unidade e m²; 401; 403-atendente/designer/cliente; m² sem preço ⇒ `PRECO_M2_NAO_CONFIGURADO`; 400 inválido                                                                      | Rodada 2 |
| PATCH  | `/api/products/:id`                               | admin                                          | Só admin edita; editar não zera preço/variações/foto; `AGENTS.md` regra 1                                                                                                                                                                                          | S edita parcial preservando o resto; 401; 403-atendente/designer/cliente; 404; virar m² sem preço ⇒ erro; 400 inválido                                                                 | Rodada 2 |
| DELETE | `/api/products/:id`                               | admin                                          | Só admin exclui produto; `AGENTS.md` regra 1                                                                                                                                                                                                                       | S exclui e some do catálogo; 401; 403-atendente/designer/cliente; 404                                                                                                                  | Rodada 2 |
| POST   | `/api/products/:id/photo`                         | admin                                          | Foto no cadastro do produto; `AGENTS.md` regras 1/7                                                                                                                                                                                                                | S envia e foto aparece no catálogo; 401; 403-atendente/designer/cliente; 404 produto; sem arquivo/arquivo inválido ⇒ 400; sem armazenamento ⇒ `ARMAZENAMENTO_INDISPONIVEL` sem quebrar | Rodada 2 |
| POST   | `/api/products/:id/template`                      | admin                                          | Gabarito CDR/PDF no cadastro; `AGENTS.md` regras 1/7                                                                                                                                                                                                               | S envia CDR e PDF; formato errado ⇒ `GABARITO_FORMATO_INVALIDO`; 401; 403-atendente/designer/cliente; 404                                                                              | Rodada 2 |
| POST   | `/api/products/:id/variations/:variationId/photo` | admin                                          | Foto própria da variação; `AGENTS.md` regras 1/12                                                                                                                                                                                                                  | S envia e variação mostra a foto; 401; 403-atendente/designer/cliente; 404 produto/variação                                                                                            | Rodada 2 |
| GET    | `/api/products/:id/variations/:variationId/photo` | visitante e todos                              | Foto da variação é pública p/ catálogo/carrossel; `middleware/auth.ts`, manual §17                                                                                                                                                                                 | S visitante baixa a foto; 404 produto/variação/sem foto; escrita nessa rota continua 401/404                                                                                           | Rodada 2 |
| GET    | `/api/products/:id/photo`                         | visitante e todos                              | Foto do produto é pública; `middleware/auth.ts`, manual §17                                                                                                                                                                                                        | S visitante baixa a foto; 404 produto/sem foto                                                                                                                                         | Rodada 2 |
| GET    | `/api/products/:id/template`                      | equipe                                         | Gabarito nunca é público nem do cliente; `AGENTS.md` regras 7/18                                                                                                                                                                                                   | S admin/atendente/designer baixam; 401 visitante; 403-cliente; 404 produto/sem gabarito                                                                                                | Rodada 2 |

### 7.4 Status personalizados — `statuses.routes.ts` (4 rotas) · Rodada 2

| Método | Rota                | Perfis permitidos                          | Regra (referência)                                                                                                                                              | Casos                                                                                        | Status   |
| ------ | ------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------- |
| GET    | `/api/statuses`     | todos logados (código atual não restringe) | Status personalizados no seletor/filtros/resumo; `AGENTS.md` regra 6. **Confirmar com a Suelen:** cliente pode listar os status personalizados, ou é só equipe? | S equipe lista; 401 visitante; caso do cliente conforme decisão dela; lista vazia não quebra | Rodada 2 |
| POST   | `/api/statuses`     | equipe                                     | Equipe cria status personalizado; `AGENTS.md` regra 6                                                                                                           | S admin/atendente/designer criam; 401; 403-cliente; 400 inválido (nome/cor)                  | Rodada 2 |
| PATCH  | `/api/statuses/:id` | equipe                                     | Equipe edita nome/cor; `AGENTS.md` regra 6                                                                                                                      | S equipe edita; 401; 403-cliente; 404; 400 inválido                                          | Rodada 2 |
| DELETE | `/api/statuses/:id` | admin                                      | Só admin exclui status; pedidos dele voltam p/ `orcamento_enviado`; `AGENTS.md` regras 1/6                                                                      | S exclui e pedidos voltam p/ `orcamento_enviado`; 401; 403-atendente/designer/cliente; 404   | Rodada 2 |

### 7.5 Pedidos, pagamentos e afins — `orders.routes.ts` (20 rotas) · Rodada 2 + Passo 8 + Rodada 7

| Método | Rota                                     | Perfis permitidos                                                    | Regra (referência)                                                                                                                                                                                                                                                            | Casos                                                                                                                                                                                                                                                                                                                                                                                                                             | Status   |
| ------ | --------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| GET    | `/api/orders`                            | todos logados; cliente só os próprios                                | Cliente só vê os próprios (filtro de outro cliente é ignorado); equipe filtra por cliente; paginação com teto; ordenação; `AGENTS.md` regras 3/18/26, manual §26                                                                                                              | S equipe lista todos e filtra; S cliente lista só os dele; ALHEIO: cliente pedindo `clientUserId`/`customerId` de outro continua só com os dele; 401; paginação/ordenação/busca/status; query inválida ⇒ 400                                                                                                                                                                                                                      | Rodada 2 |
| POST   | `/api/orders`                            | todos logados; visitante nunca                                       | Status inicial por precedência; cliente só finaliza com 50% na 1ª entrada, sem valor manual, arte enviada ou contratada, prazo do produto; total ≤ 0 não registra; m² exige medidas; `AGENTS.md` regras 3/4/10/11/14/17/23/28, manual §25/§28                                 | S cliente 50% com arte; S cliente contratando arte ⇒ `pedido_em_verificacao`; S equipe com valor manual zerado/parcial/50%/pago; 401 visitante; cliente sem 50% ⇒ erro; cliente com valor manual ⇒ `VALOR_MANUAL_SOMENTE_EQUIPE`; total ≤ 0 ⇒ `PEDIDO_VALOR_INVALIDO`; m² sem medidas ⇒ `MEDIDAS_OBRIGATORIAS`; produto/cliente arquivado/inexistente ⇒ erro nomeado; 400 inválido; nome/atendente do cliente forçados pelo login; **Passo 9**: reenvio com a mesma chave de idempotência (corpo ou cabeçalho) devolve o mesmo pedido sem duplicar pagamento/aviso, chave de outra conta não alcança o pedido alheio, falha no meio do batch não deixa pedido parcial (`integracao/confiabilidade.test.ts`); e-mail/WhatsApp com waitUntil sem travar a resposta e Cron reenviando só pendentes; prazo pulando feriado nacional e virada do dia em America/Recife | Rodada 2 + Passo 9 |
| POST   | `/api/orders/bulk-delete`                | conforme `podeExcluirPedido`, pedido a pedido                        | Admin qualquer status; atendente/designer com permissão só cancelado; quem não pode é pulado e contado; máx. 100 ids; `AGENTS.md` regras 2/26, manual §26                                                                                                                     | S admin exclui vários; S atendente/designer com permissão exclui cancelados e pula os demais contando; sem permissão/cliente: nada excluído, tudo contado em `naoExcluidos` (não é 403 da rota inteira); id inexistente pulado e contado; 401; lista vazia/acima de 100 ⇒ 400; equipe notificada                                                                                                                                  | Rodada 2 |
| GET    | `/api/orders/:id`                        | equipe ou cliente dono                                               | Cliente só acessa os próprios pedidos; `AGENTS.md` regra 3                                                                                                                                                                                                                    | S equipe e dono veem; ALHEIO cliente de outro ⇒ 403 sem vazar dados; 401; 404; prazo/`deadlineState` conforme arte+pagamento                                                                                                                                                                                                                                                                                                      | Rodada 2 |
| PATCH  | `/api/orders/:id`                        | equipe                                                               | Atualizar status/pagamento/entrega; produção exige arte aprovada + pagamento confirmado; confirmar pagamento exige mínimo; `AGENTS.md` regras 4/10/23, manual §21/§23                                                                                                         | S equipe muda status/pagamento/entrega e notifica; 401; 403-cliente (inclusive dono); 404; `em_producao` sem arte ⇒ `ARTE_NAO_APROVADA`; sem pagamento ⇒ `PAGAMENTO_NAO_CONFIRMADO`; `arte_aprovada` sem layout ⇒ `ARTE_SEM_LAYOUT`; status personalizado válido/inválido; editar retirada só com ponto existente/ativo (`PONTO_RETIRADA_INVALIDO`), entrega limpa ponto; 400 inválido                                                                                                                                           | Rodada 2 |
| DELETE | `/api/orders/:id`                        | admin qualquer status; atendente/designer com permissão só cancelado | `AGENTS.md` regra 2                                                                                                                                                                                                                                                           | S admin em qualquer status; S atendente/designer com permissão em cancelado; 403 atendente/designer sem permissão ou em não-cancelado; 403-cliente (inclusive dono); 401; 404; anexos removidos junto                                                                                                                                                                                                                             | Rodada 2 |
| POST   | `/api/orders/:id/approve`                | equipe                                                               | Arte só aprova com layout anexado, registra quem/quando; prazo só conta com pagamento confirmado; `AGENTS.md` regra 4, manual §21/§23                                                                                                                                         | S aprova com layout e carimba quem/quando; sem layout ⇒ `ARTE_SEM_LAYOUT`; aprovar sem sinal não inicia prazo; reaprovar mantém aprovação/prazo originais; entregue/cancelado ⇒ `PEDIDO_ENCERRADO` sem voltar etapa; 401; 403-cliente (inclusive dono); 404                                                                                                                                                                                                                                 | Rodada 2 |
| POST   | `/api/orders/:id/files`                  | equipe qualquer tipo; cliente dono, exceto `producao`                | Anexos: layout de aprovação, produção, comprovante; teto de 25 MB; `AGENTS.md` regras 7/11/20                                                                                                                                                                                 | S equipe anexa os 3 tipos; S cliente dono anexa layout/comprovante; 403 cliente em `producao`; ALHEIO cliente de outro ⇒ 403; 401; 404 pedido; tipo inválido ⇒ `TIPO_ARQUIVO_INVALIDO`; sem arquivo ⇒ `ARQUIVO_AUSENTE`; arquivo grande demais ⇒ erro claro; sem armazenamento ⇒ `ARMAZENAMENTO_INDISPONIVEL`                                                                                                                     | Rodada 2 |
| GET    | `/api/orders/:id/files/:fileId/download` | equipe ou cliente dono                                               | Anexo só de quem acessa o pedido; `AGENTS.md` regras 3/7                                                                                                                                                                                                                      | S equipe e dono baixam com nome/tipo certos; ALHEIO ⇒ 403; 401; 404 pedido/arquivo/arquivo de outro pedido                                                                                                                                                                                                                                                                                                                        | Rodada 2 |
| DELETE | `/api/orders/:id/files/:fileId`          | equipe                                                               | Excluir anexo é da equipe; `AGENTS.md` regra 7                                                                                                                                                                                                                                | S equipe exclui; 401; 403-cliente (inclusive dono); 404 pedido/arquivo                                                                                                                                                                                                                                                                                                                                                            | Rodada 2 |
| POST   | `/api/orders/:id/art-service`            | equipe ou cliente dono (código atual)                                | Contratar criação de arte soma o valor atual de cada item uma única vez e leva a `pedido_em_verificacao` (se não aprovada); `AGENTS.md` regras 4/11/25, manual §25. **Confirmar com a Suelen:** cliente pode contratar arte num pedido já criado por esta rota, ou só na finalização da compra? | S contrata, total/entradas recalculados no servidor; contratar de novo não cobra duas vezes; pedido já aprovado não volta de etapa; cancelado/entregue ⇒ `PEDIDO_ENCERRADO` sem cobrar/reabrir; ALHEIO ⇒ 403; 401; 404                                                                                                                                                                                                                                                                        | Rodada 2 |
| GET    | `/api/orders/:id/stage-assignments` | equipe | Responsáveis vigentes das 5 etapas, histórico e funcionários do seletor; cliente/visitante não acessa; manual §57 | S equipe vê 5 etapas + histórico + seletor só de funcionários; 401; 403-cliente | Rodada 7 |
| PUT    | `/api/orders/:id/stage-assignments/:stage` | equipe | Atribuir/trocar/assumir/remover (`responsibleUserId`, `null` remove) com histórico e sininho p/ a nova pessoa; manual §57 | S cada etapa atribui/troca/assume/remove; cliente/inexistente ⇒ 422 `RESPONSAVEL_INVALIDO`; etapa inválida ⇒ 400; cancelado ⇒ 422 `PEDIDO_ENCERRADO`; 401; 403-cliente | Rodada 7 |
| GET    | `/api/orders/:id/payments`               | equipe ou cliente dono                                               | Histórico da tabela `payments` + `paidCents`/`pendingPaymentCents`/`remainingCents`; só confirmado conta como pago; manual §42, `AGENTS.md` regra 35 | S equipe e dono veem histórico e somas; ALHEIO ⇒ 403; 401; 404 pedido | Passo 8 R2 |
| POST   | `/api/orders/:id/payments`               | equipe ou cliente dono                                               | Cliente informa e fica **pendente**; equipe registra **confirmado**; várias parcelas/formas; valor em centavos conferido no servidor, sem passar do falta pagar; cliente sem "a combinar"; manual §42 | S cliente pendente sem abater; S equipe confirmado abatendo; 401; ALHEIO ⇒ 403; 404 pedido; valor zero ⇒ 400; acima do devido ⇒ 422 `PAGAMENTO_VALOR_INVALIDO`; pedido cancelado recusado | Passo 8 R2 |
| POST   | `/api/orders/:id/payments/:paymentId/confirm` | equipe                                                          | Confirmar é ato da equipe; recalcula status/carimbos/prazo pela soma confirmada; manual §42 | S atendente/designer/admin confirmam e status sobe de faixa; 401; 403-cliente inclusive dono; 404 pedido/pagamento (`PAGAMENTO_NAO_ENCONTRADO`); já confirmado ⇒ 422 `PAGAMENTO_JA_CONFIRMADO`; estornado ⇒ 422 `PAGAMENTO_JA_ESTORNADO` | Passo 8 R2 |
| POST   | `/api/orders/:id/payments/:paymentId/reverse` | equipe                                                          | Estorno do confirmado sai da conta sem apagar histórico, com quem/quando e nota; **recusa** do pendente informado idem, sem contar como pago e liberando informar de novo; status/carimbos/prazo recalculam; manual §42/§43 | S equipe estorna e falta pagar volta; S equipe recusa informado e cliente informa de novo; histórico preservado; 401; 403-cliente inclusive dono; 404; já estornado ⇒ 422 `PAGAMENTO_JA_ESTORNADO` | Passo 8 R2/R3 |
| GET    | `/api/storage/status`                    | todos logados (código atual não restringe)                           | Avisa se o armazenamento (R2) está disponível; `AGENTS.md` regra 28, manual §28. **Confirmar com a Suelen:** cliente pode ver esse status, ou é só equipe?                                                                                                                    | S com e sem armazenamento (`disponivel` true/false); 401 visitante; caso do cliente conforme decisão dela                                                                                                                                                                                                                                                                                                                         | Rodada 2 |
| GET    | `/api/clients`                           | equipe                                                               | Clientes agregados por pedidos (tela Clientes); ficha de funcionário fora; `AGENTS.md` regra 25, manual §24                                                                                                                                                                   | S equipe lista agregados; 401; 403-cliente; funcionário não aparece como cliente                                                                                                                                                                                                                                                                                                                                                  | Rodada 2 |
| GET    | `/api/summary`                           | equipe                                                               | Resumo do painel agregado no banco; `AGENTS.md` regras 6/18                                                                                                                                                                                                                   | S equipe vê resumo (inclusive atrasados/status personalizados); 401; 403-cliente                                                                                                                                                                                                                                                                                                                                                  | Rodada 2 |

### 7.6 Aparência, pontos de retirada e clientes — `config.routes.ts` (17 rotas) · Rodada 3 + Rodada 6

| Método | Rota                              | Perfis permitidos                                                            | Regra (referência)                                                                                                                                                                                                                                                                                                                       | Casos                                                                                                                                                            | Status    |
| ------ | --------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| GET    | `/api/appearance`                 | visitante e todos                                                            | Vitrine/aparência pública somente leitura; só admin personaliza; `AGENTS.md` regras 13/16/22, manual §16/§22                                                                                                                                                                                                                             | S visitante vê aparência com defaults; S logado igual; DTO sem campo interno                                                                                     | Rodada 3 |
| PUT    | `/api/appearance`                 | admin                                                                        | PUT parcial só admin; Personalizar nunca quebra; `AGENTS.md` regras 13/16/22, `docs/REGRAS.md` regra 2                                                                                                                                                                                                                                   | S admin salva parcial mantendo o resto; 401; 403-atendente/designer/cliente; 400 inválido (tetos de vitrine/banner) sem apagar o que já estava salvo             | Rodada 3 |
| GET    | `/api/appearance/restore-backup` | admin | Status da cópia de segurança da restauração, sem expor conteúdo; só adm; manual §56 | S adm vê sim/não + data; 401; 403-atendente/designer/cliente | Rodada 6 |
| POST   | `/api/appearance/restore-default` | admin | Restaura todo o visual ao padrão guardando antes a cópia da tela/salva; avisos/pontos preservados; manual §56 | S adm restaura completo; 401; 403 demais perfis; 400 aparência da tela incompleta/inválida sem mudar nada | Rodada 6 |
| POST   | `/api/appearance/restore-backup` | admin | Desfaz a restauração pela cópia guardada e limpa a cópia; manual §56 | S adm desfaz exato; sem cópia ⇒ 409 `APARENCIA_SEM_COPIA_RESTAURACAO`; 401; 403 demais perfis | Rodada 6 |
| GET    | `/api/appearance/images/:destino` | visitante só `logo`, `banner` e `vitrine-*`; logado, qualquer destino válido | Imagem da vitrine pública somente leitura; teto/validação na escrita; `AGENTS.md` regras 19/22, manual §18/§22. **Confirmar com a Suelen:** cliente/atendente/designer logados podem ler imagem de destino não público (ex.: `vitrine-cat-*` fora do padrão público), ou a leitura deveria ser só dos destinos públicos para todo mundo? | S visitante lê logo/banner/vitrine; S logado lê destino válido; destino inválido ⇒ `IMAGEM_NAO_ENCONTRADA`; sem imagem ⇒ 404; `ETag`/`If-None-Match` ⇒ 304       | Rodada 3 |
| PUT    | `/api/appearance/images/:destino` | admin                                                                        | Só admin troca logo/banner/vitrine; imagem do aparelho com teto de 180 KiB e validação por conteúdo; `AGENTS.md` regras 13/19/22                                                                                                                                                                                                         | S admin envia e URL pública volta; 401; 403-atendente/designer/cliente; destino inválido ⇒ erro; imagem grande/inválida ⇒ códigos `IMAGEM_*`; 400 inválido       | Rodada 3 |
| DELETE | `/api/appearance/images/:destino` | admin                                                                        | Só admin remove imagem da aparência; `AGENTS.md` regras 13/19                                                                                                                                                                                                                                                                            | S admin remove e leitura passa a 404; 401; 403-atendente/designer/cliente; destino inválido ⇒ erro                                                               | Rodada 3 |
| GET    | `/api/appearance/editor` | `site.personalizar` | Editor visual: publicado, rascunho, alterações por área e últimas 20 versões; manual §66 | S adm/perfil personalizado abre; 401 visitante; 403 atendente/designer/cliente sem permissão | Fase 4 |
| PUT    | `/api/appearance/draft` | `site.personalizar` | Salva rascunho sem vazar p/ visitante/cliente; avisos publicados preservados; manual §66 | S salva e público não muda; 401; 403 sem permissão; 400 inválido nomeando campo | Fase 4 |
| POST   | `/api/appearance/draft/publish` | `site.personalizar` | Publica o rascunho, registra versão e limpa o rascunho; manual §66 | S publica e público muda; sem rascunho ⇒ 409 `APARENCIA_SEM_RASCUNHO`; 401; 403 sem permissão | Fase 4 |
| DELETE | `/api/appearance/draft` | `site.personalizar` | Descarta o rascunho sem tocar o publicado; manual §66 | S descarta e público intacto; 401; 403 sem permissão | Fase 4 |
| GET    | `/api/appearance/versions` | `site.personalizar` | Últimas 20 versões publicadas com autor/data/origem e marca da atual; manual §66 | S lista com teto de 20; 401; 403 sem permissão | Fase 4 |
| POST   | `/api/appearance/versions/:id/restore` | `site.restaurar_padrao` | Volta uma versão, descarta o rascunho e registra nova versão; manual §66 | S volta e público restaura; inexistente ⇒ 404 `APARENCIA_VERSAO_NAO_ENCONTRADA`; 401; 403 só com `site.personalizar` | Fase 4 |
| GET | `/api/data/exports/products` | `dados.exportar` | Produtos CSV/JSON completos, download protegido e registrado; manual §67 | S confere arquivo × banco; 401 visitante; 403 sem permissão | Fase 4 |
| GET | `/api/data/exports/orders` | `dados.exportar` | Pedidos CSV com período/colunas e registro; manual §67 | S período/colunas; 401; 403; 400 coluna/período inválido | Fase 4 |
| GET | `/api/data/exports/customers` | `dados.exportar` | Clientes CSV com período/colunas e registro; manual §67 | S ficha+conta; 401; 403; 400 inválido | Fase 4 |
| GET | `/api/data/history` | `dados.exportar` ou `dados.importar` | Histórico sem conteúdo do arquivo; manual §67 | S lista quem/quando; 401; 403 sem permissão | Fase 4 |
| POST | `/api/data/imports/products/preview` | `dados.importar` | Prévia entra/atualiza/recusa sem gravar; manual §67 | S duplicado/errado nomeia linha/campo; 401; 403 | Fase 4 |
| POST | `/api/data/imports/products/confirm` | `dados.importar` | Confirma mesmo arquivo; novo inativo; preço exige confirmação; manual §67 | S cria/atualiza; 409 prévia diferente/preço; 422 com recusas | Fase 4 |
| GET | `/api/integrations` | `integracoes.gerenciar` (sensível, só admin) | Lista webhooks, entregas recentes e chaves sem segredo/hash; manual §68 | S adm lista; 401 visitante; 403 equipe/cliente e perfil personalizado com a permissão gravada | Fase 4 |
| POST | `/api/integrations/webhooks` | `integracoes.gerenciar` (sensível, só admin) | Cria webhook HTTPS público e devolve o segredo uma vez; interno recusa; manual §68 | S 201 com segredo uma vez; 422 `WEBHOOK_URL_INVALIDA` interno/http/metadata; 401; 403 sem permissão | Fase 4 |
| PATCH | `/api/integrations/webhooks/:id` | `integracoes.gerenciar` (sensível, só admin) | Edita nome/URL/eventos e ativa/desativa; manual §68 | S edita/desativa; 401; 403; 404 inexistente; 422 URL interna | Fase 4 |
| DELETE | `/api/integrations/webhooks/:id` | `integracoes.gerenciar` (sensível, só admin) | Exclui o webhook; entregas registradas ficam; manual §68 | S exclui; 401; 403; 404 inexistente | Fase 4 |
| POST | `/api/integrations/webhook-deliveries/:id/resend` | `integracoes.gerenciar` (sensível, só admin) | Reenvia entrega não enviada sem duplicar a linha; manual §68 | S reenvia e estado confere; 401; 403; 404 inexistente | Fase 4 |
| POST | `/api/integrations/api-keys` | `integracoes.gerenciar` (sensível, só admin) | Cria chave somente leitura por escopo e devolve uma vez; manual §68 | S 201 com chave uma vez; 401; 403 sem permissão; 400 escopo inválido | Fase 4 |
| DELETE | `/api/integrations/api-keys/:id` | `integracoes.gerenciar` (sensível, só admin) | Revoga a chave na hora; manual §68 | S revoga e leitura passa a 401; 401; 403; 404 inexistente | Fase 4 |
| GET | `/api/integrations/data/products` | chave `X-Api-Key` com `produtos.ler` | Leitura de produtos sem chave interna; manual §68 | S com escopo lê; sem/errada/revogada 401 `CHAVE_API_INVALIDA`; sem escopo 403; limite 429 | Fase 4 |
| GET | `/api/integrations/data/orders` | chave `X-Api-Key` com `pedidos.ler` | Leitura mínima de pedidos, sem documento/contato; manual §68 | S com escopo lê; 401 sem chave; 403 sem escopo; escrita não existe | Fase 4 |
| GET | `/api/data/marketplace/olx/preview` | `dados.exportar` | Conferência do feed: preço do catálogo, entra/fora com motivo; manual §69 | S unidade/m² e faixa vigente; inativo/sem foto/sem preço fora; 401; 403 sem permissão | Fase 4 |
| PUT | `/api/data/marketplace/olx/config` | `dados.exportar` | Salva seleção/ajuste do feed e devolve nova conferência; manual §69 | S persiste seleção/ajuste; produto inexistente 400 nomeando; 401; 403 | Fase 4 |
| POST | `/api/data/marketplace/olx/export` | `dados.exportar` | Baixa CSV/JSON só do arquivo conferido (hash) e registra; manual §69 | S CSV/JSON só com quem entra; hash velho 409; 401; 403 | Fase 4 |
| GET | `/api/integrations/data/customers` | chave `X-Api-Key` com `clientes.ler` | Leitura mínima de clientes (nome/WhatsApp); manual §68 | S com escopo lê; 401 sem chave; 403 sem escopo | Fase 4 |
| GET | `/api/installation` | visitante | Identidade pública mínima, sem token/remetente operacional; manual §70 | S neutro ou retrato; sem CardGraf em instalação nova | Fase 5 |
| GET | `/api/installation/settings` | `site.identidade` (sensível, só admin) | Configuração completa da instalação; manual §70 | S adm lê; 401 visitante; 403 equipe/cliente | Fase 5 |
| PUT | `/api/installation` | `site.identidade` (sensível, só admin) | Salva identidade validando URL/WhatsApp/Instagram/fuso/prefixo; manual §70 | S adm salva; 400 nomeando campo; 401; 403 | Fase 5 |
| GET | `/api/installation/icon.svg` | visitante | Favicon/ícone dinâmico por iniciais; manual §70 | S SVG + content-type; sem marca de outra gráfica | Fase 5 |
| GET | `/api/installation/manifest.webmanifest` | visitante | Manifest dinâmico da instalação; manual §70 | S JSON manifest + content-type; nome da instalação | Fase 5 |
| GET    | `/api/appearance/draft/images/:destino` | só com token de prévia do rascunho | Imagem do rascunho invisível sem token; cache privado; manual §66 | S com token lê PNG; sem token/token errado ⇒ 404; após publicar o token não vale | Fase 4 |
| GET    | `/api/pickup-points`              | visitante e todos (ativos); `todos=1` só admin                               | Balcões ativos são vitrine do rodapé; lista completa só da admin; `AGENTS.md` regra 29, manual §29                                                                                                                                                                                                                                       | S visitante vê só ativos; S admin com `todos=1` vê inativos também; atendente/designer/cliente com `todos=1` continuam só com ativos; token inválido ⇒ visitante | Rodada 3 |
| POST   | `/api/pickup-points`              | admin                                                                        | Criar ponto é só da administradora; `AGENTS.md` regra 29, manual §29                                                                                                                                                                                                                                                                     | S admin cria; 401; 403-atendente/designer/cliente (`SEM_PERMISSAO`); 400 inválido                                                                                | Rodada 3 |
| PATCH  | `/api/pickup-points/:id`          | admin                                                                        | Editar/ativar/desativar ponto é só da administradora; `AGENTS.md` regra 29                                                                                                                                                                                                                                                               | S admin edita e desativa (some da lista pública); 401; 403-atendente/designer/cliente; 404; 400 inválido                                                         | Rodada 3 |
| DELETE | `/api/pickup-points/:id`          | admin                                                                        | Excluir ponto é só da administradora; `AGENTS.md` regra 29                                                                                                                                                                                                                                                                               | S admin exclui; 401; 403-atendente/designer/cliente; 404                                                                                                         | Rodada 3 |
| GET    | `/api/customers`                  | equipe                                                                       | Fichas de cliente; funcionário fora; `?selecionavel=1` exclui arquivado; `AGENTS.md` regras 25/32, manual §24/§32                                                                                                                                                                                                                        | S equipe lista; S `selecionavel=1` sem arquivado; 401; 403-cliente; ficha ligada a funcionário não aparece                                                       | Rodada 3 |
| POST   | `/api/customers/:id/reativar`     | admin                                                                        | Reativar cliente arquivado é só da administradora; `AGENTS.md` regra 32, manual §32                                                                                                                                                                                                                                                      | S admin reativa e volta p/ seleção; 401; 403-atendente/designer/cliente; 404                                                                                     | Rodada 3 |
| GET    | `/api/customers/:id`              | equipe                                                                       | Detalhe da ficha p/ equipe; manual §24 (Clientes → pedidos)                                                                                                                                                                                                                                                                              | S equipe vê; 401; 403-cliente (inclusive o próprio cliente da ficha); 404                                                                                        | Rodada 3 |
| POST   | `/api/customers`                  | equipe                                                                       | Equipe cadastra cliente de balcão; manual §24                                                                                                                                                                                                                                                                                            | S admin/atendente/designer criam; 401; 403-cliente; 400 inválido                                                                                                 | Rodada 3 |
| PATCH  | `/api/customers/:id`              | equipe                                                                       | Equipe edita ficha de cliente; manual §24                                                                                                                                                                                                                                                                                                | S equipe edita parcial; 401; 403-cliente; 404; 400 inválido                                                                                                      | Rodada 3 |

### 7.7 Notificações — `notifications.routes.ts` (6 rotas) · Rodada 3

| Método | Rota                              | Perfis permitidos                      | Regra (referência)                                                                                                                              | Casos                                                                                                                                                                                  | Status    |
| ------ | --------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| GET    | `/api/notifications`              | todos logados, só as próprias          | Uma linha por destinatário; cliente só os próprios eventos, equipe nos de pedido; sem duplicar (`dedupe_key`); `AGENTS.md` regra 15, manual §15 | S cada perfil vê só as suas, paginado, com `unreadCount`; ALHEIO: notificação de outro não aparece; 401; query inválida ⇒ 400; repetir a leitura não duplica; listar/contar NÃO geram aviso de atrasado (quem gera é o Cron de 30 min — Passo 10, Rodada A) | Rodada 3 |
| GET    | `/api/notifications/unread-count` | todos logados, só as próprias          | Contagem leve do sininho; manual §15                                                                                                            | S conta só as próprias não lidas; 401                                                                                                                                                  | Rodada 3 |
| PATCH  | `/api/notifications/:id/read`     | todos logados, só as próprias          | Marcar lida é do dono da notificação; manual §15/§27                                                                                            | S dono marca e contador cai; ALHEIO ⇒ 404 (não vaza existência); 401; 404 inexistente                                                                                                  | Rodada 3 |
| POST   | `/api/notifications/read-all`     | todos logados, só as próprias          | Marcar todas as próprias como lidas; manual §15                                                                                                 | S marca só as próprias e contador zera; notificações de outro intactas; 401                                                                                                            | Rodada 3 |
| DELETE | `/api/notifications/read`         | todos logados, só as próprias já lidas | “Limpar lidas”: apaga só lidas do próprio usuário; não lidas e contador preservados; `AGENTS.md` regra 27, manual §27                           | S apaga lidas e mantém não lidas/contador; lidas de outro intactas; 401                                                                                                                | Rodada 3 |
| DELETE | `/api/notifications/:id`          | todos logados, só a própria já lida    | Remover individual só de já lida do próprio usuário; não lida ⇒ `NOTIFICACAO_NAO_LIDA`, alheia ⇒ 404; `AGENTS.md` regra 27, manual §27          | S dono remove lida; não lida ⇒ `NOTIFICACAO_NAO_LIDA`; ALHEIO ⇒ 404; 401; 404 inexistente                                                                                              | Rodada 3 |

### 7.8 CEP — `cep.routes.ts` (1 rota) · Rodada 3

| Método | Rota            | Perfis permitidos | Regra (referência)                                                                                                                                                                                                          | Casos                                                                                                                                                                                                                 | Status    |
| ------ | --------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| GET    | `/api/cep/:cep` | todos logados     | CEP via ViaCEP no servidor com BrasilAPI de reserva; erros `CEP_*`; `AGENTS.md` regras 17/20, manual §16/§19. Nos testes, a consulta externa é substituída por resposta falsa (o que se testa é a rota/regra, não o ViaCEP) | S devolve endereço normalizado; 401 visitante; CEP malformado ⇒ 400 `CEP_INVALIDO`; não encontrado ⇒ 404 `CEP_NAO_ENCONTRADO`; serviços fora ⇒ 502 `CEP_INDISPONIVEL`; reserva funciona quando a primeira fonte falha | Rodada 3 |

### 7.9 Saúde — `app.ts` (1 rota) · Rodada 1

| Método | Rota          | Perfis permitidos | Regra (referência)              | Casos                                           | Status   |
| ------ | ------------- | ----------------- | ------------------------------- | ----------------------------------------------- | -------- |
| GET    | `/api/health` | visitante e todos | Saúde da API pública com versão/schema/instalação; manual §8/§71 | S visitante responde `{ ok: true, systemVersion, schemaVersion, installationId }` sem dado comercial | Rodada 1 |

### 7.10 Acabamentos — `finishes.routes.ts` (6 rotas) · Fase 1, Rodada 8B

| Método | Rota                       | Perfis permitidos        | Regra (referência)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Casos                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status    |
| ------ | ------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| GET    | `/api/finishes`            | admin                    | Cadastro reutilizável só da administradora em Produtos/Tabela; estrutura vazia sem seed (6A), preços só do painel (7A); manual §59                                                                                                                                                                                                                                                                                                                                                                                                                                      | S lista ativos/inativos com nome/descrição/foto/cobrança/preço/prazo/quantidade própria/ordem, sem `photoKey`; 401 visitante; 403-atendente, 403-designer, 403-cliente                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Rodada 8B |
| POST   | `/api/finishes`            | admin                    | Criar exige `priceCents` (zero só explícito, nenhum grátis inventado); cobrança linha/unidade/m2/pedido; quantidade própria com mínimo/máximo/padrão coerentes; manual §59                                                                                                                                                                                                                                                                                                                                                                                          | S 201 cria e devolve o acabamento; 401; 403-atendente/designer/cliente sem gravar; 400 sem preço, preço negativo, nome vazio, cobrança inválida e quantidade incoerente, nomeando o campo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Rodada 8B |
| PATCH  | `/api/finishes/:id`        | admin                    | Editar cadastro (nome/descrição/foto/ativo/ordem/cobrança/preço/prazo/quantidade) sem alterar retrato de pedido antigo; manual §59                                                                                                                                                                                                                                                                                                                                                                                                                                     | S edita e a leitura seguinte confere; desativar tira das novas escolhas e preserva pedido antigo; 401; 403-atendente/designer/cliente; 400 inválido nomeando o campo; 404 inexistente                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Rodada 8B |
| DELETE | `/api/finishes/:id`        | admin                    | Excluir é desativação segura (some das novas escolhas, histórico/retrato preservados); manual §59                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | S desativa e devolve o acabamento inativo; escolha já no carrinho fica visível fora do total e bloqueia até remover/trocar; pedido antigo intacto; 401; 403-atendente/designer/cliente; 404 inexistente                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Rodada 8B |
| POST   | `/api/finishes/:id/photo`  | admin                    | Foto do acabamento no R2 (campo form-data `arquivo`), servida pela rota pública sem expor a chave interna; manual §59                                                                                                                                                                                                                                                                                                                                                                                                                                                 | S envia imagem real e `photoUrl` passa a apontar p/ a rota da foto; 401; 403-atendente/designer/cliente sem gravar; 400 arquivo inválido/ausente; 404 inexistente                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Rodada 8B |
| GET    | `/api/finishes/:id/photo`  | visitante e todos        | Foto pública p/ o catálogo do visitante (preços públicos vêm no produto vinculado); manual §59                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | S visitante recebe a imagem com Content-Type; 404 sem foto/inexistente, sem vazar `photoKey`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Rodada 8B |

Vínculo com produto/variação e escolha no item não têm rota própria:
entram em `PATCH /api/products/:id` (campo `finishes`, lista substitui
os vínculos; preço sobrescrito, obrigatório, seleção única/múltipla
com grupo, ativo, ordem; variação substitui o produto) e em
`POST /api/orders` (item com `finishes: [{ finishId,
quantityPerUnit? }]`, preço recalculado no servidor, cobrança
base/faixa → acabamentos fora da faixa/desconto geral → arte,
`chargedOnce` na cobrança por pedido repetida e prazo pelo maior
adicional), cobertos nos casos dessas rotas e em
`integracao/fase1-rodada8b.test.ts`.

### 7.12 Permissões por perfil — Fase 3, Rodada 3A (4 rotas)

| Método | Rota | Perfis permitidos | Regra (referência) | Casos | Status |
| ------ | ---------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------ |
| GET | `/api/access-profiles` | `pessoas.ver_perfis` | Lista sistema/personalizados, permissões e contagem; manual §63 | S lista seed 40/20/20/0; 401 visitante; 403 atendente/designer/cliente no seed | Fase 3 |
| GET | `/api/access-profiles/audit` | `pessoas.ver_perfis` | Histórico antes/depois sem senha/segredo | S lê criar/editar/atribuir; 401; 403 sem permissão | Fase 3 |
| POST | `/api/access-profiles` | `pessoas.gerenciar_permissoes` | Criar clonando perfil da equipe; cliente não clona | S clona atendente; 401; 403 demais; nome repetido 409 | Fase 3 |
| PATCH | `/api/access-profiles/:id` | `pessoas.gerenciar_permissoes` | Renomear/descrever/desativar personalizado e editar permissões; sistema protegido e cliente fixo | S edita e vale logado; 401; 403 demais; cliente 400; anti-lockout | Fase 3 |

A matriz completa das 121 rotas fica em
`integracao/permissoes-rotas.ts` e o teste falha se rota nova entrar
sem permissão granular ou regra fixa nomeada. Equivalência inicial,
perfil personalizado pela API direta, sensível não delegada, tirar
permissão com token antigo e anti-lockout estão em
`integracao/fase3-rodada3a.test.ts`.

### 7.13 Senha temporária e recibo assinado — Fase 3, Rodada 3B (6 rotas)

| Método | Rota                                   | Perfis permitidos                                               | Regra (referência)                                                                                                | Casos                                                                                                                                                                                                                 | Status |
| ------ | -------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| POST   | `/api/users/:id/reset-password`        | administradora (`pessoas.redefinir_senha` + gerenciar usuários) | Identidade confirmada + motivo, temporária, sessões revogadas, troca obrigatória, auditoria sem senha; manual §64 | S redefine e avisa sem senha; 401 visitante; 403 atendente/designer/cliente/outra adm na principal; 400 sem identidade/motivo; token antigo cai; troca obrigatória barra o resto com 403 próprio e libera após trocar | Fase 3 |
| POST   | `/api/orders/:id/deliver`              | equipe (`pedidos.alterar_status`)                               | Entrega com recebedor + assinatura, documento só mascarado, recibo automático idempotente; manual §64             | S entrega e gera v1; repetir mesma chave devolve o mesmo; concorrência não duplica; 401; 403 cliente; 400 assinatura vazia/sem recebedor; cancelado recusa; PATCH genérico p/ entregue recusa                         | Fase 3 |
| GET    | `/api/orders/:id/receipt`              | dono ou equipe autorizada                                       | Resumo vigente + histórico, sem R2/assinatura crua/documento completo                                             | S dono/equipe; 401; 403 outro cliente; pedido sem recibo = null; inexistente 404                                                                                                                                      | Fase 3 |
| GET    | `/api/orders/:id/receipt/download`     | dono ou equipe (`pedidos.recibo_gerar`)                         | PDF exato com hash conferido e headers privados                                                                   | S baixa v1/versão histórica com ETag/nome sanitizado; 401; 403 outro cliente/equipe sem permissão; sem recibo 404                                                                                                     | Fase 3 |
| POST   | `/api/orders/:id/receipt/resend-email` | equipe (`pedidos.recibo_enviar`)                                | Nova tentativa registrada, dedupe novo, sem fingir envio                                                          | S enfileira/registra; canal desligado/sem LGPD/sem e-mail verificado = não enviado com motivo; 401; 403 cliente/sem permissão                                                                                         | Fase 3 |
| POST   | `/api/orders/:id/receipt/versions`     | equipe (`pedidos.recibo_gerar`)                                 | Correção com motivo + nova assinatura cria versão nova e preserva anterior                                        | S cria v2 e v1 vira substituída; 401; 403 cliente/sem permissão; 400 sem motivo/assinatura; PDF antigo intacto                                                                                                        | Fase 3 |

Casos em `integracao/fase3-rodada3b.test.ts`, incluindo canal de
recuperação desligado/ativo/falha e estrito (WhatsApp sem número não
cai p/ e-mail), código de recuperação, conta criada pela adm
temporária, PATCH geral recusando `password`, auditoria de senha só
p/ quem pode redefinir, PDF/hash/R2, e-mail do recibo com dedupe/
reenvio sem mensagem real no dev e pedido antigo entregue sem
inventar data/recebedor. O helper `criarPerfil` cumpre a troca
obrigatória e devolve sessão liberada, sem atalho no servidor.

### 7.11 Abandonados e recuperação — Fase 2, 4.5/4.6 (4 rotas)

| Método | Rota | Perfis permitidos | Regra (referência) | Casos | Status |
| ------ | ----------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ------ |
| GET | `/api/recovery-settings` | admin | Configuração da recuperação no Personalizar, chave própria com marco de estreia; manual §62 | S lê interruptor/texto/marco; 401 visitante; 403 atendente/designer/cliente | Fase 2 |
| PUT | `/api/recovery-settings` | admin | Editar texto preserva o marco; desligar preserva e religar reinicia; só variáveis `{nome}`/`{codigo}`/`{valor}`/`{link}` | S salva e relê; 401; 403 demais perfis; 400 variável desconhecida nomeando o campo; restaurar visual não apaga | Fase 2 |
| POST | `/api/orders/:id/recover-abandoned` | admin | Recuperar abandonado registra quem/quando e reinicia o relógio; manual §62 | S volta à lista principal; 401; 403 atendente/designer/cliente; 422 `PEDIDO_NAO_ABANDONADO` se não estiver abandonado | Fase 2 |
| PATCH | `/api/orders/:id/recovery-opt-out` | equipe | Não enviar recuperação por pedido ou por cliente (ficha+conta), registrado e reversível | S registra/desfaz nos dois escopos; 401 visitante; 403 cliente | Fase 2 |

A listagem `GET /api/orders` também cobre `clientStatus`
(Recebido/Arte/Produção/Pronto/Entregue/Cancelado no servidor) e
`abandonados=1` (bloco da equipe com `abandonadosTotal`, fora da lista
principal), nos casos de `integracao/fase2-status-recuperacao.test.ts`
(6 de integração + 13 unitários em `fase2-status-recuperacao.test.ts`:
filtro/DTO sem vazamento, bloco/recuperar/permissões, configuração/
marco/restaurar visual, opt-out, Cron com dedupe/canal desligado sem
mensagem real e revalidação antes do envio).

Correção 27/12/2026 (manual §65): regressão do e-mail do cliente
cadastrado em `fase3-rodada3b.test.ts` — equipe selecionando
cadastrado grava retrato/vínculo e e-mail explícito não é
sobrescrito; pedido antigo só com ficha resolve e-mail/destino do
recibo pela conta (sem `SEM_CONTA_CLIENTE`); balcão sem conta fica
sem destino com motivo claro. Unitário
`recibo-email-mensagem.test.ts` garante motivo traduzido sem
código técnico nem `[object Object]`. Integração com **195
testes** em 23 arquivos e `npm run check` com **551 testes** em
59 arquivos; nenhum `it.fails` novo.

## 8. Erros conhecidos (`it.fails`)

Quando um teste de integração mostra o código quebrando uma regra, o
caso entra como `it.fails` e ganha uma linha aqui: rota, regra quebrada
(referência), o que acontece hoje e desde quando. Nunca apagar a linha
nem afrouxar o teste sem a correção (ou sem a Suelen mudar a regra por
escrito). Correção é rodada própria, com o OK dela — a Rodada 1 só
listou, não corrigiu código do sistema. A Rodada 2 também só listou
(itens 4–9) e a Rodada 3 idem (item 10, da decisão da dona), sem
corrigir código. **Correções (com OK da dona, 14/12/2026):** Rodada 1
de correções (segurança e permissão) corrigiu os itens **1, 2 e 3** e a
Rodada 2 de correções (pedido só aceita o que existe) corrigiu os itens
**4, 5 e 6** e a Rodada 3 de correções (pedido fechado não reabre
sozinho) corrigiu os itens **7, 8 e 9** e a Rodada 4 de correções
(status do valor manual) corrigiu o item **10** — os `it.fails`
viraram testes normais valendo e a **lista de erros conhecidos ficou
zerada** (nenhum `it.fails` restante).

| #   | Rota                                     | Regra                                                                                                 | O que acontece hoje                                                                                                                                                                                      | Desde                 |
| ----- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| ~~1~~ | ~~`POST /api/me/lgpd-accept`               | Dados inválidos ⇒ 400 `VALIDACAO` nomeando o campo (convenção DTO, manual §30)                        | A rota engole o erro de validação (`.catch`) e registra o aceite mesmo com corpo inválido (ex.: `version` numérica), respondendo 200~~ | **CORRIGIDO** na Rodada 1 de correções (14/12/2026) |
| ~~2~~ | ~~`PATCH /api/users/:id`                   | Cliente nunca pode excluir (`canDelete` forçado na criação; `AGENTS.md` regras 2/25)                  | O PATCH da adm aceita `canDelete: true` para cliente e grava — a criação força `false`, a edição não~~ | **CORRIGIDO** na Rodada 1 de correções (14/12/2026) |
| ~~3~~ | ~~`PATCH /api/users/:id` (troca de perfil) | Permissão segue o perfil atual; designer = atendente, cliente não usa o painel (`AGENTS.md` regra 25) | Rebaixar atendente para cliente não revoga o token antigo: ele segue com permissão de atendente até expirar (7 dias), porque a sessão só confere existência + `session_version`, e o perfil vem do token~~ | **CORRIGIDO** na Rodada 1 de correções (14/12/2026) |

| ~~4~~ | ~~`POST /api/orders` | Catálogo só mostra produto ativo; produto desativado não está à venda (`listarAtivos`, manual §17) | Pedido com produto inativo é aceito (201) chamando a API direto, mesmo fora do catálogo~~ | **CORRIGIDO** na Rodada 2 de correções (14/12/2026): 422 `PRODUTO_INATIVO`, sem criar pedido |
| ~~5~~ | ~~`POST /api/orders` | Tamanho/cores/variação são as opções cadastradas do produto, com fator/preço próprios (`AGENTS.md` regras 12/14) | Tamanho, cores ou variação fora das opções são aceitos com fator 1 (preço-base), em vez de recusados~~ | **CORRIGIDO** na Rodada 2 de correções (14/12/2026): 422 `OPCAO_PRODUTO_INVALIDA` no servidor |
| ~~6~~ | ~~`PATCH /api/orders/:id` | Registro inexistente ⇒ 404/400 com código, nunca 500 (convenção da seção 4) | `status: "custom:999999"` estoura a chave estrangeira no banco e responde 500 `ERRO_INTERNO`~~ | **CORRIGIDO** na Rodada 2 de correções (14/12/2026): existência conferida antes de gravar, 404 `STATUS_NAO_ENCONTRADO` |
| ~~7~~ | ~~`PATCH /api/orders/:id` | Retirada exige ponto ativo válido, igual à criação (`PONTO_RETIRADA_INVALIDO`, `AGENTS.md` regra 29) | Editar para retirada com ponto inexistente ou sem ponto é aceito (200), gravando nome do ponto vazio~~ | **CORRIGIDO** na Rodada 3 de correções (14/12/2026): estado final validado antes de gravar; ponto inexistente/inativo ou retirada sem ponto ⇒ 422 `PONTO_RETIRADA_INVALIDO`, sem alterar o pedido; voltar para entrega limpa ponto/nome |
| ~~8~~ | ~~`POST /api/orders/:id/approve` | Fluxo não volta de etapa depois de entregue; reaprovar preserva aprovação/prazo (manual §21/§23) | Aprovar arte de pedido já entregue volta o status para `arte_aprovada`~~ | **CORRIGIDO** na Rodada 3 de correções (14/12/2026): entregue/cancelado ⇒ 422 `PEDIDO_ENCERRADO` antes de gravar, sem voltar etapa nem trocar quem/quando aprovou |
| ~~9~~ | ~~`POST /api/orders/:id/art-service` | Contratar arte é do fluxo de compra/produção; pedido cancelado não gera cobrança nova (manual §25) | Contratar arte em pedido cancelado soma R$ 40,00 e volta o pedido para `pedido_em_verificacao`~~ | **CORRIGIDO** na Rodada 3 de correções (14/12/2026): cancelado/entregue ⇒ 422 `PEDIDO_ENCERRADO`, sem somar arte, sem mudar total/status |
| ~~10~~ | ~~`POST /api/orders` (valor manual) | Decisão da dona em 14/12/2026: manual zerado/parcial abaixo de 50% nasce em `pagamento_pendente_aprovacao` (`docs/REGRAS.md` regra 18, manual §19.4) | O código (`statusInicialPedido`) ainda nasce em `aguardando_pagamento` para zerado/parcial abaixo de 50%~~ | **CORRIGIDO** na Rodada 4 de correções (14/12/2026): servidor, espelho da tela e notificação alinhados; manual ≥50% em verificação, arte contratada sempre em verificação, pago 50%/pago inalterados |

**Erros conhecidos de cota (Passo 10, medidos no dev em 15/12/2026,
sem `it.fails` porque CPU/cota não se provam no SQLite local):**
(1) CPU do login p50 de 39,7 ms, acima dos 10 ms/invocação do plano
gratuito (PBKDF2 de 100 mil iterações; 0 erros na medição, mas sem
folga) — a Rodada D (16/12/2026, só no dev) manteve as 100 mil
iterações de propósito (não enfraquecer a senha para caber na cota),
versionou o hash e limitou as tentativas (só falhas por conta/IP,
atraso progressivo com teto, contador V16); a CPU por login segue a
mesma, o que cai é a quantidade de tentativas de um atacante; (2) ~~sininho a 120 requisições/hora por usuário e cada poll
gerando avisos de atrasados~~ **CORRIGIDO na Rodada A do Passo 10
(16/12/2026, só no dev)**: polling ~60 s equipe / ~120 s cliente com
jitter ±20%, pausa real com aba escondida, poll sem retry respeitando
recuo/`Retry-After` e atrasados pelo Cron de 30 min — testes em
`sininho-passo10.test.ts` (ritmo por perfil, jitter, recuo com teto,
Retry-After em segundos/data, toast, poll sem retry em 429/rede,
listar/contar sem gerar atrasado) e integração em
`confiabilidade.test.ts` (poll não gera; Cron gera p/ equipe e dono,
contador sobe, segunda rodada não duplica); assets da tela pelo
Worker **corrigidos na Rodada B (16/12/2026, só no dev)**:
`run_worker_first = ["/api/*"]` + `_headers` (cache imutável só em
`/assets/*`, index revalidando, `nosniff`), guarda em
`assets-borda-passo10.test.ts` e Content-Type/cache conferidos no
dev pela fumaça; (3) retry de GET em 429
amplifica consumo ignorando `Retry-After` (o poll do sininho saiu
dele na Rodada A; demais leituras continuam); (4) rate limit de 600/min não protege a cota diária;
(5) ~~imagens de aparência com órfãos sem coleta e 304 após
ler/decodificar a linha grande do D1~~ **CORRIGIDO na Rodada C do
Passo 10 (16/12/2026, só no dev)**: arquivo no R2, ponteiro em
`settings`, migração conferida das 4 imagens do dev, órfãs coletadas
ao salvar a aparência e 304 sem baixar do R2 — testes em
`imagens-r2-passo10.test.ts` e imagens na fumaça; (6) notificações lidas antigas nunca são
apagadas. Tabela de medições e propostas no manual §45; correção só
em rodada própria com OK da Suelen.

## 9. Dúvidas marcadas “confirmar com a Suelen”

Permissões que o código atual permite, mas a regra escrita não deixa
claro se é o desejado. Até ela decidir, nenhum teste fixa esse
comportamento como certo:

1. ~~`POST /api/auth/me/email-change` — quem pode trocar o próprio
   e-mail?~~ **Resolvida em 15/12/2026:** só a administradora altera
   e-mail já cadastrado; os demais só adicionam o primeiro, uma vez, com
   código. Interpretação do "adicionar o primeiro" registrada no
   `docs/REGRAS.md` para ela confirmar.
2. `POST /api/me/lgpd-accept` — equipe também registra aceite LGPD por
   esta rota, ou é só cliente? (`AGENTS.md` regra 12)
3. `GET /api/products` — cliente logado recebe o DTO completo (com
   `hasTemplate`/`templateName`) igual à equipe, ou deveria receber o
   DTO público da vitrine? ([regra 18B](REFERENCIA.md#18b-visitante-só-conclui-logado))
4. `GET /api/statuses` — cliente pode listar status personalizados, ou é
   só equipe? (`AGENTS.md` regra 6)
5. `POST /api/orders/:id/art-service` — cliente pode contratar arte num
   pedido já criado, ou só na finalização da compra? (`AGENTS.md`
   regra 11)
6. `GET /api/storage/status` — cliente pode ver se o armazenamento está
   disponível, ou é só equipe? (`AGENTS.md` regra 28)
7. `GET /api/appearance/images/:destino` — logado de qualquer perfil lê
   destino não público, ou a leitura deveria ficar só nos destinos
   públicos para todo mundo? (`AGENTS.md` regras 19/22)
8. ~~Status inicial com valor manual zerado/parcial abaixo de 50%~~ —
   **decidido pela dona em 14/12/2026**: nasce em
   `pagamento_pendente_aprovacao`. Documentos corrigidos
   (`docs/REGRAS.md` regra 18, `AGENTS.md` regra 4, manual §19.4/§21.1,
   Postman) e testes ajustados para o esperado decidido; o código foi
   corrigido na Rodada 4 de correções (erro conhecido nº 10, seção 8).


## Fase 5 Rodada 5C — licença local

`integracao/fase5-rodada5c.test.ts` (6 casos): legado sem licença sem
trava e permissão 401/403; licença assinada com chave descartável,
adulterada e de outra instalação recusadas; carência mantendo
recurso pago; vencida pausando só integração nova com login, pedido
e exportação funcionando sem central; gratuito limitando equipe nova
sem bloquear cliente/pedido/exportação; relógio para trás sem
estender; sem chave pública sem trancar. Inventário: **131 rotas**.
Rotas novas: `GET /api/license` e `POST /api/license/import`.

> **Fase 5, Rodada 5E (27/12/2026):** operação/suporte/saída
> (manual §74), 7 rotas novas (**138 rotas**): `GET /api/operation`,
> `POST /api/operation/support-grants`,
> `POST /api/operation/support-grants/:id/revoke`,
> `POST /api/operation/support-access/check`,
> `POST /api/operation/exit/start`,
> `POST /api/operation/exit/export` e
> `POST /api/operation/exit/update`. Casos em
> `integracao/fase5-rodada5e.test.ts` (minuta/papéis/permissão,
> suporte revogado/expirado, exportação com contagens, checklist e
> recusa antes do prazo) e no central
> (`apps/central/src/__tests__/central-5d.test.ts`: saída só
> metadados, conteúdo recusado, prazo respeitado).

## Fase 5 Rodada 5D — painel central só de metadados

`apps/central/src/__tests__/central-5d.test.ts` (5 casos): payload
fechado recusando campo comercial extra/ausente; auth 401 sem login/
senha errada e sessão HttpOnly; cadastro + heartbeat assinado aceito,
replay 409, campo extra 400, tabelas sem orders/customers/products e
auditoria; licença preparada sem privada, registrada com assinatura
conferida, pagamento/suporte/encerrar auditados; wrangler do central
só com `CENTRAL_DB` e marcador inválido. Cliente da instalação em
`integracao/fase5-rodada5d.test.ts` (3 casos): health com heartbeat
desligado e zero rede sem ligar, payload só da lista fechada com
assinatura `hb1` conferida e ligado sem HTTPS/chave sem enviar.
Inventário da instalação segue **131 rotas** (central é app separado).
