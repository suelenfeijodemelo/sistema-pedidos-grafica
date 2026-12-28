# AGENTS.md — instruções para assistente de IA de código (Codex e similares)

Este arquivo orienta um assistente de IA de código (Codex, Muse, Cursor
etc.) a revisar, testar e evoluir o **Sistema de Pedidos CardGraf SG** sem
quebrar as regras já validadas pela dona do projeto (Suelen). Não há nenhuma
integração automática: é documentação de processo. Leia também o
[README.md](README.md), o [manual/índice](docs/MANUAL.md), a
[instalação](docs/INSTALACAO.md) e, antes de qualquer
rodada, as [regras de trabalho da Suelen](docs/REGRAS.md) — custo zero,
máximo de 3 itens por rodada, integração via `dev` e produção somente
quando ela escrever `PUBLICAR`. Se um pedido contradisser
`docs/REGRAS.md`, avise antes de executar.

## Como conduzir a rodada

1. Confirme o pedido, os limites e a autorização com Suelen. Leia a
   [governança](docs/REGRAS.md#governança-da-rodada) e as 18 regras de trabalho.
2. Confira o checkout, a referência remota de `dev` e os commits paralelos.
   Registre o SHA inicial. Preserve o trabalho alheio e comunique sobreposições.
3. Consulte as regras pelo mapa de leitura. A regra 18 é de concorrência.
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

## Responsabilidades e branches

Suelen define prioridades, decisões comerciais, telas e componentes aprovados.
Codex e Muse respondem pelo escopo que receberam. Antes de começar, repita
o entendimento e o plano. Para uma mudança relevante, aguarde o OK. Se
houver conflito com uma regra ou com a frente de outro agente, explique
a sobreposição a Suelen antes de editar. Não substitua trabalho alheio.

- Trabalhe com custo zero. Obtenha autorização prévia para uma dependência
  nova ou um serviço pago. Preserve a tela Personalizar em todas as rodadas.
- Confira `git status --short --branch`, `git rev-parse HEAD` e a referência
  de `dev` com `git ls-remote --heads origin dev`. Compare os commits desde a
  entrega anterior e identifique os arquivos em comum. Um ambiente retomado
  pode ter restaurado outro checkout.
- Use uma branch específica por frente autorizada a partir da `dev` conferida.
  Nenhum desenvolvimento direto em `main` ou `dev`. Verifique a origem e o
  estado de uma branch existente antes de reutilizá-la.
- Governança fica em `docs/governanca-e-contexto`. Todo o redesign fica em
  **uma única** `feat/redesign-cardgraf`, com commits incrementais por tela
  ou componente aprovado. Mantenha correções técnicas em frentes próprias.
- Commit local, push, PR, merge, deploy e publicação são ações distintas.
  Respeite a autorização para cada ação. Merge somente com aprovação explícita
  de Suelen. A integração tem como base `dev`.

A branch `estudo` serve apenas para leitura e exercícios. O Preview está
planejado e depende de custo zero. Veja os [limites de uso](docs/REGRAS.md#branches-e-ambientes).

## Segurança e ambientes

Consulte a [tabela de recursos](docs/REGRAS.md#ambientes) antes de operar.
Local e Codex Cloud são espaços de desenvolvimento. Use dados fictícios e
segredos descartáveis, sem conectar recursos reais. Confira Worker, D1, R2
e ambiente de destino antes de qualquer operação remota autorizada. O dev
possui segredo próprio, canais de e-mail e WhatsApp desligados e nenhum
dado real de clientes. Nunca apague banco, bucket, dados ou segredos sem
confirmação explícita da dona.

**Produção exige que Suelen escreva `PUBLICAR`.** Mesmo com essa autorização,
prepare o [plano de rollback](docs/REGRAS.md#plano-de-rollback), confirme
o CI verde, liste as migrations e faça o backup do D1 antes de publicar. A `main` protegida exige PR e `check` aprovado. São proibidos
force push e exclusão. Confira o sistema no ar após a publicação autorizada.

Siga as regras de trabalho 14, 16 e 17 e a [operação §4](docs/OPERACAO.md).
O backup de produção é semanal com aviso e obrigatório antes de cada mudança
de banco. Use somente a pasta privada da dona no Drive, sem compartilhar,
gerar link ou anexar conteúdo ao chat. Local e dev usam dados fictícios e
dispensam backup. Preserve o banco temporário da restauração até o próximo
backup, salvo pedido explícito anterior. Consulte o procedimento próprio
para pilotos.

## Mapa de leitura

As referências numéricas históricas a este arquivo continuam válidas.
A [referência técnica](docs/REFERENCIA.md) guarda a arquitetura e as regras
1–58, incluindo 18B. As regras 59–66 estão em [REGRAS](docs/REGRAS.md#regras-59-a-66).
Leia a seção da tarefa e as regras relacionadas antes de alterar o sistema.

| Tarefa | Onde começar |
| --- | --- |
| Escopo, aprovação e passagem entre agentes | [Regras de trabalho 1–18](docs/REGRAS.md#regras) e [governança](docs/REGRAS.md#governança-da-rodada) |
| Arquitetura, API e camadas | [Direção das dependências](docs/REFERENCIA.md#arquitetura-e-onde-mexer), [README](README.md#arquitetura) e [Postman](docs/postman/) |
| Pedidos, preços, pagamentos, arte, prazos e avisos | [Decisões 01B](docs/REGRAS.md#decisões-da-rodada-01b), [regras 1–19](docs/REFERENCIA.md#regras-de-negócio-que-não-podem-quebrar), manual §§19–25 e 41–43 |
| Interface, acessibilidade e Personalizar | [Regras 20–22](docs/REFERENCIA.md#interface-e-vitrine), 48, 52–53 e 58. Consulte o manual §§56, 60–61 e 66 |
| Perfis, clientes, permissões e autenticação | [Regras 23–32](docs/REFERENCIA.md#perfis-pedidos-e-notificações) e [54–57](docs/REFERENCIA.md#fases-2-e-3) |
| Testes, cotas, confiabilidade e refatorações | [Regras 33–42](docs/REFERENCIA.md#operação-testes-e-arquitetura), [testes](docs/TESTES.md) e [operação](docs/OPERACAO.md) |
| Catálogo, arte por produto, responsáveis, faixas e acabamentos | [Regras 43–53](docs/REFERENCIA.md#fase-1-e-experiência-de-compra), manual §§51–61 |
| Dados, webhooks, feed e identidade | [Regra 58](docs/REFERENCIA.md#fase-4), [59–62](docs/REGRAS.md#regras-59-a-66) e manual §§66–70 |
| Pilotos, licença, central, suporte e saída | Regras 63–66, [pilotos](docs/PILOTOS.md), [central](docs/CENTRAL.md) e [comercial](docs/COMERCIAL.md) |

Um comportamento observado não equivale a autorização comercial. Preserve
as exceções aprovadas. Registre dúvidas no [histórico de divergências](docs/REGRAS.md#contradições-para-a-suelen-decidir)
e leve a decisão a Suelen. Para entender o histórico, consulte o
[changelog](CHANGELOG.md) e as seções numeradas do manual.

## Comandos (rode antes de entregar qualquer mudança)

```bash
npm ci                 # checkout novo com lockfile válido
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

O `check` interrompe a sequência na primeira falha. Informe o código de
saída e rode o build separado se a etapa não foi alcançada. Confira o diff
após gerar artefatos. Compare com a baseline pelo nome dos casos. Relate
falhas anteriores, novas e intermitentes sem afrouxar testes. Toda correção
de erro exige um teste que reproduza o defeito e prove sua correção.

Na entrega, registre branch, SHA de partida, commits, arquivos, resultados
reais, o que não foi testado, riscos e link de teste. Identifique o que
ainda está somente local. Atualize o CHANGELOG. Faça a passagem ao próximo
agente com as pendências e as decisões que dependem da dona.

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
N+1. Rode `npm run check` e relate as falhas em pt-BR. Corrija apenas o que foi autorizado."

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
