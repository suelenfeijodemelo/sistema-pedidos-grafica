# Regras de trabalho — Sistema de Pedidos CardGraf SG

Regras definidas pela dona do projeto (Suelen) em 14/12/2026. Valem para
todas as conversas e rodadas de alteração. Se um pedido novo contradisser
este documento, o assistente deve avisar antes de executar.

## Regras

1. **Custo zero.** Nenhum serviço pago nem dependência nova sem perguntar
   antes e receber o OK da Suelen.
2. **Manter a tela Personalizar funcionando.** Nenhuma alteração pode
   quebrar a personalização da administradora.
3. **No máximo 3 itens por rodada.** Fazer só o que foi pedido e avisar
   o resto, sem embutir mudanças extras.
4. **Repetir o que entendeu antes de começar**, mostrando o plano e
   esperando o OK quando a mudança for relevante.
5. **Trabalhar a partir de `dev`**, base de integração das branches autorizadas.
   Publicar somente no ambiente **dev** com autorização. A regra 6 rege produção.
6. **Produção só quando a Suelen escrever `PUBLICAR`.** Sem essa palavra,
   produção não é tocada.
7. **Nunca apagar** banco, bucket, dados ou segredos sem a Suelen
   confirmar explicitamente.
8. **Nunca gravar** senha, chave ou backup no GitHub nem no chat.
   Segredos vivem só no cofre da Cloudflare (ou no `.dev.vars` local,
   fora do Git).
9. **Migration aplicada não se edita.** Correção ou evolução de banco
   entra como a próxima migration, tanto no D1
   (`apps/api/migrations/`) quanto no Postgres
   (`apps/api/migrations-postgres/`).
10. **Dinheiro em centavos**, sempre calculado no servidor.
11. **Erro corrigido ganha teste** que reproduz o erro e prova a correção.
12. **Mostrar o resultado real dos testes** e dizer explicitamente o que
    **não** foi testado.
13. **Avisar se um pedido contradisser este documento** antes de executar,
    para a Suelen decidir se a regra muda ou o pedido muda.
14. **Backup só de produção, em pasta privada.** Backup do banco D1 de
    produção **toda semana** (automático, com aviso) e **antes de cada
    mudança no banco de produção**, guardado na pasta privada
    "CardGraf SG — Backups privados" no Google Drive da Suelen, sem
    compartilhar e sem gerar link — nunca no GitHub. Banco de teste
    (dev ou local) **não precisa de backup**, porque os dados são
    falsos. Passo a passo em `docs/OPERACAO.md` §4.
15. **Relatório final obrigatório.** Ao final de todo pedido com
    alterações no sistema, o assistente diz **o que mudou, o que foi
    testado de verdade, o que não foi testado e o link de teste**, e
    atualiza o `CHANGELOG.md`.
16. **Banco temporário de teste de restauração** só é apagado no
    **próximo backup** (decisão da Suelen em 14/12/2026 sobre o
    `cardgraf-db-backup-teste-20261214`), nunca antes sem ela pedir.
17. **Publicação em produção** (quando ela escrever `PUBLICAR`): antes,
    preparar o [plano de rollback](#plano-de-rollback), fazer backup
    do D1 de produção, confirmar o CI verde e listar as
    migrations que serão aplicadas; a `main` é protegida (ruleset criado
    pela dona em 14/12/2026: pull request obrigatório + status check
    `check` aprovado, sem force push e sem exclusão); depois, conferir
    o sistema no ar.
18. **Status inicial do valor manual** (decisão da Suelen em
    14/12/2026): pedido registrado pela equipe com valor manual zerado
    ou parcial abaixo de 50% do total nasce em **Pagamento pendente de
    aprovação** (`pagamento_pendente_aprovacao`). Manual de 50% ou mais
    segue em Pedido em verificação e arte contratada continua sempre em
    Pedido em verificação. Corrigido na Rodada 4 de correções
    (14/12/2026, com OK dela): era o erro conhecido nº 10 em
    `docs/TESTES.md` §8.

## Governança da rodada

| Responsável | Decisão ou entrega |
| --- | --- |
| Suelen | Define prioridades, aprova escopo, telas e componentes, resolve divergências de negócio e autoriza integração e publicação. |
| Codex e Muse | Cada assistente executa o escopo recebido, registra branch, SHA de partida, arquivos, commits, testes e pendências para a próxima pessoa. |
| Autor da alteração | Confere o trabalho paralelo antes de editar e antes da entrega. Se houver conflito, preserva as duas versões e leva a decisão a Suelen. |

### Branches e ambientes

- **Integração** — confira `origin/dev` e o estado local antes de começar.
  Compare os commits desde a última entrega e identifique arquivos em comum.
  Crie ou reutilize uma branch específica por frente autorizada, baseada
  na revisão conferida. É proibido desenvolver diretamente em `main` ou
  `dev`. Todo merge exige aprovação explícita de Suelen.
- **Governança** — `docs/governanca-e-contexto` reúne as Rodadas 01 e 01B
  documentais. Registre problemas técnicos no [roadmap](../README.md#roadmap).
  Sua correção requer escopo próprio.
- **Redesign** — Suelen aprovou uma única branch `feat/redesign-cardgraf`,
  com commits incrementais por tela ou componente aprovado. Mantenha essa
  frente independente da governança e das correções técnicas.
- **Local e Codex Cloud** — são espaços de trabalho. Confira a branch e
  o SHA mesmo após restaurar uma sessão. Use dados fictícios. Um checkout
  local não indica o que está publicado na [Cloudflare](#ambientes).
- **Estudo** — `estudo` deriva de `dev` e recebe atualizações a partir dela.
  Use somente para leitura e exercícios (manual §76). Não desenvolva
  entregas oficiais nem publique a partir dessa branch. Qualquer
  aproveitamento exige avaliação e autorização explícita de Suelen,
  sem integração automática.
- **Preview** — ambiente planejado para revisão isolada, ainda sem
  provisionamento. Antes de criá-lo, confirme custo zero, disponibilidade
  nas cotas gratuitas e aprovação prévia de Suelen. Isole os dados e use
  apenas dados fictícios, sem credenciais nem recursos de produção.
- **Entrega** — registre commits por tema. Autorização para um commit local
  não inclui push, PR, merge, deploy ou publicação. Confirme o escopo de
  cada operação com Suelen. Para `main` e produção, siga as regras 6 e 17.

Na passagem de trabalho, inclua o resultado real do `check`, falhas anteriores
e novas, verificações não executadas e o link do ambiente testado. Se não
houve publicação, indique que o link remoto não contém a alteração local.
Atualize o [changelog](../CHANGELOG.md) e consulte a
[baseline da Rodada 01](TESTES.md#baseline-cloud-da-rodada-01).

### Plano de rollback

Antes de publicar em produção, registre o plano de retorno junto ao
procedimento de [operação](OPERACAO.md). Mantenha todas as exigências
das regras 6, 14 e 17.

1. Identifique a última versão estável, os recursos afetados, as migrations
   previstas e os backups verificados. Confira se a versão anterior funciona
   com o esquema e os dados após a mudança.
2. Defina critérios para interromper a publicação ou voltar à versão estável,
   como falha de saúde ou indisponibilidade de um fluxo essencial. Descreva
   como retornar a aplicação e quem executará a operação autorizada.
3. Trate separadamente a recuperação dos dados. Se o esquema for incompatível,
   voltar apenas o Worker pode falhar. Documente a recuperação compatível e
   o risco de perder gravações recentes. Não edite migrations aplicadas nem
   restaure ou sobrescreva dados sem autorização explícita de Suelen.
4. Após o retorno, confira versão, saúde, integridade dos dados e fluxos
   afetados. Registre os resultados e comunique qualquer pendência.

## Decisões da Rodada 01B

Suelen aprovou as três decisões abaixo. Elas prevalecem sobre descrições
anteriores incompatíveis. A classificação técnica considera a revisão
`41a07c1` de `dev`. A homologação da documentação continua separada.

### N01 — Notificações internas de pedidos

**Aprovada e parcialmente implementada.** Administradora, atendentes e
designers recebem os avisos internos de pedidos, respeitando acesso aos
dados, destinatários específicos e exclusão do autor conforme cada evento.
O cliente só recebe os avisos previstos dos próprios pedidos. Isso não
estende avisos administrativos, financeiros ou sensíveis a quem não tem
autorização. A atribuição de etapa continua restrita ao novo responsável.

Em `apps/api/src`, `domain/permissions.ts` e `domain/notifications.ts` incluem
os três perfis. `services/notifications.service.ts` usa o mesmo texto para
todos os destinatários de `notificarPedido`. Em `services/pedidos-pagamento.service.ts`
esse texto pode conter valores e saldo. O fluxo não confere individualmente
`pedidos.pagamentos_ver` antes de distribuir esses dados. Veja a
[pendência de acesso](../README.md#roadmap). Testes existentes em
`__tests__/integracao/fluxo-completo.test.ts`, `__tests__/notificacoes-concorrencia.test.ts`
e `__tests__/integracao/fase1-rodada7.test.ts` cobrem destinatários e exceções,
sem demonstrar proteção de todos os perfis personalizados.

### P01 — Início do prazo de produção

**Aprovada e implementada.** Exige aprovação da arte e confirmação do
pagamento exigido na modalidade do pedido. Conte os dias úteis a partir
da segunda condição satisfeita. Preserve as modalidades e exceções já
aprovadas. Não exija quitação integral quando o sinal confirmado basta.

Em `apps/api/src/services/`, `pedidos-criar.service.ts` inicia sem prazo.
`pedidos-arte.service.ts`, `pedidos-base.ts` e `pedidos-status.service.ts`
combinam os dois marcos, inclusive na ordem inversa. Para o sinal, o
fluxo observado considera pelo menos 50% confirmado em pedido de total
positivo. Informar um pagamento pendente não basta. Há confirmação de
pendências durante a aprovação quando autorizada. Uma edição manual de
data também exige os dois marcos. Testes em `apps/api/src/__tests__/`:
`rodape-perfil-pagamento.test.ts` e `integracao/pedidos-pagamento.test.ts`.

### A01 — Aprovação interna de arte

**Aprovada e implementada.** A administradora e os funcionários com a
permissão específica podem aprovar internamente a arte de pedido acessível
e aberto, com layout de aprovação anexado. Respeite o perfil e registre
autor e data. A manifestação do cliente sobre o layout é distinta dessa
ação interna. Não concede permissão de aprovação interna nem inicia
automaticamente a produção.

O catálogo [de permissões](../packages/regras/src/permissoes.ts) define
`pedidos.aprovar_arte`. Em `apps/api/src/`, `domain/permissions.ts` exclui o
cliente. `routes/orders.routes.ts` encaminha `POST /api/orders/:id/approve`
a `services/pedidos-arte.service.ts` pela fachada. Com pagamentos pendentes
a rota também exige `pedidos.pagamentos_confirmar`. O PATCH em
`services/pedidos-status.service.ts` exige também `pedidos.alterar_status`
para mudar status. O resultado da aprovação é `arte_aprovada`.
Testes em `__tests__/orders.service.test.ts`, `__tests__/integracao/fluxo-completo.test.ts`
e `__tests__/integracao/pedidos-pagamento.test.ts`. A matriz de rotas está em
`__tests__/integracao/permissoes-rotas.ts`.

## Organização do código dos pedidos (Passo 12, Rodada 2 — 20/12/2026)

O antigo `orders.service.ts` (1.802 linhas) foi dividido por assunto,
sem mudar comportamento: `pedidos-criar.service.ts` (criar),
`pedidos-status.service.ts` (listar/atualizar/excluir/clientes/resumo),
`pedidos-arte.service.ts` (aprovar/contratar arte e arquivos),
`pedidos-pagamento.service.ts` (registrar/confirmar/estornar) e
`pedidos-base.ts` (dependências e ajudantes compartilhados, incl. a
sincronização de pagamento). `orders.service.ts` continua existindo
como fachada com a mesma API pública (`OrdersService`) que rotas e
testes usam. Nas tabelas abaixo, a coluna "onde está" aponta o arquivo
do assunto; referência genérica a `orders.service.ts` é a fachada.

## Organização do formulário de pedido (Passo 12, Rodada 3 — 20/12/2026)

O antigo `FormularioPedido.tsx` (1.583 linhas) foi dividido por blocos,
sem mudar tela nem comportamento: `FormularioPedidoItens.tsx` (417,
carrinho/m²), `FormularioPedidoEntrega.tsx` (170, entrega/CEP ou
retirada), `FormularioPedidoArte.tsx` (97, enviar/contratar arte) e
`FormularioPedidoPagamento.tsx` (283, entradas/formas), sobre a base
`formulario-pedido-base.ts` (60, tipo da linha e ajudantes puros).
`FormularioPedido.tsx` (834) continua com estado, cálculo, validações
e envio, passando tudo aos blocos por props. Nas tabelas abaixo,
referência a textos do formulário vale para o bloco do assunto. As 4
prévias divergentes do manual §47 não foram unificadas.

## Organização do App (Passo 12, Rodada 4 — 20/12/2026; fechamento do Passo 12)

O antigo `apps/web/src/App.tsx` (1.085 linhas) foi dividido por
telas/rotas e casca, sem mudar tela nem comportamento:
`components/TopoApp.tsx` (415, topo/categorias/prévia),
`components/TelasApp.tsx` (303, telas por perfil com code splitting),
`components/ModaisApp.tsx` (70, orçamento/prévia/LGPD),
`components/CascaLogin.tsx` (55, entrar do visitante) e
`components/app-base.ts` (21, tipos da casca). `App.tsx` (567)
continua com estado e navegação, passando tudo por props. Com isso o
Passo 12 fecha nas 4 rodadas (manual §47–§50), só no dev; produção
segue sem cadastro menor e sem Passo 12 até a Suelen escrever
`PUBLICAR`. As 4 prévias divergentes do manual §47 não foram
unificadas.

## Fase 1, Rodada 1 — contato e acesso básico (20/12/2026)

Aprovada pela Suelen após a auditoria do plano de evolução: contato
obrigatório no pedido com trava no servidor
(`CONTATO_PEDIDO_OBRIGATORIO`; editar não apaga o contato), e-mail e
telefone clicáveis do cliente no detalhe do pedido da equipe
(`clientEmail` no DTO) e mostrar/ocultar senha nos campos digitados
pela própria pessoa. Só no dev; produção só com `PUBLICAR`. Detalhe
no manual §51.

## Fase 1, Rodada 2 — clientes duplicados (20/12/2026)

Aprovada pela Suelen: WhatsApp comparado normalizado (máscara,
espaços e +55) e e-mail sem caixa. Equipe não cria/edita ficha nem
lança pedido criando ficha com WhatsApp de outra ficha ativa
(`CLIENTE_DUPLICADO`, 409, com referência do cadastro existente p/
usar sem redigitar); mesma pessoa digitada de novo reaproveita a
ficha; nunca mesclar cadastros/pedidos automaticamente. Cadastro
público com WhatsApp compartilhado **não** é bloqueado só pelo
número (decisão dela) — por isso não há índice único de WhatsApp na
ficha; e-mail continua único na conta (V7). Só no dev; produção só
com `PUBLICAR`. Detalhe no manual §52.

## Fase 1, Rodada 3 — produto indisponível (21/12/2026)

Aprovada pela Suelen: produto inativo aparece marcado
**Indisponível** no catálogo/vitrine/carrossel/destaques, preço
visível apagado e sem botão de compra; item já no carrinho fica
visível, fora do total e bloqueia a finalização até remover. Adm vê
todos e desativa/reativa; servidor recusa pedido novo com
`PRODUTO_INATIVO` sem gravar nada e pedido antigo não muda. Sem
migration. Só no dev; produção só com `PUBLICAR`. Detalhe no manual
§53. Na Tabela 1, onde dizia produto inativo fora do catálogo, vale:
ele aparece marcado, mas não entra em pedido novo.

## Fase 1, Rodada 4 — favicon CG e cadastro limpo (21/12/2026)

Aprovada pela Suelen após comparação visual: aba/atalho com símbolo
simplificado **CG** (opção B), logo completa mantida no site e no
orçamento. Cadastro público continua com 5 campos (nome, e-mail,
senha, WhatsApp obrigatório, nascimento 18+). Estado civil saiu de
Meu perfil, Clientes e Perfis e das respostas da API; envio antigo de
`maritalStatus` é ignorado sem gravar valor novo nem apagar o
histórico/coluna. Sem migration. Só no dev; produção só com
`PUBLICAR`. Detalhe no manual §54.

## Fase 1, Rodada 5 — arte por produto editável (21/12/2026)

Aprovada pela Suelen: valor da criação de arte por produto, editado por
ela no painel Produtos/Tabela (um por um) ou no cadastro/edição do
produto, com “Arte grátis” = zero; produto existente/novo nasce em
R$ 40,00 (migration V17, só no dev). Cobrança **por linha/item do
carrinho**: quantidade não multiplica, mesmo produto em duas linhas
cobra duas vezes, indisponível não cobra. Retrato por item em
`order_items.art_fee_cents` e total em `orders.art_fee_cents`; contratar
depois usa valores atuais, não duplica (inclusive grátis) e não marca
pago; mudar o painel não altera pedido antigo. Só no dev; produção só
com `PUBLICAR`. Detalhe no manual §55. A contradição nº 1 abaixo ficou
resolvida por esta decisão.

## Fase 1, Rodada 6 — restaurar padrão do Personalizar (21/12/2026)

Aprovada pela Suelen: restaurar **tudo do visual** (tema, aviso,
banner, logo, vitrine e rodapé) com confirmação e desfazer. A cópia de
segurança mora no servidor (`settings`, sem migration/exposição),
guarda a personalização da tela inclusive não salva e protege as
imagens referenciadas; nova restauração substitui a cópia e desfazer
limpa. Interruptores de avisos e pontos de retirada são preservados.
Rodapé restaura só na prévia, com confirmação e desfazer local. Só no
dev; produção só com `PUBLICAR`. Detalhe no manual §56.

## Fase 1, Rodada 7 — responsáveis por etapa (21/12/2026)

Aprovada pela Suelen: **pessoa por etapa, equipe pode assumir e
trocar**. Etapas internas atendimento/verificação, arte, produção,
entrega e pagamento (paralelo), sem mudar status/fluxo do cliente,
preço, pagamento, prazo ou arte. Card só da equipe com seletor de
funcionários ativos, “Sem responsável” e “Assumir para mim”; cliente/
visitante não vê nem altera e o DTO do cliente não expõe responsáveis
nem histórico. “Meus pedidos” = etapa atual minha ou pagamento
pendente meu, sem duplicar; “Sem responsável” = etapa atual ou
pagamento pendente sem responsável válido; filtros no SQL combináveis
com busca/status/ordenação/paginação. Equipe lançando nasce
responsável por atendimento/verificação e pagamento; cliente lançando
nasce sem responsável destacado; `attendantId/Name` preservados.
Migration V18 com histórico/retratos/unicidade da vigente e migração
de `attendant_id` válido só p/ atendimento/pagamento. Falta não trava
status; histórico completo; sininho só p/ a nova pessoa, sem
autonotificação nem canal externo novo. Excluído/rebaixado aparece
precisando trocar, com nome no histórico. Código na branch `dev`,
migration V18 no banco dev e Worker publicado só no dev em
22/12/2026 (versão `5d79b732-433e-495e-837a-82b95c78dbc8`), após o
cartão de aprovação da Cloudflare expirar em 21/12/2026; fumaça verde
com 21 conferências e rotas novas barrando visitante com 401.
Produção só com `PUBLICAR`. Detalhe no manual §57.

## Fase 1, Rodada 8A — faixas de preço e área mínima (22/12/2026)

Aprovadas pela Suelen as decisões **1A, 2A, 3A, 4A, 5A e 9A**: faixa é
percentual de desconto sobre o unitário/peça já configurado, editável
só pela administradora por produto/variação, com ativa/inativa,
vigência opcional America/Recife e simulação; sem faixa, nada muda.
Quantidade da faixa soma linhas do mesmo produto+variação+configuração
(unidade tamanho/cores; m² medidas/recorte); configurações diferentes
não somam, arte continua por linha e indisponível não conta. Item com
faixa aplicável sai do desconto geral em quantidade/subtotal, salvo
interruptor do produto “Também entra no desconto geral”, desligado por
padrão e com aviso de desconto sobre desconto; sem faixa mantém
100/300/500/1.000 = 5/7/10/15%. Área mínima é cobrança mínima por peça,
com largura/altura mínimas opcionais também na área cobrada, sem
recusar a medida e com recorte sobre a área cobrada. Área exata, sem
arredondamento adicional, e prévia m² da tela unificada com o servidor
em milímetros/função compartilhada. Visitante vê faixas vigentes.
Nunca anunciar quantidade mínima de compra. Retrato por item e
separação dos descontos preservam pedido antigo. Migration V19 só no
dev; produção só com `PUBLICAR`. A Rodada 8B (acabamentos, decisões
6A/7A/8A) está na seção seguinte; a decisão 10 (cartão “até 3x sem
juros”) continua pendente. Detalhe no manual §58.

## Fase 1, Rodada 8B — acabamentos configuráveis (22/12/2026)

Aprovadas pela Suelen as decisões **6A, 7A e 8A**: estrutura vazia
sem seed; preços só do painel da administradora, sem nenhum grátis
inventado (zero só se ela cadastrar zero, no cadastro ou no vínculo);
prazo do item = prazo base + **maior** prazo adicional selecionado.
Área **Acabamentos** só da administradora em Produtos/Tabela, com
cadastro reutilizável (nome/descrição/foto no R2/ativo/ordem, cobrança
por linha, unidade, m² sobre a área cobrada ou uma vez no pedido,
preço obrigatório, prazo adicional e quantidade própria opcional com
mínimo/máximo/padrão). Vínculo por produto/variação com preço
sobrescrito opcional, obrigatório, seleção única/múltipla com grupo,
ativo e ordem; variação substitui o produto inteiro e produto sem
vínculo (ex.: tag) não oferece nada. Visitante vê preços públicos no
catálogo; equipe/cliente escolhem no carrinho; escolha desativada
continua visível fora do total e bloqueia até remover/trocar; recorte
continua junto na base, sem virar acabamento. Cálculo: base/faixa →
acabamentos fora da faixa e do desconto geral → arte; cobrança por
pedido repetida cobra o maior preço uma vez (`chargedOnce` só nela).
Retrato em `order_item_finishes` e totais de acabamentos por
item/pedido em orçamento/WhatsApp/PDF/e-mail; pedido antigo
preservado. Migration V20 (D1/Postgres) sem seed, 6 rotas novas de
`finishes` (84 no total) e 28 testes novos (16 unitários + 12 de
integração; suíte de 511 no total/176 de integração). Publicada só
no dev em 22/12/2026 junto da simplificação (registro em
`docs/OPERACAO.md`); produção só com `PUBLICAR`. Detalhe no manual
§59.

## Fase 2, 4.3+4.5+4.6 — status do cliente, abandonados e recuperação (25/12/2026)

Aprovadas pela Suelen todas as decisões A: um canal por ciclo
(WhatsApp se o WAHA do sistema estiver ativo, senão Brevo); dias
corridos da criação/recuperação em America/Recife; mensagem só para
pedido criado depois de ligar o recurso (marco gravado pelo servidor,
antigo entra no bloco sem mensagem); confirmado abaixo de 50%
elegível, pendente em conferência pausa envio e abandono, sinal de
50% confirmado sai de tudo; aba de abandonados com contador fora da
lista principal, equipe vê e só a administradora recupera; automático
só para conta com LGPD (e-mail verificado para e-mail), balcão manual;
interruptor geral + opt-out da equipe por pedido/cliente registrado
(“SAIR” automático só com entrada do WAHA no sistema); uma mensagem
por ciclo, seg–sáb 8h–18h de Recife. Cliente vê
Recebido/Arte/Produção/Pronto/Entregue com subtexto e pagamento
separado; cancelado fora da linha do tempo, atrasado é aviso e status
personalizado nunca vaza. Migration V21 aditiva só no D1 dev, 4 rotas
novas (88 no total) e 19 testes novos (13 unitários + 6 de
integração); produção só com `PUBLICAR`. Detalhe no manual §62.

## Fase 3, Rodada 3A — permissões por perfil personalizado (25/12/2026)

Aprovadas pela Suelen todas as decisões A: perfis personalizados só
para a equipe clonando os do sistema; atendente/designer nascem
iguais e podem diferir; sensíveis (gerenciar permissões, redefinir
senha, alterar e-mail) só administradora, sem delegar no início;
administradora principal protegida. Tipo-base continua sustentando a
segurança (cliente só nos próprios pedidos), permissão é relida do
banco a cada requisição, tela só esconde e servidor trava rota/campo,
`canDelete` migra individual, anti-lockout e auditoria antes/depois
sem segredo. Migration V22 aditiva, 4 rotas novas (92 no total) e
matriz de rotas em teste. Produção só com `PUBLICAR`. Detalhe no
manual §63.

## Fase 3, Rodada 3B — senha temporária e recibo assinado (25/12/2026)

Aprovadas pela Suelen todas as decisões A. Recuperação localiza a
conta pelo e-mail verificado; código por Brevo ativo ou WhatsApp
cadastrado com WAHA do sistema ativo, canal escolhido estrito (sem
cair silenciosamente para o outro), canal inativo avisado sem fingir
envio e canal ativo com resposta genérica sem revelar a conta nem
prometer entrega absoluta. Redefinir senha de outra pessoa é ação
separada em Perfis, só administradora (sensível, sem delegar), com
confirmação de identidade + motivo; ela define a temporária, as
sessões antigas são revogadas, o aviso vai sem a senha e a troca por
definitiva diferente é obrigatória no próximo login antes de usar o
sistema (403 próprio, sem derrubar a sessão da troca). Conta criada
pela administradora nasce temporária; PATCH geral não troca senha;
principal não é redefinida por outra pessoa pelo painel; auditoria
visível de quem/quem/quando/método/motivo, sem senha. Recibo nasce ao
marcar Entregue pedindo quem recebeu + assinatura desenhada na tela,
documento opcional só mascarado, registrando data/hora, funcionário,
recebedor e retirada/entrega; PDF completo com código de conferência,
um vigente por pedido no R2 com hash, idempotência/concorrência sem
duplicar, correção como nova versão com histórico, download por
equipe com permissão ou cliente dono, e-mail pela fila com dedupe
pedido+versão+canal (reenvio é nova tentativa) e “não enviado” com
motivo sem e-mail verificado/LGPD/canal. Pedido antigo entregue gera
sob demanda sem inventar data/recebedor. Saldo pendente não bloqueia
entrega, mas aparece no recibo. Migration V23 aditiva só no D1 dev,
6 rotas novas (98 no total); produção só com `PUBLICAR`. Detalhe no
manual §64.

Correção 27/12/2026 (manual §65, migration V24 só no D1 dev):
pedido da equipe para cliente já cadastrado puxa o e-mail da conta
para o pedido como retrato (`orders.client_email`) e vincula a
conta do cliente, sem sobrescrever e-mail explicitamente informado
pela equipe. Pedido antigo com ficha vinculada à conta resolve o
e-mail da conta como fallback no detalhe/recibo/reenvio; balcão sem
conta e sem e-mail continua sem destino. O e-mail do recibo só vai
para conta com e-mail verificado e aceite LGPD pelo canal ativo; o
retrato digitado não substitui essa conferência. Motivo de não
envio aparece em português claro, sem código técnico na tela, e o
botão de reenviar fica desabilitado quando não há destino.

## Tabelas de regras do negócio (levantadas em 15/12/2026)

> Como ler: estas tabelas registram o comportamento **na data do levantamento** na branch
> `dev`, conferido contra o `README.md` e o `docs/MANUAL.md`. Nenhum código
> foi alterado para montar esta seção. Onde as fontes divergem, a divergência
> está marcada na seção **Contradições para a Suelen decidir** — não foi
> escolhida uma versão. Onde nenhuma fonte define, está escrito
> **não definido — confirmar**. Dinheiro é sempre em centavos no servidor
> (regra 10); os exemplos abaixo estão em reais para leitura.

### Tabela 1 — Preço

| Regra | Exemplo com valores | Onde está no código |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O servidor recalcula tudo; valor vindo da tela não é confiado. | Tela manda total R$ 1,00, mas os itens somam R$ 200,00: o pedido grava R$ 200,00. | `apps/api/src/services/pedidos-criar.service.ts` — `OrdersService.criar` |
| Produto por unidade: unitário = preço-base × fator do tamanho × fator das cores, arredondado ao centavo. | Sacola kraft base R$ 1,80, tamanho M (×1,25), 2 cores (×1,25) = R$ 2,81 por peça. | `packages/regras/src/pricing.ts` — `precoUnitarioCentavos`; fatores iniciais em `apps/api/src/domain/catalogo.ts` |
| Variação multiplica o unitário pelo fator dela (padrão ×1). | Base R$ 10,00 com variação fator 1,2 = R$ 12,00 por peça. | `apps/api/src/services/pedidos-criar.service.ts` — `fatorVariacao` em `criar`; `ProductVariation.factor` em `domain/catalogo.ts` |
| Total do item = unitário × quantidade. | R$ 2,81 × 100 peças = R$ 281,00. | `apps/api/src/services/pedidos-criar.service.ts` — montagem dos itens em `criar` |
| Banner/adesivo por m²: peça = largura × altura (m) × preço do m². Sem medidas ou sem preço do m², o pedido é recusado. | Banner 1,20 × 0,80 m = 0,96 m² × R$ 60,00/m² = R$ 57,60 por peça. | `packages/regras/src/pricing.ts` — `calcularPrecoPorM2`; recusas `MEDIDAS_OBRIGATORIAS`/`PRECO_M2_NAO_CONFIGURADO` em `pedidos-criar.service.ts` |
| Adesivo com recorte soma adicional **por m²** (padrão +R$ 20,00/m², editável no produto), nunca valor fixo por peça. Recorte em produto que não oferece é recusado. | Adesivo 1,00 × 0,50 m = 0,50 m²: sem recorte a R$ 80,00/m² = R$ 40,00; com recorte a R$ 100,00/m² = R$ 50,00. | `RECORTE_EXTRA_PADRAO_CENTAVOS` e `calcularPrecoPorM2` em `packages/regras/src/pricing.ts`; `RECORTE_NAO_DISPONIVEL` em `pedidos-criar.service.ts` |
| Desconto por quantidade sobre o subtotal, pela quantidade total de peças do pedido: 100+ = 5%, 300+ = 7%, 500+ = 10%, 1000+ = 15%; abaixo de 100, sem desconto. | Subtotal R$ 1.000,00: 99 peças paga R$ 1.000,00; 100 peças paga R$ 950,00; 300 paga R$ 930,00; 500 paga R$ 900,00; 1000 paga R$ 850,00. | `descontoPorQuantidade` em `packages/regras/src/pricing.ts`; aplicado em `calcularPedido` |
| Criação de arte contratada soma o **valor de cada produto** (editável pela adm; padrão R$ 40,00, zero = grátis), **uma vez por linha/item do carrinho**, depois do desconto (a arte não recebe desconto). Quantidade não multiplica; mesmo produto em duas linhas cobra duas vezes. Contratar depois soma os valores atuais de cada item, uma única vez. | Cartão (arte R$ 25,00) + tag (arte grátis) + cartão de novo = arte R$ 50,00. | `products.art_fee_cents`/`order_items.art_fee_cents` (V17); `somarArteItensCentavos` em `packages/regras/src/pagamento.ts`; `pedidos-criar.service.ts` e `pedidos-arte.service.ts` |
| Pedido com total igual ou menor que R$ 0,00 não registra, em nenhum perfil. | Produto sem preço gerando total R$ 0,00: recusa `PEDIDO_VALOR_INVALIDO`, nenhum pedido criado. | `apps/api/src/services/pedidos-criar.service.ts` — `criar` |
| Produto inativo aparece marcado **Indisponível** no catálogo (sem botão de compra) e não entra em pedido novo, nem chamando a API direto. | Sacola desativada de R$ 1,80 no pedido: recusa `PRODUTO_INATIVO`, sem criar pedido. | `apps/api/src/services/pedidos-criar.service.ts` — `criar` |
| Tamanho, cores ou variação fora das opções cadastradas são recusados; nunca calculados com fator 1 silencioso. | Kraft só tem 1–4 cores; pedir 5 cores: recusa `OPCAO_PRODUTO_INVALIDA`. | `apps/api/src/services/pedidos-criar.service.ts` — validação de opções em `criar` |
| Medidas, área, preço do m², recorte e valores ficam em snapshot no item: reajustar a tabela depois não muda pedido já feito. | Banner fechado a R$ 60,00/m² continua R$ 57,60 mesmo se a tabela subir para R$ 70,00/m². | Snapshot gravado em `pedidos-criar.service.ts` — item por m² em `criar` |
| Preços iniciais do catálogo são editáveis só pela administradora na tabela de produtos. | Banner nasce a R$ 60,00/m² e adesivo a R$ 80,00/m²; a adm pode trocar para R$ 65,00 e R$ 85,00. | `CATALOGO_SIMULADO` em `domain/catalogo.ts`; edição em `apps/api/src/services/products.service.ts` |
| Frete/entrega cobrada no total: **não definido — confirmar** (nenhuma fonte cobra frete no cálculo; entrega/retirada é escolha, sem valor somado). | Pedido de R$ 200,00 para entrega continua R$ 200,00 no sistema. | Não existe no cálculo de `pedidos-criar.service.ts` |

### Tabela 2 — Pagamento

| Regra | Exemplo com valores | Onde está no código |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pagamento em duas entradas no registro, cada uma com forma própria; entrada zerada não tem forma e não vira pagamento. Cada entrada registrada vira uma linha da tabela `payments` (Passo 8, Rodada 2, migration V14), e depois o pedido aceita várias parcelas/formas misturadas. | Total R$ 200,00: 1ª entrada R$ 100,00 no Pix e 2ª entrada R$ 100,00 em dinheiro = 2 linhas em `payments`. Depois podem entrar mais, ex.: R$ 50,00 Pix + R$ 50,00 dinheiro. | `montarDuasEntradas` em `packages/regras/src/pagamento.ts`; tabela em `db/schema.ts`; rotas em `routes/orders.routes.ts`; service em `pedidos-pagamento.service.ts` — `registrarPagamento`/`confirmarPagamento`/`estornarPagamento` |
| **Só pagamento confirmado conta como pago.** Pendente é valor informado aguardando a equipe e não abate; estornado sai da conta sem apagar o histórico. `paidCents` = soma confirmada, `pendingPaymentCents` = soma pendente e falta pagar/a receber = total − confirmado. | Total R$ 200,00, confirmado R$ 100,00, pendente R$ 50,00 e estornado R$ 20,00: pago R$ 100,00, aguardando confirmação R$ 50,00, falta pagar R$ 100,00. | `resumirPagamentos` em `packages/regras/src/pagamento.ts`; DTO em `dto/orders.dto.ts`; resumo/a receber em `repositories/orders.repository.ts` |
| Status de pagamento é calculado da soma **confirmada**: total confirmado = Pago; 50% ou mais = Pago 50%; confirmado abaixo do sinal, pendente informado ou manual zerado = Pagamento pendente de aprovação; nada consta = Aguardando pagamento. | Total R$ 200,00: confirmado R$ 0,00 com pendente R$ 100,00 = pendente de aprovação; confirmado R$ 100,00 = Pago 50%; confirmado R$ 200,00 = Pago. | `statusPagamentoPorConfirmado` em `packages/regras/src/status.ts`; sincronização em `pedidos-base.ts` — `sincronizarPagamentoDoPedido` |
| Cliente informando pagamento (no registro ou depois) nasce **pendente**; equipe registrando nasce **confirmado**. Confirmar e estornar são atos só da equipe, com quem/quando gravados. | Cliente informa R$ 100,00 de R$ 200,00: pago R$ 0,00 e falta R$ 200,00 até a equipe confirmar; depois de confirmar: pago R$ 100,00 e falta R$ 100,00. | `criar`/`registrarPagamento`/`confirmarPagamento`/`estornarPagamento` em `pedidos-pagamento.service.ts` |
| Tela **Registrar pagamento** no detalhe do pedido (Passo 8, Rodada 3): bloco com total, pago confirmado, aguardando confirmação, falta pagar, formulário (valor/forma/parcelas/observação) e histórico completo. Equipe confirma, **recusa** o pendente informado (fica no histórico como recusado, sem contar como pago, e libera informar de novo) ou **estorna** o confirmado, sempre com confirmação na tela; cliente só informa nos próprios pedidos e é avisado no sininho da equipe ao informar. | Total R$ 200,00, sinal confirmado R$ 100,00: cliente informa R$ 100,00 no Pix → aguardando confirmação R$ 100,00, falta pagar R$ 100,00; equipe recusa → recusado no histórico, falta pagar continua R$ 100,00; cliente informa de novo e a equipe confirma → Pago, falta pagar R$ 0,00. | `components/PagamentosPedido.tsx` em `apps/web/src`; recusa/estorno em `estornarPagamento` e aviso em `registrarPagamento` (`pedidos-pagamento.service.ts`) |
| **Pago 50%** trava a 1ª entrada na metade e zera a 2ª gravada; a outra metade é o **falta pagar** devido na retirada ou antes da entrega, nunca como já pago. Se quem registra é o cliente, a metade nasce pendente e o falta pagar continua o total até a equipe confirmar; se é a equipe, nasce confirmada. Valor manual divergente é ignorado. | Total R$ 200,00 pela equipe: confirmado R$ 100,00, falta pagar R$ 100,00. Pelo cliente: pendente R$ 100,00, pago R$ 0,00, falta pagar R$ 200,00 até confirmar. | `montarDuasEntradas` em `packages/regras/src/pagamento.ts`; linhas em `payments` por `pedidos-criar.service.ts` — `criar` |
| **Pago** trava 100% na 1ª entrada e zera a 2ª. Pela equipe, nasce confirmado e falta pagar R$ 0,00; pelo cliente, nasce pendente e só vira Pago após a confirmação. | Total R$ 200,00 pela equipe: falta pagar R$ 0,00. Pelo cliente: pendente R$ 200,00, falta pagar R$ 200,00 até confirmar. | `montarDuasEntradas` em `packages/regras/src/pagamento.ts`; `criar` em `pedidos-criar.service.ts` |
| **Parcela única** (pagamento único) vence qualquer opção: tudo na 1ª entrada, uma forma só, falta pagar R$ 0,00, e grava como `pago`. | Total R$ 200,00 em parcela única no cartão 1x: 1ª entrada R$ 200,00, sem 2ª forma. | `montarDuasEntradas` em `packages/regras/src/pagamento.ts`; gravação em `pedidos-status.service.ts` — `criar`/`atualizar` |
| **Valor manual** (só equipe) não auto-completa: cada entrada digitada é pagamento confirmado da equipe e soma no pago; falta pagar = total − soma confirmada. | Total R$ 200,00, manual 1ª R$ 30,00 e 2ª R$ 50,00: pago confirmado R$ 80,00, falta pagar R$ 120,00 e status pendente de aprovação por estar abaixo de 50%. Manual zerado: falta pagar R$ 200,00. | `montarDuasEntradas` em `packages/regras/src/pagamento.ts`; confirmação das entradas em `pedidos-status.service.ts` — `criar`/`atualizar` |
| Cliente não tem valor manual: só Pago 50% ou Pago, iguais ao perfil adm. Manual vindo de cliente é recusado; cliente sem opção cai no Pago 50%. | Cliente tentando registrar total R$ 200,00 com manual de R$ 30,00: recusa `VALOR_MANUAL_SOMENTE_EQUIPE`. | `apps/api/src/services/pedidos-criar.service.ts` — `criar` |
| Cliente só finaliza pagando no mínimo 50% na 1ª entrada, sem forma "a combinar". | Total R$ 199,99: sinal mínimo é R$ 100,00; com R$ 99,99 o pedido é recusado (`CLIENTE_SINAL_50`). | `clientePagouSinalMinimo` em `packages/regras/src/pagamento.ts`; imposição em `pedidos-criar.service.ts` — `criar` |
| Cartão de crédito parcelado tem juros simulado de 2,99% ao mês (tabela Price), de 1x a 12x; 1x sem juros. Outras formas não têm juros. | R$ 1.000,00 no cartão: 1x de R$ 1.000,00; 3x de R$ 353,46 (total R$ 1.060,38, juros de R$ 60,38); 12x de R$ 100,40 (total R$ 1.204,80). | `TAXA_JUROS_CARTAO_MENSAL`, `MAX_PARCELAS_CARTAO` e `simularParcelas` em `packages/regras/src/pagamento.ts` (fonte única: a tela importa do mesmo pacote, Passo 12 Rodada 1) |
| Total a pagar do pedido (`amountDueCents`) é sempre total + juros, em qualquer modo; falta pagar é sem juros. | Total R$ 1.000,00 em 3x no cartão: total a pagar R$ 1.060,38; se a 1ª entrada base foi R$ 500,00, falta pagar R$ 500,00 sem juros. | `montarDuasEntradas` em `packages/regras/src/pagamento.ts` |
| Aviso de impressão: o pedido só vai para impressão após pagamento de no mínimo 50% do total; em Pix, enviar comprovante pelo WhatsApp ou anexar no pedido. | Total R$ 200,00 com R$ 60,00 pagos: ainda não imprime; com R$ 100,00 pagos, libera o mínimo. | Textos em `apps/web/src/components/FormularioPedido.tsx`; trava de produção em `pedidos-status.service.ts` — `atualizar` |
| Contratar criação de arte em pedido já criado **não marca valor como pago**: a 1ª entrada paga fica igual e a arte entra inteira no falta pagar (2ª entrada planejada, se houver; senão no restante). A opção travada Pago 50%/Pago deixa de valer. | Pedido de R$ 100,00 pago 50% (1ª entrada R$ 50,00, falta R$ 50,00): ao contratar a arte, total vira R$ 140,00, 1ª entrada continua R$ 50,00 e falta pagar R$ 90,00. Pedido já pago de R$ 100,00: falta pagar passa a ser R$ 40,00. | `contratarArte` em `apps/api/src/services/pedidos-arte.service.ts` |
| Confirmação do pagamento é ato da equipe: opção Pago 50%/Pago escolhida pelo cliente não confirma sozinha. Equipe registrando já confirma; cliente registrando/informando, a equipe confirma depois. Sinal confirmado exige 50% confirmado e confirmação final exige o total confirmado; estorno que derruba a soma limpa carimbos e prazo. | Cliente informa R$ 100,00 de R$ 200,00: pendente de aprovação, pago R$ 0,00. Equipe confirma: Pago 50%, pago R$ 100,00. Se estornar os R$ 100,00: volta a dever R$ 200,00, com o estorno no histórico. | `confirmarPagamento`/`estornarPagamento`/`sincronizarPagamentoDoPedido` em `pedidos-base.ts`; `pagamentoConfirmado` em `packages/regras/src/status.ts` |

#### Migração dos pedidos atuais para `payments` (V14)

Cada entrada já registrada (`entry1`/`entry2` maior que zero) vira uma
linha de pagamento **confirmado**, preservando valor, forma, parcelas e
juros, com origem `migracao` e `legacy_entry` 1 ou 2. Entrada zerada não
vira pagamento — nada é inventado onde não havia valor. As colunas de
entrada continuam como projeção legada da tela atual. Depois da
conversão, `payment_status` e os carimbos de confirmação são
recalculados só da soma confirmada, preservando pendente/aguardando
quando não há confirmado. Exemplo: pedido de R$ 200,00 com entradas de
R$ 30,00 e R$ 50,00 vira dois pagamentos confirmados, pago R$ 80,00,
falta pagar R$ 120,00 e status pendente de aprovação. SQL em
`apps/api/migrations/V14__tabela_pagamentos.sql` e equivalente Postgres
em `apps/api/migrations-postgres/V14__tabela_pagamentos.sql`.

### Tabela 3 — Status

| Regra | Exemplo com valores | Onde está no código |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fluxo sem criação de arte, 9 etapas: Aguardando pagamento → Pago 50% → Pagamento confirmado → Pedido em verificação → Em produção → Pronto → Pago → Pagamento confirmado → Entregue. | Pedido de R$ 200,00 com arte enviada pelo cliente segue essas 9 etapas na linha do tempo. | `FLUXO_SEM_CRIACAO_ARTE` em `packages/regras/src/status.ts` |
| Fluxo com criação de arte, 12 etapas: as 9 acima com Pedido em verificação na etapa 4 e Arte em processo de criação → Arte em aprovação → Arte aprovada antes de Em produção. | Pedido de R$ 240,00 com arte contratada (R$ 200,00 + R$ 40,00) mostra 12 etapas. | `FLUXO_COM_CRIACAO_ARTE` em `packages/regras/src/status.ts` |
| Arte contratada nasce em **Pedido em verificação** sempre, independente do valor pago e do perfil. | Total R$ 240,00 com arte contratada e manual zerado pela equipe: nasce em verificação, não em pagamento pendente. | `statusInicialPedido` em `packages/regras/src/status.ts`; uso em `pedidos-criar.service.ts` — `criar` |
| Sem arte contratada, o status de pagamento inicial sai da soma confirmada: equipe registrando total nasce **Pago** e sinal nasce **Pago 50%**; cliente informando total ou sinal nasce **Pagamento pendente de aprovação** até a equipe confirmar. | Total R$ 200,00: equipe com R$ 200,00 confirmados nasce Pago; cliente informando R$ 200,00 nasce pendente, pago R$ 0,00 e falta R$ 200,00. | `statusPagamentoPorConfirmado`/`statusesIniciaisPedido` em `packages/regras/src/status.ts`; `criar` em `pedidos-criar.service.ts` |
| Sem arte contratada, valor manual zerado ou abaixo de 50% nasce **Pagamento pendente de aprovação** (regra 18). | Total R$ 200,00 com manual de R$ 0,00 ou R$ 60,00: nasce pagamento pendente de aprovação. | `statusInicialPedido` em `packages/regras/src/status.ts` |
| Sem arte contratada, valor manual de 50% ou mais (sem travar a opção) nasce **Pedido em verificação** para a equipe conferir. | Total R$ 200,00 com manual de R$ 120,00: nasce em verificação. | `statusInicialPedido` em `packages/regras/src/status.ts` |
| No carrinho/registro o fluxo começa do zero: nenhuma etapa marcada antes de registrar. | Carrinho de R$ 200,00 ainda não registrado: linha do tempo sem etapa atual. | `etapasFluxo`/`etapaFluxo` em `packages/regras/src/status.ts`; tela em `apps/web/src/components/FluxoPedido.tsx` |
| Arte só aprova com layout de aprovação anexado, registrando quem aprovou e quando; vai para Arte aprovada. | Pedido de R$ 200,00 sem layout: aprovar recusa `ARTE_SEM_LAYOUT`. Com layout: aprova e carimba a pessoa. | `podeAprovarArte` em `domain/permissions.ts`; `aprovarArte` em `pedidos-arte.service.ts` |
| Em produção exige arte aprovada **e** pagamento confirmado; sem um dos dois, recusa. | Pedido de R$ 200,00 com arte aprovada mas só R$ 60,00 pagos: produção recusa `PAGAMENTO_NAO_CONFIRMADO`. | `atualizar` em `apps/api/src/services/pedidos-status.service.ts` |
| Confirmar pagamento exige o mínimo registrado: sinal de 50% para a primeira confirmação e total para a confirmação final. | Total R$ 200,00 com R$ 60,00: confirmar recusa. Com R$ 100,00 confirma o sinal; confirmação final só com R$ 200,00 registrados. | `atualizar` em `apps/api/src/services/pedidos-status.service.ts` |
| Avançar para arte/produção/pronto/pago/entregue com sinal mínimo registrado confirma o pagamento implicitamente. | Total R$ 200,00 com R$ 100,00 registrados e equipe move para Arte em aprovação: pagamento fica confirmado junto. | `atualizar` em `apps/api/src/services/pedidos-status.service.ts` |
| Pedido entregue ou cancelado não reabre por ação de arte: aprovar ou contratar arte é recusado, sem cobrar. | Pedido entregue de R$ 200,00: contratar arte recusa `PEDIDO_ENCERRADO` e o total continua R$ 200,00. | `pedidoEncerrado` em `packages/regras/src/status.ts`; `exigirPedidoAberto` em `pedidos-base.ts` |
| Status personalizados (nome/cor): equipe cria e edita, só adm exclui; ao excluir, os pedidos voltam para Orçamento enviado. Status inexistente na edição é recusado sem alterar o pedido. | Status "Aguardando material" com 3 pedidos excluído pela adm: os 3 voltam para Orçamento enviado. | `apps/api/src/services/statuses.service.ts`; conferência em `pedidos-status.service.ts` — `atualizar` |
| Atrasado é status efetivo automático, sem apagar o status real, e só quando o prazo já está contando. | Pedido em produção com previsão ontem: aparece Atrasado, mas o status gravado continua Em produção. | `statusEfetivo` em `packages/regras/src/status.ts` |
| Status fora do fluxo (cancelado, atrasado, personalizado) não têm etapa na linha do tempo; pagamento pendente e orçamento enviado apontam para Aguardando pagamento. | Pedido cancelado de R$ 200,00: linha do tempo sem etapa atual. | `etapaFluxo` em `packages/regras/src/status.ts` |
| **Produção e pagamento são eixos independentes** (Passo 8, Rodada 1, migration V13): `productionStatus` (orçamento enviado, verificação, arte em criação/aprovação/aprovada, em produção, pronto, entregue, cancelado) e `paymentStatus` (aguardando pagamento, pagamento pendente de aprovação, pago 50%, pago). Um não esconde o outro; a coluna antiga `status` é projeção de compatibilidade e o personalizado é rótulo da produção. | Pedido de R$ 200,00 em produção com sinal de R$ 100,00: produção **Em produção** e pagamento **Pago 50%** ao mesmo tempo, falta pagar R$ 100,00. | `STATUS_PRODUCAO`/`STATUS_PAGAMENTO`/`eixosDoPedido` em `packages/regras/src/status.ts`; colunas em `db/schema.ts`; edição em `pedidos-status.service.ts` — `atualizar` |
| Editar um eixo não apaga o outro; o campo legado `status` é traduzido para o eixo certo e `productionStatus`/`paymentStatus` podem vir juntos no mesmo PATCH. Filtros aceitam o legado e os dois eixos combinados. | PATCH só com `paymentStatus: 'pago'` num pedido em produção: produção continua Em produção. Filtro `productionStatus=em_producao&paymentStatus=pago_50` acha esse pedido. | `atualizar`/`listar` em `pedidos-status.service.ts`; filtros em `repositories/orders.repository.ts`; DTO em `dto/orders.dto.ts` |
| A linha do tempo de 9/12 etapas continua igual, montada dos dois eixos + confirmações de pagamento. | Em produção + pago 50% mostra a etapa Em produção; pronto + pago mostra a etapa Pago; confirmação final mostra a etapa própria antes de Entregue. | `etapaFluxoEixos`/`fluxoPedido` em `packages/regras/src/status.ts` |

#### Migração dos pedidos atuais (V13, determinística, sem perder histórico)

A coluna antiga `status` é preservada. Cada pedido existente é convertido assim
(espelho testável em `migrarStatusLegado`, `packages/regras/src/status.ts`):

| Status antigo | Produção nova | Pagamento novo |
| ---------------------------------- | --------------------- | --------------------------------------------------- |
| Orçamento enviado | Orçamento enviado | Derivado dos valores (aguardando se nada consta) |
| Aguardando pagamento | Orçamento enviado | Aguardando pagamento |
| Pagamento pendente de aprovação | Orçamento enviado | Pagamento pendente de aprovação |
| Pago 50% | Orçamento enviado | Pago 50% |
| Pagamento confirmado (sinal) | Orçamento enviado | Pago 50% (pago se o total já consta) |
| Pedido em verificação | Pedido em verificação | Derivado (zerado vira pendente de aprovação) |
| Arte em criação/aprovação/aprovada | A mesma | Derivado dos valores/carimbos |
| Em produção / Pronto | A mesma | Pago 50% no mínimo (pago se o total consta) |
| Pago (arte não aprovada) | Orçamento enviado | Pago |
| Pago (arte aprovada) | Pronto | Pago |
| Pagamento confirmado (final) | Pronto | Pago |
| Entregue | Entregue | Derivado (pago se o total/confirmação final consta) |
| Cancelado | Cancelado | Derivado dos valores, sem inventar pagamento |

"Derivado" significa: pago se confirmação final, opção pago ou 1ª entrada
cobre o total; pago 50% se sinal registrado/confirmado; pendente de aprovação
se há valor abaixo do sinal; aguardando se nada consta. Exemplo: pedido antigo
"Em produção" de R$ 200,00 com 1ª entrada de R$ 100,00 vira produção Em
produção + pagamento Pago 50%, falta pagar R$ 100,00.

### Tabela 4 — Prazo

| Regra | Exemplo com valores | Onde está no código |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prazo de produção vem do produto; prazo da variação escolhida vence o do produto; sem prazo cadastrado, o padrão é 7 dias. O prazo do pedido é o maior prazo entre os itens. Cliente não escolhe prazo. | Item A com 3 dias e item B com variação de 10 dias: prazo do pedido é 10 dias úteis. Produto sem prazo: 7 dias úteis. | `prazoProducaoDias` em `packages/regras/src/pagamento.ts`; maior prazo em `pedidos-criar.service.ts` — `criar` |
| Prazo conta em dias úteis no fuso America/Recife: sábado, domingo e feriado nacional não contam. | Sexta-feira + 1 dia útil = segunda-feira. Domingo + 5 dias úteis = sexta-feira. | `dataPrevistaEntrega` em `packages/regras/src/pagamento.ts` sobre `packages/regras/src/datas.ts` |
| O prazo de produção só começa a contar após **arte aprovada e pagamento confirmado**; antes das duas, não há data e nada fica atrasado. A contagem parte da confirmação que chegou por último. | Pedido de R$ 200,00, arte aprovada na segunda e pagamento confirmado na quarta, prazo de 5 dias úteis: previsão nasce contando da quarta. | `estadoPrazo` em `packages/regras/src/status.ts`; nascimento da data em `pedidos-arte.service.ts` — `atualizar`/`aprovarArte`; exibição em `apps/api/src/dto/orders.dto.ts` |
| Data de prazo enviada na criação é ignorada; prazo manual na edição só com arte aprovada e pagamento confirmado. | Criar pedido já mandando previsão para amanhã: grava sem data. Editar a data antes das confirmações: recusa `PRAZO_ANTES_ARTE_APROVADA`. | `criar` e `atualizar` em `apps/api/src/services/pedidos-status.service.ts` |
| Arte contratada: designer entra em contato em até 1 dia útil e a arte fica para aprovação em até 4 dias úteis, contados da criação do pedido. | Pedido criado na sexta com arte contratada: contato até segunda, arte para aprovação até quinta. | Datas derivadas em `apps/api/src/dto/orders.dto.ts`; aviso em `pedidos-criar.service.ts` — `criar` |
| Contratar arte depois, em pedido já criado: os prazos de 1 e 4 dias úteis continuam contados da criação original do pedido — ver contradição nº 8. | Pedido criado há 10 dias e arte contratada hoje: as datas de contato/aprovação já nascem vencidas. | `contratarArte` em `pedidos-arte.service.ts` usa `pedido.createdAt` |
| Feriados no prazo: dia útil pula sábado, domingo e **feriado nacional** (01/01, Sexta-feira Santa, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11 e 25/12), no fuso **America/Recife**. Carnaval e Corpus Christi são ponto facultativo e feriados municipais/estaduais de Recife/Jaboatão/PE: **não definido — confirmar** quais dias a gráfica fecha. | Arte aprovada + pagamento confirmado na quarta 24/12/2026, prazo de 1 dia útil: previsão segunda 28/12/2026 (25/12 feriado, 26–27 fim de semana). Às 21h30 de Recife o prazo de hoje ainda não está atrasado. | `packages/regras/src/datas.ts` (`somarDiasUteis`, `hojeNaLoja`), fonte única da tela e do servidor (Passo 12, Rodada 1) |
| Prazo de entrega/transporte depois de pronto: **não definido — confirmar** (o sistema prevê a produção; não soma dias de transporte). | Pedido pronto na sexta para entrega: nenhuma data de entrega é somada pelo sistema. | Não existe no cálculo de `pedidos-criar.service.ts` |

### Tabela 5 — Permissões por perfil

Retrato dos perfis padrão na data do levantamento. Atendente e designer
começam com as mesmas permissões. Nos perfis personalizados, consulte as
permissões efetivas por ação (manual §63). “Funcionário” inclui administradora,
atendente e designer. A categoria sozinha não autoriza uma operação.
Cliente e visitante (sem login) têm acessos distintos.

| Ação | Adm | Atendente/Designer | Cliente | Visitante | Exemplo | Onde está no código |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------- | -------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ver vitrine/catálogo, aparência, fotos e pontos de retirada ativos | ✅ | ✅ | ✅ | ✅ somente leitura | Visitante vê sacola de R$ 1,80 e monta carrinho, sem concluir. | `ROTAS_PUBLICAS` em `apps/api/src/middleware/auth.ts` |
| Concluir/registrar pedido | ✅ todos | ✅ todos | ✅ só os próprios, pagando no mínimo 50% | ❌ (401) | Cliente registra pedido de R$ 200,00 pagando R$ 100,00; visitante é levado ao login. | `criar` em `pedidos-criar.service.ts`; `middleware/auth.ts` |
| Ver pedidos | ✅ todos | ✅ todos | ✅ só os próprios | ❌ | Cliente tentando abrir pedido de outra pessoa recebe recusa de acesso. | `podeAcessarPedido` em `domain/permissions.ts`; `listar`/`buscarAcessivel` em `pedidos-status.service.ts` |
| Editar pedido (status, pagamento, entrega) | Conforme ação | Conforme ação | ❌ | ❌ | Mudar o status exige permissão e preserva as travas de arte e pagamento. | `pedidos-status.service.ts` |
| Aprovar arte internamente | Conforme A01 | Com permissão específica | ❌ | ❌ | O aceite do cliente não substitui o registro interno. | [A01](#a01--aprovação-interna-de-arte) e `pedidos-arte.service.ts` |
| Excluir pedido | ✅ qualquer status | ⚠️ só cancelado e só com permissão liberada | ❌ nunca | ❌ | Atendente com permissão exclui pedido cancelado de R$ 200,00, mas não um em produção. | `podeExcluirPedido` em `domain/permissions.ts` |
| Valor manual no pagamento | ✅ | ✅ | ❌ só Pago 50%/Pago | ❌ | Equipe registra manual de R$ 30,00 num total de R$ 200,00; cliente não consegue. | `criar` em `pedidos-criar.service.ts` (`VALOR_MANUAL_SOMENTE_EQUIPE`) |
| Cadastrar/editar/excluir produto, foto e gabarito | ✅ | ❌ | ❌ | ❌ | Só a adm troca o banner de R$ 60,00/m² para R$ 65,00/m². | `podeGerenciarProdutos` em `domain/permissions.ts`; `products.service.ts` |
| Baixar gabarito do produto | ✅ | ✅ | ❌ | ❌ | Designer baixa o gabarito do cartão; cliente não recebe o arquivo. | `baixarGabarito` em `products.service.ts` |
| Criar/editar status personalizado | ✅ | ✅ | ❌ | ❌ | Atendente cria status "Aguardando material". | `apps/api/src/services/statuses.service.ts` |
| Excluir status personalizado | ✅ | ❌ | ❌ | ❌ | Só a adm exclui e os pedidos voltam para Orçamento enviado. | `podeExcluirStatus` em `domain/permissions.ts`; `statuses.service.ts` |
| Personalizar aparência/vitrine/rodapé e imagens | ✅ | ❌ | ❌ | ❌ só vê o resultado | Editor visual com prévia clicável, rascunho × publicado, histórico de 20 versões e restaurar/desfazer; `site.personalizar` edita/publica e `site.restaurar_padrao` volta versão (perfil personalizado pode receber). | `editorAparencia`/`salvarRascunhoAparencia`/`publicarRascunhoAparencia`/`voltarVersaoAparencia` em `apps/api/src/services/config.service.ts` |
| Cadastrar/editar/excluir ponto de retirada | ✅ | ❌ só vê/seleciona ativo | ❌ só vê/seleciona ativo | ❌ só vê ativo | Cliente escolhe retirada no ponto ativo; quem cadastra o ponto é a adm. | `exigirAdminPontos` em `config.service.ts` |
| Ver/criar/editar fichas de clientes | ✅ | ✅ | ❌ | ❌ | Atendente seleciona cliente cadastrado num pedido de R$ 200,00. | `clientes`/`criarCliente`/`atualizarCliente` em `config.service.ts` |
| Reativar cliente arquivado (conta excluída) | ✅ | ❌ | ❌ | ❌ | Só a adm desfaz o arquivamento da ficha. | `reativarCliente` em `config.service.ts` |
| Listar/criar/excluir perfis de acesso | ✅ | ❌ | ❌ | ❌ | Só a adm cria conta de designer ou exclui um perfil (nunca o próprio). | `podeGerenciarPerfis` em `domain/permissions.ts`; `apps/api/src/services/users.service.ts` |
| Editar perfil de outra pessoa | ✅ tudo, com auditoria | ❌ | ❌ | ❌ | Só a adm corrige nome, perfil ou e-mail de um cliente (decisão de 15/12/2026). | `atualizar` em `users.service.ts` |
| Permissão de exclusão (`canDelete`) | sempre ligada | conforme a adm liberar | nunca, nem editando nem rebaixando | — | Cliente nunca fica com permissão de excluir, mesmo se pedirem na edição. | `criar`/`atualizar` em `users.service.ts` |
| Anexar arquivo no pedido | ✅ | ✅ | ⚠️ só layout/comprovante do próprio pedido; produção não | ❌ | Cliente anexa comprovante Pix de R$ 100,00; arquivo de produção é só da equipe. | `anexarArquivo` em `pedidos-arte.service.ts` |
| Excluir arquivo do pedido | ✅ | ✅ | ❌ | ❌ | Equipe remove layout errado; cliente não apaga anexo. | `excluirArquivo` em `pedidos-arte.service.ts` |
| Notificações do sininho | ✅ eventos de todos os pedidos | ✅ eventos de todos os pedidos | ✅ só os próprios pedidos | ❌ | Pedido novo de R$ 200,00 avisa adm, atendentes, designers e o cliente dono; quem agiu não se autonotifica. | `apps/api/src/domain/notifications.ts` |
| Alterar e-mail já cadastrado (o próprio ou o de outra pessoa) | ✅ só ela, com código no e-mail novo e aviso ao antigo; só vale após a pessoa confirmar o código | ❌ `EMAIL_SOMENTE_ADMIN` | ❌ `EMAIL_SOMENTE_ADMIN` | ❌ | Adm pede troca do e-mail de um cliente: o atual continua valendo, código vai ao novo, aviso vai ao antigo, e a troca só completa com o código confirmado em Meu perfil. Decisão da Suelen em 15/12/2026: "só quem pode alterar email é o adm". | `atualizar` em `users.service.ts`; `solicitarTrocaEmail`/`confirmarTrocaEmail` em `auth.service.ts`; aviso em `email.service.ts` |
| Adicionar o primeiro e-mail (conta ainda sem e-mail) | ✅ pelo painel ou Meu perfil, com código | ✅ uma única vez, com código | ✅ uma única vez, com código | ❌ | Interpretação registrada em 15/12/2026 para a Suelen confirmar: adicionar o 1º e-mail não é alterar, então continua valendo uma vez com código; depois de cadastrado, só a adm altera. | `solicitarTrocaEmail` em `auth.service.ts` |
| Mudar perfil (`role`) ou permissão de exclusão (`canDelete`) | ✅ | — | — | — | Atendente rebaixado para cliente, ou com `canDelete` ligado/desligado: a sessão aberta antes deixa de valer (`sessionVersion` incrementa) e a pessoa entra de novo já com o perfil novo. | `atualizar` em `users.service.ts`; conferência em `sessaoAtual` (`auth.service.ts`) |

## Contradições para a Suelen decidir

O levantamento de 15/12/2026 abaixo preserva as perguntas originais.
Acompanhe o estado atual por número. Alinhar a descrição ao comportamento
observado não autoriza alterar regras comerciais.

| Itens | Estado após a revisão 01B |
| --- | --- |
| 1 e 5 | Decisões anteriores preservadas abaixo. |
| 4 e 12 | Suelen aprovou o marco duplo do prazo e os destinatários dos pedidos, com as restrições de P01 e N01. |
| 2, 3 e 11 | [Instalação](INSTALACAO.md) §9.1 e [manual](MANUAL.md) §§16.4 e 23.6 descrevem a operação. Confirmar com Suelen a redação comercial e a exibição do saldo. |
| 6, 9 e 10 | As descrições de cadastro, status e descontos refletem registros anteriores e a implementação. Preservar as decisões existentes e confirmar lacunas com Suelen. |
| 13 | A01 define apenas a aprovação interna. Validar com Suelen as demais permissões resumidas no README, inclusive finalização e edição de status. |
| 7, 8 e 14 | Juros, contratação posterior de arte e prazo padrão permanecem pendentes. |

**Limites de interpretação.** A regra 23 da referência restringe o valor
manual a administradora e atendente. Em `pedidos-criar.service.ts`, a
validação `VALOR_MANUAL_SOMENTE_EQUIPE` verifica o caso do cliente. Esse
trecho isolado não concede a modalidade a outros perfis. Confirmar com
Suelen o alcance para designer e perfis personalizados antes de ampliá-la.
A indicação de 50% como sinal não cancela a opção de pagamento integral.

As perguntas históricas abaixo não revogam decisões posteriores. Divergências
ainda abertas só podem ser corrigidas em rodada própria com o OK de Suelen.

### Histórico das divergências

1. ~~**Valor da arte: fixo por pedido × individual por produto.**~~
   **Resolvida em 21/12/2026 (Rodada 5, manual §55):** arte por produto
   editável no painel/cadastro, padrão R$ 40,00, grátis = zero, cobrada
   uma vez por item do carrinho. Os valores de cada produto são definidos
   pela própria Suelen no painel.
2. **Manual §9.1 descreve o Pago 50% antigo.** O manual §9.1 diz "pago
   50% (metade em cada)" e "ainda não pagou" com 1ª entrada zerada. O
   código, o README e o manual §16.4/§19.7 dizem: Pago 50% trava a 1ª na
   metade, a 2ª gravada fica zerada e a outra metade é o falta pagar; a
   opção manual se chama **Valor manual** e zera as duas entradas.
   **Pergunta:** posso atualizar o §9.1 (e o §16.4, que ainda fala em
   voltar para "ainda não pagou") para a regra atual?
3. **Manual §9.1 diz que cada entrada tem valor manual editável.** O
   código trava Pago 50%/Pago (manual divergente é ignorado) e valor
   manual é só da equipe; o manual §23.5 e o README dizem o mesmo que o
   código. **Pergunta:** o §9.1 está desatualizado e deve ser corrigido?
4. **Prazo: manual §21.2 × §23.3 e código.** O §21.2 diz que o prazo só
   conta após a **aprovação da arte**. O §23.3, o README e o código
   dizem após **arte aprovada e confirmação de pagamento**. O §19.5 fala
   só de dias úteis, sem dizer quando começa.
   **Pergunta:** vale arte + pagamento (código atual) e o §21.2 deve ser
   atualizado?
5. ~~**Quem edita e-mail**~~ — **resolvida em 15/12/2026:** a Suelen
   decidiu "só quem pode alterar email é o adm". Vale para o e-mail dela
   e o de qualquer outra pessoa; atendente/designer/cliente tentando
   alterar recebe `EMAIL_SOMENTE_ADMIN`. A troca pedida pela adm exige
   código no e-mail novo e aviso ao antigo, e só vale após a confirmação
   do código. Adicionar o primeiro e-mail uma única vez, com código,
   continua valendo (interpretação registrada na Tabela 5 para ela
   confirmar). Código, manual, README e testes atualizados no Passo 7.
6. **Nascimento no cadastro: manual §23.2 × §30, README e código.** O
   §23.2 diz que no cadastro público o nascimento é opcional. O §30, o
   README e o código dizem obrigatório e 18+.
   **Pergunta:** vale obrigatório (código atual) e o §23.2 deve ser
   corrigido?
7. **"Em até 3x sem juros" no card × juros do cartão.** O card do
   produto mostra "Em até 3x de R$ X sem juros" (tela, README e manual
   §19.3), mas o pagamento no cartão cobra juros simulado de 2,99% a.m.
   a partir de 2x: R$ 1.000,00 em 3x vira R$ 1.060,38 no pedido.
   **Pergunta:** a CardGraf realmente parcela em até 3x sem juros (e o
   cálculo deve mudar) ou o card deve parar de prometer sem juros?
8. **Contratar arte depois: prazo do designer contado da criação.**
   Manual §19.6/§25 e README falam contato em 1 dia útil e arte em 4
   dias úteis ao contratar; o código conta da **criação do pedido**,
   mesmo contratando dias depois, então as datas já nascem vencidas.
   **Pergunta:** ao contratar depois, o prazo deve contar do dia da
   contratação?
9. **README chama Pagamento pendente de aprovação de "legado".** Na
   lista de status fixos o README trata esse status como legado e não
   lista Pagamento confirmado; o código e a regra 18 usam Pagamento
   pendente de aprovação como status inicial atual do valor manual
   abaixo de 50%. **Pergunta:** posso corrigir a lista do README?
10. **Desconto por quantidade sem faixas nos documentos.** O código tem
    faixas exatas (100+ = 5%, 300+ = 7%, 500+ = 10%, 1000+ = 15%); o
    README só diz "faixas a partir de 100 unidades" e o manual não lista
    as faixas. Não é contradição de valor, é lacuna.
    **Pergunta:** as faixas do código estão certas para a CardGraf e
    posso escrevê-las no README/manual?
11. **Caixa da 2ª entrada no Pago 50%: valor gravado × valor exibido.**
    O código grava a 2ª entrada zerada e o devido vai no falta pagar; o
    manual §23.6 manda a caixa exibir o valor devido (nunca 0,00) e o
    README fala do restante "devido na 2ª entrada".
    **Pergunta:** na tela/orçamento, a 2ª entrada deve mostrar o valor
    devido como hoje, mesmo gravada zerada por dentro?
12. **Notificações: manual §21.3 × código e README.** O §21.3 diz que
    pedido novo notifica administradora e todos os **atendentes**; o
    código e o README notificam todos os **funcionários**, incluindo
    designers. **Pergunta:** designer recebe igual (código atual) e o
    §21.3 deve ser atualizado?
13. **Tabela de permissões do README incompleta.** Ela não mostra
    visitante, criar/editar status personalizado (equipe pode), editar
    e-mail (só a adm pode, decisão de 15/12/2026) nem finalizar pedido
    pela equipe (mostra "—" para adm/atendente, mas a equipe registra
    pedido normalmente). **Pergunta:** posso completar a tabela do
    README com a Tabela 5 daqui?
14. **Prazo padrão de 7 dias sem registro nos documentos.** O código usa
    7 dias úteis quando produto/variação não têm prazo; README e manual
    falam do prazo do produto/variação sem citar o padrão.
    **Pergunta:** 7 dias úteis é o padrão certo da CardGraf?

## Limites do plano gratuito (Passo 10, medido no dev em 15/12/2026)

Medição completa e propostas no manual §45. Resumo que vale como
referência: cota é da **conta toda** (produção + dev somam). Tetos
gratuitos: Worker **100 mil requisições/dia** e **CPU de 10 ms por
invocação**; D1 **5 milhões de linhas lidas/dia**, **100 mil
escritas/dia**, 500 MB por banco e 5 GB na conta; R2 **10 GB-mês**,
1 milhão de operações classe A e 10 milhões classe B por mês
(excedente cobrado, não bloqueado); logs **0,5 GB/dia** de ingestão.
Medido no dev: CPU do login p50 de **39,7 ms** (acima do teto, erro
conhecido sem correção aplicada), sininho a 120 requisições/hora por
usuário (100 usuários/8 h = 96 mil), pedido de 50 itens em 825 ms,
exclusão de 100 pedidos em 1.722 ms e D1/R2/Cron com folga grande.
**Rodada A aplicada em 16/12/2026 (só no dev): sininho espaçado** —
polling de ~60 s (equipe) / ~120 s (cliente) com jitter de ±20%
(60/30 requisições/hora por usuário, contra 120 antes), pausa real
com a aba escondida (zero requisições, busca imediata ao voltar),
poll sem retry da tela com recuo dobrando até 8 min e respeito ao
`Retry-After`, e avisos de pedido atrasado gerados pelo Cron de
30 min (não mais a cada poll), com toast, contador e
anti-duplicação preservados. **Rodada B aplicada em 16/12/2026
(só no dev): assets na borda** — `run_worker_first = ["/api/*"]`
no `wrangler.toml` (dev e produção; produção só no `PUBLICAR`) e
`_headers` com `nosniff` em tudo, cache imutável de 1 ano só em
`/assets/*` com hash e index revalidando; abertura da tela não
gasta mais invocação do Worker e o Content-Type foi conferido no
dev (`curl -I` + fumaça), cuidando da regressão do manual §20.
**Rodada C aplicada em 16/12/2026 (só no dev): imagens de aparência
no R2** — arquivo no binding `FILES`, ponteiro em `settings`, base64
antigo como reserva com migração única/idempotente/conferida na
leitura ou ao salvar a aparência, órfãs de vitrine coletadas com
folga de 1 h (em uso nunca), teto de 180 KiB preservado e URLs
iguais; no dev as 4 imagens migraram (`settings` de 431.885 para 663
caracteres) e a fumaça ficou verde. Produção migra sozinha depois do
`PUBLICAR`, com backup antes. **Rodada D aplicada em 16/12/2026
(só no dev): tentativas de login** — só falhas contam, por conta
(usuário/e-mail no mesmo balde; inexistente com balde em hash, sem
revelar existência), atraso progressivo após 5 falhas (5 s dobrando,
teto de 5 min, `429 LOGIN_AGUARDE` + `Retry-After`), **nunca bloqueio
duro** (senha certa entra após o atraso e limpa o contador; recusa
pelo atraso não conta nem estende), teto agregado por IP contando só
falhas (100/h, atraso com teto de 60 s — rede compartilhada logando
certo nunca é bloqueada), contador persistente na migration **V16**
gravando só falhas, com expiração de 24 h e limpeza no Cron, e hash
de senha **versionado** (`pbkdf2-sha256$v1$<iterações>$…`) mantendo
100 mil iterações (não enfraquecer para caber na cota), com senha
antiga entrando e migrando no login. Com isso as 4 propostas do
Passo 10 estão aplicadas no dev; produção continua sem os Passos
8–10 até o `PUBLICAR` (com backup e migrations V13–V16 listadas).
Logs ligados só no dev para medir; reduzir ou
desligar depois da medição para não disputar a cota da conta.

## Ambientes

| Ambiente   | Branch | Worker                 | Banco D1          | Bucket R2                | E-mail/WhatsApp |
| -------- | ------ | ---------------------- | ----------------- | ----------------------- | --------------- |
| dev        | `dev`  | `cardgraf-sistema-dev` | `cardgraf-db-dev` | `cardgraf-arquivos-dev`  | desligados      |
| produção   | `main` | `cardgraf-sistema`     | `cardgraf-db`     | `cardgraf-arquivos`      | conforme a dona |

- O ambiente dev não tem dados de clientes, não envia e-mail e não envia
  WhatsApp. Serve para testar antes de qualquer publicação.
- Publicar em produção exige a palavra `PUBLICAR` da Suelen (regra 6).


## Fase 4, Rodada 4A — editor visual do Personalizar (27/12/2026)

Aprovadas pela Suelen as recomendações A da Fase 4: clicar na área da
prévia, rascunho + publicar com confirmação das áreas alteradas e
histórico das últimas 20 versões. Publicado continua em
`aparencia_fase2`; rascunho e versões moram em `appearance_versions`
(migration V25, D1 + Postgres, só no D1 dev). Rascunho nunca vaza para
visitante/cliente; imagem do rascunho só aparece na prévia com token e
só vira pública ao publicar; faxina protege imagens de rascunho,
versões e cópia de restauração. Avisos, pontos de retirada e
recuperação são operação fora do rascunho; restaurar/desfazer operam o
publicado, registram versão e descartam o rascunho. Permissões
conferidas no servidor: `site.personalizar` edita/publica,
`site.restaurar_padrao` volta versão. São **111 rotas**. Só no dev;
produção só com `PUBLICAR`. Detalhe no manual §66.

## Regras 59 a 66

Continuação da [referência dos agentes](REFERENCIA.md). Os números de
rotas e os estados de publicação são históricos.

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
    4, Rodada 4C; manual §68, V27 aplicada só no D1 dev).** `integracoes.gerenciar` é sensível:
    nasce só da administradora (V27) e só funciona para `role=admin`,
    mesmo gravada em perfil personalizado; servidor confere antes de
    validar o corpo. Webhook só para HTTPS público (sem rede
    interna/localhost/metadata, sem redirect, timeout e resposta
    limitados), segredo gerado exibido uma vez e guardado cifrado,
    nunca devolvido depois; payload mínimo sem documento, endereço,
    contato, assinatura, senha ou segredo; assinatura HMAC
    `t=...,v1=...` sobre `timestamp.corpo`; fila com dedupe, até 5
    tentativas com espera, Cron de 30 min e reenvio manual, sem
    travar o pedido. Chave de API só lê por escopo
    (`produtos.ler`/`pedidos.ler`/`clientes.ler`), aparece uma vez,
    banco guarda prefixo+hash, limite de 60/min por chave, último uso
    registrado e revogação imediata; nenhuma escrita com chave. São
    **121 rotas**; só no dev, produção só com `PUBLICAR`.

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
    assistido, etapa por etapa com confirmação, Worker/D1/R2/segredo/
    canais próprios, canais nascendo desligados e aceite com backup
    inicial + exportação testados. Atualização por instalação:
    health com versão/schema, backup D1+R2 antes de migration, piloto
    primeiro, migration aditiva preferida, conferência e registro só
    de metadados; rollback aditivo volta só o Worker. São **129
    rotas** (sem rota nova); só no dev, produção só com `PUBLICAR`.

64. **Planos e licença local sem trancar (Fase 5, Rodada 5C; manual
    §72).** Licença Ed25519 conferida localmente com chave pública do
    ambiente (`LICENSE_PUBLIC_KEY`). Nesta rodada não se gerou chave real. Nunca armazene a chave
    privada na instalação, no repositório ou no chat. Gerar uma chave real
    exige decisão da dona. Sem consulta central. Atual sem
    licença = legado sem trava; nova sem licença = gratuito. Teste
    completo pelo período assinado, gratuito com limites claros,
    pago por equipe/volume/armazenamento/integrações/suporte, limites
    configuráveis na licença. Carência de 30 dias com tudo; depois
    só recurso novo pago pausa (nova integração ou chave, equipe acima do
    gratuito). Login, leitura, pedidos, cliente novo
    e exportação sempre; volume/armazenamento só avisam, nada apaga.
    Relógio para trás não estende. `site.licenca` sensível só da
    administradora; V29 aditiva; **131 rotas**; só dev, sem
    piloto/cobrança, produção só com `PUBLICAR`.

65. **Painel central só de metadados (Fase 5, Rodada 5D; manual §73,
    `docs/CENTRAL.md`).** Central é app separado (`apps/central`),
    com D1 próprio e apenas o binding `CENTRAL_DB`. Sem binding,
    credencial ou login automático para instalação: nunca cliente,
    pedido, produto, valor ou arquivo de gráfica. Heartbeat
    desligado por padrão, lista fechada em `packages/regras/src/heartbeat.ts`
    assinada Ed25519 com nonce/
    janela anti-replay; central fora não derruba login/pedido e a
    licença segue local. Pagamento manual, registro de suporte, encerramento e
    auditoria ficam no central. Emitir licença é preparar/registrar — a
    privada nunca entra no central/repo/chat. Auth da dona sem
    credencial real nesta rodada (hash PBKDF2, sessão segura, TOTP
    na estreia). **Central não publicado, nenhum recurso/piloto
    real**; cliente heartbeat desligado só no dev; **131 rotas** da
    instalação; produção só com `PUBLICAR`.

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
