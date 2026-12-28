# Sistema de Pedidos CardGraf SG

Sistema web de **pedidos e orçamentos para uma gráfica online** (CardGraf SG,
Recife/PE), construído em **Node.js + TypeScript** no backend e **React +
TypeScript** no frontend. É um sistema real, em uso pela gráfica e publicado
gratuitamente na Cloudflare — e também meu projeto de portfólio para vagas de
desenvolvimento **backend Node** e **frontend**.

Ao registrar um pedido, o sistema calcula o valor automaticamente (inclusive
**banner e adesivo por m²**, a partir de largura × altura), gera o orçamento
pronto para enviar no WhatsApp do cliente ou baixar em PDF/imagem, controla a
produção por status, exige layout anexado para aprovar a arte e separa o que
funcionários (administradora, atendente e designer gráfico) e clientes podem fazer.

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Hono](https://img.shields.io/badge/Hono-API%20REST-E36002)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1%20%2B%20R2-F38020?logo=cloudflare&logoColor=white)
![Testes](https://img.shields.io/badge/testes-Vitest-6E9F18?logo=vitest&logoColor=white)

|                     |                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Demonstração**    | https://cardgraf-sistema.cardgraf-sg.workers.dev (visitante vê boas-vindas e catálogo; concluir pedido exige login) |
| **Ambiente dev**     | https://cardgraf-sistema-dev.cardgraf-sg.workers.dev (branch `dev`; recursos próprios, sem e-mail/WhatsApp e sem dados de clientes) |
| **Regras de trabalho** | [docs/REGRAS.md](docs/REGRAS.md) — custo zero, até 3 itens por rodada, dev primeiro, produção só com `PUBLICAR` (backup + CI verde + migrations listadas antes) e relatório final obrigatório com CHANGELOG atualizado |
| **Repositório**     | https://github.com/suelenfeijodemelo/sistema-pedidos-grafica                                                        |
| **Instalação**      | [docs/INSTALACAO.md](docs/INSTALACAO.md) — instalar, rodar, migrations, Postman, deploy, erros comuns (seções 1–14)  |
| **Manual/índice**   | [docs/MANUAL.md](docs/MANUAL.md) — índice da documentação e uso/histórico do sistema (seções 15–45)                  |
| **Guia do atendente** | [docs/GUIA-ATENDENTE.md](docs/GUIA-ATENDENTE.md) — guia curto sem termos técnicos para balcão e WhatsApp            |
| **Mapa de estudo**  | [docs/estudo/MAPA.md](docs/estudo/MAPA.md) — pastas, camadas, onde nasce cada regra, fluxos e “se quebrar X, olhe Y” |
| **Operação/backup** | [docs/OPERACAO.md](docs/OPERACAO.md) — backup semanal privado do D1 de produção, cópia do R2, restauração testada e como rodar/publicar tudo |
| **Changelog**       | [CHANGELOG.md](CHANGELOG.md) — o que mudou, o que foi testado e o que segue pendente, por data                     |
| **API no Postman**  | [docs/postman/](docs/postman/) — coleção + ambientes local/produção                                                 |
| **Guia p/ IA**      | [AGENTS.md](AGENTS.md) — mapa de leitura, [regras numeradas](docs/REFERENCIA.md) e checklist                       |
| **Screenshots**     | [docs/screenshots/](docs/screenshots/README.md) — prints do sistema (sem dados reais)                               |

> 📘 **Começando agora?** Leia [Instalação e primeira execução](docs/INSTALACAO.md).
> Este README é a visão de portfólio/arquitetura; a instalação é o passo a passo
> operacional (Windows e Linux Mint, com e sem Docker) e o [manual](docs/MANUAL.md)
> é o índice de toda a documentação.

---

## Resumo para quem está avaliando (entrevistador/recrutador)

Este projeto foi pensado para demonstrar, num sistema de negócio completo —
não num CRUD de tutorial — as competências abaixo. Cada item aponta onde
olhar no código:

**Backend Node/TypeScript**

- **API REST** com **138 rotas** na base `41a07c1`, conforme o
  [inventário da API](apps/api/src/__tests__/integracao/rotas.ts). Cada par
  de método HTTP e caminho conta uma vez. A API usa verbos e códigos HTTP
  apropriados, com envelope de
  sucesso `{ data, meta? }` e de erro `{ codigo, mensagem, detalhes? }`
  ([`apps/api/src/routes/`](apps/api/src/routes),
  [`http/errors.ts`](apps/api/src/http/errors.ts)).
- **Arquitetura em camadas** — rotas (controllers finos) → services (regras)
  → repositories (dados/arquivos, com interfaces) → domain (regras puras),
  com injeção de dependências manual em
  [`container.ts`](apps/api/src/container.ts).
- **DTOs validados com Zod** na borda e DTOs de saída que nunca expõem
  campos internos (`passwordHash`, chaves de arquivo)
  ([`apps/api/src/dto/`](apps/api/src/dto)).
- **Exceptions com códigos de erro estáveis** (`ARTE_SEM_LAYOUT`,
  `SEM_PERMISSAO`, `MEDIDAS_OBRIGATORIAS`…) traduzidos para HTTP
  400/401/403/404/409/422/500, sem vazar stack trace.
- **Regras de negócio não triviais**: cálculo de preço (tamanho/cores/
  variação, desconto por quantidade, **área em m² + recorte**), pagamento em
  duas entradas com juros de cartão simulado, aprovação de arte travada sem
  layout, status efetivo “atrasado” calculado, permissões por perfil.
- **Banco relacional + migrations versionadas estilo Flyway** (V1–V4,
  imutáveis), dinheiro em centavos, medidas em milímetros, snapshot de
  preço no item do pedido.
- **Testes unitários** das regras críticas com mocks de repositório e
  **testes de integração** da API com SQLite real e guarda-chuva de
  cobertura de rotas (Vitest, `docs/TESTES.md`), mais typecheck, lint e
  build num comando só (`npm run check`).

**Frontend React/TypeScript**

- SPA por componentes (`pages/`, `components/`, `hooks/`, `services/`,
  `types/`, `utils/`), telas que nunca montam URL/JSON na mão — chamadas
  tipadas à API numa camada de serviços.
- Formulário de pedido com **cálculo ao vivo** (inclusive largura × altura
  → m² → valor), duas entradas de pagamento, entrega/retirada e arte
  enviada ou contratada; catálogo do cliente com busca e categorias.
- **Vitrine da página inicial editável pela administradora** (faixa de
  mensagens, banners, seções rolantes de produtos com direção/animação/
  quantidade, categorias redondas e selos de confiança) num painel próprio
  (`components/EditorVitrine.tsx`), com prévia “Ver como cliente” usando as
  alterações ainda não salvas e animações que respeitam
  `prefers-reduced-motion`.
- Erros nunca silenciosos: toast/modal com a mensagem e o código vindos da
  API. Layout responsivo pensado para celular, `React.lazy` (code
  splitting) nas abas pesadas e imagens com `loading="lazy"`.

**DevOps/entrega**

- Deploy em produção gratuita na **Cloudflare** (Workers + D1/SQLite + R2),
  **Docker** para desenvolvimento local com PostgreSQL, modo local sem
  Cloudflare (SQLite ou Postgres), migrations aplicadas em ordem em todos
  os ambientes e convenção de commits por tema em pt-BR. O Worker serve o
  frontend como asset na borda da Cloudflare (Worker só em
  `/api/*`, `_headers` com `nosniff`, cache imutável nos arquivos
  com hash e index revalidando; correção de `Content-Type` por
  extensão em `http/static-assets.ts` como segunda camada): já
  houve incidente de assets como `application/octet-stream`
  fazendo o navegador baixar o site em vez de abrir (manual §20).
  Rodada B publicada em produção em 20/12/2026, junto dos Passos
  8–10 (backup antes, migrations V13–V16 já aplicadas, Cron de
  30 min ligado; detalhe em `docs/OPERACAO.md` §8).

---

## O problema de negócio

A CardGraf SG vende produtos gráficos personalizados (sacolas, cartões,
banners, adesivos, tags, brindes) principalmente pelo WhatsApp e Instagram.
Sem sistema, cada pedido depende de conversa manual: calcular preço por
tamanho/cores/quantidade (ou por **metro quadrado**, no banner e no
adesivo), montar o orçamento, cobrar o sinal de 50%, receber a arte,
aprovar o layout, acompanhar prazo e produção e lembrar quanto falta
receber de cada cliente.

O sistema organiza esse fluxo de ponta a ponta:

1. **Cliente** vê o catálogo com foto e preço, monta o pedido (com medidas
   em metros quando o produto é por m²), envia a arte ou contrata a criação
   e finaliza com sinal de 50% ou pagamento integral.
2. **Equipe** (administrador/atendente) registra pedidos de balcão/WhatsApp,
   seleciona cliente já cadastrado, gera o orçamento formatado e envia pelo
   WhatsApp, PDF ou imagem.
3. **Produção** avança por status (arte em aprovação → em produção → pronto
   → entregue), com trava: a arte **só aprova com o layout anexado**,
   registrando quem aprovou. Passou do prazo, o pedido aparece como
   **atrasado** automaticamente.
4. **Financeiro simples**: duas entradas de pagamento com forma própria,
   parcelas no cartão com juros simulado, resumo de valores a receber e
   histórico por cliente.

## Funcionalidades

### Pedidos e orçamentos

- Registro com cliente, WhatsApp, endereço, CPF/CNPJ opcional, itens,
  observações, entrega ou **retirada em ponto cadastrado** e prazo vindo do
  produto/variação (cliente não escolhe prazo).
- **Cálculo automático no servidor** (a tela mostra prévia; o valor oficial
  é sempre recalculado na API): preço-base × fator de tamanho × fator de
  cores × fator de variação × quantidade, com **desconto por quantidade**.
- **Banner e adesivo por m²**: campos de **largura × altura (m)**, área em
  m² e valor calculados na hora — ex.: banner 1,20 × 0,80 m = 0,96 m² ×
  R$ 60,00/m² = R$ 57,60 por peça. O **preço do m² é editável** na tabela
  de produtos. O adesivo tem opção **com/sem recorte**: o recorte soma um
  adicional **por m²** (padrão **+R$ 20,00/m²**, editável) — adesivo a
  R$ 80,00/m² sem recorte e R$ 100,00/m² com recorte. Medidas, área e
  preços ficam em **snapshot** no item, então o orçamento mostra o cálculo
  completo e não muda se a tabela for reajustada depois.
- Orçamento gerado ao salvar, com logo e contatos da gráfica: enviar no
  **WhatsApp do cliente**, baixar **PDF/imagem**, compartilhar ou copiar o
  texto.
- **Pagamento em duas entradas**: 1ª = sinal, em **três caixas** (valor
  total do pedido, 1ª e 2ª entrada, cada metade setada na sua caixa com o
  texto embaixo). **Pago 50%** trava a 1ª entrada em metade do total — o restante
  (`remainingCents` = falta pagar) é devido na 2ª entrada, na retirada ou
  antes da entrega, exibido em palavras simples ("Falta pagar: R$ 171,00 —
  deverá pagar na 2ª entrada: R$ 171,00"), nunca como já pago. **Pago**
  trava 100% na 1ª e a caixa da 2ª mostra R$ 0,00 (nada a pagar).
  **Parcela única** deixa uma forma só visível. **Valor manual** começa as
  duas entradas em R$ 0,00 para digitar quanto foi
  pago em cada uma (sem auto-completar), cada entrada com **forma própria**.
  **Cartão de crédito parcelado** com juros simulado de **2,99% a.m.** (1x
  sem juros) e resumo de parcelas. Aviso claro em pedido/resumo/orçamento:
  **só imprime após pagamento de no mínimo 50% do total**; em Pix, instrução
  de enviar o comprovante pelo WhatsApp ou anexar a imagem. A regra é
  imposta no servidor (`packages/regras/src/pagamento.ts`), não só na tela.
- **CEP automático resiliente**: campo de CEP no pedido (busca ao completar,
  botão "Buscar CEP", ao sair do campo/colar) consulta `GET /api/cep/:cep`
  — ViaCEP no servidor com **fallback BrasilAPI**, timeout, rate limit e
  erros codificados `CEP_INVALIDO`/`CEP_NAO_ENCONTRADO`/`CEP_INDISPONIVEL`;
  se a API falhar, a tela tenta o ViaCEP direto no navegador. Preenche o
  endereço e foca o número; número e referência são campos próprios
  (migration V6), com preenchimento manual como reserva.
- **Ver como cliente (admin)**: pré-visualização fiel da visão do visitante
  e do cliente logado (inclusive com personalização ainda não salva), sem
  sair da conta, com barra de retorno e ações de pedido bloqueadas com
  pop-up — nada é criado na prévia.
- **Imagem do aparelho para banner e logo**: upload da galeria/arquivos com
  compressão no aparelho (canvas) e teto rígido de 180 KiB por imagem no
  servidor (JPEG/PNG/WebP conferidos por conteúdo); o arquivo fica no R2
  e no banco só um ponteiro, com leitura pública cacheável e reserva em
  base64 se o R2 faltar (manual §45, Rodada C). URL continua aceita.
- **Tamanho do banner configurável** (altura/largura responsivas), **logo
  clicável** voltando ao início de cada perfil e **menu hambúrguer no
  celular** (3 listras, acessível, fecha ao escolher/fora/Esc; um único
  conjunto de itens, visível em linha do tablet à TV).
- **Boas-vindas do visitante + carrossel**: sem login, a página abre com
  apresentação (logo/banner/cores do admin), produtos deslizando em
  carrossel lateral (foto/nome/preço, pausa em hover/toque,
  `prefers-reduced-motion` respeitado) e o catálogo completo. O visitante
  monta o carrinho (guardado no aparelho) e só **conclui logado**: ao
  finalizar é levado ao login/cadastro e volta com os itens restaurados.
  Rotas públicas são somente leitura com DTO público sem gabarito/campos
  internos; criar pedido sem login retorna 401.
- **WhatsApp sem número exibido e sem botão duplicado**: um único
  "Fale conosco" por tela (o botão verde do rodapé); o número não aparece
  em tela, login, termos nem orçamento impresso.
- **Rodapé completo e editável** em todas as telas/perfis: Institucional,
  Minha conta, Fale com a gente, Pagamento, Entrega e linha final com
  logo/avisos/©. No **Personalizar**, a administradora edita todos os
  textos, links (rótulo/visibilidade), formas de pagamento exibidas,
  avisos e cores do rodapé (`Aparencia.rodape`, JSON com defaults na
  leitura, prévia “Ver como cliente” e restaurar padrão com confirmação
  e desfazer local). Links reais por
  perfil, políticas nos termos existentes, balcões com os pontos ativos,
  WhatsApp sem exibir número, responsivo.
- **Sino SVG branco no canto do topo** e **modais responsivos**: todos os
  pop-ups (notificações, erros, orçamento, termos, imagem) usam classe
  compartilhada com largura/altura máximas relativas à tela (vw/dvh),
  rolagem interna e breakpoints de celular a TV — correção de erro real
  relatado (pop-up maior que a tela no notebook/PC).
- **Carrinho um item por vez**: o cliente adiciona produto a produto no
  catálogo, continua escolhendo sem perder os itens e finaliza quando
  quiser; o resumo do pedido é escuro com fontes brancas e um único
  destaque (2 cores). O ícone do carrinho no topo mostra, em todos os
  perfis, a **soma do valor total do pedido** em montagem (totais dos
  itens configurados — quantidade, m², desconto e arte), nunca a soma
  dos preços unitários; e **clicar no carrinho abre o carrinho de
  compras** também para administradora/atendente (não o catálogo).
- **Arte**: cliente envia o arquivo **ou** contrata a criação pelo
  **valor de cada produto** (editável pela administradora no painel/
  cadastro, padrão R$ 40,00, podendo ser grátis; cobrado uma vez por
  item do carrinho e somado ao total). Ao contratar, some para o cliente a opção
  de enviar arquivo e o pedido entra em **Pedido em verificação**
  (independente do valor pago): envio
  para aprovação em até **4 dias úteis** e designer contatando no WhatsApp
  em até **1 dia útil** (datas derivadas no DTO). Se o armazenamento de
  arquivos estiver indisponível, um pop-up claro oferece a saída (contratar
  a arte ou enviar pelo WhatsApp) — o cliente nunca fica travado.
- **Cards compactos + início da equipe**: em novo pedido cada produto é um
  card menor (total, "em até 3x sem juros", preço unitário) com detalhes só
  ao clicar; a equipe tem **página de início** com apresentação/catálogo
  para montar carrinho com vários itens. Itens são gravados em lotes
  (limite de variáveis do D1) — pedido com muitos itens não estoura.
- **Prazo de produção em dias úteis, após arte + pagamento**: “o prazo
  de produção conta após a aprovação da arte e confirmação de
  pagamento”. Sem as duas confirmações não há data (a tela diz o que
  falta) e nada fica “atrasado”; quando a segunda chega, a previsão nasce
  somando os dias úteis a partir dela. **Em produção** exige as duas.
- **Fluxo do pedido em linha do tempo visual** (detalhe e orçamento,
  etapa atual destacada; no carrinho/registro começa do zero, sem etapa
  marcada antes de registrar): sem criação de arte, Aguardando pagamento
  → Pago 50% → **Pagamento confirmado** → Pedido em verificação → Em
  produção → Pronto → Pago → **Pagamento confirmado** → Entregue; com
  criação, Aguardando pagamento → Pago 50% → **Pagamento confirmado** →
  **Pedido em verificação** → Arte em processo de criação → Arte em
  aprovação → Arte aprovada → Em
  produção → Pronto → Pago → **Pagamento confirmado** → Entregue. O DTO
  expõe `flow`/`deadlineState`/`paymentConfirmed` do servidor.

### Produtos e catálogo

- Tabela de preços editável (só administrador): nome, categoria, descrição,
  **forma de cobrança (por unidade ou por m²)**, preço unitário ou **preço
  por m²**, adicional do recorte, tamanhos/cores com fator e descrição,
  **prazo de produção por produto** e **variações** (cor/tamanho/modelo)
  com foto, descrição e prazo próprios.
- **Foto do produto** (aparece ao escolher no pedido e no catálogo) e
  **gabarito CDR/PDF** no cadastro do produto.
- Catálogo inicial da gráfica: sacolas kraft (1–4 cores, PP/P/M/G), offset
  fundo branco/chapado, saco delivery, boca de palhaço, camiseta só fundo
  branco, tags com cantos arredondados sem cordinha/ilhós, cartão, adesivo,
  banner, panfleto, pulseira, copo, caneca, camisa e ímã.
- Visão do cliente com **busca, menu de categorias** e card expansível.
- **Vitrine da página inicial** (visitante e cliente): faixa de mensagens
  no topo, banners, **seções rolantes de produtos** (título, direção
  esquerda/direita, animação, quantidade e produtos marcados na ordem
  escolhida; sem seção criada, vale o padrão “Nossos produtos” com todos),
  **categorias redondas** que filtram o catálogo e **selos de confiança**.
  A rolagem não para ao tocar/arrastar; só fica parada para quem pediu
  “reduzir movimento” no aparelho. Um único CTA de contato por tela, sem
  exibir número.

### Status, produção e clientes

- **Status de produção e de pagamento independentes** (Passo 8,
  migration V13): `productionStatus` (orçamento enviado, **pedido em
  verificação**, **arte em processo de criação**, arte em aprovação,
  **arte aprovada**, em produção, pronto, entregue, cancelado) e
  `paymentStatus` (**aguardando pagamento**, pagamento pendente de
  aprovação, pago 50%, pago) — um pedido pode estar em produção e pago
  50% ao mesmo tempo, sem um eixo esconder o outro. A coluna antiga
  `status` é projeção de compatibilidade; **status personalizados**
  (nome/cor) são rótulo da produção. Dois selos e dois seletores na
  tela, filtros por eixo combináveis e linha do tempo de 9/12 etapas
  montada dos dois eixos. Ao concluir, os eixos iniciais seguem o fluxo
  no servidor (`statusesIniciaisPedido`): arte contratada → verificação
  (independente do valor pago, em todos os perfis); sem arte: manual
  zerado/parcial abaixo de 50% → produção em orçamento + pagamento
  pendente de aprovação (decisão da dona em 14/12/2026); manual ≥50% →
  verificação; pago total → pago. Conversão dos pedidos antigos na
  tabela do `docs/REGRAS.md` e no manual §41.
- **Tabela de pagamentos** (Passo 8, migration V14): cada pagamento é
  uma linha em `payments` (valor em centavos, forma, parcelas/juros,
  status pendente/confirmado/estornado, datas e quem confirmou/estornou),
  aceitando várias parcelas e formas misturadas no mesmo pedido. Só o
  **confirmado** conta como pago: o que o cliente informa fica pendente
  aguardando a equipe, estorno sai da conta sem apagar o histórico e o
  status de pagamento/falta pagar/a receber saem da soma confirmada.
  API: `GET/POST /api/orders/:id/payments` e
  `POST .../payments/:paymentId/confirm|reverse`. Pedidos antigos
  foram convertidos pela V14: cada entrada registrada virou pagamento
  confirmado, sem inventar pagamento onde a entrada era zerada.
  Manual §42.
- **Tela "Registrar pagamento"** (Passo 8, Rodada 3): bloco Pagamentos
  no detalhe do pedido com total, pago confirmado, aguardando
  confirmação e falta pagar, formulário de registrar/informar
  (valor, forma, parcelas no cartão, observação) e histórico completo
  com quem registrou/confirmou/estornou e datas. Equipe registra já
  confirmado e confirma/recusa/estorna com confirmação na tela;
  cliente só informa nos próprios pedidos — pendente, sem contar como
  pago, com aviso no sininho da equipe. Manual §43.
- **Confiabilidade** (Passo 9, migration V15): pedido, itens e
  pagamento inicial gravam num batch transacional (tudo junto ou
  nada) com chave de idempotência por tentativa — toque duplo/retry
  devolve o mesmo pedido, sem duplicar. E-mail/WhatsApp ao cliente
  saem com `ctx.waitUntil`, sem travar a resposta, e um Cron a cada
  30 min reenvia os pendentes da fila sem duplicar aviso enviado.
  Datas e prazo em dias úteis seguem America/Recife, pulando
  feriados nacionais. Manual §44.
- **Limites do plano gratuito medidos no dev** (Passo 10): logs do
  Worker ligados só no dev e tabela de medições (CPU do login,
  consultas por requisição, pedido com 50 itens + PDF, exclusão de
  100 pedidos, sininho, assets, D1/R2/Cron) comparada aos tetos
  gratuitos, com erros conhecidos de cota listados. As 4 propostas
  aplicadas só no dev: Rodada A (sininho espaçado), Rodada B (assets
  na borda, Worker só em `/api/*`), Rodada C (imagens de aparência
  no R2) e Rodada D (tentativas de login: só falhas contam por
  conta, atraso progressivo após 5 falhas com teto de 5 min sem
  bloqueio duro, teto agregado por IP só de falhas, contador
  persistente na migration V16 e hash de senha versionado mantendo
  100 mil iterações). Destaque: CPU do login p50 de 39,7 ms, acima
  dos 10 ms/invocação do gratuito — a Rodada D não baixou o custo da
  senha para caber na cota. Manual §45.
- **Atrasado automático** ao passar do prazo sem entregar, com caixa de
  entrega colorida de alerta (o status real não é apagado).
- Lista de pedidos compacta; anexos (layout de aprovação, produção,
  comprovante) e aprovação só ao abrir o pedido.
- **Clientes cadastrados** selecionáveis no novo pedido, com dados, nº de
  pedidos e valores; resumo de vendas e a receber para a equipe.
- **Personalização (admin) — tema modular**: cor da fonte (título, geral
  e descrição), tamanho de títulos/descrições, cores de cards, banner do
  topo, menu, rodapé e fundo, com prévia ao vivo e restaurar padrão
  completo com confirmação, cópia de segurança e desfazer (manual §56);
  avisos, banner com animações pré-definidas, logomarca e pontos de
  retirada. Por baixo, **CSS variables** aplicadas a partir do JSON de
  aparência (`GET/PUT /api/appearance`, defaults na leitura). Layout
  **responsivo** de celular a TV (container fluido até 1600px, grades
  adaptativas, sem rolagem horizontal).
- **Personalização da vitrine** (admin, `components/EditorVitrine.tsx`
  dentro de Personalizar): faixa (até 8 mensagens), banners (até 6; vazio
  = vale o banner principal legado, com botão para transformá-lo em
  banner editável), seções rolantes (até 10, botão “+ Adicionar seção”,
  produtos marcados com busca/contador na ordem de seleção), categorias
  redondas (categorias reais dos produtos, imagem por URL ou do aparelho,
  ordem) e selos (até 6). Tudo mexe só no formulário local e grava no
  mesmo JSON da aparência (`Aparencia.vitrine`) pelo botão “Salvar
  personalização”; imagem do aparelho é otimizada no cliente e enviada
  para gerar a URL (teto de 180 KiB, arquivo no R2), mas só entra
  na página ao salvar. Passo a passo no manual, seção 22.
- **Central de notificações interna** (sininho com não lidas): novo
  pedido, arte em aprovação/aprovada, pagamento, status, orçamento,
  atrasado, cliente novo, entrega/retirada e arquivo enviado — com
  **visibilidade por perfil** decidida no servidor: pedido novo de
  cliente notifica **administradora e todos os funcionários** (atendentes e designers); mudança de
  status notifica equipe + cliente dono, sem autonotificar quem agiu.
  Tocar na notificação abre o pedido (DTO com `orderId`/`link`). Polling
  espaçado de ~60s (equipe) / ~120s (cliente) com jitter de ±20%, pausa
  real com a aba escondida (zero requisições; busca imediata ao voltar),
  poll sem retry da tela respeitando recuo/`Retry-After`, avisos de
  atrasado gerados pelo Cron de 30 min e chave anti-duplicação no banco
  (polling/Cron nunca duplicam aviso; Passo 10, Rodada A, manual §45). Depois de ler, dá para
  **limpar as lidas** (todas de uma vez ou uma a uma) — regra no
  servidor por usuário, não lidas ficam (`DELETE /api/notifications/read`,
  `DELETE /api/notifications/:id`).
- **Carrinho selecionável e limpável:** caixinhas nos itens +
  **"Remover selecionados"** (e "Selecionar todos"), remover um a um e
  **"Limpar carrinho"** com confirmação no formulário (todos os perfis)
  e no catálogo do visitante — zerando contador/total do topo e o
  carrinho guardado no aparelho, sem afetar pedidos já registrados.
  **Pedido com total igual ou menor que R$ 0,00 não registra** em
  nenhum perfil (tela avisa; servidor devolve `PEDIDO_VALOR_INVALIDO`).
- **Clientes → pedidos → detalhe**: tocar num cliente lista os pedidos
  dele (`GET /api/orders?customerId=&clientUserId=`); tocar num pedido
  abre o detalhe completo, com retorno sem perder contexto.
- **LGPD**: aceite de Termos/Privacidade registrado com data e versão.
- **Fale conosco** direto para o WhatsApp da gráfica.

### Perfis e permissões

Funcionários (quem trabalha na CardGraf) ficam **separados de clientes**
(quem compra) no painel de Perfis e nas listagens. O **designer gráfico**
começa com as permissões do atendente. A tabela descreve os perfis padrão observados. Alterações comerciais
exigem aprovação de Suelen. Para aprovação interna de arte, veja
[A01](docs/REGRAS.md#decisões-da-rodada-01b).
Perfis personalizados podem variar conforme o manual §63. Visitantes
consultam a vitrine pública e precisam entrar para concluir o pedido.

| Ação                              | Administrador | Atendente / Designer gráfico     | Cliente                 |
| --------------------------------- | ------------- | -------------------------------- | ----------------------- |
| Cadastrar/editar/excluir produtos | ✅            | ❌                               | ❌                      |
| Excluir status personalizado      | ✅            | ❌                               | ❌                      |
| Excluir pedido                    | qualquer      | só cancelado, se tiver permissão | ❌                      |
| Ver/criar pedidos                 | todos         | todos                            | só os próprios          |
| Finalizar pedido                  | sim           | sim                              | sinal de 50% ou pagamento integral |
| Criar/editar status personalizado | sim           | sim                              | não                     |
| Trocar e-mail já cadastrado       | sim           | não                              | não                     |
| Personalizar dashboard/retirada   | ✅            | ❌                               | ❌                      |

O administrador é criado no primeiro acesso; o cliente cria a própria
conta. Nome e atendente são forçados pelo login quando o cliente registra
o pedido (não dá para se passar por outro cliente).

- **E-mail verificado no cadastro**: cadastro público exige e-mail válido
  e único e só vale após o **código de 6 dígitos** enviado ao e-mail
  (hash no banco, 30 min, 5 tentativas, reenvio com cooldown de 60s).
  Login por usuário **ou e-mail**. Contas anteriores sem e-mail seguem
  entrando (transição sem trancar ninguém).
- **Cadastro menor do cliente** (manual §46, só no dev): 5 campos —
  nome, e-mail, senha, **WhatsApp obrigatório** e nascimento **18+**.
  O usuário é gerado do e-mail (sem colidir) e editável em Meu
  perfil; endereço e CPF/CNPJ só no pedido/perfil. Conta antiga com
  espaço no usuário continua entrando e editável. Editar perfil sem e-mail não cai mais em
  `VALIDACAO` genérico — a mensagem diz o campo inválido — e excluir
  cliente/funcionário remove só a conta de acesso, preservando pedidos
  e ficha (desvinculados), sem `ERRO_INTERNO` de chave estrangeira.

- **Senha temporária e recibo assinado** (manual §64, Fase 3,
  Rodada 3B, 25/12/2026, branch dev): recuperação pelo e-mail
  verificado com código por Brevo ativo ou WhatsApp cadastrado (WAHA
  do sistema ativo), canal escolhido estrito e honesto quando
  inativo; redefinição em Perfis só da administradora, com identidade
  confirmada + motivo, senha temporária, sessões revogadas, aviso sem
  a senha, auditoria visível e troca obrigatória no próximo login
  (conta criada pela adm também nasce temporária). Marcar Entregue
  pede quem recebeu + assinatura desenhada na tela (documento
  opcional só mascarado) e gera recibo em PDF com itens/valores/pago/
  falta pagar/entrega/assinatura/código de conferência, um vigente
  por pedido no R2 com hash, sem duplicar em clique duplo/
  concorrência, correção como nova versão com histórico, download
  por equipe com permissão ou cliente dono e e-mail pela fila com
  dedupe (sem e-mail verificado/LGPD/canal = não enviado com motivo).
  Migration V23 e 6 rotas novas (98 no total).

- **Permissões por perfil personalizado** (manual §63, Fase 3,
  Rodada 3A, 25/12/2026, branch dev): perfis de acesso editáveis só
  para a equipe, clonando os do sistema; atendente e designer nascem
  iguais e podem diferir, cliente/visitante fixos. Catálogo de 40
  permissões, tela Perfis com editor por áreas, atribuição, aviso de
  impacto e histórico; servidor confere cada ação e relê do banco a
  cada requisição, sensíveis só administradora e administradora
  principal protegida. Migration V22 e 4 rotas novas (92 no total).

- **Status do cliente, abandonados e recuperação** (manual §62,
  Fase 2, 4.3+4.5+4.6, 25/12/2026, só no dev): cliente vê
  Recebido → Arte → Produção → Pronto → Entregue com pagamento em
  selo separado e filtros por grupo no servidor, sem status interno
  ou personalizado; equipe mantém o detalhe. Pedido sem sinal há
  mais de 5 dias sai da lista principal para a aba “Pedidos
  abandonados” (contador, só adm recupera registrando quem/quando).
  Recuperação automática após 1 dia, uma mensagem por ciclo, um
  canal (WhatsApp se WAHA do sistema ativo, senão Brevo), seg–sáb
  8h–18h de Recife, só conta LGPD/e-mail verificado e só pedido
  criado depois de ligar; texto/interruptor no Personalizar e
  opt-out registrado por pedido/cliente. Migration V21 e 4 rotas
  novas (88 no total).

- **Sessão expirada e Sair no celular** (manual §61, 22/12/2026,
  branch dev): token vencido leva ao login uma vez, sem avisos
  vermelhos empilhados; Sair no rodapé do painel do menu do
  celular, medido contra a viewport e visível sem rolar.

- **Simplificação da compra** (manual §60, 22/12/2026, branch dev):
  cadastro de produto agrupado por características, configurador do
  produto em botões com total sempre visível e escolhas que sobrevivem
  ao login, e carrinho do cliente sem controles de gestão em massa —
  sem mudar o cálculo de preço.

- **Acabamentos configuráveis** (manual §59, Fase 1 Rodada 8B,
  publicada só no dev em 22/12/2026): decisões 6A/7A/8A — estrutura vazia sem
  seed, preços só do painel da administradora (nenhum grátis
  inventado) e prazo pelo maior adicional. Área Acabamentos só da
  administradora em Produtos/Tabela, cadastro reutilizável com
  foto no R2, cobrança por linha/unidade/m² sobre a área cobrada/uma
  vez no pedido, quantidade própria e vínculos por produto/variação
  (preço sobrescrito, obrigatório, seleção única/múltipla com grupo;
  variação substitui o produto e produto sem vínculo, como a tag, não
  oferece nada). Visitante vê preços públicos, equipe/cliente escolhem
  no carrinho, escolha desativada fica visível fora do total e
  bloqueia até remover/trocar, e o recorte continua junto na base sem
  ser convertido. Acabamentos ficam fora da faixa e do desconto
  geral; cobrança por pedido repetida cobra o maior preço uma vez
  (`chargedOnce`). Retrato em `order_item_finishes`, totais por
  item/pedido em orçamento/WhatsApp/PDF/e-mail, pedido antigo
  preservado, migration V20 sem seed e 6 rotas novas de `finishes`
  (84 no total).
- **Faixas de preço e área mínima** (manual §58, Fase 1 Rodada 8A, só
  no dev): percentual de desconto por produto/variação editável pela
  administradora, vigência/simulação, soma de linhas iguais, item com
  faixa fora do desconto geral salvo interruptor, cobrança mínima por
  peça em m² sem recusar medida, catálogo com menor preço alcançável e
  retrato histórico por item (migration V19).

- **Responsáveis por etapa** (manual §57, Fase 1 Rodada 7, código
  na branch `dev` e migration V18 no banco dev; **publicação do
  Worker no dev pendente** — cartão da Cloudflare expirado): pessoa específica por etapa interna
  (atendimento/verificação, arte, produção, entrega e pagamento
  paralelo), visível só para a equipe, que pode assumir/atribuir/
  trocar/remover com histórico completo e sininho p/ a nova pessoa.
  Lista com responsável atual e filtros “Meus pedidos”/“Sem
  responsável” no SQL; migration V18 com retratos e unicidade da
  atribuição vigente. Cliente nunca vê responsáveis.
- **Restaurar padrão do Personalizar** (manual §56, Fase 1 Rodada 6,
  só no dev): confirmação, cópia de segurança no servidor do que está
  na tela (inclusive não salvo), padrão visual completo e desfazer
  exato com imagens; avisos/pontos preservados e rodapé com desfazer
  local na prévia.
- **Arte por produto editável** (manual §55, Fase 1 Rodada 5, só no
  dev): valor da criação de arte por produto no painel Produtos/Tabela
  e no cadastro/edição, com arte grátis, padrão R$ 40,00 (migration
  V17), cobrança por item do carrinho e retrato por item no pedido.
- **Favicon CG e cadastro limpo** (manual §54, Fase 1 Rodada 4, só no
  dev): aba/atalho com símbolo simplificado **CG** (SVG + PNG
  16/32/180/192/512 + manifest, tema `#111111`); logo completa segue
  no site/orçamento. Cadastro público mantido com 5 campos e estado
  civil fora de Meu perfil, Clientes e Perfis — API ignora envio
  antigo sem gravar nem apagar o histórico, sem migration.
- **Meu perfil com regras de edição**: nascimento (**18+**) e tipo de
  pessoa são definidos **uma única vez** pelo usuário e depois travam
  (só a administradora corrige); **até 2 endereços** editáveis
  sempre, com principal; **adicionar o primeiro e-mail** uma única vez
  com código, e **alterar e-mail só a administradora** (decisão de
  15/12/2026), com código no e-mail novo, aviso ao antigo e troca valendo
  só após a confirmação. **Painel da administradora** edita qualquer
  usuário e grava **auditoria** de
  quem alterou quais campos. **Alterar/esqueci senha** para todos;
  trocar/resetar revoga as outras sessões (`session_version`/JWT `sv`).
- **WhatsApp normalizado no cadastro** (DDD + número, salvo como
  `55DDD9XXXXXXXX`) e **código por WhatsApp via WAHA**: adaptador
  plugável (`WAHA_BASE_URL`/`WAHA_SESSION` + `WAHA_API_KEY` como secret)
  com as mesmas regras do e-mail (30 min, 5 tentativas, cooldown 60s);
  a pessoa escolhe o canal na tela e canal inativo nunca finge envio
  (`GET /api/auth/canais-codigo`). Webhooks n8n/gateway seguem como
  integração futura documentada (manual §23.8 e §28.4).
- **Avisos ao cliente por e-mail e WhatsApp**: pedido registrado gera
  e-mail (Brevo) com **orçamento em PDF anexo** e aviso no WhatsApp
  (WAHA, PDF como arquivo quando conectado); cada mudança de status
  avisa nos dois canais com etapa atual, falta pagar e próximo passo.
  Fila anti-duplicação com retry no banco (migration V11), teto de
  290 e-mails/dia (Brevo gratuito: 300 c/ códigos), interruptores no
  Personalizar e registro honesto de `nao_enviado` quando o canal está
  inativo — falha de aviso nunca derruba o pedido (manual §31).
- **Cliente excluído fora da seleção**: ficha de conta excluída é
  arquivada (`archived_at`, migration V12) — some da lista "Cliente já
  cadastrado" ao registrar pedido e não recebe pedido novo, mas fica
  na aba Clientes como histórico, reativável pela administradora
  (manual §32).

- **Envio de e-mail plugável e honesto**: adaptadores **Brevo/Resend**
  (`EMAIL_PROVIDER`, `EMAIL_FROM` e `EMAIL_API_KEY` como secret). Sem
  provedor configurado, **nenhum e-mail é fingido**: a tela avisa com
  todas as letras que o código não vai chegar, desabilita o reenvio e
  aponta a confirmação manual em Perfis (erro real relatado, manual
  §23.4). O Workers Free da Cloudflare só envia para
  endereços verificados da própria conta, por isso o provedor externo
  gratuito (manual §21.5).

---

## Arquitetura

```mermaid
flowchart TB
    subgraph Navegador
        WEB["React 19 + TypeScript + Tailwind<br/>pages · components · hooks · services"]
    end
    subgraph Cloudflare["Cloudflare (produção gratuita)"]
        WORKER["Worker: serve o frontend compilado<br/>+ API REST Hono em /api/*"]
        D1[("D1 — SQLite<br/>pedidos, produtos, usuários")]
        R2[("R2 — arquivos<br/>fotos, gabaritos, artes")]
    end
    WEB -->|"HTTPS · JSON · JWT"| WORKER
    WORKER --> D1
    WORKER --> R2
```

O mesmo código roda **localmente sem Cloudflare**: um adaptador traduz a
interface do D1 para SQLite em arquivo ou PostgreSQL, e os arquivos ficam
numa pasta — produção não muda (ver “Rodar local” e a seção 14 do manual).

### Backend em camadas (`apps/api/src`)

```
routes/        controllers finos: validam o DTO, chamam o service, devolvem o envelope
services/      regras de negócio (permissões, cálculo, aprovação, status, pagamento)
repositories/  acesso a dados (Drizzle) e arquivos (R2) — interfaces + implementação
domain/        regras puras do servidor (permissões, catálogo, vitrine, rodapé…)
               — preço/m², pagamento, datas e status moram em packages/regras
dto/           entrada validada com Zod; saída mapeada sem campos internos
http/          exceções, catálogo de códigos de erro, envelope, paginação
middleware/    autenticação JWT
db/schema.ts   tabelas Drizzle (espelha as migrations)
container.ts   injeção de dependências (repositories → services)
local/         instalação local: adaptadores SQLite/Postgres + servidor Node
               (não entra no bundle do Worker)
```

A direção das dependências é respeitada: rota não acessa banco, service não
conhece HTTP, domínio não conhece framework. É isso que permite testar as
regras com mocks de repositório, sem subir servidor nem banco.

### Regras compartilhadas (`packages/regras`, Passo 12, Rodada 1)

`@cardgraf/regras` é um pacote do próprio projeto (workspace do npm, custo
zero, sem dependência) com as regras puras que a tela e o servidor precisam
calcular igual: `datas.ts` (fuso America/Recife, feriados, dias úteis),
`pagamento.ts` (juros do cartão, duas entradas, sinal de 50%, arte de
padrão R$ 40,00), `pricing.ts` (unitário, m²/recorte, desconto por quantidade) e
`status.ts` (status, eixos produção × pagamento, fluxo de 9/12 etapas,
prazo). Antes cada regra vivia espelhada em `apps/api/src/domain` e
`apps/web/src/utils/format.ts`; agora os dois lados importam da mesma
fonte e mudar a regra é mudar num lugar só. O cálculo oficial continua
sendo o do servidor (dinheiro em centavos); a tela usa as mesmas funções
só para a prévia. Quatro prévias da tela **não** foram unificadas porque
não eram idênticas ao servidor — estão listadas no manual §47 aguardando
decisão.

### Pedidos divididos por assunto (Passo 12, Rodada 2)

O service de pedidos, que tinha 1.802 linhas num arquivo só, foi
dividido por assunto sem mudar comportamento:
`services/pedidos-criar.service.ts` (criar),
`pedidos-status.service.ts` (listar/atualizar/excluir/clientes/resumo),
`pedidos-arte.service.ts` (aprovar/contratar arte e arquivos) e
`pedidos-pagamento.service.ts` (registrar/confirmar/estornar), sobre a
base compartilhada `pedidos-base.ts` (dependências, DTO sem N+1,
sincronização de pagamentos). `services/orders.service.ts` virou a
fachada `OrdersService` com a mesma API pública de sempre — rotas e
testes não mudaram. Detalhe no manual §48.

### Formulário de pedido dividido por blocos (Passo 12, Rodada 3)

O `components/FormularioPedido.tsx`, que tinha 1.583 linhas num arquivo
só, foi dividido por blocos sem mudar tela nem comportamento:
`FormularioPedidoItens.tsx` (carrinho/m²), `FormularioPedidoEntrega.tsx`
(entrega/CEP ou retirada), `FormularioPedidoArte.tsx` (enviar ou
contratar arte) e `FormularioPedidoPagamento.tsx` (entradas/formas),
sobre a base `formulario-pedido-base.ts` (tipo da linha e ajudantes
puros). Estado, cálculo, validações e envio continuam no
`FormularioPedido.tsx` (834 linhas), que passa tudo aos blocos por
props. As 4 prévias divergentes do manual §47 não foram unificadas.
Detalhe no manual §49.

### App dividido por telas e casca (Passo 12, Rodada 4)

O `apps/web/src/App.tsx`, que tinha 1.085 linhas num arquivo só, foi
dividido por telas/rotas e componentes de casca sem mudar tela nem
comportamento: `components/TopoApp.tsx` (415 — faixa, logo clicável,
busca, carrinho no topo, sininho, hambúrguer, categorias e barra da
prévia), `components/TelasApp.tsx` (303 — telas por perfil e abas da
equipe, com o mesmo code splitting), `components/ModaisApp.tsx` (70 —
orçamento, aviso da prévia e LGPD), `components/CascaLogin.tsx` (55 —
tela de entrar do visitante) e `components/app-base.ts` (21 — tipos da
casca). Estado e navegação continuam no `App.tsx` (567 linhas), que
passa tudo por props. Com isso o **Passo 12 fecha** (regras com fonte
única, pedidos por assunto, formulário por blocos e App por telas —
manual §47–§50), só no dev; as 4 prévias divergentes do §47 seguem sem
unificar, aguardando decisão. Detalhe no manual §50.

### Fase 1, Rodada 1 — contato e acesso básico

Contato obrigatório no pedido com trava no servidor
(`CONTATO_PEDIDO_OBRIGATORIO`), e-mail/telefone clicáveis do cliente
no detalhe do pedido da equipe (`clientEmail` no DTO) e
mostrar/ocultar senha no login, cadastro e Meu perfil
(`components/CampoSenha.tsx`). Detalhe no manual §51.

### Fase 1, Rodada 2 — clientes duplicados

WhatsApp comparado normalizado (máscara/espaços/+55) e e-mail sem
caixa: equipe cadastrando/editando ficha ou lançando pedido com
WhatsApp de outra ficha recebe `CLIENTE_DUPLICADO` (409) com a
referência do cadastro existente, e a tela do pedido oferece **Usar
cadastro existente** sem redigitar. Mesma pessoa digitada de novo
reaproveita a ficha; nada é mesclado automaticamente. Cadastro
público com WhatsApp compartilhado não é bloqueado (decisão da
dona), por isso não há índice único de WhatsApp. Detalhe no manual
§52.

### Fase 1, Rodada 3 — produto indisponível

Produto desativado continua no catálogo/vitrine/carrossel marcado
**Indisponível** (foto apagada, preço visível apagado, sem botão de
compra); no carrinho ele fica visível, fora do total e bloqueia a
finalização até remover. Adm vê todos e desativa/reativa em
Produtos/Tabela; servidor recusa pedido novo com `PRODUTO_INATIVO`
sem gravar nada e pedido antigo não muda. Sem migration. Detalhe no
manual §53.

### Frontend por componentes (`apps/web/src`)

```
pages/       telas (Pedidos, Produtos, Clientes/Resumo/Perfis, Visão do cliente…)
components/  reutilizáveis (formulário de pedido, modal do orçamento, toasts, UI,
             vitrine da página inicial e seu editor — EditorVitrine)
hooks/       estado compartilhado (produtos/status)
services/    chamadas tipadas à API — telas nunca montam URL/JSON na mão
types/       tipos que espelham os DTOs da API (inclui VitrineConfig)
utils/       formatação (R$, datas), prévia de cálculo, texto do orçamento,
             tema/vitrine padrão + normalização (tema.ts) e imagem do aparelho
```

---

## Stack — o que foi usado e por quê

| Tecnologia                       | Onde               | Por que esta escolha                                                                                                   |
| -------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| **Node.js 20+ / TypeScript**     | backend e frontend | Uma linguagem só nos dois lados, tipos compartilhados via DTOs; é a stack que domino e a do mercado-alvo (vagas Node). |
| **Hono**                         | API REST           | Framework web leve, feito para Workers/edge, sem o peso de um framework full-stack; rotas e middleware simples de ler. |
| **Zod**                          | DTOs de entrada    | Validação declarativa na borda com tipos inferidos — entrada inválida nem chega ao service.                            |
| **Drizzle ORM**                  | banco              | Consultas tipadas em TypeScript sobre SQLite/D1, sem esconder o SQL nem exigir geração de código.                      |
| **Cloudflare Workers + D1 + R2** | produção           | Plano gratuito com folga para o volume da gráfica, deploy simples (`wrangler deploy`) e banco/arquivos gerenciados.    |
| **React 19 + Vite**              | frontend           | Componentização das telas, build rápido e code splitting com `React.lazy`.                                             |
| **Tailwind CSS 4**               | visual             | Utilitários rápidos e consistentes, responsivo para celular sem CSS manual extenso.                                    |
| **Vitest**                       | testes             | Rápido, compatível com a sintaxe do Jest e integrado ao ecossistema Vite.                                              |
| **ESLint + Prettier**            | qualidade          | Regras de código e formatação consistentes nos dois workspaces.                                                        |
| **Docker + PostgreSQL 16**       | dev local          | Ambiente reproduzível em qualquer máquina (Windows/Linux Mint) e caminho de portabilidade fora da Cloudflare.          |
| **npm workspaces**               | monorepo           | `apps/api` e `apps/web` no mesmo repositório, scripts únicos na raiz (`npm run check`).                                |

## API REST

- Sucesso: `{ "data": ..., "meta": { "page": 1, "limit": 50, "total": ... } }`
  (meta só nas listagens paginadas, `?page=&limit=`).
- Erro: `{ "codigo": "MEDIDAS_OBRIGATORIAS", "mensagem": "Informe a largura
e a altura…", "detalhes": [...] }` com o HTTP correspondente — o frontend
  mostra mensagem + código em toast/modal, nunca erro silencioso.
- Autenticação por **JWT** (`Authorization: Bearer …`); senhas só como hash
  **PBKDF2** versionado (`pbkdf2-sha256$v1$100000$<salt>$<hash>`, SHA-256,
  salt por usuário; hash antigo continua entrando e migra no login).
  Login com muitas falhas recebe atraso progressivo (após 5 falhas,
  teto de 5 min) com `429 LOGIN_AGUARDE` + `Retry-After`, sem bloqueio
  duro — manual §45.
- Dinheiro sempre em **centavos** (inteiro) na API e no banco.

Exemplo — pedido com banner e adesivo com recorte (o servidor recalcula
tudo; valores abaixo são os de tabela padrão):

```http
POST /api/orders
Authorization: Bearer <token>
Content-Type: application/json

{
  "clientName": "Maria",
  "whatsapp": "(81) 99999-0000",
  "artOption": "enviar",
  "paidOption": "pago_50",
  "entry1Method": "Pix",
  "entry2Method": "Pix",
  "items": [
    { "productId": 10, "quantity": 2, "widthMeters": 1.2, "heightMeters": 0.8 },
    { "productId": 9,  "quantity": 1, "widthMeters": 1,   "heightMeters": 0.5,
      "cutOption": "com_recorte" }
  ]
}
```

```jsonc
// 201 — itens com snapshot de medidas, área e preços
{
  "data": {
    "code": "CG-0042",
    "status": "arte_em_aprovacao",
    "subtotalCents": 16520, // banner 2 × R$ 57,60 + adesivo R$ 50,00
    "totalCents": 16520,
    "items": [
      {
        "productName": "Banner",
        "size": "1,20 m × 0,80 m",
        "widthMeters": 1.2,
        "heightMeters": 0.8,
        "areaM2": 0.96,
        "pricePerM2Cents": 6000,
        "cutOption": "",
        "unitPriceCents": 5760,
        "quantity": 2,
        "totalCents": 11520,
      },
      {
        "productName": "Adesivo",
        "size": "1,00 m × 0,50 m",
        "widthMeters": 1,
        "heightMeters": 0.5,
        "areaM2": 0.5,
        "pricePerM2Cents": 8000,
        "cutExtraPerM2Cents": 2000,
        "cutOption": "com_recorte",
        "unitPriceCents": 5000,
        "quantity": 1,
        "totalCents": 5000,
      },
    ],
  },
}
```

Códigos de erro (catálogo completo em
[`apps/api/src/http/errors.ts`](apps/api/src/http/errors.ts)):

| Código                       | HTTP | Quando acontece                                           |
| ---------------------------- | ---- | --------------------------------------------------------- |
| `VALIDACAO`                  | 400  | DTO inválido (campo faltando/fora do formato)             |
| `NAO_AUTENTICADO`            | 401  | Sem token ou token inválido                               |
| `SEM_PERMISSAO`              | 403  | Perfil sem permissão para a ação                          |
| `PEDIDO_NAO_ENCONTRADO`      | 404  | Pedido inexistente                                        |
| `ARTE_SEM_LAYOUT`            | 422  | Aprovar arte sem layout de aprovação anexado              |
| `PEDIDO_ENCERRADO`           | 422  | Aprovar/contratar arte em pedido entregue ou cancelado    |
| `PONTO_RETIRADA_INVALIDO`    | 422  | Retirada sem ponto existente e ativo                      |
| `CLIENTE_SINAL_50`           | 422  | Cliente tentando finalizar sem 50% de sinal               |
| `MEDIDAS_OBRIGATORIAS`       | 422  | Banner/adesivo sem largura/altura                         |
| `PRECO_M2_NAO_CONFIGURADO`   | 422  | Produto por m² sem preço do m² na tabela                  |
| `RECORTE_NAO_DISPONIVEL`     | 422  | Recorte pedido em produto que não oferece                 |
| `ARMAZENAMENTO_INDISPONIVEL` | 503  | R2 sem binding (anexos) — resto do sistema funciona |
| `PEDIDO_VALOR_INVALIDO` | 422 | Total do pedido igual ou menor que R$ 0,00 — não registra |
| `WHATSAPP_ENVIO_FALHOU` | 502 | WAHA recusou/não respondeu ao enviar o código |

Para testar: importe a coleção e os ambientes de
[`docs/postman/`](docs/postman/) (o login salva o token automaticamente).
Há um grupo **“Banner e adesivo por m²”** com os exemplos acima.

## Banco de dados e migrations

Tabelas principais: `users`, `products`, `orders`, `order_items`,
`order_files`, `custom_statuses`, `customers`, `pickup_points`,
`lgpd_acceptances` e `settings`.

Decisões de modelagem que valem destaque:

- **Dinheiro em centavos** e **medidas em milímetros / área × 10.000**
  (inteiros): nenhum cálculo financeiro depende de ponto flutuante.
- **Snapshot no item do pedido**: nome, tamanho/medidas, área, preço do m²,
  adicional do recorte e valores são copiados para `order_items`. Reajustar
  a tabela não altera orçamentos já emitidos — como num documento comercial.
- Tamanhos, cores e variações do produto ficam em colunas JSON
  (`sizes`, `color_options`, `variations`): são listas pequenas, sempre
  lidas junto do produto e editadas como um todo (trade-off discutido
  abaixo).
- Índices nas colunas de filtro/busca (status, cliente, prazo, categoria…).

**Migrations estilo Flyway**: arquivos numerados e **imutáveis** em
[`apps/api/migrations/`](apps/api/migrations) (D1/SQLite) com equivalentes
em [`apps/api/migrations-postgres/`](apps/api/migrations-postgres),
aplicados em ordem e registrados no banco — igual no local, no Docker e em
produção. Nunca se edita migration aplicada; cria-se a próxima.

| Migration | Conteúdo                                                                  |
| --------- | --------------------------------------------------------------------------- |
| `V1`      | Estrutura inicial (usuários, produtos, pedidos, itens, arquivos, status)  |
| `V2`      | Índices de performance                                                    |
| `V3`      | Fase 2: clientes, duas entradas/parcelas, arte, retirada, variações, LGPD |
| `V4`      | Banner/adesivo por m²: forma de cobrança, preço do m², recorte, snapshot  |
| `V5`      | Notificações internas + índices de concorrência                           |
| `V6`      | CEP/endereço estruturado do pedido                                        |
| `V7`      | E-mail/verificação/reset de senha + `session_version` (revoga sessões)    |
| `V8`      | Vitrine personalizável da página inicial                                  |
| `V9`      | Rodapé editável, perfil com edição única, pagamento confirmado            |
| `V10`     | Perfil designer, funcionários × clientes                                  |
| `V11`     | Fila de notificações externas (e-mail/WhatsApp ao cliente)                |
| `V12`     | Ficha de cliente arquivada fora da seleção                                |
| `V13`     | Status de produção e de pagamento independentes (Passo 8, Rodada 1)      |
| `V14`     | Tabela de pagamentos `payments` (Passo 8, Rodada 2)                      |
| `V15`     | Chave de idempotência do pedido — atômico e sem duplicar (Passo 9)       |
| `V16`     | Contador persistente de falhas de login (Passo 10, Rodada D)             |
| `V17`     | Arte por produto editável + retrato por item (Fase 1, Rodada 5)          |
| `V18`     | Responsáveis por etapa com histórico (Fase 1, Rodada 7)                  |
| `V19`     | Faixas de preço, área mínima e retratos (Fase 1, Rodada 8A)               |
| `V20`     | Acabamentos configuráveis e retrato no item, sem seed (Fase 1, Rodada 8B)  |
| `V21`     | Abandonados/recuperação: carimbo, recuperação manual e opt-out (Fase 2)    |
| `V22`     | Perfis de acesso, permissões, exceções e auditoria (Fase 3, Rodada 3A)     |
| `V23`     | Senha temporária, entrega assinada, recibos e auditoria (Fase 3, Rodada 3B) |
| `V24`     | E-mail do cliente como retrato no pedido (correção 27/12/2026) |
| `V25`     | Editor visual: rascunho e versões da personalização (Fase 4, Rodada 4A) |
| `V26`     | Registro de exportação/importação e permissões de dados (Fase 4, Rodada 4B) |
| `V27`     | Webhooks, entregas e chaves de API somente leitura (Fase 4, Rodada 4C) |
| `V28`     | Identidade da instalação, versão e setup com token (Fase 5, Rodada 5A) |
| `V29`     | Planos, licença assinada local, histórico e uso (Fase 5, Rodada 5C) |

```bash
npm run db:migrate:local          # aplicar no banco local
npm run db:migrate:status         # o que falta aplicar (local)
npm run db:migration:nova -- nome # criar a próxima migration
npm run db:migrate:remote         # aplicar no D1 de produção
```

## Regras de negócio em destaque

- **Preço por m²**: `valor da peça = (largura × altura) × preço do m²`;
  adesivo com recorte usa `preço do m² + adicional` (padrão +R$ 20,00/m²).
  A decisão de o adicional ser **por m², e não por peça**, está documentada
  no código, na migration V4, no manual e na tela — e é configurável por
  produto.
- **Faixas de preço por produto/variação** como percentual sobre o
  unitário configurado (manual §58) e **desconto geral** de
  100/300/500/1.000 peças = 5/7/10/15% só sobre itens elegíveis; item
  com faixa sai do geral salvo interruptor do produto.
  **Acabamentos configuráveis** (manual §59) entram depois da
  base/faixa e fora do desconto geral, antes da arte: cobrança por
  linha/unidade/m² sobre a área cobrada/uma vez no pedido (repetido
  cobra o maior preço uma vez, `chargedOnce`), prazo do item com o
  maior adicional e retrato histórico por item. **Criação de
  arte por produto** somada ao total e **juros de
  cartão de 2,99% a.m.** simulado por entrada (constante única em
  `packages/regras`, importada pela tela e pelo servidor — Passo 12).
- **Aprovação de arte travada + prazo**: só vira `arte_aprovada` com
  layout anexado e aprovação registrada (quem/quando); é nesse momento
  que o **prazo em dias úteis começa a contar** e a data prevista nasce.
  Produção sem aprovação é bloqueada na API.
- **Status efetivo calculado**: “atrasado” e status personalizados são
  derivados na leitura, sem apagar os eixos gravados. Produção e
  pagamento são colunas separadas (V13) porque são fatos independentes
  do negócio: normalizar os dois num campo só obrigava um a esconder o
  outro.
- **Cliente protegido de si mesmo**: finaliza com sinal de 50% ou pagamento integral, sem
  “a combinar”, com dados do perfil logado e prazo do produto.

## Segurança

- Segredos fora do código: `JWT_SECRET` em `.dev.vars` (local), `.env`
  (Docker) e `wrangler secret` (produção) — todos fora do Git.
- Senhas com hash PBKDF2 versionado + salt (100 mil iterações mantidas;
  formato antigo aceito e migrado no login); tentativas de login com
  contador persistente só de falhas (V16), atraso progressivo sem
  bloqueio duro e teto agregado por IP só de falhas (rede
  compartilhada não é bloqueada); DTOs de saída sem `passwordHash` nem
  chaves internas de arquivo; erros sem stack trace nem dado sensível.
- Autorização conferida **no service** (não só escondendo botão na tela):
  cliente só acessa os próprios pedidos, exclusões seguem a matriz de
  permissões, gabarito não é baixado por cliente.
- Aceite LGPD registrado (data + versão) para clientes.

## Performance e concorrência (10–100 usuários simultâneos)

Meta explícita: **não cair com 10, 20, 50 ou 100 pessoas logadas ao
mesmo tempo**, dentro do plano gratuito da Cloudflare.

- Filtro por status efetivo resolvido **no SQL com índices** e paginação
  (teto de 100/página) — antes buscava até 1000 pedidos e filtrava em
  memória.
- **Resumo e clientes agregados no banco** (`GROUP BY`), sem carregar
  todos os pedidos para somar na aplicação.
- Itens/arquivos em **consultas em lote (sem N+1)**; cache curto de
  catálogo/aparência; seed do catálogo confirmado uma vez por isolate;
  code splitting das abas; imagens `loading="lazy"`.
- **Rate limiting** por janela: 600 req/min por usuário, 30/min por
  IP+usuário no login (força bruta barrada sem bloquear 100 pessoas da
  mesma rede), 120/min no sininho — excesso vira `429
MUITAS_REQUISICOES` com pop-up, não queda. Por cima, o login tem a
  camada persistente da Rodada D (só falhas por conta/IP, atraso
  progressivo com teto, `429 LOGIN_AGUARDE` + `Retry-After`).
- **Cliente resiliente**: timeout de 15s, retry com backoff só em
  leitura (GET); escrita nunca repete sozinha (não duplica pedido).
- Código temporário do pedido com **UUID** (sem colisão sob
  concorrência) e falha de notificação **não derruba** a ação principal.

Teste de carga versionado (`npm run test:carga`, `scripts/carga.mjs`):
cada usuário faz login (usuários distintos), catálogo, lista de
pedidos, sininho e cria 1 pedido, todos ao mesmo tempo. Medido
localmente (Node + SQLite; na Cloudflare os tetos são outros — ver
manual §15.4):

```text
 10 usuários:  50 requisições, 0 erros, p95 186ms
 20 usuários: 100 requisições, 0 erros, p95 341ms
 50 usuários: 250 requisições, 0 erros, p95 1016ms
100 usuários: 500 requisições, 0 erros, p95 1983ms
```

Limite honesto do gratuito: 100 mil requisições/dia no Worker e
100 mil linhas escritas/dia no D1. Uso real de gráfica com até ~100
pessoas cabe; 100 pessoas clicando sem parar por 8h encostaria no teto
diário — nesse ponto o sistema pausa até virar o dia (sem cobrança
surpresa) e o passo seguinte é o plano pago de US$ 5/mês.

## Testes e qualidade

```bash
npm test                 # unitários + integração (Vitest)
npm run test:integracao  # só integração: app Hono real + SQLite real
npm run test:fumaca      # fumaça só leitura do link dev (nunca produção)
npm run test:carga     # carga local: 10/20/50/100 usuários simultâneos
npm run test:coverage  # cobertura (domínio perto de 100%)
npm run check          # typecheck + lint + testes + build — antes de entregar
npm run format         # Prettier
```

Os testes ficam em `apps/api/src/__tests__/` e cobrem as regras que não
podem quebrar: cálculo/desconto, **área/preço por m²/recorte**, sinal de
50% e arte por produto, duas entradas e juros, permissões de exclusão,
aprovação de arte, atrasado, status, **visibilidade/geração de
notificações por perfil, rate limit**, DTOs/erros e a tradução de SQL do
modo local — os unitários usam mocks de repositório para testar services
sem banco. Além deles, os **testes de integração**
(`apps/api/src/__tests__/integracao/`, mapa completo em
[`docs/TESTES.md`](docs/TESTES.md)) chamam a aplicação Hono de verdade
sobre **SQLite real** (adaptador local, migrations versionadas, sem mocks
de repositório). Na base `41a07c1`, o inventário reúne 138 rotas.
Os testes incluem cenários por perfil (conta/acesso,
catálogo/status, pedidos/pagamento/arte/anexos/exclusão/responsáveis
por etapa, personalização/editor visual com rascunho e versões/restaurar padrão/pontos/clientes,
notificações, CEP, acabamentos, abandonados/recuperação, permissões, senha temporária, recibo assinado e exportação/importação de dados), incluindo fluxos
ponta a ponta com e sem criação de arte, e o guarda-chuva de cobertura
falha se rota nova entrar sem teste. Depois de publicar no dev,
`npm run test:fumaca` confere o link publicado com poucas requisições
só de leitura, sem criar dado, sem e-mail/WhatsApp e recusando rodar
contra produção. Erro conhecido fica `it.fails` listado no
`docs/TESTES.md` §8, nunca ajustando o teste para passar; os nove
primeiros já foram corrigidos (Rodada 1: segurança e permissão;
Rodada 2: pedido só aceita produto ativo e opções cadastradas, status
personalizado inexistente é 404; Rodada 3: pedido entregue/cancelado
não reabre por aprovação/contratação de arte e editar retirada exige
ponto ativo), com os testes valendo sem `it.fails`.

O GitHub Actions roda esse mesmo `npm run check` em push para `main`/`dev`
e em pull request (`.github/workflows/ci.yml`, Node.js 22), sem deploy e
sem segredos; detalhes no manual §35.

Limitação honesta: ainda **não há testes end-to-end** de navegador nem
com o D1/R2 reais da Cloudflare (a integração usa SQLite local real e a
consulta de CEP é substituída por resposta falsa); a validação visual
continua manual no link publicado, com a fumaça conferindo que ele
responde.

### Histórico das contagens de rotas

Os totais de 73, 78, 84, 88, 92, 98, 121 e 131 rotas descrevem etapas
anteriores. As contagens por migration e por rodada valem para a data de
cada registro. O total do inventário mede pares de método e caminho.
A cobertura dos cenários por perfil e os resultados da suíte são medidas
separadas.

Na rodada agendada de testes de **25/12/2026**, o guarda-chuva
confirmou **98 rotas** (14 novas desde 23/12: Fase 2 e Fase 3
Rodadas 3A/3B, já com casos completos), sem erro conhecido novo:
integração com **195 testes** em 23 arquivos, `npm run check` com
**551 testes** em 59 arquivos e fumaça verde no dev (21
conferências, só leitura). A fumaça prova o dev publicado até a
Rodada 3A; a 3B segue só na branch `dev`. Foi só teste e
documentação; nenhum código mudou, nada foi publicado e produção
não foi tocada.

Na rodada agendada de testes de **23/12/2026**, o guarda-chuva
confirmou as mesmas **84 rotas** (nenhuma nova ou alterada desde a
Rodada 8B), sem erro conhecido novo: integração com **176 testes**
em 20 arquivos, `npm run check` com **518 testes** e fumaça verde no
dev (21 conferências, só leitura). A fumaça prova o dev publicado
(Rodada 8B + simplificação + primeira correção do Sair); a segunda
correção do Sair (manual §61) segue só na branch `dev`, aguardando
cartões para publicar só no dev. Foi só teste e documentação;
nenhum código mudou, nada foi publicado e produção não foi tocada.
Em **25/12/2026**, a segunda correção do Sair foi publicada só no
dev (518 testes, 176 de integração, fumaça de 21 conferências verde);
falta o reteste no aparelho e produção segue intocada.

Na **Rodada 8B da Fase 1** (acabamentos configuráveis, manual §59),
foram preparados 28 testes novos (16 unitários + 12 de integração) e
6 rotas novas de `finishes` (84 no total), com suíte de **511 testes**
no total e **176 de integração**; publicada só no dev em 22/12/2026
junto da simplificação da compra (migration V20 só no D1 dev, fumaça
verde); produção intocada.

Em **22/12/2026**, com nova autorização da dona, a Rodada 7 da Fase 1
(responsáveis por etapa, manual §57) foi publicada só no dev, sem
reaplicar a migration V18: `npm run check` verde com **471 testes**,
integração com **158 testes**, dry-run do dev, versão
`5d79b732-433e-495e-837a-82b95c78dbc8` com 100% do tráfego do dev e
fumaça verde com 21 conferências. As rotas `stage-assignments` sem
login responderam 401 e o bundle no ar contém o card/filtros de
responsáveis; bindings/Cron/logs do dev e canais desligados foram
preservados, o staging temporário foi apagado e produção não foi
tocada. Falta o teste logada no aparelho da dona.

Na rodada agendada de testes de **21/12/2026**, o guarda-chuva
confirmou as **78 rotas** do dia (5 novas desde 19/12, Rodadas 6 e 7
da Fase 1, já com casos completos), sem erro conhecido novo:
integração com **158 testes**, `npm run check` com **471 testes** e
fumaça verde no dev publicado (Rodada 6). A Rodada 7 ainda **não**
foi publicada no dev — o cartão de aprovação da Cloudflare expirou
antes de publicar o Worker; código na branch `dev` e migration V18
no banco dev, publicação/fumaça da Rodada 7 pendentes. Foi só teste
e correção de documentação; nenhum código mudou, nada foi publicado
e produção não foi tocada.

Na rodada agendada de testes de **19/12/2026**, o guarda-chuva confirmou
as mesmas **73 rotas**, sem rota nova e sem erro conhecido novo:
integração com **127 testes**, `npm run check` com **424 testes** e
fumaça verde no dev. Foi só teste e documentação; nenhum código mudou,
nada foi publicado e produção não foi tocada.

Na rodada agendada de testes de **17/12/2026**, o guarda-chuva confirmou
as mesmas **73 rotas**, sem rota nova e sem erro conhecido novo:
integração com **127 testes**, `npm run check` com **424 testes** e
fumaça verde no dev. Foi só teste e documentação; nenhum código mudou,
nada foi publicado e produção não foi tocada.

## Rodar local (resumo — detalhes em [INSTALACAO.md](docs/INSTALACAO.md))

Sem Docker (API na Cloudflare local via Wrangler):

```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # troque o JWT_SECRET
npm run db:migrate:local
npm run dev:api   # terminal 1: http://localhost:8787
npm run dev       # terminal 2: http://localhost:5173
```

Com Docker (PostgreSQL + API + tela; produção continua na Cloudflare):

```bash
cp .env.example .env   # troque o JWT_SECRET e a senha do Postgres
docker compose up --build
# tela http://localhost:5173 · API http://localhost:8787/api/health
```

Sem Cloudflare e sem Docker (SQLite em arquivo, API + tela num processo):

```bash
npm install && cp .env.example .env   # troque o JWT_SECRET
npm run build && npm run dev:local    # http://localhost:8787
```

No primeiro acesso, crie o **perfil administrador**; a tabela de preços
inicial é criada junto. Scripts úteis: `dev:local`, `db:postgres:up`,
`db:migrate:postgres`, `db:migrate:sqlite`, `db:seed:local`.

## Deploy (Cloudflare gratuita)

Passo a passo completo na seção 9 de [INSTALACAO.md](docs/INSTALACAO.md). Resumo:
`wrangler login`, criar D1 `cardgraf-db` e R2 `cardgraf-arquivos`, colar o
`database_id` em `apps/api/wrangler.toml`, `npm run db:migrate:remote`,
`wrangler secret put JWT_SECRET`, `npm run deploy`. Correções são um novo
`npm run deploy` no mesmo link.

> **Publicado:** https://cardgraf-sistema.cardgraf-sg.workers.dev
> (Worker `cardgraf-sistema`, D1 `cardgraf-db` com migrations V1–V16,
> segredos fora do código). **R2 ativado** (dez/2026): bucket
> `cardgraf-arquivos` ligado como binding `FILES` — foto/gabarito do
> produto e layout/produção/comprovante do pedido salvam de verdade
> (manual §28.3). **E-mail ativo** via Brevo (código de verificação,
> recuperação de senha e avisos de pedido/status com orçamento em PDF).
> **Pendente:** servidor WAHA conectado para os avisos por WhatsApp
> (manual §28.4) — até lá, nenhum envio é fingido.
>
> Limites do plano gratuito: 100 mil requisições/dia no backend, D1 com
> 5 GB e R2 com 10 GB/mês — folga grande para o volume atual, com uso
> comercial permitido.

## Decisões técnicas e trade-offs

| Decisão                                                | Alternativa considerada                  | Por quê / custo aceito                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hono** na API                                        | Express / NestJS                         | Hono roda nativo no Worker e é leve de ler; perde-se o ecossistema/middleware do Express e a estrutura opinativa do Nest — compensado pelas camadas próprias.                                                                                                                                                                                                                    |
| **D1 (SQLite) em produção**                            | PostgreSQL gerenciado                    | Custo zero e operação simples na Cloudflare; SQLite limita concorrência de escrita — aceitável no volume de uma gráfica. O modo local com Postgres mantém a porta aberta.                                                                                                                                                                                                        |
| **Camadas + interfaces de repositório**                | Rotas chamando o banco direto            | Mais arquivos, mas regras testáveis com mock e troca de banco (D1/SQLite/Postgres) sem tocar nos services.                                                                                                                                                                                                                                                                       |
| **JSON em colunas** (tamanhos/cores/variações)         | Tabelas filhas normalizadas              | Listas pequenas sempre lidas com o produto; perde-se consulta relacional sobre elas (não é necessária hoje).                                                                                                                                                                                                                                                                     |
| **Vitrine no JSON da aparência** (`Aparencia.vitrine`) | Tabelas próprias p/ banners/seções/selos | A vitrine é configuração da loja, lida sempre junto do tema e editada só pela admin: defaults/normalização na leitura (`VITRINE_PADRAO`), tetos validados na borda e nenhuma migration nova. Custo: não dá para consultar “quais seções têm o produto X” em SQL — não é necessário hoje. Banner/seção vazios caem no legado/padrão, então aparência antiga continua funcionando. |
| **Centavos / milímetros inteiros**                     | `float`/`decimal`                        | Elimina erro de arredondamento em dinheiro e área; exige converter na borda (DTO/tela).                                                                                                                                                                                                                                                                                          |
| **Snapshot de preço no item**                          | Recalcular a partir do produto           | Orçamento antigo não muda com reajuste de tabela; ocupa mais colunas e duplica dado de propósito.                                                                                                                                                                                                                                                                                |
| **Cálculo compartilhado tela × servidor** | Só o servidor calcula | Prévia instantânea na tela com as **mesmas funções** do servidor (`packages/regras`, Passo 12); o servidor continua sendo a fonte oficial e recalcula tudo ao salvar. Constante de regra muda num lugar só. |
| **JWT próprio + PBKDF2 (Web Crypto)**                  | Biblioteca de auth / provedor externo    | Sem dependência nem custo e funciona no Worker; a contrapartida é não ter recuperação de senha por e-mail nem refresh token (limitação conhecida).                                                                                                                                                                                                                               |
| **Status “atrasado” calculado**                        | Job gravando o status                    | Sempre correto na leitura, sem tarefa agendada; filtro por status efetivo resolvido no SQL com índices. A notificação de atraso é gerada na leitura da central, com chave anti-duplicação.                                                                                                                                                                                       |
| **Notificações por polling (~60s equipe / ~120s cliente)** | WebSocket / Durable Objects | Polling com jitter, pausa real com aba escondida, sem retry no poll e atrasados pelo Cron cabe no gratuito e é simples de depurar; perde-se o "instantâneo" (até ~1–2 min no sininho, até ~30 min no aviso de atraso). |
| **Rate limit em memória do isolate + contador persistente de falhas de login (V16)**                   | Rate Limiting da Cloudflare / KV         | Zero custo/configuração e protege contra loop/força bruta; o contador é aproximado por isolate, não global — suficiente neste tamanho.                                                                                                                                                                                                                                           |
| **Monorepo com npm workspaces**                        | Repositórios separados                   | Um `npm run check` valida os dois lados e o deploy é um comando; para times grandes, repos separados poderiam fazer mais sentido.                                                                                                                                                                                                                                                |

## Limitações conhecidas

- **Anexos dependem do R2** na conta Cloudflare (ativado em dez/2026).
  Sem o bucket, o sistema degrada com pop-up claro e alternativa pelo
  WhatsApp, mas foto/gabarito/arte não salvam.
- **Pagamento é registro, não cobrança**: não há integração com gateway
  (Pix/cartão são formas anotadas no pedido, com juros apenas simulado).
- **Sem refresh token**: a sessão é um JWT com versão conferida no
  banco; trocar a senha revoga as outras sessões. Recuperação de senha
  por código de e-mail existe (manual §21).
- **Frete não é calculado** (entrega é combinada; retirada usa pontos
  cadastrados).
- **Pilotos (5B)**: roteiro manual assistido + simulação/pré-voo em [`docs/PILOTOS.md`](docs/PILOTOS.md); nenhum piloto real criado, health expõe versão/schema.
- **Testes**: unitários de domínio e serviços e integração com SQLite real
  (sem mocks de repositório, [plano de testes](docs/TESTES.md)). A base
  `41a07c1` tem 138 rotas inventariadas. Ainda falta suíte end-to-end no navegador e teste com D1/R2 reais além da
  fumaça pública do ambiente dev.
- Docker/PostgreSQL local foi validado por testes da camada de tradução e
  pelo modo SQLite; a primeira subida completa com Postgres deve ser
  conferida na máquina de uso (manual, seção 14.6).

## O que aprendi / roteiro de estudo a partir deste projeto

Este sistema virou meu laboratório de estudo. Para cada tema, onde ele
aparece no código e o que estudar em seguida:

**Backend**

- REST, status HTTP e envelope de erro →
  [`routes/`](apps/api/src/routes), [`http/errors.ts`](apps/api/src/http/errors.ts).
  Estudar: idempotência, versionamento de API, OpenAPI/Swagger.
- Validação e DTOs → [`dto/`](apps/api/src/dto). Estudar: contratos
  compartilhados front/back (ex.: pacote de tipos no monorepo).
- Arquitetura em camadas e injeção de dependência →
  [`services/`](apps/api/src/services), [`container.ts`](apps/api/src/container.ts).
  Estudar: quando um framework opinativo (NestJS) compensa.
- Modelagem relacional, índices e migrations →
  [`db/schema.ts`](apps/api/src/db/schema.ts), [`migrations/`](apps/api/migrations).
  Estudar: transações, `EXPLAIN`, normalização × JSON.
- Autenticação/autorização → [`security/auth.ts`](apps/api/src/security/auth.ts),
  [`domain/permissions.ts`](apps/api/src/domain/permissions.ts).
  Estudar: refresh token, recuperação de senha, rate limiting.
- Testes → [`__tests__/`](apps/api/src/__tests__). Estudar: testes de
  integração com banco efêmero e end-to-end (Playwright).

**Frontend**

- Componentização e estado de formulário complexo →
  [`components/FormularioPedido.tsx`](apps/web/src/components/FormularioPedido.tsx).
  Estudar: React Hook Form + Zod no cliente, cache de servidor (React Query).
- Camada de serviços tipada e tratamento de erro →
  [`services/`](apps/web/src/services), [`components/Toasts.tsx`](apps/web/src/components/Toasts.tsx).
- Performance percebida: code splitting, lazy loading, cache HTTP.
  Estudar: métricas Web Vitals e acessibilidade (foco, aria, contraste).

**Produto/negócio**

- Traduzir regra da gráfica (sinal de 50%, arte com layout, preço por m²,
  recorte por m²) em código testável — e documentar a decisão quando a
  regra é ambígua, em vez de esconder a interpretação.

Perguntas de entrevista que este projeto responde com código: “como você
estrutura uma API Node?”, “como trata erro e validação?”, “como modela
dinheiro e preço que muda com o tempo?”, “como testa regra de negócio?”,
“como faz deploy sem custo e com banco versionado?”.

## Roadmap

### Pendências técnicas anteriores à Rodada 01

Consulte a [baseline Cloud](docs/TESTES.md#baseline-cloud-da-rodada-01) para
os resultados originais. Cada item abaixo permanece aberto para rodada própria.

- [ ] Ordenar migrations numericamente em `apps/api/src/local/server.ts` e
  `scripts/migrar-local.ts`. Reproduzir em SQLite vazio, pois V10 precedeu V1.
- [ ] Validar em bases isoladas o provisionamento PostgreSQL e D1 com nomes
  `V<N>__*.sql`. Conferir o comparador do Wrangler antes de concluir que o D1 falha.
- [ ] Verificar o uso e a acessibilidade de `apps/web/src/assets/logo-cardgraf.svg`
  diante da identidade configurável.
- [ ] Rever os dados de `criarPedidoManualZero` no teste de pagamentos, preservando
  a exigência de contato e as verificações financeiras.
- [ ] Conciliar os 614 testes do Cloud com os 617 registrados pelo Muse.
  Os 72 arquivos versionados foram coletados. Solicitar a lista dos 73 da 5E
  para identificar a diferença sem presumir exclusão de testes.
- [ ] Comparar cache e `nosniff` do servidor Node e da borda em dev, preservando
  as verificações de [fumaça](scripts/fumaca.mjs).
- [ ] Comparar Node.js 22 do CI com Node.js 24 do Cloud no mesmo commit e
  lockfile antes de atribuir falhas à versão.

### Pendências de validação e acesso

- [ ] **SEC-02 — Confiabilidade da validação de licenças.** Intermitência
  confirmada em `fase5-rodada5c.test.ts`. A importação esperava HTTP 422 e
  recebeu 200 em uma de dez execuções isoladas de `6a2bf3f`. Em `41a07c1`
  foram dez aprovações. A causa raiz permanece inconclusiva. Investigar em
  rodada própria, preservando validação e testes.
- [ ] **N01 — Visibilidade dos avisos de pedido.** Em rodada funcional
  específica, verificar perfis sem acesso ao pedido ou aos seus pagamentos.
  Garantir que o sininho não revele valores ou dados restritos ao distribuir
  mensagens. Cobrir os perfis personalizados, o cliente dono, a exclusão do
  autor e as exceções por evento. Ver [evidências](docs/REGRAS.md#decisões-da-rodada-01b).

### Evolução do produto

- [ ] Ativar o R2 e liberar anexos (foto, gabarito, arte, comprovante).
- [ ] Testes end-to-end (Playwright) dos fluxos de cliente e equipe.
- [ ] Recuperação de senha e refresh token.
- [ ] Notificação automática de status para o cliente (WhatsApp/e-mail).
- [ ] Relatórios (vendas por período/produto) e exportação CSV.
- [ ] OpenAPI gerado a partir dos DTOs, ao lado da coleção do Postman.
- [ ] Screenshots reais em `docs/screenshots/` para esta página.

## Reaproveitamento em futuros sistemas (freelancer)

A base foi desenhada para ser reaproveitada em outros pequenos negócios que
vendem por orçamento/pedido:

- **Núcleo reutilizável**: autenticação com perfis/permissões, catálogo com
  variações e foto, pedido com cálculo no servidor, duas entradas de
  pagamento, status personalizados, orçamento para WhatsApp/PDF, clientes,
  personalização visual e LGPD.
- **Outros nichos**: outras gráficas e papelarias personalizadas,
  comunicação visual (fachadas, adesivação — o cálculo por m² já serve),
  brindes/camisetas, marmitas e encomendas, assistência técnica e serviços
  com sinal + restante.
- **O que parametrizar por cliente**: nome/logo/cores (já existe a aba
  Personalizar), catálogo inicial, regras de sinal/arte, taxa de juros,
  desconto por quantidade e textos de orçamento/LGPD.
- **Portabilidade**: o mesmo código roda na Cloudflare gratuita ou local
  com Docker/PostgreSQL, o que facilita vender tanto “sistema no ar” quanto
  “instalado na loja”.


### Painel central só de metadados (`apps/central`, Fase 5, Rodada 5D)

App separado, ainda **não publicado** e sem recurso real: cadastro de
instalações, plano/vencimento/versão/saúde/backup, heartbeat assinado
de lista fechada (desligado por padrão na instalação), licença
preparada/registrada sem chave privada no central, pagamento manual,
suporte, encerramento e auditoria. Sem acesso a cliente/pedido/
produto/valor/arquivo de gráfica. Detalhes em
[`docs/CENTRAL.md`](docs/CENTRAL.md) e manual §73.

### Operação, suporte e saída (Fase 5, Rodada 5E)

Minuta comercial/LGPD em [`docs/COMERCIAL.md`](docs/COMERCIAL.md):
gráfica controladora, fornecedora operadora, subprocessadores só
quando ativados, suporte temporário consentido sem conta permanente,
cobrança externa com registro manual e saída com exportação completa,
prazo e checklist sem apagar antes do prazo. Manual §74; sem piloto,
cobrança ou central real nesta rodada.

## Estrutura de pastas

```
cardgraf-sistema-node/
├── AGENTS.md               # regras p/ assistente de IA (Codex etc.)
├── README.md · docker-compose.yml · .env.example · .dockerignore
├── docs/
│   ├── INSTALACAO.md       # instalar e rodar (seções 1–14)
│   ├── MANUAL.md           # índice + uso/histórico (seções 15–45)
│   ├── GUIA-ATENDENTE.md   # guia curto sem termos técnicos
│   ├── OPERACAO.md · REGRAS.md · TESTES.md
│   ├── postman/            # coleção + ambientes local/produção
│   └── screenshots/        # prints p/ portfólio (sem dados reais)
├── scripts/                # nova migration, migração local
└── apps/
    ├── api/                # backend (Cloudflare Worker / Node local)
    │   ├── Dockerfile · wrangler.toml · .dev.vars.example
    │   ├── migrations/             # V1__... V4__... (D1/SQLite, imutáveis)
    │   ├── migrations-postgres/    # equivalentes PostgreSQL
    │   └── src/            # routes, services, repositories, domain,
    │                       # dto, http, middleware, db, security, local, __tests__
    └── web/                # frontend (React)
        ├── Dockerfile · nginx.conf · vite.config.ts
        └── src/            # pages, components, hooks, services, types, utils, assets
```

## Convenção de commits no GitHub

Cada parte pedida vira **um commit separado por tema**, com mensagem clara
em pt-BR no estilo convencional — nada de commit gigante genérico:

```
feat: banner e adesivo por m² com recorte
feat: parcelas e duas entradas de pagamento
fix: editar produto não zera mais o preço
docs: README de portfólio e manual do cálculo por m²
test: área, preço por m² e adicional do recorte
chore: migration V4 do banner/adesivo por m²
```

- Prefixos: `feat` (novidade), `fix` (correção), `docs` (documentação),
  `test` (testes), `chore` (manutenção/migration/configuração).
- A descrição diz **o que mudou**; quando ajudar, uma segunda linha explica
  **por quê**.

## Sobre

Desenvolvido por **Suelen** (Recife/PE) para a **CardGraf SG**, gráfica
online da qual o sistema é a ferramenta de pedidos e orçamentos. Código
exposto como portfólio de desenvolvimento Node/TypeScript (backend) e
React/TypeScript (frontend); dados reais de clientes e segredos não fazem
parte do repositório.

## Pontos de retirada (só administradora)

A administradora cria, edita (nome, endereço e observações), ativa/desativa
e exclui os balcões/pontos de retirada em **Personalizar → Pontos de
retirada**. Atendente, designer e cliente apenas veem/selecionam os pontos
ativos no pedido; o servidor recusa qualquer alteração de outro perfil
(`SEM_PERMISSAO`). Detalhes no manual, seção 29.
