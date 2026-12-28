# Changelog — Sistema de Pedidos CardGraf SG

Todas as mudanças importantes deste projeto são registradas aqui, em
português, seguindo o formato [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).
O passo a passo de instalação fica em [INSTALACAO.md](docs/INSTALACAO.md),
o uso e os erros reais no [manual](docs/MANUAL.md); este arquivo é o
resumo do que mudou e quando.

Produção: https://cardgraf-sistema.cardgraf-sg.workers.dev
Dev (branch `dev`, sem e-mail/WhatsApp e sem dados de clientes): https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## [Não lançado]

### Rodada 01B — fechamento documental

- Atualizado o README com as 138 rotas inventariadas em `41a07c1` e
  identificadas as contagens históricas.
- Esclarecidos o sinal de 50%, o pagamento integral e os dois marcos do
  prazo de produção na [regra 11](docs/REFERENCIA.md).
- Registrados os limites de `estudo`, o Preview planejado sem custo e o
  plano de rollback antes da produção. Separados os fluxos de repositório
  novo e existente no [§11](docs/INSTALACAO.md#11-publicar-no-github).
- Atualizadas as referências da [matriz](docs/auditoria/matriz-01b.md).

### Rodada 01B — revisão documental

- Compactado o [guia de entrada](AGENTS.md) e transferidas as regras para a
  [referência temática](docs/REFERENCIA.md) e o registro de Suelen.
- Formalizadas as branches e as [três decisões aprovadas](docs/REGRAS.md#decisões-da-rodada-01b).
  Registradas SEC-02 e N01 no [roadmap](README.md#roadmap), sem mudança funcional.

### Rodada 01 — governança e contexto

- Reorganizadas as instruções dos assistentes e documentadas as
  [responsabilidades e branches](docs/REGRAS.md#governança-da-rodada).
- Registradas a [baseline anterior](docs/TESTES.md#baseline-cloud-da-rodada-01)
  e as [pendências](README.md#roadmap). Alinhadas as orientações de pagamento,
  prazo, cadastro, notificações e permissões. Alteração exclusivamente documental.

### Adicionado

- **Rodada 6B (branch dev, 27/12/2026): exercícios, comentários e
  branch de estudo** (manual §76). Exercícios privados por módulo
  com gabarito separado, fora do repositório público e sem
  compartilhamento/link; comentários de estudo em arquivos-chave
  (pricing, integrações, dados), um por vez, diff só de comentário;
  branch `estudo` a partir da `dev` só para leitura/exercício, sem
  merge cego de volta. Sem mudar comportamento nem publicar Worker.

- **Rodada 6A (branch dev, 27/12/2026): mapa e fluxos de estudo**
  (manual §75, `docs/estudo/MAPA.md`). Só documentação, sem mudar
  comportamento nem publicar Worker: pastas/camadas, onde nasce cada
  regra, “se quebrar X, olhe Y”, fluxos Mermaid do sistema atual
  (138 rotas, schema V30), índice da documentação e glossário.
  Material privado de estudo atualizado com as Fases 1–5, fora do
  repositório público e sem compartilhamento/link.

- **Fase 5, Rodada 5E (branch dev, 27/12/2026): operação
  comercial, LGPD, suporte e saída** (manual §74,
  `docs/COMERCIAL.md`). Minuta de termos do piloto/plano e
  privacidade por papéis (gráfica controladora, fornecedora
  operadora; Cloudflare/Brevo/WAHA só quando ativados), sem fingir
  jurídico — venda real exige revisão profissional. Suporte com
  consentimento temporário da administradora (escopo/motivo/1–72 h,
  código uma vez com hash, revogação imediata, expirado não entra,
  sem conta permanente). Cobrança fora do sistema com registro
  manual no central; saída com exportação completa, prazo de
  download, checklist e recusa de apagamento antes do prazo, com
  instalação/central guardando só contagens/hash. Migration V30
  aditiva, permissão sensível `site.operacao`, 7 rotas novas
  (**138 rotas**). Sem piloto/cobrança/central real; produção só
  com `PUBLICAR`.

- **Fase 5, Rodada 5D (branch dev, 27/12/2026): painel central só de
  metadados** (manual §73, `docs/CENTRAL.md`). App separado
  `apps/central` com Worker/D1 próprios em código/migration, auth da
  dona sem credencial real (PBKDF2/sessão segura/TOTP na estreia),
  cadastro de instalações, heartbeat assinado de lista fechada com
  anti-replay, licença preparada/registrada sem chave privada no
  central, pagamento externo manual, suporte, encerramento e
  auditoria. Cliente heartbeat na instalação **desligado por padrão**
  (health expõe `centralHeartbeatEnabled`). **Central não publicado,
  nenhum recurso/piloto real criado**; só o cliente desligado no dev,
  **131 rotas** da instalação; produção só com `PUBLICAR`.

- **Fase 5, Rodada 5C (branch dev, 27/12/2026): planos e licença
  local** (manual §72). Token Ed25519 conferido localmente com chave
  pública do ambiente, sem consulta central; ferramenta local de
  emissão recusa chave privada no repo e nenhuma chave real foi
  gerada. Teste completo pelo período assinado, gratuito com limites
  claros e pago por equipe/volume/armazenamento/integrações/suporte;
  instalação atual sem licença não é trancada, nova sem licença vale
  o gratuito. Carência de 30 dias; depois só recurso novo pago pausa,
  com login/leitura/pedidos/exportação sempre e nenhum dado apagado.
  Tela **Plano e licença** só da administradora, migration V29
  aditiva e duas rotas novas (**131 rotas**). Sem piloto/cobrança;
  produção só com `PUBLICAR`.


- **Fase 5, Rodada 5B (branch dev, 27/12/2026): piloto isolado
  repetível** (manual §71, `docs/PILOTOS.md`). Roteiro manual assistido
  + script de simulação/pré-voo idempotente
  (`scripts/provisionar-piloto.mjs`, `scripts/atualizar-instalacao.mjs`,
  `scripts/pilotos-lib.mjs`): nomes padronizados, modelo de wrangler
  sem segredo, canais desligados, recusa de segredo/produção/recurso
  divergente; checklist de nascimento/aceite e plano de atualização
  com backup D1+R2 antes de migration, piloto primeiro e rollback.
  `GET /api/health` expõe `systemVersion`/`schemaVersion`/
  `installationId`. Sem rota/migration nova (**129 rotas**).
  **Nenhum piloto ou recurso real foi criado**; produção só com
  `PUBLICAR`.
- **Fase 5, Rodada 5A (branch dev, 27/12/2026): identidade da
  instalação e nascimento neutro** (manual §70). Nome, nome curto,
  URL, WhatsApp, Instagram, remetente, cidade/fuso, prefixo do
  pedido e dados de termos/recibo/orçamento numa configuração única
  (`installation_identity`, migration V28 aditiva D1 + Postgres,
  aplicada só no D1 dev, publicada só no dev em 27/12/2026); instalação existente migra com o retrato
  da CardGraf SG e banco novo nasce neutro, sem marca/contato fixo
  em e-mail, WhatsApp, orçamento, recibo, rodapé, login, termos,
  favicon/manifest dinâmicos e erros. Setup de instalação nova com
  token temporário de uso único (expirado/repetido recusado),
  administradora criada pela gráfica e catálogo vazio, exemplo
  desativado/marcado ou importar por escolha — preço de exemplo
  nunca nasce ativo. Permissão sensível `site.identidade` só da
  administradora, tela em Personalizar. Cinco rotas novas, **129
  rotas** no total. Sem piloto real; produção só com `PUBLICAR`.

- **Fase 4, Rodada 4D (branch dev, 27/12/2026): feed de produtos
  para a OLX** (manual §69). Na tela **Dados**, arquivo CSV/JSON do
  cadastro real com nome, categoria, descrição sem inventar
  especificação, foto, prazo e o mesmo preço “a partir de” do
  catálogo (unidade/m², faixa vigente; conta compartilhada
  tela × servidor × feed). Seleção de produtos e ajuste percentual
  opcional definidos pela dona, sem quantidade mínima e sem taxa de
  plataforma inventada; conferência prévia entra/fora com motivo
  (não selecionado, inativo, sem foto, sem preço), download só do
  arquivo conferido (hash), protegido por `dados.exportar`,
  registrado no histórico da 4B, com data de geração e
  disponibilidade por produto ativo + prazo, sem estoque inventado
  e sem prometer API da OLX. Sem migration nova (configuração em
  `settings`). Três rotas novas, **124 rotas** no total. Com isso a
  **Fase 4 fica completa no dev**; produção só com `PUBLICAR`.

- **Fase 4, Rodada 4C (branch dev, 27/12/2026): integrações —
  webhooks e chaves de API** (manual §68). Tela **Integrações** só
  da administradora (permissão sensível `integracoes.gerenciar`, sem
  delegar): webhooks de saída dos eventos do pedido (criado, status,
  pagamento confirmado, pronto, entregue, abandonado) só para HTTPS
  público, segredo exibido uma vez e guardado cifrado, assinatura
  HMAC, payload mínimo sem documento/contato/assinatura, fila com
  anti-duplicação, até 5 tentativas com espera, Cron, entregas/
  falhas com reenvio e sem travar o pedido; chaves de API somente
  leitura por escopo (produtos/pedidos/clientes), mostradas uma vez,
  hash + prefixo, revogáveis, último uso e limite de 60/min.
  Migration V27 aditiva (D1 + Postgres), aplicada só no D1 dev. Dez
  rotas novas, **121 rotas** no total.

- **Fase 4, Rodada 4B (branch dev, 27/12/2026): exportação e
  importação de dados** (manual §67). Tela **Dados** com exportar
  produtos CSV/JSON completos (faixas, acabamentos, arte, área
  mínima, variações, preço/prazo, ativo, foto sem chave interna),
  pedidos/clientes CSV com período e colunas, e importar só
  produtos CSV/JSON com prévia entra/atualiza/recusa nomeando
  linha/campo, nada gravando antes da confirmação, produto novo
  nascendo inativo, duplicidade e sobrescrever preço protegidos,
  limites de tamanho/linhas e CSV com BOM/ponto e vírgula para
  Excel BR e neutralização de fórmula. Permissões novas
  `dados.exportar`/`dados.importar` nascendo só da administradora,
  aviso LGPD, download protegido sem link público e registro de
  quem/quando sem guardar o conteúdo (migration V26 aditiva,
  aplicada só no D1 dev). Seis rotas novas, **111 rotas** no total.


### Adicionado

- **Editor visual do Personalizar (Fase 4, Rodada 4A, 27/12/2026,
  branch `dev`)**: prévia central clicável por áreas (topo,
  logomarca, banner, vitrine, tema, pontos, rodapé) com painel ao
  lado no desktop e abaixo no celular; rascunho × publicado com
  confirmação das áreas alteradas ao publicar e descartar rascunho;
  histórico das últimas 20 versões com autor/data/origem e voltar
  versão. Imagem do rascunho só aparece na prévia com token e só
  vira pública ao publicar. Migration V25 aditiva (D1 + Postgres)
  só no D1 dev; 7 rotas novas, **105 rotas** no total. Avisos,
  pontos e recuperação seguem operação fora do rascunho.
  Produção intocada. Detalhe no manual §66.


### Testes

- **Rodada agendada de testes de integração (25/12/2026, branch
  `dev`)**: 98 rotas conferidas pelo guarda-chuva (14 novas desde
  23/12, já com casos completos), nenhum erro conhecido novo e
  nenhum `it.fails` ativo. Integração com **192 testes** em 23
  arquivos, `npm run check` com **547 testes** em 58 arquivos e
  fumaça verde no dev (21 conferências, só leitura, canais
  desligados). Na época a fumaça provava o dev publicado até a
  Rodada 3A; a Rodada 3B foi publicada só no dev em 27/12/2026.
  Só documentação atualizada; produção intocada. Detalhe em
  `docs/TESTES.md`.

### Corrigido

- **E-mail do cliente cadastrado no pedido e no recibo
  (27/12/2026, branch `dev`)**: relato da Suelen com prints —
  cliente com conta e e-mail verificado em Perfis, mas o pedido
  lançado pela equipe mostrava "E-mail do cliente: não informado"
  e o recibo dizia não enviado por `SEM_CONTA_CLIENTE`, com
  `[object Object]` no aviso. Causa: selecionar o cliente
  cadastrado não puxava o e-mail, o pedido nascia sem vínculo com
  a conta e sem e-mail guardado, e o recibo só olhava o vínculo
  direto. Correção: campo de e-mail no formulário preenchido ao
  selecionar o cadastrado (sem sobrescrever o que a equipe
  digitou), retrato `orders.client_email` (migration V24) e
  vínculo com a conta do cliente no pedido novo; pedido antigo
  resolve o e-mail pela ficha no detalhe/recibo/reenvio; destino
  do recibo segue exigindo e-mail verificado + LGPD + canal;
  motivo em português claro sem código técnico nem objeto cru e
  botão de reenviar desabilitado sem destino. Manual §65.
  `npm run check` com **551 testes** em 59 arquivos e integração
  com **195 testes** em 23 arquivos. Publicado só no dev em
  27/12/2026 (Worker versão `c57d413b-ec30-4625-9480-e07e6d6884a0`,
  migration V24 só no D1 dev, fumaça de 21 conferências verde);
  produção intocada.

- **Sessão expirada no celular e Sair no menu (22/12/2026, branch
  `dev`)**: token vencido não empilha mais avisos vermelhos
  `NAO_AUTENTICADO` cobrindo a tela — a sessão é limpa uma vez e a
  tela vai ao login; toast idêntico não duplica (teto de 3) e o Sair
  fica no rodapé do painel do menu do celular, fora da área que
  rola e visível sem rolar em todos os perfis logados (a primeira
  tentativa, sticky no fim da lista, nasceu fora da tela no reteste
  da Suelen — painel agora é medido contra a viewport). Manual §61.
  A segunda correção foi publicada só no dev em 25/12/2026 (Worker
  versão `9cb963ef-74c8-4e4d-83c2-18fb91d57d14`, 518 testes, 176 de
  integração, fumaça de 21 conferências verde e bundle ao vivo com
  `cg-nav-itens`); falta o reteste no aparelho da Suelen e produção
  segue intocada.

### Adicionado

- **Fase 3, Rodada 3B — senha temporária e recibo assinado
  (25/12/2026, branch `dev`; publicada só no dev em 27/12/2026)**: recuperação localizada pelo e-mail
  verificado, código por Brevo ativo ou WhatsApp cadastrado quando o
  WAHA do sistema estiver ativo, canal escolhido estrito (sem cair
  silenciosamente para o outro), canal inativo avisado sem fingir
  envio e canal ativo com resposta genérica sem revelar a conta nem
  prometer entrega absoluta; mostrar/ocultar mantido. Redefinição em
  Perfis só da administradora (sensível, sem delegar), com confirmação
  de identidade + motivo, senha temporária definida por ela, sessões
  revogadas, aviso pelos canais sem a senha, auditoria visível de
  quem/quem/quando/método/motivo sem senha e troca obrigatória por
  definitiva diferente no próximo login antes de usar o sistema;
  conta criada pela administradora nasce temporária, edição geral não
  troca senha e a principal não é redefinida por outra pessoa.
  Entrega pede quem recebeu + assinatura desenhada na tela (documento
  opcional só mascarado), registra data/hora/funcionário/recebedor/
  retirada-ou-entrega e gera recibo em PDF completo com código de
  conferência, um vigente por pedido no R2 com hash, idempotência e
  concorrência sem duplicar, correção como nova versão com histórico
  sem sobrescrever assinado, download por equipe com permissão ou
  cliente dono, e-mail automático só com e-mail verificado/LGPD/canal
  pela fila com dedupe pedido+versão+canal (reenvio é nova tentativa;
  sem condição, “não enviado” com motivo) e pedido antigo entregue
  gerando sob demanda sem inventar dados. Migration V23 aditiva
  (D1/Postgres) e 6 rotas novas (98 no total), com Postman. Manual
  §64. Publicada somente no dev em 27/12/2026 (Worker versão 44,
  V23 só no D1 dev, fumaça de 21 conferências verde e 6 rotas novas
  sem login em 401); produção intocada.

- **Fase 3, Rodada 3A — permissões por perfil personalizado
  (25/12/2026, branch `dev`)**: perfis de acesso editáveis só para a
  equipe, clonando atendente/designer/administradora; os dois primeiros
  nascem iguais (20 permissões) e podem diferir depois, cliente e
  visitante fixos. Catálogo de 40 permissões (pedidos/pagamentos/
  responsáveis/abandonados/recuperação/excluir/recibo,
  clientes, produtos/preços/arte/faixas/área/acabamentos/gabarito,
  status, Personalizar/restaurar/pontos/recuperação, usuários e
  resumo; sem inventar exportação), tela Perfis com lista/contagem,
  editor por áreas, clonar/renomear/desativar/atribuir, aviso de
  impacto e histórico. Servidor confere rota por rota e campo a campo,
  relê permissões do banco a cada requisição (tirar vale logado),
  sensíveis só administradora, administradora principal protegida e
  auditoria antes/depois sem segredo. `canDelete` migra como exceção
  individual. Migration V22 aditiva (D1/Postgres) e 4 rotas novas
  (92 no total), com Postman. Manual §63. Publicada só no dev em
  25/12/2026 (Worker versão `d57e9df4-d09e-4b24-9c32-b762c6e5c8e5`,
  V22 já aplicada no D1 dev sem reaplicar, 186 de integração e
  fumaça de 21 conferências verde); falta o teste no aparelho,
  produção intocada.

- **Fase 2, 4.3+4.5+4.6 — status do cliente, abandonados e
  recuperação (25/12/2026, branch `dev`, só no dev)**: cliente vê
  Recebido → Arte → Produção → Pronto → Entregue com subtexto e
  pagamento em selo separado, filtros por grupo no servidor e
  orçamento/PDF/e-mail/WhatsApp em linguagem simples, sem vazar
  status interno/personalizado; equipe detalhada intacta. Pedido em
  etapa inicial sem sinal confirmado há mais de 5 dias (parcial
  entra; pendente em conferência pausa; sinal sai) vai para a aba
  “Pedidos abandonados” com contador, fora da lista principal; Cron
  carimba uma vez com sininho dedupe e só a administradora recupera
  registrando quem/quando. Recuperação após 1 dia, uma mensagem por
  ciclo e um canal (WhatsApp se WAHA do sistema ativo, senão Brevo),
  seg–sáb 8h–18h de Recife, só conta LGPD/e-mail verificado, só
  pedido criado depois de ligar (marco gravado; antigo só no bloco),
  texto editável com variáveis e interruptor no Personalizar em
  chave própria, opt-out registrado por pedido/cliente e
  revalidação completa antes do envio. Migration V21 aditiva
  (D1/Postgres, só D1 dev) e 4 rotas novas (88 no total), com
  exemplos no Postman. Testes novos: 19 (13 unitários + 6 de
  integração), canais desligados e nenhuma mensagem real; falta o
  teste visual/logado no aparelho. Manual §62; produção intocada.

- **Simplificação da compra (22/12/2026, branch `dev`, publicada só
  no dev)**: cadastro de produto agrupado por
  características com seções recolhíveis (m² sem tamanhos/cores),
  configurador do produto com foto grande, escolhas em botões,
  quantidade −/+, total/unitário sempre visíveis e detalhes/gabarito
  recolhidos, e carrinho do cliente sem controles de gestão em massa.
  Escolhas do configurador sobrevivem ao login do visitante. Sem mudar
  cálculo de preço nem remover 50%/100%. Manual §60.

- **Fase 1, Rodada 8B — acabamentos configuráveis (22/12/2026,
  branch `dev`, publicada só no dev)**: decisões 6A (estrutura
  vazia, sem seed), 7A (preços só do painel da administradora, nenhum
  grátis inventado) e 8A (prazo soma o maior prazo adicional). Área
  Acabamentos só da administradora em Produtos/Tabela, com cadastro
  reutilizável (nome/descrição/foto no R2/ativo/ordem, cobrança por
  linha/unidade/m² sobre a área cobrada/uma vez no pedido, preço
  obrigatório, prazo adicional e quantidade própria com
  mínimo/máximo/padrão) e vínculos por produto/variação (preço
  sobrescrito, obrigatório, seleção única/múltipla com grupo, ativo,
  ordem; variação substitui o produto e produto sem vínculo, como a
  tag, não oferece nada). Catálogo do visitante com preços públicos;
  equipe/cliente escolhem no carrinho; escolha desativada fica visível
  fora do total e bloqueia até remover/trocar; recorte continua junto
  na base, sem ser convertido. Cálculo base/faixa → acabamentos fora
  da faixa e do desconto geral → arte; cobrança por pedido repetida
  cobra o maior preço uma vez (`chargedOnce` só nela) e o prazo do
  item soma só o maior adicional. Retrato em `order_item_finishes` e
  totais por item/pedido em orçamento/WhatsApp/PDF/e-mail; pedido
  antigo preservado. Migration V20 (D1/Postgres) sem seed e 6 rotas
  novas de `finishes` (84 no total), com exemplos no Postman. Testes
  novos: 28 (16 unitários + 12 de integração). Publicação só no dev
  em 22/12/2026 junto da simplificação: migration V20 já aplicada
  somente no D1 dev (18 produtos/5 pedidos/5 itens/2 usuários
  preservados, 0 acabamentos, sem seed), Worker dev versão
  `14d28844-f098-41d1-8378-b440d4409403` com 100% do tráfego do dev,
  fumaça verde, `GET /api/finishes` sem login 401 e foto pública
  respondendo 404 para id inexistente; staging apagado e conferido
  ausente. Decisão 10 (cartão “até 3x sem juros”) segue pendente;
  produção intocada. Detalhe no manual §59/§60 e em
  `docs/OPERACAO.md`.

- **Fase 1, Rodada 8A — faixas de preço e área mínima (22/12/2026,
  branch `dev`, só no dev)**: decisões 1A/2A/3A/4A/5A/9A. Faixas por
  produto/variação como percentual de desconto sobre o unitário já
  configurado, editáveis só pela administradora no painel/cadastro,
  com ativa/inativa, vigência America/Recife e simulação; variação
  vigente substitui produto. Quantidade soma linhas iguais
  (produto+variação+configuração), arte por linha intacta e
  indisponível fora. Item com faixa sai do desconto geral salvo
  interruptor do produto (desligado, com aviso). Área/largura/altura
  mínimas são cobrança mínima por peça, sem recusar medida, com
  recorte sobre a área cobrada e prévia m² unificada com o servidor.
  Visitante vê faixas vigentes, catálogo mostra menor preço alcançável
  e selo sem falar em quantidade mínima; carrinho mostra faixa e
  próxima faixa. Retrato por item e separação desconto das
  faixas/desconto geral em orçamento/WhatsApp/PDF/e-mail; pedido antigo
  preservado. Migration V19 (D1/Postgres). Validação: 483 testes, integração 164, migration V19 só no D1 dev
  (18 produtos/5 pedidos/5 itens/2 usuários preservados), Worker dev
  versão `df8c5deb-2a04-4454-bc5a-85b764bb5d86` com 100% do tráfego
  do dev, fumaça verde com 21 conferências e staging apagado. A
  Rodada 8B (decisões 6A/7A/8A) está registrada acima, com publicação
  no dev pendente; a decisão 10 (cartão) segue pendente e a produção
  segue intocada. Detalhe no manual §58.

- **Fase 1, Rodada 7 — responsáveis por etapa (21/12/2026, branch
  `dev`, publicado só no dev em 22/12/2026)**: pessoa específica por etapa interna
  (atendimento/verificação, arte, produção, entrega e pagamento
  paralelo), visível só para a equipe no card “Responsáveis”, com
  seletor de funcionários ativos, “Sem responsável”, “Assumir para
  mim”, destaque da etapa atual/pagamento e histórico completo.
  Lista com responsável atual e filtros combináveis “Meus pedidos”
  (etapa atual ou pagamento pendente meu, sem duplicar) e “Sem
  responsável”, resolvidos no SQL. Equipe lançando nasce responsável
  por atendimento/pagamento; cliente lançando nasce sem responsável
  destacado. Migration V18 (D1 e Postgres) com histórico, retratos de
  nome/papel, unicidade da vigente e migração de quem lançou só p/
  atendimento/pagamento. Sininho interno p/ a nova pessoa, sem
  autonotificação nem e-mail/WhatsApp novo; excluído/rebaixado aparece
  precisando trocar. Validação: `npm run check` verde com 471 testes,
  integração com 158 testes e migration V18 aplicada só no banco dev
  (sem reaplicar na retomada). Em 21/12/2026 o cartão de aprovação da
  Cloudflare expirou antes da publicação; em 22/12/2026, com nova
  autorização da dona, o Worker foi publicado só no dev (versão
  `5d79b732-433e-495e-837a-82b95c78dbc8`, 100% do tráfego do dev),
  preservando D1/R2 do dev, `JWT_SECRET` só pelo nome/binding, Cron
  `*/30 * * * *`, observability/logs, assets/`_headers`, SPA e canais
  de e-mail/WhatsApp desligados. A tabela temporária de deploy foi
  conferida, recriada completa e apagada ao final; contagens do dev
  preservadas (5 pedidos, 2 usuários, 6 atribuições vigentes).
  Fumaça verde com 21 conferências; rotas
  `stage-assignments` sem login responderam 401 e o bundle no ar
  contém card/filtros de responsáveis. Não testado logada no aparelho
  da dona. Produção intocada. Detalhe no manual §57.
- **Fase 1, Rodada 6 — restaurar padrão do Personalizar com desfazer
  (21/12/2026, branch `dev`, publicado só no dev)**: confirmação
  listando todo o visual que volta ao padrão (tema, aviso, banner,
  logo, vitrine e rodapé), cópia de segurança no servidor da
  personalização da tela (inclusive não salva) com imagens protegidas,
  “Desfazer restauração” persistente até usar/limpar a cópia e nova
  restauração substituindo a anterior. Interruptores de avisos e
  pontos de retirada preservados; rodapé restaura só na prévia com
  confirmação e desfazer local. Sem migration. Validação: 464 testes
  (integração 153), publicação só no dev e fumaça verde com 24
  conferências. Detalhe no manual §56.
- **Fase 1, Rodada 5 — arte por produto editável (21/12/2026, branch
  `dev`, publicado só no dev)**: “Valor da criação de arte” editável
  pela administradora um por um no painel Produtos/Tabela e no
  cadastro/edição do produto, com “Arte grátis” (zero); produto
  existente/novo nasce em R$ 40,00 (migration V17 no D1 e no Postgres,
  aplicada só no dev). Cobrança por linha/item do carrinho — quantidade
  não multiplica, mesmo produto em duas linhas cobra duas vezes,
  indisponível não cobra — com retrato por item
  (`order_items.art_fee_cents`) e total no pedido; contratar depois usa
  valores atuais, não duplica (inclusive grátis) e não marca pago;
  catálogo mostra a arte separada do preço e
  orçamento/detalhe/e-mail/PDF mostram por item + total. Validação:
  `npm run check` verde (455 testes; integração 148), publicação só no
  dev e fumaça verde. Detalhe no manual §55.
- **Fase 1, Rodada 4 — favicon CG e cadastro limpo (21/12/2026,
  branch `dev`, publicado só no dev)**: aba/atalho com símbolo
  simplificado **CG** aprovado (fundo preto, rosa `#ff2e88`, amarelo
  `#ffc400`, azul `#00a8e8`, letras brancas) em SVG e PNG
  16/32/180/192/512, manifest e tema `#111111`, cache de 1 dia sem
  `immutable`; logo completa continua no site/orçamento. Cadastro
  público mantido com 5 campos (nome, e-mail, senha, WhatsApp,
  nascimento 18+) e estado civil retirado de Meu perfil, Clientes e
  Perfis: API não devolve nem grava estado civil novo, envio antigo é
  ignorado sem quebrar o fluxo e o histórico/coluna ficam preservados,
  sem migration. Validação: `npm run check` verde (449 testes;
  integração 143), publicação só no dev e fumaça verde (24
  conferências). Detalhe no manual §54.
- **Fase 1, Rodada 3 — produto indisponível (21/12/2026, branch
  `dev`, publicado só no dev)**: produto desativado não some mais —
  aparece marcado **Indisponível** na vitrine, carrossel, destaques,
  dropdown e catálogo, com preço visível apagado e sem botão/fluxo
  de compra; DTO público expõe só `active`, sem gabarito/internos.
  Item já no carrinho que ficou indisponível continua visível, fora
  do total/desconto/prazo, e bloqueia a finalização até remover.
  Adm vê todos em Produtos/Tabela e desativa/reativa; não-adm segue
  sem gerenciar produto. Servidor mantém `PRODUTO_INATIVO` (422) sem
  gravar pedido/ficha/pagamento e pedido antigo é preservado. Sem
  migration nem dependência nova. Validação: `npm run check` verde
  (442 testes; integração 141), publicação só no dev e fumaça
  verde. Detalhe no manual §53.
- **Fase 1, Rodada 2 — impedir clientes duplicados (20/12/2026,
  branch `dev`, publicado só no dev)**: WhatsApp comparado
  normalizado (máscara, espaços e +55) e e-mail sem caixa; equipe
  cadastrando/editando ficha ou lançando pedido com WhatsApp de
  outra ficha ativa recebe `CLIENTE_DUPLICADO` (409) nomeando o
  campo e com `detalhes.clienteExistente` p/ usar o cadastro
  existente (modal no formulário de pedido, sem redigitar); mesma
  pessoa digitada de novo reaproveita a ficha e nada é mesclado
  automaticamente. E-mail duplicado no painel da adm devolve quem já
  tem o e-mail (`EMAIL_JA_CADASTRADO`); cadastro público segue sem
  detalhes e **não** é bloqueado só por WhatsApp compartilhado —
  por isso sem índice único de WhatsApp e sem migration (dev
  conferido: 2 fichas, nenhum repetido). Validação:
  `npm run check` verde (438 testes; integração 138), publicação só
  no dev e fumaça verde. Detalhe no manual §52.
- **Fase 1, Rodada 1 — contato obrigatório, contatos clicáveis e
  mostrar senha (20/12/2026, branch `dev`, publicado só no dev)**:
  pedido sem WhatsApp/telefone válido é recusado no servidor
  (`CONTATO_PEDIDO_OBRIGATORIO`, 422) sem gravar pedido nem ficha;
  detalhe do pedido da equipe mostra e-mail do cliente (`clientEmail`
  no DTO, em lote) e links de WhatsApp, ligação e e-mail; campos de
  senha do login/cadastro/redefinição e de Meu perfil ganharam
  mostrar/ocultar. Sem migration nem dependência nova. Validação:
  `npm run check` verde (433 testes; integração 133), publicação só
  no dev e fumaça verde. Detalhe no manual §51.

### Publicado

- **Cadastro menor e Passo 12 em produção (20/12/2026, PUBLICAR da
  dona, sem a Fase 1)**: backup novo
  `cardgraf-db-producao-2026-12-20-2359.sql` (39.343 bytes) na pasta
  privada do Drive, sem compartilhamento/link, restauração local e
  contagens conferidas (2 usuários, 7 clientes, 0 pedidos, 16
  produtos, 0 pagamentos, 16 migrations); nenhuma migration nova
  (V1–V16 já aplicadas); CI do PR #3 verde e merge na `main`;
  Worker publicado da árvore do fechamento do Passo 12 preservando
  bindings `DB`/`FILES`/`ASSETS`, segredos, Brevo ativo, WhatsApp
  desligado e Cron de 30 minutos. Conferido no ar: home, rota
  profunda, JS/CSS com tipo/cache/`nosniff`, `/api/health`, catálogo,
  canais de código (`email: true`, `whatsapp: false`), rota
  protegida sem login (401) e cadastro sem WhatsApp recusado (400)
  nomeando o campo. A Rodada 1 da Fase 1 continua só na branch `dev`,
  fora desta publicação. Não testado: visual/logado no aparelho da
  dona e envio real do código de cadastro.

### Alterado

- **Passo 12, Rodada 4 — App dividido por telas e casca; fechamento do
  Passo 12 (20/12/2026, branch `dev`, publicado só no dev)**:
  organização do código sem mudar tela nem comportamento. O `App.tsx`
  de 1.085 linhas ficou com 567 (estado e navegação) e a apresentação
  foi para `TopoApp.tsx` (415), `TelasApp.tsx` (303, mesmo code
  splitting), `ModaisApp.tsx` (70) e `CascaLogin.tsx` (55), sobre
  `app-base.ts` (21) — JSX movido na íntegra, regras vivas preservadas
  e nenhuma dependência nova. Fecha o Passo 12 (Rodadas 1–4, manual
  §47–§50); as 4 prévias divergentes do §47 seguem sem unificar,
  aguardando decisão da dona. Validação: `npm run check` verde (430
  testes, igual à base), publicação só no dev preservando
  bindings/segredos/Cron/`_headers`, `curl -I` em `/`/JS/CSS e
  `npm run test:fumaca` verde. Produção intocada: segue sem cadastro
  menor e sem Passo 12 até `PUBLICAR`. Detalhe no manual §50.

- **Passo 12, Rodada 3 — formulário de pedido dividido por blocos
  (20/12/2026, branch `dev`, publicado só no dev)**: organização do
  código sem mudar tela nem comportamento. O `FormularioPedido.tsx` de
  1.583 linhas ficou com 834 (estado, cálculo, CEP, validações e
  envio) e a apresentação foi para `FormularioPedidoItens.tsx` (417),
  `FormularioPedidoPagamento.tsx` (283), `FormularioPedidoEntrega.tsx`
  (170) e `FormularioPedidoArte.tsx` (97), sobre
  `formulario-pedido-base.ts` (60) — JSX movido na íntegra, regras
  vivas preservadas, nenhuma dependência nova e as 4 prévias
  divergentes do manual §47 sem unificar, aguardando decisão da dona.
  Validação: `npm run check` verde (430 testes, igual à base),
  publicação só no dev preservando bindings/segredos/Cron/`_headers` e
  `npm run test:fumaca` verde. Produção intocada. Detalhe no manual
  §49.

- **Passo 12, Rodada 2 — pedidos divididos por assunto (20/12/2026,
  branch `dev`, publicado só no dev)**: organização do código sem mudar
  comportamento. O `orders.service.ts` de 1.802 linhas virou fachada
  (139 linhas, mesma API pública) delegando para
  `pedidos-criar.service.ts` (504), `pedidos-status.service.ts` (642),
  `pedidos-arte.service.ts` (283) e `pedidos-pagamento.service.ts`
  (204), sobre a base compartilhada `pedidos-base.ts` (225) — corpos
  movidos na íntegra, regras vivas preservadas, nenhuma dependência
  nova. Validação: `npm run check` verde (430 testes, igual à base),
  publicação só no dev preservando bindings/segredos/Cron/`_headers` e
  `npm run test:fumaca` verde. Produção intocada. Detalhe no manual
  §48.

- **Passo 12, Rodada 1 — regras puras com fonte única (20/12/2026,
  branch `dev`, publicado só no dev)**: organização do código sem mudar
  resultado nem comportamento. Novo pacote do próprio projeto
  `packages/regras` (`@cardgraf/regras`, workspace do npm, custo zero,
  sem dependência nova) com datas/dias úteis, pagamento/juros do
  cartão, preço/m²/desconto e status/fluxo/prazo — tela e servidor
  importam da mesma fonte, sem os espelhos que viviam em
  `apps/web/src/utils/format.ts`. Quatro prévias da tela ficaram locais
  porque **não** eram idênticas ao servidor (`montarEntradas`,
  `statusAoConcluir`, `calcularItemPorM2`, `ehCartaoCredito` — detalhe
  no manual §47, aguardando decisão da dona). Validação: `npm run
  check` verde (430 testes, igual à base), dry-run do Worker dev com
  bindings dev, publicação só no dev preservando D1/R2/segredo/Cron e
  `npm run test:fumaca` verde. Produção intocada.

### Adicionado

- **Cadastro menor do cliente (20/12/2026, branch `dev`)**: Suelen
  confirmou as 3 recomendações da proposta e mandou implementar.
  Cadastro público com 5 campos (nome, e-mail, senha, WhatsApp
  obrigatório e nascimento 18+); usuário gerado do e-mail sem
  colidir e editável em Meu perfil; endereço e CPF/CNPJ fora do
  cadastro, pedidos no pedido/perfil; conta antiga continua entrando
  (inclusive usuário com espaço). Produção intocada. Detalhe no
  manual §46.

### Documentação

- **Passo 11 — documentação e cadastro (20/12/2026, branch `dev`)**:
  só documentação, nenhum código alterado e produção intocada.
  (1) O manual único foi dividido sem renumerar seção: seções 1–14
  foram para `docs/INSTALACAO.md` e `docs/MANUAL.md` virou o índice da
  documentação mantendo as seções 15–45, para referências "manual §X"
  continuarem válidas. (2) Novo `docs/GUIA-ATENDENTE.md`, guia curto
  sem termos técnicos para balcão e WhatsApp, fiel às regras vivas
  (só imprime após mínimo de 50%, prazo após arte aprovada e pagamento
  confirmado, valor a pagar nunca zerado/como pago, arte só aprova com
  layout); README sem e-mail pessoal e com o estado atual honesto
  (migrations V1–V16, R2 e e-mail ativos, WhatsApp pendente,
  recuperação de senha e testes de integração existentes).
  (3) `docs/PROPOSTA-CADASTRO-MENOR.md`: proposta de reduzir o
  cadastro de cliente de 8 campos visíveis para 5 (nome, e-mail,
  senha, WhatsApp e nascimento), tirando endereço/CPF do cadastro e
  gerando o usuário a partir do e-mail — só proposta, aguardando a
  decisão da Suelen, sem alterar código nem cadastro.

### Publicado

- **Passos 8–10 em produção (20/12/2026)**: concluída a publicação
  autorizada pela Suelen, retomando de onde tinha parado em
  17–18/12/2026. Antes: `npm run check` verde (typecheck, lint,
  **424 testes** e build) e backup novo do D1 de produção
  (`cardgraf-db-producao-2026-12-20-1442.sql`, 40.287 bytes) na pasta
  privada "CardGraf SG — Backups privados" do Google Drive, sem
  compartilhamento/link, com restauração local conferida
  (2 usuários, 7 clientes, 0 pedidos, 16 produtos, 0 pagamentos,
  16 migrations). As migrations **V13–V16 já estavam aplicadas** em
  produção e não foram reaplicadas. Worker publicado preservando
  bindings `DB`/`FILES`/`ASSETS` e os segredos existentes, Brevo
  ativo, WhatsApp desligado e **Cron de 30 min ligado**. Conferido
  no ar: home, rota profunda, JS/CSS com Content-Type, cache e
  `nosniff` corretos, `/api/health`, catálogo público com 16
  produtos, canais de código (e-mail ligado, WhatsApp desligado),
  rota protegida sem login respondendo 401 e contagens preservadas.
  Os temporários de publicação foram apagados depois da conferência.
  Não testado: leitura visual/logada da Suelen no aparelho, envio
  real de e-mail e disparo do Cron no horário. O Passo 11 não
  começou nesta rodada. Manual §45 e `docs/OPERACAO.md` §8.

### Testado

- **Rodada agendada de testes de integração (23/12/2026, branch `dev`)**:
  conferência das rotas do dia confirmou as mesmas **84 rotas**
  (nenhuma nova ou alterada desde a Rodada 8B), sem erro conhecido
  novo. `npm run test:integracao` passou com **176 testes** em 20
  arquivos; `npm run check` passou com typecheck, lint, **518
  testes** em 54 arquivos e build; `npm run test:fumaca` passou no
  ambiente dev, só leitura (21 conferências), provando o dev
  publicado (Rodada 8B + simplificação + primeira correção do
  Sair) — a segunda correção do Sair (manual §61) segue só na
  branch `dev`, aguardando cartões para publicar só no dev. Só
  documentação foi atualizada (registro da rodada e estado de
  publicação da Rodada 8B); nenhum código mudou, nada foi
  publicado e produção não foi tocada. Não foram testados leitura
  visual/logada no aparelho, D1/R2 reais além da fumaça pública do
  dev, consulta real de CEP nem envio real de e-mail/WhatsApp.
  Manual §39 e `docs/TESTES.md`.
- **Rodada agendada de testes de integração (21/12/2026, branch `dev`)**:
  conferência das rotas do dia confirmou **78 rotas** (5 novas desde
  19/12: 3 da Rodada 6 e 2 da Rodada 7, já com casos completos), sem
  erro conhecido novo. `npm run test:integracao` passou com **158
  testes** em 18 arquivos; `npm run check` passou com typecheck, lint,
  **471 testes** e build; `npm run test:fumaca` passou no ambiente dev,
  só leitura (21 conferências), provando o dev publicado (Rodada 6) —
  a Rodada 7 segue sem publicar no dev (cartão da Cloudflare expirado;
  o JS no ar não contém `stage-assignments`). Só documentação foi
  corrigida (contagens 73→78, linhas duplicadas e o registro de
  publicação da Rodada 7); nenhum código mudou, nada foi publicado e
  produção não foi tocada. Não foram testados leitura visual/logada no
  aparelho, D1/R2 reais além da fumaça pública do dev, consulta real
  de CEP nem envio real de e-mail/WhatsApp. Manual §39 e
  `docs/TESTES.md`.
- **Rodada agendada de testes de integração (19/12/2026, branch `dev`)**:
  conferência das rotas do dia confirmou as mesmas **73 rotas**, sem rota
  nova ou alterada e sem erro conhecido novo. `npm run test:integracao`
  passou com **127 testes** em 11 arquivos; `npm run check` passou com
  typecheck, lint, **424 testes** e build; `npm run test:fumaca` passou
  no ambiente dev, só leitura, com e-mail/WhatsApp desligados. Não foram
  testados leitura visual/logada no aparelho, D1/R2 reais além da fumaça
  pública do dev, consulta real de CEP nem envio real de
  e-mail/WhatsApp. Nenhum código mudou, nada foi publicado e produção
  não foi tocada. Manual §39 e `docs/TESTES.md`.
- **Rodada agendada de testes de integração (17/12/2026, branch `dev`)**:
  conferência das rotas do dia confirmou as mesmas **73 rotas**, sem rota
  nova ou alterada e sem erro conhecido novo. `npm run test:integracao`
  passou com **127 testes** em 11 arquivos; `npm run check` passou com
  typecheck, lint, **424 testes** e build; `npm run test:fumaca` passou
  no ambiente dev, só leitura, com e-mail/WhatsApp desligados. Não foram
  testados leitura visual/logada no aparelho, D1/R2 reais além da fumaça
  pública do dev, consulta real de CEP nem envio real de
  e-mail/WhatsApp. Nenhum código mudou, nada foi publicado e produção
  não foi tocada. Manual §39 e `docs/TESTES.md`.

### Alterado

- **Passo 10, Rodada D — limite de tentativas de login e hash
  versionado (16/12/2026, só no dev)**: só **falhas** contam, por
  conta (usuário e e-mail no mesmo balde; identificador inexistente
  com balde em hash, sem revelar se a conta existe). Após **5
  falhas**, atraso progressivo de 5 s dobrando com **teto de 5 min**
  (`429 LOGIN_AGUARDE`, mensagem clara e `Retry-After`); tentativa
  recusada pelo atraso não conta nem estende, e passado o atraso a
  **senha certa entra e limpa o contador — nunca bloqueio duro**
  (bloquear a conta viraria negação de serviço contra a dona).
  **Teto agregado por IP contando só falhas** (100 falhas/h, atraso
  com teto de 60 s): rede compartilhada (loja/escola) logando certo
  nunca conta nem é bloqueada. Contador **persistente** na migration
  **V16** (`login_attempt_counters`, D1 e Postgres, aplicada só no
  dev), gravando só falhas — sucesso comum não escreve no banco —
  com expiração de 24 h e limpeza no Cron de 30 min. **Hash de senha
  versionado** (`pbkdf2-sha256$v1$<iterações>$<salt>$<hash>`): senha
  antiga continua entrando e migra de forma transparente no login;
  as **100 mil iterações foram mantidas** de propósito (não
  enfraquecer a senha para caber na cota de CPU; o formato permite
  subir o custo no futuro). Sessão/JWT e troca de senha intactos, sem
  dependência nova e sem custo. Com isso as 4 propostas do Passo 10
  estão aplicadas no dev; produção segue sem os Passos 8–10 até o
  `PUBLICAR`. Manual §45.

- **Passo 10, Rodada C — imagens de aparência no R2 (16/12/2026, só
  no dev)**: logo, banner e imagens da vitrine enviadas do aparelho
  passam a morar no **R2** (binding `FILES`, chave
  `aparencia/<destino>/<versão>`), com só um ponteiro pequeno em
  `settings` — URLs e tela Personalizar **não mudam**. Imagem antiga
  em base64 continua exibindo e **migra sozinha** na primeira leitura
  ou ao salvar a aparência, conferindo o objeto no R2 antes de
  remover o base64 (migração única e idempotente; falha não perde
  imagem). Sem R2, a imagem nova usa a reserva em base64, sem quebrar
  a tela. Órfãs da vitrine fora de uso são coletadas ao salvar a
  aparência (folga de 1 h do envio; imagem em uso nunca). Teto de
  180 KiB e validação por conteúdo preservados; ETag igual responde
  304 sem baixar do R2. Conferido no dev: 4 imagens migradas,
  `settings` de 431.885 para 663 caracteres, imagens servindo 200
  `image/webp` e fumaça verde (agora conferindo as imagens também).
  Sem migration, sem dependência nova e sem custo; produção migra
  sozinha após o `PUBLICAR`, com backup antes. Manual §18.2/§22.7/§45.

- **Passo 10, Rodada B — assets da tela na borda (16/12/2026, só no
  dev)**: `run_worker_first` sai de `true` para **`["/api/*"]`** no
  `wrangler.toml` (dev e produção; produção só entra no `PUBLICAR`).
  Index, JS e CSS passam a ser servidos como asset na borda da
  Cloudflare, **sem gastar invocação do Worker** na abertura da
  tela, com `apps/web/public/_headers`: `nosniff` em tudo, cache
  imutável de 1 ano só em `/assets/*` (arquivos com hash no nome) e
  index revalidando a cada abertura (`max-age=0, must-revalidate`),
  para não ficar preso em versão velha. `/api/*` continua sempre no
  Worker. A correção de Content-Type por extensão
  (`http/static-assets.ts`, regressão do manual §20) ficou como
  segunda camada. Conferido no dev com `curl -I` e fumaça verde:
  HTML/JS/CSS com tipo certo, cache e `nosniff` como o esperado,
  rota profunda da SPA servindo o index e API respondendo JSON
  (health ok, protegida 401). Sem migration, sem dependência nova e
  sem custo. Manual §20/§45.

- **Passo 10, Rodada A — sininho espaçado (16/12/2026, só no dev)**:
  o polling da contagem de notificações sai de 30 s para **~60 s
  (equipe) / ~120 s (cliente)**, com variação aleatória de ±20%
  (jitter) para as abas não buscarem juntas — de 120 para 60/30
  requisições/hora por usuário. Aba escondida vira **pausa de
  verdade** (relógio cancelado, nenhuma requisição; busca imediata
  ao voltar). Poll que falha **não repete na hora** (sem retry da
  tela): recua dobrando a espera até 8 min e respeita o
  `Retry-After` do servidor. Os **avisos de pedido atrasado** passam
  a nascer no Cron de 30 min que já existia, não mais a cada poll
  (podem levar até ~30 min após a virada do prazo). Toast de
  notificação nova, contador e anti-duplicação preservados; sem
  migration, sem dependência nova e sem custo. Manual §15/§45.

### Adicionado

- **Passo 10 — limites do plano gratuito medidos no dev (15/12/2026,
  só no dev, sem aplicar correções)**: logs do Worker ligados somente
  no ambiente dev (`[env.dev.observability]`, amostragem de 100%,
  traces desligados; cota de ingestão de 0,5 GB/dia é da conta toda).
  Medições com dados falsos apagados ao final: CPU do login p50 de
  39,7 ms (acima dos 10 ms/invocação do gratuito — erro conhecido),
  consultas por requisição das telas principais sem N+1, pedido com
  50 itens em 825 ms no dev, PDF de 50 itens em 4,3–6,0 ms locais,
  exclusão de 100 pedidos em 1.722 ms no dev, sininho a 120
  requisições/hora por usuário (100 usuários/8 h = 96 mil, 96% da
  cota diária) e D1/R2/Cron com folga grande. Tabela completa,
  erros conhecidos de cota e propostas (sininho, `run_worker_first`
  restrito, imagens de aparência no R2, tentativas de login) no
  manual §45, aguardando OK da Suelen uma a uma.

- **Passo 9 — confiabilidade (15/12/2026, só no dev)**: pedido, itens
  e pagamento inicial gravam num **batch transacional** (tudo junto ou
  nada) com **chave de idempotência** por tentativa de finalizar
  (migration **V15**, D1 e Postgres) — toque duplo ou retry após queda
  de rede devolve o mesmo pedido, sem duplicar pedido/pagamento/aviso.
  E-mail e WhatsApp ao cliente saem com `ctx.waitUntil`, sem travar a
  resposta, e um **Cron a cada 30 min** reenvia os pendentes da fila
  sem duplicar aviso já enviado (no dev, canais desligados: pendente
  vira `nao_enviado` com o motivo). Datas, virada do dia e prazo em
  dias úteis seguem **America/Recife** e pulam **feriados nacionais**
  (fixos + Sexta-feira Santa); Carnaval/Corpus Christi (ponto
  facultativo) e feriados municipais/estaduais aguardam confirmação
  da Suelen. Manual §44.

- **Passo 8, Rodada 3 — tela "Registrar pagamento" (15/12/2026, só no
  dev)**: o detalhe do pedido ganha o bloco **Pagamentos** com total,
  pago confirmado, aguardando confirmação e falta pagar, formulário de
  registrar/informar pagamento (valor, forma, parcelas no cartão e
  observação) e o histórico completo com situação, quem
  registrou/confirmou/estornou e datas. A equipe registra já confirmado
  e pode confirmar, recusar ou estornar com confirmação na tela; o
  cliente só **informa** nos próprios pedidos — nasce pendente, não
  conta como pago, a equipe é avisada no sininho e confirma ou recusa
  (recusado fica no histórico e libera informar de novo). Estorno sai da
  conta sem apagar a linha e o falta pagar/status recalculam da soma
  confirmada. Sem migration nova. Manual §43.
- **Passo 8, Rodada 2 — tabela de pagamentos `payments` (15/12/2026,
  só no dev)**: migration **V14** (D1 e Postgres) cria `payments` com
  pedido, valor em centavos, forma, parcelas/juros, status
  pendente/confirmado/estornado, datas e quem confirmou/estornou,
  aceitando várias parcelas e formas misturadas no mesmo pedido. Só
  pagamento **confirmado** conta como pago: o que o cliente informa
  fica pendente aguardando a equipe, estorno sai da conta sem apagar o
  histórico e status de pagamento, falta pagar, a receber, carimbos e
  prazo recalculam da soma confirmada. Pedidos atuais convertidos sem
  inventar pagamento: cada entrada registrada virou linha confirmada e
  entrada zerada não virou nada. API
  (`GET/POST /api/orders/:id/payments`, confirmar e estornar) com
  tipos/serviço no frontend; a tela entrou na Rodada 3. Manual §42.
- **Passo 8, Rodada 1 — status de produção e de pagamento separados
  (15/12/2026, só no dev)**: o pedido ganha `productionStatus` e
  `paymentStatus` independentes (migration **V13** no D1 e no Postgres,
  com conversão determinística dos pedidos existentes e a coluna antiga
  `status` preservada como projeção de compatibilidade). Um pedido pode
  estar em produção e pago 50% ao mesmo tempo; editar um eixo não apaga
  o outro; o PATCH aceita os dois eixos e o `status` legado traduzido;
  filtros por eixo combináveis; linha do tempo de 9/12 etapas montada
  dos dois eixos; dois selos e dois seletores na tela; notificações,
  e-mail/WhatsApp e orçamento mostram produção e pagamento; resumo
  agrega por produção e por pagamento. Tabela de migração em
  `docs/REGRAS.md` e manual §41. A tabela de pagamentos entrou na
  Rodada 2 e a tela "Registrar pagamento" na Rodada 3.

### Corrigido

- **Passo 7 — correções pequenas (15/12/2026, só no dev)**: (1) contratar
  criação de arte em pedido já criado não marca mais valor como pago sem
  pagamento — a 1ª entrada fica igual e os R$ 40,00 entram inteiros no
  falta pagar (pedido de R$ 100,00 pago 50% vira total R$ 140,00, 1ª
  entrada R$ 50,00, falta pagar R$ 90,00); (2) **só a administradora
  altera e-mail** (decisão da Suelen em 15/12/2026), com código no e-mail
  novo, aviso ao antigo e troca valendo só após a confirmação do código
  — atendente/designer/cliente recebe `EMAIL_SOMENTE_ADMIN`, e adicionar
  o primeiro e-mail uma vez com código continua valendo; (3) mudar
  perfil (`role`) ou permissão de exclusão (`canDelete`) incrementa
  `sessionVersion` e derruba sessões abertas antes da mudança. Manual
  §40, tabelas do `docs/REGRAS.md` atualizadas e contradição nº 5
  resolvida. Sem migration nova.

### Documentação

- **Tabelas de regras no `docs/REGRAS.md` (15/12/2026, sem alterar
  código)**: preço, pagamento, status, prazo e permissões por perfil,
  cada regra com exemplo com valores em reais e onde está no código
  (arquivo e função), levantadas do código da branch `dev` conferido
  contra README e manual. Onde as fontes divergem, ficou a seção
  "Contradições para a Suelen decidir" com 14 itens numerados e a
  pergunta de cada um — nenhuma versão foi escolhida e nenhum código
  foi corrigido nesta rodada.

### Corrigido

- **Erro conhecido nº 10 — status do valor manual (Rodada 4 de
  correções, última)**: valor manual zerado ou parcial abaixo de 50%
  do total nasce em **Pagamento pendente de aprovação** no servidor
  (`statusInicialPedido`, decisão da dona em `docs/REGRAS.md` regra
  18), com a prévia da tela e a notificação inicial alinhadas. Manual
  de 50% ou mais segue em Pedido em verificação, arte contratada
  sempre em verificação e Pago 50%/Pago inalterados. As duas
  marcações `it.fails` viraram testes normais e a lista de erros
  conhecidos do `docs/TESTES.md` §8 ficou **zerada** (itens 1–10
  corrigidos). Manual §39.
- **Erros conhecidos nº 7–9 — pedido fechado não reabre sozinho
  (Rodada 3 de correções)**: editar entrega/retirada valida o estado
  final antes de gravar — retirada só com ponto existente e ativo
  (422 `PONTO_RETIRADA_INVALIDO`, sem alterar o pedido) e voltar para
  entrega limpa ponto/nome; aprovar arte de pedido entregue/cancelado
  e contratar criação de arte em pedido cancelado/entregue respondem
  422 `PEDIDO_ENCERRADO`, sem voltar etapa, sem somar valor e sem
  reabrir. Testes de integração sem `it.fails`; resta só o erro
  conhecido nº 10 (`docs/TESTES.md` §8). Manual §39.
- **Erros conhecidos nº 4–6 — pedido só aceita o que existe (Rodada 2
  de correções)**: produto inativo não entra em pedido novo nem pela
  API direta (422 `PRODUTO_INATIVO`, sem criar pedido); tamanho, cores
  ou variação fora das opções cadastradas do produto são recusados no
  servidor (422 `OPCAO_PRODUTO_INVALIDA`), sem fator 1 silencioso e
  com opção válida calculando igual; e status personalizado
  inexistente no `PATCH /api/orders/:id` responde 404
  `STATUS_NAO_ENCONTRADO`, nunca 500. Testes de integração sem
  `it.fails`; restam os erros conhecidos nº 7–10 (`docs/TESTES.md` §8).
  Manual §39.
- **Erros conhecidos nº 1–3 — segurança e permissão (Rodada 1 de
  correções)**: aceite LGPD com corpo inválido agora responde 400
  `VALIDACAO` e não registra o aceite; editar perfil nunca deixa
  cliente com permissão de exclusão (`canDelete`), inclusive ao
  rebaixar funcionário; e perfil/permissão são relidos do banco a cada
  requisição, então rebaixar atendente/designer para cliente derruba a
  permissão do token antigo na hora. Testes de integração sem
  `it.fails`; restam os erros conhecidos nº 4–10 (`docs/TESTES.md` §8).
  Manual §39.

### Adicionado

- **Testes de integração da API — Rodada 3 (personalizar, notificações,
  CEP e fumaça do dev)**: casos completos de aparência/imagens (só adm
  salva, PUT parcial preservando o resto, leitura pública com ETag,
  validações `IMAGEM_*`), pontos de retirada (só adm gerencia,
  `todos=1` só dela) e fichas de cliente (equipe, funcionário fora,
  arquivado fora da seleção, reativação só adm); notificações por
  perfil geradas por ações reais, marcar/limpar só as próprias e CEP
  autenticado com reserva (consulta externa substituída por resposta
  falsa, sem rede real). Com isso, **todas as 69 rotas** têm casos
  completos de integração. Comando novo `npm run test:fumaca`: poucas
  requisições só de leitura no link do ambiente dev após publicar
  (página/assets com Content-Type certo, saúde, vitrine, canais
  desligados, rota protegida barrando visitante), sem criar dado, sem
  login, sem e-mail/WhatsApp e recusando rodar contra produção.
  Decisão da dona registrada: valor manual zerado/parcial abaixo de 50%
  nasce em **Pagamento pendente de aprovação** (`docs/REGRAS.md` regra
  18); o código ainda diverge, marcado `it.fails` como erro conhecido
  nº 10 no `docs/TESTES.md` §8, sem corrigir código nesta rodada.
  Manual §39.

- **Testes de integração da API — Rodada 2 (catálogo e pedidos)**:
  casos completos de produtos/status (vitrine pública, só adm gerencia,
  m²/recorte no cadastro, foto/gabarito com upload real) e de pedidos
  (cálculo no servidor, 50%/100%, valor manual só da equipe, falta
  pagar, total zero recusado, m² com snapshot, cliente só vê os
  próprios, produção só com arte aprovada + pagamento confirmado,
  anexos, contratar arte uma vez, exclusão individual/em lote,
  armazenamento, clientes e resumo), mais fluxos ponta a ponta
  cadastro → pedido → arte → aprovação → pagamento → entrega →
  exclusão, com e sem criação de arte. Seis erros conhecidos novos
  marcados `it.fails` e listados no `docs/TESTES.md` §8 (itens 4–9),
  sem corrigir código nesta rodada. Manual §39.
- **Testes de integração da API — Rodada 1 (conta e acesso)**:
  `docs/TESTES.md` mapeia as **69 rotas** da API (método, perfis, regra e
  casos); base em `apps/api/src/__tests__/integracao/` chama a aplicação
  Hono real sobre **SQLite real** (adaptador local + migrations, sem
  mocks de repositório, só dados falsos, e-mail/WhatsApp desligados como
  no dev); guarda-chuva **falha se existir rota sem teste** e varredura
  sem login cobre as 69 rotas; conta/acesso (auth + perfis + health) com
  casos completos por perfil. Comando novo `npm run test:integracao`
  (também roda no `npm test`/CI). Três erros conhecidos marcados
  `it.fails` e listados no `docs/TESTES.md` §8, sem corrigir código
  nesta rodada. Manual §39.

- **Relatório final obrigatório e publicação protegida**: regras 15–17
  em `docs/REGRAS.md` — ao final de todo pedido com alterações, dizer o
  que mudou, o que foi testado de verdade, o que não foi e o link de
  teste, atualizando este CHANGELOG; banco temporário do teste de
  restauração só apaga no próximo backup; `main` protegida por ruleset
  criado pela dona (pull request + check `check` aprovado) e publicação
  em produção só com `PUBLICAR`, com backup privado, CI verde e
  migrations listadas antes, conferindo o sistema no ar depois.
  Passo a passo em `docs/OPERACAO.md` §8. Manual §38.
- **Backup semanal privado**: regra da dona registrada em
  `docs/REGRAS.md` (regra 14) e `docs/OPERACAO.md` §4 — backup do D1 de
  produção toda semana (segundas de madrugada, America/Recife, com
  aviso) e antes de cada mudança no banco de produção, na pasta privada
  "CardGraf SG — Backups privados" do Google Drive, sem compartilhar e
  sem link, nunca no GitHub. Dev/local sem backup (dados falsos).
  Backup de 14/12/2026 copiado para a pasta e conferido privado.
  Manual §37.
- **Backup e operação documentados** (`docs/OPERACAO.md`): backup do D1
  de produção gerado em 14/12/2026 e guardado fora do GitHub, restauração
  testada em banco temporário com contagens iguais às de produção
  (usuários, clientes, pedidos, produtos e migrations), passo a passo de
  como copiar os arquivos do R2 (rclone/Wrangler, gratuito) e de como
  instalar, rodar local, aplicar migrations e publicar dev/produção
  (produção só com `PUBLICAR`). Erro real da importação
  (`no such table: main.users`) e o contorno estão no manual §36.

- **Integração contínua no GitHub Actions**: `.github/workflows/ci.yml`
  roda em push para `main`/`dev` e em pull request, com Node.js 22,
  `npm ci` e `npm run check` no job `check`. O CI não faz deploy nem usa
  segredos. Manual §35.
- **Regras de trabalho e ambiente dev**: `docs/REGRAS.md` com as regras
  da Suelen (custo zero, máximo de 3 itens por rodada, branch/ambiente
  dev, produção só com `PUBLICAR`), referenciado no `AGENTS.md`.
  Ambiente dev na Cloudflare gratuita com Worker, D1, R2 e segredo
  próprios, migrations V1–V12 aplicadas só no banco dev, e-mail e
  WhatsApp desligados e nenhum dado de cliente. Dry-run conferiu banco
  e bucket dev antes da publicação. Manual §34.

### Pendente (honestidade)

- Código e avisos por **WhatsApp via WAHA**: adaptador pronto, mas o WAHA
  ainda **não foi conectado** (falta servidor sempre ligado, parear o número
  por QR code e cadastrar o segredo). Enquanto isso, nada é enviado pelo
  WhatsApp e a tela avisa.
- **Docker e PostgreSQL local** não foram testados de ponta a ponta no
  ambiente do assistente (sem Docker instalado); SQLite local foi testado.
  A primeira subida com Docker/Postgres deve ser validada na máquina da
  Suelen (Linux Mint), conforme o manual §14.6.
- Testes visuais finais da Suelen no celular, notebook e TV, e conferência
  dos preços por m² de banner/adesivo na tabela de produtos.
- Ainda não há testes end-to-end de navegador nem de carga em produção
  (a carga foi local, simulando 10/20/50/100 usuários).

## [2026-12-14] — Segurança, avisos ao cliente e correções de perfil

### Segurança

- **Rotação do `JWT_SECRET` de produção**: o arquivo local
  `apps/api/.dev.vars` entrou por engano no histórico público do GitHub no
  primeiro envio. Como segredo na Cloudflare é só de escrita, não deu para
  comparar valores; um segredo novo foi gerado e cadastrado direto na
  Cloudflare, sem passar por chat, código ou commit. A chave do histórico
  não serve mais para a produção. Todas as sessões foram invalidadas
  (entrar de novo); nenhum dado foi apagado. Manual §33.

### Adicionado

- **Avisos ao cliente por e-mail** (Brevo ativo): pedido registrado envia
  e-mail com resumo e **orçamento em PDF anexo**; cada atualização de status
  envia novo e-mail com a etapa do fluxo, falta pagar e próximo passo. Só
  cliente com e-mail verificado e aceite LGPD; anti-duplicação por evento;
  fila com retry; liga/desliga em Personalizar → Avisos ao cliente.
  A mesma lógica está pronta para WhatsApp (PDF como arquivo + texto) e só
  sai quando o WAHA for conectado. Manual §31.
- **Editar endereço de retirada** (pontos/balcões) apenas no perfil
  administradora. Manual §29.
- **Reativar cliente** arquivado (só administradora), voltando à lista de
  seleção como cliente de balcão. Manual §32.

### Corrigido

- **Cliente já deletado fora da lista "cliente já cadastrado"** ao registrar
  pedido: ficha de conta excluída é arquivada (migration V12), continua no
  histórico com selo "conta excluída — só histórico" e pedido com cliente
  arquivado é recusado com `CLIENTE_ARQUIVADO`. Manual §32.
- **Editar cliente** não cai mais em `VALIDACAO` quando a conta antiga não
  tem e-mail, e a mensagem de validação diz qual campo está inválido.
- **Excluir cliente/funcionário** não dá mais `ERRO_INTERNO`: exclusão
  segura preserva pedidos e ficha, desvinculando a conta. Manual §30.
- **Data de nascimento obrigatória** no cadastro (rótulo e validação, regra
  18+ mantida) e **nome de usuário sem espaços** (conta antiga com espaço
  continua entrando). Manual §30.

## [2026-12-13] — Sistema no ar, vitrine, fluxo, perfis e R2

### Adicionado

- **Sistema em Node + TypeScript** (React no frontend, API REST Hono no
  backend), publicado gratuitamente na **Cloudflare** (Workers + D1),
  com camadas rotas → serviços → repositórios, DTOs/Zod, exceptions com
  códigos de erro e pop-ups, migrations estilo Flyway, testes unitários,
  Docker para desenvolvimento local, manual Windows/Linux Mint, coleção
  Postman e README de portfólio.
- **Pedidos e orçamento automáticos**: cálculo unitário × quantidade,
  variações com foto/descrição, cartão 1–12x, banner e adesivo por m²
  (largura × altura; adesivo com recorte +R$ 20,00/m²), logo no orçamento,
  baixar/compartilhar/WhatsApp do cliente.
- **Concorrência**: consultas otimizadas com índices e paginação, cache
  curto, rate limiting com pop-up em vez de queda, retry só em leitura e
  teste de carga local com 10/20/50/100 usuários simultâneos sem erros.
  Manual §15.
- **Notificações internas por perfil**: sininho vetorizado branco no canto,
  central com não lidas, pedido novo avisa adm/atendentes/designer com link
  para o pedido e toda mudança de status avisa os envolvidos; cliente só
  vê as dos próprios pedidos. Limpar notificações já lidas. Manual §15/§27.
- **Personalização modular da administradora**: cores e tamanhos de fontes
  (título, geral, descrição), cards, banner do topo, menu, rodapé e fundo,
  com prévia "ver como cliente", imagem do banner/logomarca pelo aparelho,
  tamanho do banner e logo clicável para o início. Manual §16/§18.
- **Responsividade** para celular, tablet, notebook, PC e TV, menu
  hambúrguer (3 listras) no celular e pop-ups que cabem na tela. Manual
  §16–§18.
- **Carrinho** item a item, continuar escolhendo sem perder produtos,
  selecionar itens para remover, limpar carrinho, total do pedido (não
  soma de unitários) e clique no carrinho abre o carrinho em todos os
  perfis. Manual §16/§27/§28.
- **Pagamento claro**: "pago 50%" e "pago" setam e bloqueiam as entradas
  iguais no adm e no cliente (cliente sem "valor manual"), parcela única em
  palavras simples, caixas de valor total/1ª/2ª entrada com texto embaixo,
  "falta pagar" sem constar como já pago, aviso do comprovante Pix e de que
  só imprime após no mínimo 50%. Pedido com valor igual ou menor que zero
  não registra. Manual §16/§19/§23/§28.
- **CEP** no registro do pedido puxando rua/bairro/cidade, com número e
  ponto de referência e preenchimento manual de reserva. Manual §16/§19.
- **Boas-vindas e vitrine**: tela de apresentação com produtos deslizando
  lateralmente, visitante monta o carrinho mas só conclui logado, faixa de
  mensagens rolando em loop, topo com busca/entrar/carrinho, categorias com
  card suspenso e categorias redondas clicáveis, banners em carrossel,
  seções rolantes criáveis com o botão "+" (direção, animação e quantidade)
  e selos de confiança — tudo editável no Personalizar. Botões de WhatsApp
  só "Fale conosco", sem exibir número e sem duplicar. Manual §17/§22.
- **Fluxo do pedido em linha do tempo** (com e sem criação de arte),
  começando do zero no carrinho e avançando após o registro; etapas
  "pagamento confirmado" após pago 50% e após pago; com criação de arte, o
  pedido entra em "pedido em verificação" depois do pagamento confirmado,
  independente do valor pago. **Prazo de produção** só conta, em dias úteis,
  após arte aprovada e pagamento confirmado. Manual §21/§23/§25.
- **Rodapé completo e editável** no estilo de loja: Institucional, Minha
  conta, Fale com a gente, Pagamento e Entrega, redes sociais e linha
  final, com textos/cores editáveis no Personalizar. Manual §21/§23.
- **Conta e perfil**: cadastro com e-mail válido confirmado por código de
  6 dígitos, login por usuário ou e-mail, meu perfil completo, nascimento
  18+/estado civil/tipo de pessoa definidos uma única vez, até 2 endereços
  sempre editáveis, e-mail adicionado pelo cliente só na primeira vez
  (atendente/adm editam depois), painel da adm editando cada usuário com
  auditoria, alterar senha e "esqueci minha senha". WhatsApp com DDD no
  cadastro, pronto para automação futura. Manual §21/§23.
- **Funcionários separados de clientes** e novo perfil **designer gráfico**
  com as mesmas permissões do atendente. Manual §24.
- **Lista de pedidos**: selecionar todos de um status, excluir selecionados
  respeitando permissão, ordenar por data/nome e cards menores. Manual §26.
- **R2 ativado**: bucket de arquivos ligado ao sistema; foto, gabarito,
  layout e comprovante anexam de verdade (testado com anexo real, baixado
  e conferido). Manual §28.
- **Código de verificação por e-mail via Brevo ativo e testado** pela
  Suelen (remetente verificado, chave guardada como segredo na Cloudflare)
  e **opção de código por WhatsApp via WAHA preparada** na tela e no
  servidor, aguardando conexão. Manual §28.

### Corrigido

- Link de produção baixava um arquivo em vez de abrir o site
  (`Content-Type` errado dos assets); corrigido na raiz com testes de
  regressão. Manual §20.
- CEP não buscava/preenchia e pedido com vários itens não salvava
  (limite de variáveis do D1); corrigidos com reserva de busca e gravação
  em lotes. Manual §19.
- Cards de produto compactos em novo pedido, destacando total, parcelas
  sem juros e preço unitário; detalhes só ao clicar. Manual §19.
