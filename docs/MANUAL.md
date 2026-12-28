# Manual — Sistema de Pedidos CardGraf SG

Este é o índice da documentação do projeto. O manual único foi dividido
no Passo 11 (20/12/2026) sem perder conteúdo e **sem renumerar seção**:
quem cita "manual §X" continua achando a seção pelo número.

## Onde está cada coisa

| Documento | Para quê |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [INSTALACAO.md](INSTALACAO.md) | Instalar e rodar (seções 1 a 14): versões, bibliotecas, primeira execução com e sem Docker, variáveis, migrations, testes, Postman, publicar na Cloudflare e no GitHub, Windows e Linux Mint, erros reais e instalação local completa (PostgreSQL/SQLite) |
| [MANUAL.md](MANUAL.md) (este arquivo) | Uso e histórico do sistema (seções 15 a 47): notificações, tema, carrinho, pagamento, CEP, vitrine, rodapé, perfis, arte, lista de pedidos, avisos ao cliente, backup, testes de integração e os Passos 7 a 12 |
| [GUIA-ATENDENTE.md](GUIA-ATENDENTE.md) | Guia curto, sem termos técnicos, para quem atende no balcão e no WhatsApp |
| [OPERACAO.md](OPERACAO.md) | Backup, restauração, cópia dos arquivos e como publicar com segurança |
| [REGRAS.md](REGRAS.md) | Regras de trabalho da dona e tabelas de regras do negócio (preço, pagamento, status, prazo e permissões) |
| [TESTES.md](TESTES.md) | Mapa dos testes de integração das rotas da API |
| [PROPOSTA-CADASTRO-MENOR.md](PROPOSTA-CADASTRO-MENOR.md) | Cadastro menor: proposta, decisão da dona e implementação no dev (manual §46) |
| [../CHANGELOG.md](../CHANGELOG.md) | O que mudou e quando, o que foi testado e o que segue pendente |
| [../README.md](../README.md) | Visão de portfólio e arquitetura do projeto |
| [postman/](postman/) | Coleção para testar a API no Postman |

> **Produção é Cloudflare gratuita** (Workers + D1 + R2) e só muda quando
> a dona escreve `PUBLICAR`. Use branches específicas a partir de `dev`,
> sem desenvolvimento direto em `dev` ou `main`. Merge exige OK explícito de Suelen (regras em [REGRAS.md](REGRAS.md)).

---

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
aleatória de ±20% (_jitter_, para as abas não buscarem todas no mesmo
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
CardGraf** pede confirmação, guarda cópia de segurança do que está na
tela e restaura todo o visual ao padrão, com **Desfazer restauração**
(manual §56).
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
- Para a equipe editar valores na mão, selecione “Valor manual”.
  As duas entradas voltam zeradas e editáveis. O servidor impõe a mesma
  regra (`packages/regras/src/pagamento.ts`) — valor manual divergente com opção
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

A administradora e os funcionários com `pedidos.aprovar_arte` podem registrar
a aprovação interna com layout anexado, autor e data, conforme perfil e
acesso ao pedido. O aceite do cliente não substitui essa ação. Veja as
[condições da Rodada 01B](REGRAS.md#decisões-da-rodada-01b).
O prazo exige também a confirmação do pagamento previsto na modalidade.
O sinal pode bastar, sem exigir pagamento integral. Conte os dias úteis a partir
da segunda confirmação, excluindo sábados e domingos. Até lá não há data
prevista nem atraso. Depois disso, quem tiver permissão para a ação pode ajustar a data ou avançar
para **Em produção**. Veja o fluxo completo no §23.3.

### 21.3 Notificações para todos, com link para o pedido

Respeite o acesso aos dados e as exceções de cada evento. A lista geral
não autoriza divulgar dados administrativos, financeiros ou sensíveis.
Veja N01 em [REGRAS](REGRAS.md#decisões-da-rodada-01b) para a lacuna atual.

Cliente realizou um pedido ⇒ **administradora, atendentes e designers** são
notificados. Mudou o status (incluindo arte aprovada e status
personalizado) ⇒ notificação para **administradora, atendentes, designers e o cliente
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
| -------------------- | ---------------------------------- |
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
salvar; **Restaurar padrão do rodapé** pede confirmação, volta aos
textos originais só na prévia e tem desfazer local antes de salvar
(manual §56). Os
destinos dos links são fixos (telas reais do sistema) para nunca virar
link morto. Por baixo, é o JSON `rodape` dentro da aparência
(`domain/rodape.ts`), sem tabela nova; aparência antiga ganha os padrões
e aproveita endereço/horário/cor já salvos.

### 23.2 Meu perfil: primeira vez, maioridade e até 2 endereços

- **Data de nascimento e tipo de pessoa**: o cliente define **uma
  única vez** em Meu perfil; depois o campo trava (erro
  `CAMPO_TRAVADO`) e só a administradora corrige no painel de perfis.
  Repetir o mesmo valor (enviar o formulário inteiro) continua
  permitido. Estado civil saiu da coleta e das telas na Fase 1,
  Rodada 4 (§54): valor antigo fica guardado, sem ser exibido.
- **Maioridade**: nascimento informado precisa dar **18 anos ou mais**
  (cadastro, Meu perfil e painel da adm), senão `MENOR_DE_IDADE` com
  pop-up claro. No cadastro público o nascimento é obrigatório e a idade
  mínima é 18 anos (§30).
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
  perfil/permissão, WhatsApp, documento, nascimento, tipo de pessoa,
  endereços e nova senha (estado civil não é mais coletado, §54). Toda edição grava **auditoria**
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

Pedido da Suelen: _"Precisamos dividir funcionários de clientes"_ e um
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

Pedido da Suelen: _"no fluxo de trabalho em todos os perfis, na opção
contratar criação de artes, independente do valor pago no pedido, entra
em pedidos com o status 'pedido em verificação', ficando depois da etapa
3 'pagamento confirmado'."_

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

Pedido da Suelen: _"em pedidos, adicionar a opção para selecionar todos
os pedidos de um status selecionado e ter as opções de excluir, ordenar
por data, nome, e diminuir mais um pouco os cards para caber mais em
página"_.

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

Pedido da Suelen: _"precisamos adicionar a opção de limpar pedidos do
carrinho e notificação do sininho após ler mensagem"_.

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

Pedidos da Suelen: _"antes de tudo, coloque opção de selecionar
adicionados para remover do carrinho"_, _"vamos fazer esse passo a passo
comigo para ativar o R2 — já cadastrei o R2"_, _"um pedido não pode ser
registrado se for igual ou menor que 0"_ e _"vamos configurar o e-mail
para chegar os códigos de verificação, e também com opção para chegar o
código por WhatsApp utilizando WAHA"_.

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
usar `dev` como base das branches autorizadas, publicar só no ambiente dev e **produção
somente quando ela escrever `PUBLICAR`**.

Ambiente dev criado na Cloudflare gratuita, separado da produção:

| Recurso | Dev | Produção |
| --------------- | --------------------------- | -------------------------------- |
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

**Rodada agendada de 25/12/2026:** a conferência das rotas do dia
confirmou **98 rotas** (14 novas desde 23/12: Fase 2, Fase 3 Rodadas
3A e 3B, já com casos completos), sem erro conhecido novo. Rodaram
de verdade: `npm run test:integracao` (**192 testes** em 23
arquivos), `npm run check` (typecheck, lint, **547 testes** em 58
arquivos e build) e `npm run test:fumaca` no link dev, só leitura
(21 conferências), com canais desligados e rota protegida barrando
visitante. A fumaça prova o dev publicado até a Rodada 3A; a Rodada
3B segue só na branch `dev`, aguardando publicação só no dev. Só
documentação foi atualizada; nenhum código mudou, nada foi publicado
e produção não foi tocada. Não foram testados: leitura visual/logada
no aparelho, D1/R2 reais além da fumaça pública, consulta real de
CEP e envio real de e-mail/WhatsApp.

**Rodada agendada de 23/12/2026:** a conferência das rotas do dia
confirmou as mesmas **84 rotas** (nenhuma nova ou alterada desde a
Rodada 8B da Fase 1), sem erro conhecido novo. Rodaram de verdade:
`npm run test:integracao` (**176 testes** em 20 arquivos),
`npm run check` (typecheck, lint, **518 testes** em 54 arquivos e
build) e `npm run test:fumaca` no link dev, só leitura (21
conferências), com canais de e-mail/WhatsApp desligados e rota
protegida barrando visitante. A fumaça prova o dev publicado
(Rodada 8B + simplificação + primeira correção do Sair); a segunda
correção do Sair (painel medido na viewport, §61) está só na branch
`dev`, aguardando a Suelen confirmar atenção aos cartões para
publicar só no dev. Só documentação foi atualizada nesta rodada
(registro da rodada e estado de publicação da Rodada 8B); nenhum
código mudou, nada foi publicado e produção não foi tocada. Não
foram testados nesta rodada: leitura visual/logada no aparelho,
D1/R2 reais além da fumaça pública do dev, consulta real de CEP e
envio real de e-mail/WhatsApp.

**Rodada agendada de 21/12/2026:** a conferência das rotas do dia
confirmou **78 rotas** (5 novas desde 19/12: 3 da Rodada 6 e 2 da
Rodada 7 da Fase 1, já com casos completos e no inventário), sem erro
conhecido novo. Rodaram de verdade: `npm run test:integracao` (**158
testes** em 18 arquivos), `npm run check` (typecheck, lint, **471
testes** e build) e `npm run test:fumaca` no link dev, só leitura
(21 conferências), com canais de e-mail/WhatsApp desligados e rota
protegida barrando visitante. A fumaça prova o dev publicado
(Rodada 6): a Rodada 7 ainda **não** foi publicada no dev, porque o
cartão de aprovação da Cloudflare expirou antes de publicar o Worker
(código na branch `dev`, migration V18 no banco dev; o JS no ar não
contém `stage-assignments`). Só documentação foi corrigida nesta
rodada (contagens 73→78, linhas duplicadas das rotas de responsáveis
e o registro de publicação da Rodada 7); nenhum código mudou, nada
foi publicado e produção não foi tocada. Não foram testados nesta
rodada: leitura visual/logada no aparelho, D1/R2 reais além da
fumaça pública do dev, consulta real de CEP e envio real de
e-mail/WhatsApp.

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
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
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
     nem é bloqueada — regra 18 da [referência](REFERENCIA.md): nunca só por IP. A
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

## 46. Cadastro menor do cliente (20/12/2026, só no dev)

Decisão da Suelen após ver as 3 recomendações da
[PROPOSTA-CADASTRO-MENOR.md](PROPOSTA-CADASTRO-MENOR.md). O cadastro
público de cliente ficou com **5 campos**: nome, e-mail, senha,
**WhatsApp obrigatório** e data de nascimento, mais o aceite dos
termos.

- **Usuário gerado do e-mail**: a cliente não escolhe usuário. O
  servidor gera da parte antes do @, sem espaços/símbolos/acentos
  (`domain/usuario.ts`), com número no fim se já existir
  (`maria`, `maria2`...). A entrada é com **e-mail e senha**; o usuário
  pode ser trocado depois em **Meu perfil** (sem espaços, sem repetir
  o de outra pessoa). Conta antiga continua entrando como hoje,
  inclusive usuário antigo com espaço, e pode manter esse usuário ao
  salvar o perfil. Equipe/administradora continuam com usuário
  escolhido pela dona.
- **WhatsApp obrigatório**: tela e servidor recusam cadastro sem
  WhatsApp válido com DDD, nomeando o campo. Texto na tela: é por ele
  que a equipe avisa sobre o pedido.
- **Endereço e CPF/CNPJ fora do cadastro**: são pedidos no pedido ou
  em Meu perfil, quando fizerem falta. Nenhum dado já cadastrado se
  perde; conta nova nasce sem endereço/documento.
- Continuam valendo: e-mail único confirmado por código, só 18+,
  só a administradora altera e-mail e Personalizar funcionando.
- Testes: `cadastro-menor.test.ts` (geração do usuário e DTO) e
  integração em `conta-acesso.test.ts` (sem WhatsApp = 400 nomeando o
  campo, mesmo prefixo gera usuário com número, login com e-mail,
  troca de usuário em Meu perfil, conta antiga com espaço entrando).
- Produção intocada nesta rodada: o cadastro menor entra em produção
  só quando a Suelen escrever `PUBLICAR`. Link de teste:
  https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

---

## 47. Passo 12, Rodada 1 — regras puras com fonte única (20/12/2026, só no dev)

Organização do código aprovada pela Suelen, **sem mudar resultado nem
comportamento**: o que era regra pura espelhada entre o servidor
(`apps/api/src/domain`) e a tela (`apps/web/src/utils/format.ts`) passou
a morar num pacote do próprio projeto, **`packages/regras`**
(`@cardgraf/regras`, workspace do npm, custo zero e nenhuma dependência
nova). Tela e servidor importam da mesma fonte; mudar a regra é mudar
num lugar só. O cálculo oficial continua sendo o do servidor, em
centavos — a tela usa as mesmas funções só para a prévia mostrar o
mesmo número.

**O que passou a ter fonte única:**

- `datas.ts` — fuso America/Recife, feriados nacionais (fixos + Sexta
  Santa pela Páscoa) e dias úteis (`somarDiasUteis`, `hojeNaLoja`,
  `ehFeriadoNacional`). A tela mantém os nomes que já usava
  (`hojeRecife`, `adicionarDiasUteis`, `previsaoDiasUteis`) chamando o
  pacote.
- `pagamento.ts` — juros do cartão de 2,99% a.m. e simulação de
  parcelas, valor da criação de arte (R$ 40,00), duas entradas
  (`montarDuasEntradas`), resumo de pagamentos, sinal mínimo de 50% do
  cliente, prazo do produto/variação e tipo de pessoa.
- `pricing.ts` — preço unitário (base × tamanho × cores), banner/
  adesivo por m² com recorte por m², desconto por quantidade (veio de
  `domain/catalogo.ts`) e total do pedido.
- `status.ts` — status fixos, eixos produção × pagamento, fluxos de
  9/12 etapas com rótulos, status inicial, status efetivo (atrasado),
  estado do prazo e conversão dos pedidos antigos (V13).

**O que ficou na tela, de propósito (aguardando decisão da dona):**
quatro prévias de `apps/web/src/utils/format.ts` **não eram idênticas**
ao servidor, então unificar mudaria o número/texto que a tela mostra —
não foi forçado nesta rodada:

1. `montarEntradas` (prévia das duas entradas): aqui o "total com
   juros" (`amountDueCents`) é a soma das entradas digitadas + juros;
   no servidor é **sempre total + juros** (REGRAS.md, Tabela 2). No
   valor manual parcial com cartão, a prévia mostra menos que o valor
   que o pedido grava. O servidor também arredonda o manual p/
   centavos.
2. `statusAoConcluir` (prévia "Status ao concluir"): com total zerado
   a prévia mostra "Pedido em verificação" e o servidor nasce em
   "Pagamento pendente de aprovação".
3. `calcularItemPorM2` (prévia do item por m²): aceita medida
   zerada/negativa (mostra 0) e usa a área decimal digitada; o servidor
   recusa medida inválida e arredonda p/ milímetros — em medida com
   mais de 3 casas a prévia pode diferir centavos do valor gravado.
4. `ehCartaoCredito` da tela só reconhece "crédito" com acento; o
   servidor também aceita "credito". Nas formas fixas da tela dá o
   mesmo hoje.

Também continuam fora do pacote (não são espelho tela × servidor, ou
mexeriam no Personalizar): tema/vitrine/rodapé (`utils/tema.ts` ×
`domain/vitrine.ts`/`rodape.ts`), carrinho, permissões/perfil e as
demais regras só do servidor em `apps/api/src/domain`.

**Como roda em cada lugar:** o pacote é TypeScript direto, sem etapa de
compilação própria — o Vite compila p/ a tela, o wrangler/esbuild p/ o
Worker (dev e, no futuro `PUBLICAR`, produção) e o tsx p/ o servidor
local/Docker (os `Dockerfile` copiam `packages/`). `npm run typecheck`
confere os três workspaces e o lint cobre `packages/regras/src`.

Produção intocada nesta rodada: o pacote entra em produção só quando a
Suelen escrever `PUBLICAR`. Link de teste:
https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 48. Passo 12, Rodada 2 — pedidos divididos por assunto (20/12/2026, só no dev)

Organização do código, **sem mudar comportamento nem tela**: o arquivo
único `apps/api/src/services/orders.service.ts` (1.802 linhas) foi
dividido por assunto, com os corpos dos métodos movidos na íntegra:

| Arquivo | Linhas | O que guarda |
| ------------------------------ | -----: | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orders.service.ts` | 139 | Fachada `OrdersService`: mesmo construtor e mesmos métodos que rotas e testes já usavam; só delega |
| `pedidos-criar.service.ts` | 504 | Criar pedido: cálculo no servidor, entradas, arte contratada, idempotência, gravação atômica e avisos |
| `pedidos-status.service.ts` | 642 | Listar/obter, atualizar eixos produção × pagamento (travas de arte/sinal), excluir individual e em lote, clientes e resumo |
| `pedidos-arte.service.ts` | 283 | Aprovar arte só com layout, contratar criação sem marcar pago e arquivos do pedido |
| `pedidos-pagamento.service.ts` | 204 | Histórico, registrar (cliente pendente, equipe confirmado), confirmar e estornar pagamentos |
| `pedidos-base.ts` | 225 | Dependências e ajudantes compartilhados: montar DTO sem N+1, buscar com permissão, resumo/sincronização de pagamentos e trava de pedido encerrado |

Todas as regras vivas continuam onde estavam, só mudaram de arquivo:
arte só aprova com layout; produção exige arte aprovada + mínimo de
50% confirmado; contratar arte nunca marca pago e entra em
verificação; valor a pagar nunca zerado/como pago; manual abaixo de
50% nasce pendente de aprovação; cliente sem valor manual; pedido
atômico/idempotente; notificações sem duplicar e falha externa sem
derrubar o pedido. Nenhuma dependência nova, custo zero, Personalizar
intocado.

Validação da rodada: `npm run check` verde com os mesmos 430 testes
da base, publicação só no dev preservando bindings/segredos/Cron e o
`_headers` da borda, e `npm run test:fumaca` verde. Produção
intocada: entra só quando a Suelen escrever `PUBLICAR`. Link de
teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 49. Passo 12, Rodada 3 — formulário de pedido dividido por blocos (20/12/2026, só no dev)

Organização do código, **sem mudar tela nem comportamento**: o arquivo
único `apps/web/src/components/FormularioPedido.tsx` (1.583 linhas) foi
dividido por blocos, com o JSX movido na íntegra (textos, ordem,
classes, validações e prévias idênticos). Estado, cálculo, busca de
CEP, validações e envio continuam no `FormularioPedido.tsx`, que passa
tudo aos blocos por props:

| Arquivo | Linhas | O que guarda |
| ------------------------------- | -----: | ---------------------------------------------------------------------------------------------------------------------------------- |
| `FormularioPedido.tsx` | 834 | Estado do formulário, cálculo/prévia, CEP, envio (idempotência), cabeçalho do cliente, fluxo, observações, resumo e pop-up de arte |
| `FormularioPedidoItens.tsx` | 417 | Carrinho item a item: cards compactos, seleção/remoção, produto/variação, banner/adesivo por m² e quantidade |
| `FormularioPedidoPagamento.tsx` | 283 | Sinal/valor manual, parcela única, caixas total/1ª/2ª entrada e seletor de forma/parcelas |
| `FormularioPedidoEntrega.tsx` | 170 | Entrega (CEP/número/referência/endereço) ou retirada em ponto |
| `FormularioPedidoArte.tsx` | 97 | Enviar arquivo ou contratar criação de arte |
| `formulario-pedido-base.ts` | 60 | Tipo da linha do carrinho e ajudantes puros (linha padrão, metros, centavos, máscara de CEP) |

Todas as regras vivas continuam iguais: carrinho sem perder itens e
total somando o total dos itens; Pago 50%/Pago travados; valor a pagar
nunca zerado nem como pago; cliente sem valor manual; aviso de
impressão após o mínimo de 50%; prazo só após arte aprovada e
pagamento confirmado; CEP com busca e reserva; banner/adesivo por m²;
um único botão de contato sem exibir número; modais `.cg-modal*`;
Personalizar intocado; sem rolagem horizontal. As 4 prévias
divergentes do §47 (`montarEntradas`, `statusAoConcluir`,
`calcularItemPorM2`, `ehCartaoCredito`) **não** foram unificadas —
continuam aguardando decisão da dona. Nenhuma dependência nova, custo
zero.

Validação da rodada: `npm run check` verde com os mesmos 430 testes
da base, publicação só no dev preservando bindings/segredos/Cron e o
`_headers` da borda, e `npm run test:fumaca` verde. Produção
intocada: entra só quando a Suelen escrever `PUBLICAR`. Link de
teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 50. Passo 12, Rodada 4 — App dividido por telas e casca; fechamento do Passo 12 (20/12/2026, só no dev)

Organização do código, **sem mudar tela nem comportamento**: o arquivo
único `apps/web/src/App.tsx` (1.085 linhas) foi dividido por telas/rotas
e componentes de casca, com o JSX movido na íntegra (textos, ordem,
classes, navegação, perfis, menu hambúrguer, sininho, carrinho no topo,
logo clicável, vitrine, Personalizar, "Ver como cliente", um único
botão de contato sem exibir número, modais `.cg-modal*` e
responsividade idênticos). Estado, navegação e regras de perfil
continuam no `App.tsx`, que passa tudo por props:

| Arquivo | Linhas | O que guarda |
| --------------------------- | -----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `App.tsx` | 567 | Estado (usuário, abas, carrinho, prévia, busca/categoria), navegação por perfil, itens do menu, ações do rodapé, tema e composição da casca |
| `components/TopoApp.tsx` | 415 | Faixa do topo, logomarca clicável, busca, entrar/perfil, carrinho no topo, sininho, menu hambúrguer, linha de categorias com dropdown e barra da prévia |
| `components/TelasApp.tsx` | 303 | Telas/rotas por perfil (prévia visitante/cliente, visitante, cliente e abas da equipe, incl. Personalizar) com o mesmo code splitting (`React.lazy`) de antes |
| `components/ModaisApp.tsx` | 70 | Modais da casca: orçamento, aviso da prévia e aceite LGPD (`.cg-modal*`) |
| `components/CascaLogin.tsx` | 55 | Tela de entrar do visitante: faixa, login/cadastro e rodapé com o único botão de contato |
| `components/app-base.ts` | 21 | Tipos compartilhados da casca (`AbaCliente`, `PreviaCliente`) |

**Fechamento do Passo 12 (organização sem mudar comportamento), nas
4 rodadas, todas só no dev:** Rodada 1 (§47) — regras puras com fonte
única em `packages/regras`; Rodada 2 (§48) — `orders.service.ts`
dividido por assunto atrás da fachada; Rodada 3 (§49) —
`FormularioPedido.tsx` dividido por blocos; Rodada 4 (esta seção) —
`App.tsx` dividido por telas e casca. Nenhuma dependência nova, custo
zero, Personalizar funcionando e os mesmos 430 testes verdes em todas
as rodadas.

As 4 prévias divergentes do §47 (`montarEntradas`, `statusAoConcluir`,
`calcularItemPorM2`, `ehCartaoCredito`) **não** foram unificadas em
nenhuma rodada — continuam aguardando decisão da dona, porque unificar
mudaria o número/texto que a tela mostra.

Validação da rodada: `npm run check` verde com os mesmos 430 testes
da base, publicação só no dev preservando bindings/segredos/Cron e o
`_headers` da borda (Content-Type/cache/`nosniff` conferidos com
`curl -I` em `/`, num JS e num CSS), e `npm run test:fumaca` verde.
Produção intocada: segue sem o cadastro menor (§46) e sem o Passo 12
inteiro até a Suelen escrever `PUBLICAR`. Link de teste:
https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 51. Fase 1, Rodada 1 — contato obrigatório, contatos clicáveis e mostrar senha (20/12/2026, só no dev)

Primeira rodada do plano de evolução aprovado pela Suelen após a
auditoria de 20/12/2026, com 3 itens:

1. **Contato obrigatório no pedido.** Sem WhatsApp/telefone válido —
   nem digitado na tela, nem do perfil do cliente, nem da ficha
   selecionada — o servidor recusa o registro com
   `CONTATO_PEDIDO_OBRIGATORIO` (422) nomeando o campo, e nada é
   gravado (nem pedido, nem ficha de cliente nova). Número preenchido
   inválido é recusado na borda (`VALIDACAO`, campo WhatsApp), e
   editar o pedido não apaga nem invalida o contato. Na tela, o campo
   virou "WhatsApp do cliente (obrigatório)", com aviso antes do envio.
   Conta antiga sem WhatsApp completa o campo na tela do pedido.
2. **Contatos do cliente no detalhe do pedido (equipe).** O DTO do
   pedido ganhou `clientEmail` (e-mail da conta do cliente, resolvido
   em lote sem N+1; `null` em pedido de balcão sem conta). No detalhe,
   a equipe vê WhatsApp/telefone clicável para ligar (`tel:+55...`),
   e-mail clicável (`mailto:`) e os botões "WhatsApp do cliente",
   "Ligar para o cliente" e "E-mail do cliente".
3. **Mostrar/ocultar senha.** Botão "Mostrar/Ocultar" nos campos de
   senha digitados pela própria pessoa: login, cadastro, nova senha
   da redefinição (`TelaLogin.tsx`, componente `CampoSenha.tsx`) e
   alterar senha em Meu perfil. Só muda o tipo do campo no aparelho;
   a senha nunca é exibida para outra pessoa nem sai do fluxo normal.

Sem migration, sem dependência nova, custo zero e Personalizar
funcionando. Validação: `npm run check` verde com 433 testes
(integração: 133, com 3 casos novos da rodada), publicação só no dev
e `npm run test:fumaca` verde. Não testado: o toque real nos botões
de contato/senha no aparelho da dona. Produção intocada até a Suelen
escrever `PUBLICAR`.
Link de teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 52. Fase 1, Rodada 2 — impedir clientes duplicados (20/12/2026, só no dev)

Segunda rodada do plano de evolução, aprovada pela Suelen:

1. **Comparação normalizada.** WhatsApp vale sem máscara, espaços e
   código do país: `(81) 99999-1234`, `81999991234` e
   `+55 81 99999-1234` são o mesmo número (`domain/whatsapp.ts` +
   `domain/duplicidade-cliente.ts`). E-mail vale sem espaços nas
   pontas e em minúsculas. A ficha de cliente não tem e-mail próprio —
   e-mail mora na conta de acesso e continua único no banco (índice da
   migration V7).
2. **Equipe não duplica ficha.** Cadastrar cliente (`POST
   /api/customers`) ou editar o WhatsApp de uma ficha para o número de
   outra ficha ativa é recusado com `CLIENTE_DUPLICADO` (409),
   mensagem nomeando o campo e `detalhes.clienteExistente` (id, nome,
   WhatsApp e e-mail da conta ligada, só dados que a equipe já vê).
   Editar mantendo o próprio número, mesmo em outro formato, é livre.
   Ficha arquivada é só histórico (§32) e não barra recadastro.
3. **Pedido da equipe.** Digitar nome diferente com WhatsApp que já é
   de outra ficha recusa o pedido com o mesmo erro, sem gravar pedido
   nem ficha; a tela mostra o cadastro existente e o botão **Usar
   cadastro existente** seleciona a ficha sem redigitar o pedido.
   Mesma pessoa digitada de novo (nome e WhatsApp iguais, qualquer
   formato) reaproveita a ficha automaticamente. Nada é juntado/
   mesclado automaticamente: pedidos e cadastros de pessoas diferentes
   nunca se misturam sozinhos.
4. **E-mail duplicado.** Adm criando/editando perfil com e-mail de
   outra conta (qualquer caixa) recebe `EMAIL_JA_CADASTRADO` (409) com
   a referência de quem já tem o e-mail; salvar o próprio e-mail em
   outra caixa não é troca. No cadastro público a resposta continua
   sem detalhes, para não vazar existência de conta.
5. **WhatsApp compartilhado no cadastro público não bloqueia**
   (decisão da Suelen): mãe e filha com o mesmo número podem ter
   contas próprias. Por isso **não** foi criado índice único de
   WhatsApp na ficha — ele quebraria esse cadastro. A trava de
   duplicidade da equipe é no servidor; conferido no dev em
   20/12/2026: 2 fichas, nenhum WhatsApp/e-mail repetido. Sem
   migration, sem dependência nova, custo zero e Personalizar
   funcionando.

Validação: `npm run check` verde com 438 testes (integração: 138,
com 5 casos novos em `fase1-rodada2.test.ts`), publicação só no dev
e `npm run test:fumaca` verde. Não testado: o modal de duplicidade
no aparelho da dona. Produção intocada até a Suelen escrever
`PUBLICAR`.
Link de teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 53. Fase 1, Rodada 3 — produto indisponível (21/12/2026, só no dev)

Terceira rodada do plano de evolução, aprovada pela Suelen:

1. **Indisponível aparece marcado, não some.** `GET /api/products`
   devolve ativos e inativos para visitante e logados
   (`listarTodos`); o DTO público expõe só a disponibilidade
   (`active`), sem gabarito nem campos internos. Na vitrine, no
   carrossel, nas seções/destaques, no dropdown de categorias e no
   catálogo, o produto inativo fica apagado (foto em cinza), com selo
   **Indisponível**, preço visível porém apagado e **sem botão/fluxo
   de compra** (o card nem é botão). No editor da vitrine
   (Personalizar) ele também aparece marcado e pode continuar em
   destaque, marcado.
2. **Carrinho.** Item que já estava no carrinho e ficou indisponível
   continua visível, marcado, **não é apagado sozinho**, não entra
   no subtotal/desconto/prazo/total (`calcularTotaisCarrinho` ignora
   `active=false`) e **bloqueia a finalização** até remover, com
   aviso em português e botão de salvar desabilitado explicando.
   Equipe também não adiciona: seletor de produto desabilita o
   indisponível e trocar/adicionar é recusado na tela.
3. **Administração.** Em Produtos/Tabela a adm vê todos, com selo no
   inativo e botões **Desativar produto** (com confirmação) e
   **Reativar produto**. Atendente/designer/cliente/visitante não
   ganham permissão de gerenciar produto (servidor segue 403/401).
4. **Servidor e pedidos antigos.** Pedido novo com produto inativo
   continua recusado com `PRODUTO_INATIVO` (422), sem gravar pedido,
   ficha nem pagamento, para cliente e equipe. Desativar depois não
   altera item/valor/histórico de pedido antigo; a edição de pedido
   não troca itens, então edição legítima (ex.: observação) segue
   livre e nenhum item novo indisponível entra por ela.
5. Sem migration (usa `products.active` existente), sem dependência
   nova, custo zero, preço/arte/prazo/pagamento inalterados e
   Personalizar funcionando.

Validação: `npm run check` verde com 442 testes (integração: 141,
com 3 casos novos em `fase1-rodada3.test.ts`, catálogo atualizado e
total do carrinho sem indisponível), publicação só no dev e
`npm run test:fumaca` verde. Não testado: o toque real no selo/
carrinho logada no aparelho da dona. Produção intocada até a Suelen
escrever `PUBLICAR`.
Link de teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 54. Fase 1, Rodada 4 — favicon CG e cadastro limpo (21/12/2026, só no dev)

Quarta rodada do plano de evolução, aprovada pela Suelen após comparar
a logo completa com o símbolo simplificado em 16/32/48 px:

1. **Favicon CG (opção B).** A aba e o atalho usam só o símbolo
   simplificado: fundo preto arredondado, moldura/balão rosa
   `#ff2e88` no topo/esquerda, amarelo `#ffc400` à direita/baixo,
   detalhe azul `#00a8e8` e letras **CG** brancas grandes. Arquivos em
   `apps/web/public/`: `favicon.svg`, `favicon-16.png`,
   `favicon-32.png`, `apple-touch-icon.png` (180), `icon-192.png`,
   `icon-512.png` e `site.webmanifest` (nome **CardGraf SG**, tema
   `#111111`, `pt-BR`). O `index.html` referencia todos; cache de
   1 dia sem `immutable` (trocar o ícone não fica preso no aparelho) e
   `nosniff`. A logo completa continua no site e no orçamento — o CG
   é só para aba/atalho, onde a logo inteira ficava ilegível.
2. **Cadastro público mantido com 5 campos**: nome, e-mail, senha,
   WhatsApp obrigatório e nascimento 18+, mais o aceite LGPD. Não foi
   reduzido para nome+WhatsApp; erros continuam nomeando o campo.
3. **Estado civil fora da coleta e da exibição.** Saiu de Meu perfil,
   da aba Clientes e da edição de Perfis. As respostas da API
   (`/api/me`, login, perfis e clientes) não devolvem mais
   `maritalStatus`. Cliente antigo que ainda envia o campo não quebra
   o fluxo: o servidor aceita e **ignora** — não grava valor novo, não
   altera e não apaga o histórico. Coluna e valores antigos ficam no
   banco, sem migration; conta antiga continua entrando. Ficha nova
   (cadastro, painel, balcão ou pedido) nasce sem estado civil e não
   copia o valor antigo do perfil. Tipo de pessoa/CPF-CNPJ permanece
   onde é funcional para pedido/orçamento.

Validação: `npm run check` verde com 449 testes (integração: 143,
com 2 casos novos em `fase1-rodada4.test.ts` provando cadastro/perfil/
painel/ficha sem coletar, histórico preservado e conta antiga
entrando), publicação só no dev e `npm run test:fumaca` verde com
24 conferências, incluindo favicon/manifest no ar com tipo, cache de
1 dia e `nosniff`. Não testado: o ícone na aba/atalho e as telas sem
estado civil no aparelho da dona. Produção intocada até a Suelen
escrever `PUBLICAR`.
Link de teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 55. Fase 1, Rodada 5 — arte por produto editável (21/12/2026, só no dev)

Decisão da Suelen: os valores da arte por produto são editados por ela
no painel ou ao cadastrar o produto, e a arte é cobrada **em cada item
do carrinho**. Migration **V17** (D1 e Postgres): `products.art_fee_cents`
com padrão 4000 — produto existente e novo nascem em **R$ 40,00**, para
nenhum preço mudar sozinho — e `order_items.art_fee_cents` com padrão 0,
o retrato da arte de cada linha do pedido.

1. **Painel Produtos/Tabela e cadastro/edição.** Cada produto tem
   “Valor da criação de arte (R$)” editável um por um no card (botão
   “Salvar arte”, com retorno) e o mesmo campo + “Arte grátis” (zero) no
   editor completo e no formulário de novo produto (começa em 40,00).
   Só a administradora edita; o servidor recusa os demais perfis e valor
   negativo com erro nomeando o campo. Dinheiro em centavos no servidor.
2. **Catálogo/carrinho/formulário.** O preço do produto aparece separado
   de “criação de arte R$ X” ou “arte grátis” (vitrine, carrossel,
   catálogo e detalhe do produto). Ao contratar, a prévia soma a arte de
   **cada linha** disponível do carrinho, com o detalhe por item:
   quantidade de unidades não multiplica, o mesmo produto em duas
   linhas cobra duas vezes e item indisponível não cobra arte (segue
   fora do total e bloqueando a finalização, Rodada 3).
3. **Pedido.** Contratar na criação grava o retrato por item e o total em
   `orders.art_fee_cents`; enviar arte própria cobra zero. Arte grátis
   cobra zero, mas o fluxo de verificação/criação continua. Contratar
   depois soma os valores **atuais** de cada item, grava os retratos,
   não duplica se já contratada — inclusive grátis, distinguida por
   `artOption`, não pelo valor — e não marca nada como pago (regras dos
   Passos 7/8 preservadas). Mudar o painel depois não altera pedido
   antigo.
4. **Orçamento/detalhe/e-mail/PDF** mostram a arte por item e o total
   (grátis aparece como grátis); pedido antigo sem retrato continua
   mostrando o total antigo, sem mudar valor.

Validação: `npm run check` verde com 455 testes (integração: 148, com
5 casos novos em `fase1-rodada5.test.ts`), migration V17 aplicada só no
dev com contagens conferidas antes/depois, publicação só no dev e
fumaça verde. Não testado: editar a arte no painel/cadastro e contratar
no aparelho da dona. Produção intocada até a Suelen escrever `PUBLICAR`.
Link de teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 56. Fase 1, Rodada 6 — restaurar padrão do Personalizar com desfazer (21/12/2026, só no dev)

Decisão da Suelen: **restaurar tudo do visual com desfazer**. Antes, o
botão principal só misturava cores/tamanhos na prévia, sem confirmação,
e o rodapé tinha restauração separada também sem confirmação.

1. **Confirmação clara.** “Restaurar padrão CardGraf” abre modal
   responsivo/acessível listando o que volta ao padrão: cores e
   tamanhos, aviso do topo, título/texto/imagem/animação/tamanho do
   banner, logomarca, vitrine e rodapé completo. Cancelar, Escape ou
   clique fora não mudam nada.
2. **Cópia de segurança no servidor.** Ao confirmar, o servidor guarda
   em `settings` (sem migration, sem exposição pública) a
   personalização exatamente como está na tela — inclusive edição
   ainda não salva — e o retrato dos registros das imagens referenciadas
   (logo/banner/vitrine). Sem envio da tela, copia a aparência salva.
   Nova restauração substitui a cópia anterior; a confirmação avisa
   quando já existe uma.
3. **O que não muda.** Interruptores de avisos por e-mail/WhatsApp
   salvos são preservados na restauração e no desfazer; interruptor
   mexido e não salvo continua no formulário. Pontos de retirada,
   produtos/preços/arte, pedidos, clientes, usuários e pagamentos não
   são tocados.
4. **Desfazer.** “Desfazer restauração” aparece enquanto houver cópia,
   inclusive depois de recarregar a tela (status só da administradora:
   `GET /api/appearance/restore-backup`, sem conteúdo da cópia). Pede
   confirmação porque substitui o visual atual e edições posteriores;
   volta exatamente à cópia, inclusive imagens do aparelho, e limpa a
   cópia. Sem cópia, erro claro `APARENCIA_SEM_COPIA_RESTAURACAO` (409).
5. **Imagens protegidas.** Enquanto a cópia existir, a faxina de órfãs
   da vitrine não coleta imagem referenciada por ela, e trocar/remover
   logo/banner/vitrine não apaga o arquivo guardado para o desfazer.
   Cópia ilegível não é exposta, o desfazer devolve o erro claro acima
   e a faxina para (nada é apagado no escuro).
6. **Rodapé na prévia.** “Restaurar padrão do rodapé” também pede
   confirmação, muda só a prévia e oferece “Desfazer restauração do
   rodapé” local; continua gravando só no “Salvar personalização”.
7. **Permissão e rotas.** Só a administradora consulta/restaura/desfaz,
   conferido no servidor: `POST /api/appearance/restore-default` e
   `POST /api/appearance/restore-backup` (desfazer). Personalizar e
   “Ver como cliente” continuam funcionando.

Validação: `npm run check` verde com 464 testes (integração: 153, com
5 casos novos em `fase1-rodada6.test.ts` e 4 da tela em
`restauracao-personalizar.test.ts`), publicação só no dev preservando
D1/R2 próprios, segredo, Cron de 30 min, observability e `_headers`,
fumaça verde com 24 conferências e rotas novas barrando visitante com
401 no ar. Não testado: restaurar/desfazer e o modal logada no
aparelho da dona. Produção
intocada até a Suelen escrever `PUBLICAR`.
Link de teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 57. Fase 1, Rodada 7 — responsáveis por etapa (21/12/2026, só no dev)

Decisão da Suelen: **pessoa por etapa, equipe pode assumir e trocar**.
Antes, o pedido só guardava quem lançou (`attendantId/attendantName`),
quem aprovou a arte e quem confirmou pagamento — sem responsável pelo
trabalho de cada etapa, sem tela, histórico ou filtro.

1. **Etapas internas, sem mudar o cliente.** Atendimento/verificação
   (`orcamento_enviado`, `pedido_em_verificacao`), arte
   (`arte_em_criacao`, `arte_em_aprovacao`, `arte_aprovada`), produção
   (`em_producao`), entrega (`pronto`, `entregue`) e pagamento (eixo
   paralelo, enquanto não estiver `pago`). Status/fluxo do cliente,
   preço, pagamento, prazo e arte não mudam. Cancelado não tem
   responsável atual nem recebe novo; o histórico continua guardado.
2. **Card “Responsáveis” só da equipe.** No detalhe do pedido, cada
   etapa tem seletor com funcionários ativos
   (administradora/atendente/designer, com papel), opção “Sem
   responsável” e botão “Assumir para mim”. Etapa atual e pagamento
   pendente ficam destacados. Qualquer funcionário pode
   assumir/atribuir/trocar/remover; o servidor confere. Cliente e
   visitante não veem nem alteram: o DTO do cliente não traz
   `stageAssignments` nem histórico, e e-mail/WhatsApp/PDF do cliente
   não recebem responsáveis.
3. **Lista da equipe.** O card mostra o responsável da etapa atual e,
   quando o pagamento ainda está pendente e é outra pessoa (ou falta),
   também o de pagamento. Filtros **“Meus pedidos”** e **“Sem
   responsável”** combinam com busca, status e ordenação, resolvidos
   no SQL antes da paginação. “Meus pedidos” = etapa atual de produção
   minha **ou** pagamento pendente meu, sem duplicar o pedido. “Sem
   responsável” = etapa atual ou pagamento pendente sem responsável
   válido. Abrir pedido pela notificação limpa esses filtros também.
4. **Criação e pedidos antigos.** Equipe lançando nasce responsável
   por atendimento/verificação e pagamento, gravado no mesmo batch
   atômico do pedido; `attendantId/attendantName` continuam como
   registro de quem lançou. Cliente lançando nasce sem responsável,
   destacado p/ a equipe assumir. Migration **V18** (D1 e Postgres)
   cria `order_stage_assignments` com histórico, retratos de nome/papel,
   índices e unicidade da atribuição vigente por pedido/etapa; pedido
   antigo com `attendant_id` válido de funcionário migra p/
   atendimento/verificação e pagamento, sem inventar arte/produção/
   entrega (cancelado só como histórico).
5. **Status, histórico e sininho.** Mudar status não apaga atribuições;
   o destaque acompanha a etapa. Falta de responsável **não trava**
   status nem pedido — só aviso. Toda atribuição/troca/assumida/remoção
   fica no histórico (etapa, anterior, novo, quem fez e quando). A nova
   pessoa recebe sininho interno `responsavel_etapa`; quem assume para
   si não se autonotifica e nenhum e-mail/WhatsApp novo é enviado.
6. **Funcionário excluído/rebaixado.** O histórico preserva o nome; a
   atribuição vigente aparece como “precisa trocar” (nome retratado
   visível, `isValid=false`), entra no filtro “Sem responsável” e não
   quebra o pedido. Não dá p/ atribuir cliente, conta inexistente ou
   quem deixou de ser funcionário (`RESPONSAVEL_INVALIDO`); etapa
   inválida é `RESPONSAVEL_ETAPA_INVALIDA`.
7. **Rotas.** `GET /api/orders/:id/stage-assignments` (vigentes,
   histórico e funcionários do seletor) e
   `PUT /api/orders/:id/stage-assignments/:stage`
   (`{ responsibleUserId }`, `null` remove), só equipe. São **78
   rotas** no inventário. Personalizar continua funcionando.

Validação: `npm run check` verde com 471 testes (integração: 158,
com 5 casos novos em `fase1-rodada7.test.ts` e 2 em
`responsaveis-etapa.test.ts`) e dry-run do dev conferindo Worker
`cardgraf-sistema-dev`, D1 `cardgraf-db-dev`, R2
`cardgraf-arquivos-dev`, `APP_NAME` de dev e assets. Migration V18
já estava aplicada só no banco dev e **não foi reaplicada**. Em
21/12/2026 o cartão de aprovação da Cloudflare expirou antes de
publicar; em 22/12/2026, com nova autorização da dona, a Rodada 7
foi publicada só no dev (versão
`5d79b732-433e-495e-837a-82b95c78dbc8`, deployment
`3c2cb3d6-66c2-4682-9f53-c7287f76fbc7`, 100% do tráfego do dev),
preservando bindings do dev, `JWT_SECRET` só pelo nome/binding, Cron
`*/30 * * * *`, observability/logs, assets/`_headers`, SPA e canais
de e-mail/WhatsApp desligados. A tabela temporária
`_deploy_staging_r7` antiga tinha 9 partes cheias e pacote gzip
incompleto; foi recriada com 11 partes conferidas por tamanho/hash,
usada na publicação e apagada ao final. Contagens preservadas: 5
pedidos, 2 usuários e 6 atribuições vigentes. Fumaça verde com 21
conferências; `GET`/`PUT` de `stage-assignments` sem login
responderam 401 e o bundle no ar contém `stage-assignments`, card
“Responsáveis”, “Meus pedidos”, “Sem responsável” e “Assumir para
mim”. Não testado: assumir/trocar/remover, filtros e histórico
logada no aparelho da dona. Produção intocada até a Suelen escrever
`PUBLICAR`.
Link de teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 58. Fase 1, Rodada 8A — faixas de preço e área mínima (22/12/2026, só no dev)

Decisões aprovadas pela Suelen: **1A, 2A, 3A, 4A, 5A e 9A**. A Rodada
8B (acabamentos configuráveis, decisões 6A/7A/8A) está no §59; a
decisão 10 continua pendente, inclusive o cartão “até 3x sem juros”.

1. **Faixa é percentual de desconto.** Em Produtos/Tabela, no card do
   produto e no cadastro/edição, só a administradora cadastra linhas
   “a partir de N un. — X%”, por produto inteiro ou por variação, com
   ativa/inativa, vigência opcional (datas da loja, America/Recife) e
   simulação. Percentual aceito: 0% a 90%, inclusive decimal (7,50%).
   Abaixo da primeira faixa vale o preço atual; nunca se fala em
   quantidade mínima de compra. Sem faixa cadastrada, nada muda.
2. **Base do desconto.** O percentual cai sobre o unitário/peça já
   configurado: unidade com tamanho/cores/variação; m² com área
   cobrada × preço do m² aplicado (recorte incluído) × variação. Faixa
   vigente da variação substitui a do produto inteiro, nunca soma.
   Faixa inativa, futura ou expirada não vale nem é anunciada.
3. **Quantidade que conta.** Somam linhas do mesmo produto, variação e
   configuração (unidade: tamanho+cores; m²: medidas+recorte).
   Configurações diferentes não somam. Arte continua uma vez por
   linha. Produto indisponível não conta quantidade, não recebe faixa
   nem desconto geral e continua sem vender.
4. **Desconto geral sem duplicar.** Item com faixa aplicável maior que
   0% sai do desconto geral (quantidade e subtotal) por padrão. O
   interruptor do produto “Também entra no desconto geral do pedido”
   nasce desligado; só a administradora liga, com aviso de desconto
   sobre desconto. Sem faixa aplicável, permanece o geral atual:
   100/300/500/1.000 peças = 5/7/10/15% sobre os itens elegíveis.
5. **Área mínima é cobrança mínima por peça.** Produto por m² pode ter
   área mínima, largura mínima e altura mínima opcionais, editáveis no
   painel/cadastro e nascendo vazios. A medida pedida não é recusada:
   a área cobrada é o maior valor entre área real, área mínima e as
   combinações com largura/altura mínimas. Recorte usa a área cobrada.
   Tela, orçamento e PDF mostram área real × área cobrada quando o
   mínimo aumenta a cobrança. Área exata, sem arredondamento adicional;
   a prévia da tela usa a mesma função compartilhada do servidor, em
   milímetros.
6. **Catálogo e carrinho.** Visitante vê faixas vigentes. Card mostra
   “a partir de R$ X/un.” ou “a partir de R$ X/m²” com o menor preço
   realmente alcançável e selo “preço cai a partir de N un.”. No
   carrinho, cada item mostra faixa aplicada, unitário base/final,
   tabela resumida e “faltam N un.” para a próxima faixa. Produto
   indisponível continua apagado e sem compra. Personalizar continua
   funcionando.
7. **Retrato histórico.** O pedido separa subtotal antes dos descontos,
   desconto das faixas, desconto geral e total; arte entra depois, sem
   desconto. Cada item guarda unitário base/final, faixa
   (quantidade/percentual/quantidade contada/desconto), área
   real/cobrada e mínimos. Orçamento na tela, WhatsApp, PDF e e-mail
   mostram o retrato. Mudar o painel depois não altera pedido antigo;
   pedido antigo sem retrato mantém desconto geral e total.
8. **Permissões e validações.** Só administradora cria/edita faixas,
   mínimos e interruptor, conferido no servidor. Quantidade inteira
   a partir de 1, percentual 0–90%, variação existente, vigência real
   com fim igual/depois do início e sem duplicar mesma
   quantidade/escopo com vigência sobreposta. Percentual menor em
   quantidade maior pede confirmação intencional. Catálogo busca as
   faixas em lote, sem consulta por produto.
9. **Migration V19.** D1 e Postgres criam `product_price_tiers` com
   índices; produtos ganham mínimos/interruptor; pedidos separam
   `tier_discount_cents`/`global_discount_cents` (antigo vira geral);
   itens ganham retrato de faixa/área. Aplicação remota somente no D1
   dev, com contagens antes/depois. Produção intocada até `PUBLICAR`.

Validação local: `npm run check` verde com **483 testes** e integração
com **164 testes** em 19 arquivos (6 novos de integração e 6 unitários
da Rodada 8A), incluindo fronteiras 99/100/101, variação substituindo
produto, soma de linhas iguais/diferentes, indisponível fora, desconto
geral excluído/religado, área mínima/recorte e prévia da tela igual ao
servidor. Publicação concluída só no dev em 22/12/2026: migration V19 aplicada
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
Link de teste: https://cardgraf-sistema-dev.cardgraf-sg.workers.dev

## 59. Fase 1, Rodada 8B — acabamentos configuráveis (22/12/2026, publicada só no dev)

Decisões aprovadas pela Suelen: **6A** (estrutura vazia, sem seed),
**7A** (preços só do painel da administradora, nenhum grátis
inventado) e **8A** (prazo soma o maior prazo adicional). A decisão 10
(cartão “até 3x sem juros”) continua pendente. Nesta etapa a
implementação foi publicada **só no dev em 22/12/2026**, junto da
simplificação da compra (§60): migration V20 somente no D1 dev,
Worker dev versão `14d28844-f098-41d1-8378-b440d4409403` com 100%
do tráfego do dev e fumaça verde — registro em `docs/OPERACAO.md`.
Produção intocada até a Suelen escrever `PUBLICAR`.

1. **Área só da administradora.** Em Produtos/Tabela existe a área
   **Acabamentos**, visível e editável só para a administradora
   (conferido também no servidor). O cadastro é reutilizável entre
   produtos: nome, descrição, foto enviada para o R2 (ou URL externa;
   a foto enviada vence e é servida pela rota pública da foto, sem
   expor a chave interna), ativo/inativo, ordem de exibição, forma de
   cobrança, preço, prazo adicional em dias úteis e quantidade
   própria opcional por peça/item, com mínimo, máximo e padrão
   coerentes. Excluir é desativação segura: some das novas escolhas e
   não apaga histórico.
2. **Nada nasce semeado nem grátis inventado (6A/7A).** A migration
   cria a estrutura vazia: nenhum acabamento, vínculo ou preço de
   exemplo é inserido. O preço (`priceCents`, em centavos) é
   obrigatório ao criar; zero só existe quando a administradora
   cadastra zero explicitamente — aí a tela pode mostrar “grátis”.
   O mesmo vale para o preço sobrescrito no vínculo.
3. **Vínculo com produto/variação.** No cadastro/edição do produto, a
   administradora vincula acabamentos ao produto inteiro ou a uma
   variação, com preço sobrescrito opcional (nulo = vale o preço do
   cadastro), obrigatório ou opcional, seleção **única** ou
   **múltipla**, grupo da seleção única, ativo/inativo e ordem. Enviar
   a lista `finishes` do produto substitui todos os vínculos dele.
   Vínculo da variação **substitui** o do produto inteiro para o mesmo
   acabamento (nunca soma os dois). Produto sem vínculo — por exemplo
   a tag, enquanto ela não vincular nada — não oferece acabamento
   nenhum. Vínculo ou acabamento inativo não é oferecido a
   visitante/cliente/equipe; só a administradora os vê no painel.
4. **Catálogo e carrinho.** O visitante vê no catálogo os acabamentos
   ativos vinculados, com foto, descrição, preço público efetivo
   (sobrescrito quando houver), forma de cobrança e prazo adicional.
   No carrinho/formulário, equipe e cliente escolhem os acabamentos
   de cada item, respeitando obrigatório, grupo de escolha única e
   quantidade própria; a prévia usa a mesma função compartilhada do
   servidor, que recalcula tudo ao registrar (preço vindo da tela é
   ignorado). Escolha que depois é desativada/removida continua
   visível marcada como indisponível, **fora do total**, e bloqueia a
   finalização até remover ou trocar — nunca some em silêncio nem é
   cobrada. O recorte do adesivo continua junto na base/descrição do
   item e **não é convertido** em acabamento.
5. **Ordem do cálculo.** Primeiro a base do item já configurada
   (unidade com tamanho/cores/variação, ou m² com área cobrada,
   recorte e variação) e a faixa de preço da Rodada 8A sobre essa
   base; depois os acabamentos, que ficam **fora da faixa e fora do
   desconto geral**; por último a criação de arte, também sem
   desconto. Total do pedido = subtotal − descontos (faixas + geral)
   - acabamentos + arte. Formas de cobrança do acabamento:
   **linha** = preço × quantidade própria da linha, uma vez por linha
   do carrinho; **unidade** = preço × peças × quantidade por peça;
   **m²** = preço por m² × área cobrada exata das peças × quantidade
   por peça (área cobrada já com área mínima/recorte da base);
   **pedido** = uma única vez no pedido inteiro.
6. **“Uma vez no pedido” repetido e prazo (8A).** O mesmo acabamento
   de cobrança por pedido aparecendo em várias linhas cobra **uma vez
   só, pelo maior preço efetivo** entre as ocorrências, alocado na
   primeira ocorrência desse maior preço; as demais ficam com total
   zero e o retrato marca `chargedOnce` só na ocorrência cobrada. O
   prazo do item é o prazo base do produto/variação **+ o maior**
   prazo adicional entre os acabamentos selecionados (nunca a soma de
   todos); o prazo do pedido continua sendo o maior prazo entre os
   itens, contando só após arte aprovada e pagamento confirmado, como
   antes.
7. **Retrato histórico e totais.** Cada item guarda o retrato em
   `order_item_finishes` (nome, forma de cobrança, preço efetivo,
   quantidade por peça, quantidade total, área cobrada quando m²,
   total, prazo adicional e `chargedOnce`), com
   `finishesTotalCents` por item e no pedido. Orçamento na tela,
   WhatsApp, PDF e e-mail mostram os acabamentos por item e o total
   de acabamentos, junto do recorte quando houver. Mudar, desativar
   ou excluir cadastro/vínculo depois não altera pedido já feito;
   pedido antigo sem retrato mantém total e não ganha linha de
   acabamento.
8. **Migration V20 e rotas.** D1 e Postgres criam `finishes`,
   `product_finishes` e `order_item_finishes`, com índices e totais
   `finishes_total_cents` em item/pedido, **sem seed**. São **6 rotas
   novas** (`GET/POST /api/finishes`, `PATCH/DELETE
   /api/finishes/:id`, `POST /api/finishes/:id/photo` só da
   administradora e `GET /api/finishes/:id/photo` pública), totalizando
   **84 rotas**. Exemplos no Postman (`docs/postman/`): CRUD/foto de
   acabamento, vínculo no produto e item de pedido com `finishes`.
9. **Testes preparados.** 28 testes novos da rodada (16 unitários em
   `fase1-rodada8b.test.ts` e 12 de integração em
   `integracao/fase1-rodada8b.test.ts`), cobrindo as quatro cobranças,
   quantidade própria, m² com área cobrada/recorte, cobrança única
   pelo maior preço, maior prazo adicional, obrigatório/grupo única,
   recusas sem gravar, permissões, foto, retrato imutável e pedido
   antigo. Suíte registrada na rodada: **511 testes** no total e
   **176 de integração**; deploy só no dev e fumaça verde em
   22/12/2026 (ver `docs/OPERACAO.md`).

## 60. Simplificação da compra — cadastro, configurador e carrinho (22/12/2026, branch dev)

Rodada aprovada pela Suelen a partir das imagens/referências (Imprima por
Menos pela facilidade, PrintGraf pelo visual, 360imprimir), com 3 itens e
**sem mudar o cálculo de preço** (preço fechado por combinação × adicional
sobre a base segue pendente de decisão dela; as opções 50%/100% não foram
removidas — ela só retirou a exigência de mantê-las nesta melhoria):

1. **Cadastro de produto agrupado** (`pages/Produtos.tsx`): básico e preço
   primeiro; faixas/área mínima e acabamentos em seções recolhíveis
   opcionais; características (tamanhos, cores, variações) numa seção só.
   Produto por m² não mostra tamanhos/cores (medida é largura × altura),
   sem apagar os dados salvos.
2. **Configurador do produto** (`components/ConfiguradorProduto.tsx`):
   "Ver e configurar" abre foto grande, escolhas em botões grandes uma
   coisa por vez (variação, tamanho, cores; ou medidas/recorte no m²),
   quantidade com −/+, unitário e total sempre visíveis no rodapé,
   detalhes/gabarito recolhidos e acabamentos listados. As escolhas vão
   para a linha do carrinho (`config` guardado junto do carrinho salvo,
   sobrevivendo ao login do visitante) e são validadas contra as opções
   atuais do produto; preço continua o cálculo/prévia de antes, conferido
   pelo servidor ao salvar.
3. **Carrinho do cliente mais limpo**
   (`components/FormularioPedidoItens.tsx`): cliente não vê caixinhas de
   seleção em massa nem "remover selecionados" (gestão continua para a
   equipe); quantidade com −/+ no card; variação/tamanho/cores em botões
   na edição, sem repetir o campo de quantidade.

Acessibilidade nos três: alvos de toque de pelo menos 44px nos controles
novos e nos botões/campos compartilhados, foco visível reforçado,
`radiogroup`/`aria-checked` nas escolhas, rótulos nos −/+ e total com
`aria-live`. Personalizar intacto; produção intocada.

## 61. Sessão expirada no celular e Sair no menu (22/12/2026, branch dev)

Erro real relatado pela Suelen com print: no celular, com a sessão
expirada, avisos vermelhos "Não foi possível carregar produtos e
status / Faça login para continuar / NAO_AUTENTICADO" se repetiam
empilhados cobrindo a tela, e no menu não aparecia como sair.

- **Causa:** o token guardado no aparelho tinha vencido, mas a tela
  continuava "logada"; cada chamada à API falhava com 401 e virava um
  toast novo, sem limite nem duplicidade conferida. O item Sair
  existia, mas no fim da lista rolável do menu da equipe, fora da
  vista.
- **Correção:** 401 `NAO_AUTENTICADO` com token guardado é tratado
  como sessão expirada no `apiClient` — limpa a sessão uma vez e avisa
  o App, que leva à tela de login (visitante sem token e senha errada
  não são expiração). Toast idêntico não duplica e a pilha tem teto
  de 3 (`utils/sessao-expirada.ts`). No menu do celular, o Sair fica
  no rodapé do painel aberto (`.cg-nav-sair`), alcançável em todos
  os perfis logados.
- **Reteste que falhou (print das 21:11, mesma noite):** a primeira
  correção pôs o Sair com `position: sticky` no fim da lista
  rolável e limitou o painel a `100dvh - 7rem` — mas o painel abre
  abaixo de um topo alto (perfil, busca e categorias, bem mais que
  7rem), então o fim do painel e o Sair nasciam fora da tela. A
  checagem anterior só procurava a palavra "sticky" no CSS e não
  media a viewport: teste verde não provou a tela. Correção de
  verdade: o painel é fixo e **medido** contra a viewport real
  (`utils/menu-mobile.ts` — começa logo abaixo do topo medido e a
  altura máxima é o que sobra até o fim da tela), só os itens rolam
  (`.cg-nav-itens`) e o Sair é o rodapé do painel, fora da área que
  rola: visível sem rolar mesmo com a lista da equipe mais alta que
  a tela, em todos os perfis logados.
- **Publicação:** a segunda correção entrou só no dev em
  25/12/2026 (Worker versão
  `9cb963ef-74c8-4e4d-83c2-18fb91d57d14`, fumaça de 21 conferências
  verde, bundle ao vivo com `cg-nav-itens` e `.cg-nav-sair` sem
  `sticky`); falta o reteste da Suelen no aparelho e produção segue
  intocada.
- **Teste de regressão:** `sessao-expirada.test.ts` (expiração ×
  visitante/senha errada, aviso repetido uma vez só, teto da pilha,
  geometria do painel com topo alto e celular deitado cabendo na
  viewport, Sair fora da área que rola e App indo ao login).

## 62. Status do cliente, abandonados e recuperação (Fase 2, 4.3+4.5+4.6; 25/12/2026, branch dev)

Rodada aprovada pela Suelen com todas as decisões A recomendadas.
Produção intocada; publicação somente no dev.

1. **Status simplificado do cliente (4.3).** O cliente vê cinco etapas —
   Recebido → Arte → Produção → Pronto → Entregue — com subtexto
   (orçamento enviado, em verificação, arte em criação, aguardando sua
   aprovação, arte aprovada) e selo de pagamento separado (aguardando,
   em conferência, sinal de 50% confirmado ou pago, pelas somas reais).
   Cancelado fica fora da linha do tempo e prazo vencido é aviso, não
   etapa. Status personalizado interno nunca vaza para cliente,
   orçamento, PDF, e-mail ou WhatsApp. Filtros do cliente são por grupo
   no servidor (`clientStatus`); a equipe continua com os eixos
   detalhados, responsáveis e ações de arte visíveis.
2. **Pedidos abandonados (4.5).** É abandonado o pedido em orçamento,
   verificação ou arte, sem sinal de 50% confirmado e sem pagamento
   pendente em conferência, com ciclo (criação ou última recuperação)
   há mais de 5 dias corridos. Confirmado abaixo de 50% continua
   elegível; sinal confirmado, pendente, produção/pronto/entregue e
   cancelado saem. A equipe vê a aba “Pedidos abandonados” com
   contador, fora da lista principal “Todos”, com busca/ordenação/
   paginação do servidor; só a administradora recupera, registrando
   quem/quando e reiniciando o relógio. O Cron de 30 minutos carimba
   uma vez e avisa a equipe no sininho com dedupe. O cliente continua
   vendo o próprio pedido normalmente, sem bloco nem contador.
3. **Recuperação automática (4.6).** Após 1 dia do ciclo, uma única
   mensagem por ciclo, segunda a sábado das 8h às 18h de Recife, em um
   canal só: WhatsApp quando o WAHA do sistema estiver ativo, senão
   e-mail Brevo. Só recebe quem tem conta com aceite LGPD (e-mail só
   verificado); balcão sem conta fica no bloco para contato manual.
   Mensagem automática só para pedido criado depois de ligar o recurso
   (marco de estreia gravado pelo servidor; religar reinicia o marco e
   pedido antigo entra no bloco sem mensagem). Texto editável em
   Personalizar → “Recuperação de pedidos”, com interruptor geral e
   variáveis `{nome}`, `{codigo}`, `{valor}` e `{link}`, em chave
   própria (`recuperacao_pedidos_v1`) que restaurar o visual não apaga.
   A equipe pode registrar “não enviar recuperação” por pedido ou por
   cliente, com desfazer; resposta automática “SAIR” só quando existir
   entrada de mensagens do WAHA no sistema. Antes de enviar, a fila
   revalida tudo (sinal, cancelado, pendente, opt-out, horário, canal e
   destino); fora do horário adia, o resto registra `nao_enviado` sem
   fingir envio. O detalhe da equipe mostra ciclo, carimbo, recuperação
   manual, opt-outs e a última mensagem.
4. **Migration e rotas.** V21 aditiva no D1 e no Postgres (carimbo/
   recuperação/opt-out em pedidos, ficha e conta), sem backfill
   inventado, aplicada somente no D1 dev. Quatro rotas novas
   (`GET/PUT /api/recovery-settings`,
   `POST /api/orders/:id/recover-abandoned`,
   `PATCH /api/orders/:id/recovery-opt-out`), totalizando **88 rotas**.
5. **Testes.** 13 unitários de mapa/bordas/parcial/pendente/texto e 6 de
   integração (filtros/DTO sem vazamento, bloco/recuperar/permissões,
   configuração/marco/restaurar visual, opt-out, Cron com dedupe/canal
   desligado e revalidação antes do envio), com canais desligados e
   nenhuma mensagem real. Publicada só no dev em 25/12/2026 (V21 só no D1 dev, versão
   `8c309bf9-3dce-4898-bd36-3191c2c2f06a`, fumaça verde; ver
   `docs/OPERACAO.md`). Falta o teste visual/logado no aparelho da
   Suelen (Meus pedidos simplificado, aba de abandonados, recuperar,
   opt-out e seção do Personalizar).

## 63. Permissões por perfil personalizado (Fase 3, Rodada 3A; 25/12/2026, branch dev)

Rodada aprovada pela Suelen com todas as decisões A recomendadas.
Produção intocada; publicação somente no dev. A Rodada 3B
(senha + recibo de retirada) foi implementada em seguida e está
descrita no §64.

1. **Modelo.** O tipo-base da conta continua sendo administradora,
   atendente, designer ou cliente, porque ele sustenta regras que não
   podem ser desligadas por engano — cliente só vê os próprios
   pedidos e perfil personalizado nunca transforma cliente em equipe.
   Por cima, a equipe usa perfis de acesso editáveis. Os perfis do
   sistema nascem iguais ao comportamento anterior: Administradora com
   as 40 permissões, Atendente e Designer gráfico com as mesmas 20, e
   Cliente fixo sem permissões de equipe. Depois, atendente e designer
   podem ficar diferentes.
2. **Catálogo.** São 40 permissões em português, agrupadas em pedidos,
   clientes, produtos, status, site, pessoas e resumo. Incluem ver
   todos os pedidos, criar pela equipe, editar, alterar status,
   aprovar arte, arquivos, pagamentos (ver/registrar/confirmar/
   estornar), responsáveis, recuperar abandonado, opt-out, excluir
   cancelado/qualquer e recibo futuro; clientes; produtos/preços/
   arte/faixas/área mínima/acabamentos/gabarito; status
   personalizados; Personalizar/restaurar/pontos/recuperação;
   usuários e resumo. Exportação não foi inventada: ela só ganha
   permissão quando a função existir.
3. **Sensíveis e anti-lockout.** Gerenciar permissões, redefinir senha
   de outra pessoa e alterar e-mail só funcionam para administradora,
   mesmo se a chave for gravada num perfil usado por atendente ou
   designer. A administradora principal não pode ser excluída,
   rebaixada nem perder o controle; o sistema precisa manter pelo
   menos uma administradora capaz de gerenciar usuários/permissões.
   Perfil inválido ou inativo nega as ações da equipe em vez de
   liberar por engano.
4. **Servidor manda.** A tela esconde menu e botões sem permissão, mas
   a trava real fica no servidor, rota por rota e campo a campo onde
   uma rota mistura assuntos (produto geral × preços × acabamentos;
   pedido geral × status × pagamentos). As permissões são relidas do
   banco a cada requisição: tirar uma permissão vale na hora, mesmo
   com a pessoa já logada. Cliente continua criando o próprio pedido,
   informando pagamento pendente, enviando layout/comprovante e
   contratando arte no próprio pedido, sem ganhar permissão de equipe.
5. **Tela Perfis.** Lista perfis do sistema e personalizados com
   contagem de pessoas, cria clonando outro perfil, renomeia/descreve,
   desativa personalizado, edita interruptores grandes por área com
   explicação, atribui pessoas da equipe, avisa antes de salvar
   quando a mudança tira acesso de quem usa o perfil e mostra o
   histórico de alterações. Toda mudança de perfil, permissão ou
   atribuição grava auditoria com quem mudou, alvo, antes/depois e
   quando, sem senha ou segredo.
6. **Migration e rotas.** V22 aditiva no D1 e no Postgres cria
   `access_profiles`, `access_profile_permissions`,
   `user_permission_overrides` e `permission_audit_log`, liga o
   usuário ao perfil e marca a administradora principal mais antiga.
   O antigo `canDelete` de atendente/designer vira exceção individual
   de “excluir pedido cancelado”, sem mudar quem podia excluir.
   Quatro rotas novas (`GET/POST /api/access-profiles`,
   `GET /api/access-profiles/audit`,
   `PATCH /api/access-profiles/:id`), totalizando **92 rotas**.
7. **Testes.** Matriz das 92 rotas com permissão ou regra fixa nomeada
   (rota nova sem mapa falha), seed/equivalência inicial,
   `canDelete` individual, perfil personalizado liberando preço e
   barrando resumo/dados gerais pela API direta, sensível não
   delegada, tirar permissão com token antigo valendo na requisição
   seguinte, anti-lockout da principal e auditoria sem senha, em
   `integracao/fase3-rodada3a.test.ts`. Falta o teste visual/logado no
   aparelho da Suelen: editar perfil personalizado e entrar como
   atendente/designer/perfil personalizado conferindo menu e ações.

## 64. Senha temporária e recibo assinado (Fase 3, Rodada 3B; 25/12/2026, branch dev)

Rodada aprovada pela Suelen com todas as decisões A. Publicação
somente no dev; produção intocada até ela escrever `PUBLICAR`.

1. **Recuperação de senha.** A conta é localizada pelo e-mail
   verificado e o código de 6 dígitos vai pelo canal escolhido: e-mail
   Brevo quando ativo ou WhatsApp cadastrado quando o WAHA do sistema
   estiver ativo. Canal inativo é avisado com honestidade, sem fingir
   reenvio; canal ativo responde de forma genérica, sem revelar se a
   conta existe e sem prometer entrega absoluta se o provedor falhar.
   O canal escolhido é estrito: escolher WhatsApp sem número
   cadastrado não faz o código cair silenciosamente no e-mail (e o
   contrário também não). Mostrar/ocultar senha continua em login,
   cadastro, redefinição, Meu perfil e nos campos administrativos.
2. **Redefinir senha de outra pessoa.** Em Perfis, a ação separada
   “Redefinir senha” só funciona para administradora (permissão
   sensível `pessoas.redefinir_senha`, sem delegar). Ela confirma como
   conferiu a identidade, escreve o motivo e define uma senha
   temporária. As sessões antigas são revogadas, a pessoa é avisada
   pelos canais disponíveis **sem a senha** e, no próximo login, só
   consegue usar o sistema depois de trocar a temporária por uma
   definitiva diferente. A edição geral do perfil não troca mais
   senha — o desvio pelo formulário antigo foi fechado no servidor.
   Conta criada pela administradora também nasce com senha temporária
   e troca obrigatória no primeiro acesso. A administradora principal
   não é redefinida por outra pessoa pelo painel. Cada redefinição
   fica na auditoria visível para quem pode redefinir: quem fez, para
   quem, quando, método de identidade e motivo — nunca a senha.
3. **Entrega com assinatura.** Ao marcar **Entregue**, a tela pede
   quem recebeu, documento opcional e a assinatura desenhada na tela
   (celular, tablet ou mouse), com limpar/desfazer. O documento fica
   guardado e exibido só mascarado. O servidor registra data/hora,
   funcionário que entregou, quem recebeu e se foi retirada ou
   entrega no endereço (balcão com nome/endereço congelados no ato).
   Marcar entregue pelo status genérico, sem esse fluxo, é recusado.
   Saldo pendente não bloqueia a entrega, mas o recibo mostra o falta
   pagar com clareza: assinar confirma o recebimento, não a quitação.
4. **Recibo em PDF.** Gera automaticamente ao entregar, com
   identificação CardGraf, pedido, cliente/contatos, itens,
   quantidades, variações, medidas, acabamentos, arte, valores, pago
   confirmado, pendente/estornado, falta pagar, entrega/retirada,
   funcionário, quem recebeu, assinatura e código de conferência.
   Fica um recibo vigente por pedido, guardado no R2 com hash SHA-256
   e registro de geração; clique duplo, retry e concorrência não
   duplicam (chave de idempotência + unicidade no banco). Correção
   cria **nova versão** com motivo e nova assinatura, preservando a
   anterior como substituída — PDF assinado nunca é sobrescrito.
   Pedido com recibo não é excluído, para o histórico não sumir.
5. **Download e e-mail.** Equipe baixa com `pedidos.recibo_gerar` e
   reenvia com `pedidos.recibo_enviar` (permissões da Rodada 3A, agora
   em uso de verdade); o cliente dono baixa o próprio recibo. O
   e-mail automático só sai com e-mail verificado, aceite LGPD e canal
   ativo, pela fila com dedupe por pedido + versão + canal e o PDF
   exato conferido pelo hash antes de anexar. Sem e-mail/LGPD/canal,
   fica registrado “não enviado” com o motivo — nada é fingido.
   Reenvio manual é uma nova tentativa registrada, não um recibo novo.
   No dev os canais seguem desligados: nenhuma mensagem real sai.
6. **Pedido antigo já entregue.** Sem recibo, ele pode ser gerado sob
   demanda pedindo quem recebeu e a assinatura; a data de entrega só
   entra se a equipe informar — sem informação, o recibo diz “não
   registrado”, sem inventar dado. A data da assinatura é separada.
7. **Migration e rotas.** V23 aditiva no D1 e no Postgres
   (`must_change_password`/`password_changed_at`, campos de entrega no
   pedido, `order_receipts` e `security_audit_log`), aplicada somente
   no D1 dev. Seis rotas novas (`POST /api/users/:id/reset-password`,
   `POST /api/orders/:id/deliver`, `GET /api/orders/:id/receipt`,
   `GET /api/orders/:id/receipt/download`,
   `POST /api/orders/:id/receipt/resend-email` e
   `POST /api/orders/:id/receipt/versions`), totalizando **98 rotas**,
   com exemplos no Postman.
8. **Testes.** Integração em `integracao/fase3-rodada3b.test.ts`:
   canal desligado/ativo/falha e canal estrito, código, redefinição
   administrativa com identidade/motivo/auditoria, sessão revogada,
   troca obrigatória antes de usar o sistema, entregar duas vezes e
   concorrência sem duplicar, PDF/hash/R2, download por dono/equipe/
   outro cliente, e-mail com dedupe/reenvio e pedido antigo sem
   inventar dados. Falta o teste no aparelho da Suelen: redefinir
   senha, entrar com a temporária, trocar, marcar entregue assinando
   na tela, baixar o recibo e reenviar o e-mail.

## 65. Correção 27/12/2026 — e-mail do cliente cadastrado no pedido e no recibo

Relato da Suelen com prints: o cliente tinha conta com e-mail verificado em Perfis, mas o pedido lançado pela equipe mostrava "E-mail do cliente: não informado" e o recibo dizia que não enviou o e-mail porque o cliente "não tinha conta". Causa: ao escolher o cliente já cadastrado, o formulário preenchia nome, WhatsApp, endereço e documento, mas não o e-mail; o pedido nascia sem vínculo com a conta e sem e-mail guardado, e o recibo só procurava a conta pelo vínculo direto do pedido.

Como ficou:

- No formulário de pedido da equipe há o campo **E-mail do cliente (opcional)**. Ao selecionar um cliente já cadastrado (ou usar o cadastro existente no aviso de duplicidade), o e-mail da conta dele é preenchido sozinho. Se você já digitou um e-mail, a seleção não sobrescreve o que você digitou.
- O pedido guarda esse e-mail como **retrato** (`client_email`, migration V24) e passa a vincular a conta do cliente quando a ficha escolhida pertence a uma conta de cliente. Trocar o e-mail da conta depois não altera o retrato do pedido antigo.
- **Pedido antigo** (anterior à correção) com ficha vinculada à conta: o detalhe, o recibo e o reenvio resolvem o e-mail da conta pela ficha, sem precisar editar o pedido. Pedido de balcão sem conta e sem e-mail continua sem destino — nada é inventado.
- O e-mail do recibo (automático e reenvio) só vai para a conta do cliente com **e-mail verificado e aceite LGPD**, pelo canal ativo. O retrato digitado serve para contato/exibição; ele sozinho não vira destino do recibo sem conta verificada.
- No card do recibo, o destino mostra o e-mail resolvido ou o motivo em português claro (sem e-mail/conta, e-mail não verificado ou sem aceite LGPD). Sem destino, o botão **Reenviar recibo por e-mail** fica desabilitado explicando o motivo. Códigos técnicos internos (como `SEM_CONTA_CLIENTE`) não aparecem mais na tela nem no aviso.
- No dev, os canais seguem desligados: reenviar registra "não enviado" com o motivo, sem mandar e-mail de verdade.


## 66. Editor visual do Personalizar (Fase 4, Rodada 4A; 27/12/2026, branch dev)

Decisões A da Suelen: clicar na área da prévia, rascunho + publicar com
confirmação e histórico das últimas 20 versões.

1. **Prévia clicável.** O Personalizar virou editor visual: a prévia
   central usa os mesmos componentes do site (faixa do topo, menu,
   aviso, logomarca, banner, vitrine e rodapé) e cada área — topo,
   logomarca, banner, vitrine, tema/cores, pontos de retirada e
   rodapé — é clicável, com destaque da selecionada, foco de teclado
   (Enter/Espaço) e alvo mínimo de 44px. O painel de edição fica ao
   lado no computador e abaixo da prévia no celular. Avisos ao
   cliente, recuperação automática e histórico têm painéis próprios
   na navegação de áreas.
2. **Rascunho × publicado.** Editar mexe só no rascunho: visitante e
   cliente continuam vendo o publicado (`aparencia_fase2`). **Salvar
   rascunho** guarda sem publicar; **Publicar personalização** abre a
   confirmação listando as áreas alteradas (topo, logomarca, banner,
   vitrine, tema, rodapé) antes de aplicar; **Descartar rascunho**
   volta ao publicado. Imagem enviada no editor (logomarca, banner,
   vitrine) fica só no rascunho, visível na prévia por endereço
   temporário com token; o endereço público só muda ao publicar, e
   remover imagem no rascunho não remove a publicada antes de
   publicar.
3. **Histórico de versões.** Cada publicação, salvamento direto,
   restauração, desfazer e volta de versão registra retrato com
   autor, data e origem, guardando as **últimas 20** versões
   publicadas (a anterior à primeira publicação também entra).
   **Voltar para esta versão** pede confirmação, descarta o rascunho
   atual e registra uma nova versão — o histórico nunca é apagado
   pela volta. Imagens referenciadas por rascunho, versões ou cópia
   de restauração são protegidas da faxina de órfãs.
4. **Operação fora do rascunho.** Interruptores de avisos ao cliente
   salvam na hora pelo botão próprio, sem apagar o rascunho nem
   criar versão visual. Pontos de retirada e recuperação automática
   continuam salvando pelas rotas próprias, como antes. Restaurar
   padrão/desfazer operam o publicado, registram versão e descartam
   o rascunho (a confirmação avisa).
5. **Permissões.** Editar, salvar rascunho e publicar exigem
   `site.personalizar`; voltar versão exige `site.restaurar_padrao`;
   o servidor confere em cada rota. Perfil personalizado só com
   `site.personalizar` edita e publica, mas não volta versão.
6. **Migration e rotas.** V25 aditiva no D1 e no Postgres
   (`appearance_versions`: rascunho único + versões publicadas com
   retrato, registros de imagem, autor, origem e datas), aplicada
   somente no D1 dev. Sete rotas novas (`GET /api/appearance/editor`,
   `PUT /api/appearance/draft`, `POST /api/appearance/draft/publish`,
   `DELETE /api/appearance/draft`, `GET /api/appearance/versions`,
   `POST /api/appearance/versions/:id/restore` e
   `GET /api/appearance/draft/images/:destino`, esta última só com o
   token de prévia), totalizando **105 rotas**, com exemplos no
   Postman. Publicar sem rascunho responde 409
   `APARENCIA_SEM_RASCUNHO`; versão fora do histórico, 404
   `APARENCIA_VERSAO_NAO_ENCONTRADA`.
7. **Testes.** Integração em `integracao/fase4-rodada4a.test.ts`:
   rascunho não vaza para visitante/cliente, áreas alteradas,
   publicar/descartar, histórico com teto de 20, voltar versão,
   imagem do rascunho com token e publicação com URL pública,
   avisos/pontos/recuperação fora do rascunho, perfil personalizado
   e restaurar descartando o rascunho. Geometria do editor medida em
   `editor-personalizar.test.ts` (celular abaixo, desktop lado a
   lado, sem passar da tela). Falta o teste no aparelho da Suelen:
   tocar em cada área, editar, salvar rascunho, recarregar, publicar
   conferindo as áreas, descartar e voltar uma versão.


## 67. Exportação e importação de dados (Fase 4, Rodada 4B; 27/12/2026, branch dev)

Decisões A da Suelen: CSV + JSON, importar só produtos, produto novo
importado nasce inativo e clientes/pedidos só para quem tem a
permissão de exportar, com registro.

1. **Tela Dados e permissões.** A aba **Dados** aparece para a equipe
   com `dados.exportar` ou `dados.importar`. As duas permissões
   nascem só no perfil Administradora (migration V26); atendente,
   designer e cliente não ganham, e perfil personalizado sem elas
   recebe 403 do servidor mesmo chamando a API direto. A
   administradora pode delegar depois em Perfis de acesso.
2. **Aviso LGPD.** A tela avisa: o arquivo baixado fica sob
   responsabilidade de quem exportou. Não existe link público de
   download — o arquivo sai só logado, com `no-store`, e o sistema
   registra quem exportou/importou, quando, entidade, formato,
   filtros, colunas e contagens, **sem guardar o conteúdo**.
3. **Produtos CSV/JSON.** Exporta o cadastro completo: nome,
   categoria, descrição, ativo/inativo, forma de cobrança, preço
   base/m² e recorte em centavos, arte (inclusive grátis), prazo,
   área/largura/altura mínimas, tamanhos, cores, variações, faixas,
   acabamentos vinculados, foto (endereço interno, nunca a chave do
   R2) e gabarito. No CSV, os campos de lista vão como JSON nas
   colunas `tamanhos_json`, `cores_json`, `variacoes_json`,
   `faixas_json` e `acabamentos_json`.
4. **Pedidos e clientes em CSV.** Período De/Até pelo dia da loja
   (America/Recife) e colunas escolhidas na tela; coluna inválida ou
   período invertido recusa nomeando o problema. Pedido traz código,
   cliente, e-mail resolvido, WhatsApp, documento, endereço, status
   de produção/pagamento, valores em centavos, forma de pagamento,
   entrega/retirada, prazo, atendente e observações. Cliente junta
   ficha e conta sem inventar ficha. Teto de 5.000 linhas por arquivo.
5. **CSV para Excel brasileiro.** UTF-8 com BOM (acentos certos),
   separador ponto e vírgula, quebra CRLF e valores em centavos.
   Célula de texto que começaria com `=`, `+`, `-`, `@`, `|` ou `%`
   sai neutralizada com apóstrofo, para não virar fórmula ao abrir
   (proteção contra CSV/formula injection); número de verdade
   continua número.
6. **Importar só produtos.** Arquivo CSV (ponto e vírgula ou vírgula)
   ou JSON (lista ou objeto com `products`), até 900 mil caracteres,
   500 linhas, 60 colunas e 20 mil caracteres por célula. A tela lê
   o arquivo no aparelho e manda o texto; nada é buscado de endereço
   externo. **Fazer prévia** classifica cada linha como entra
   (criar), atualiza ou recusada, nomeando linha e campo do erro —
   e não grava nada. Com qualquer recusa, confirmar não importa
   nada (`IMPORTACAO_COM_RECUSAS`); arquivo trocado depois da
   prévia recusa (`IMPORTACAO_PREVIA_DIFERENTE`, conferência por
   hash do arquivo).
7. **Novo inativo e preço protegido.** Produto novo importado nasce
   **inativo**, mesmo se o arquivo disser ativo — conferir e ativar
   em Produtos. Atualizar existente preserva ativo/inativo, foto e
   gabarito (foto/gabarito não são importados). Duplicidade no
   arquivo, id inexistente ou nome+categoria de outro produto
   recusam a linha; nada é mesclado sozinho. Sobrescrever preço de
   produto existente exige marcar a confirmação explícita na tela;
   sem ela, nada grava (`IMPORTACAO_CONFIRMAR_PRECO`). Faixas e
   vínculos de acabamento só substituem os atuais quando vêm no
   arquivo; acabamento precisa já existir no cadastro.
8. **Histórico.** A tela mostra as últimas transferências (quem,
   quando, o que, contagens), sem conteúdo do arquivo.
9. **Migration e rotas.** V26 aditiva no D1 e no Postgres
   (`data_transfer_log` + permissões no perfil Administradora),
   aplicada somente no D1 dev. Seis rotas novas
   (`GET /api/data/exports/products`,
   `GET /api/data/exports/orders`, `GET /api/data/exports/customers`,
   `GET /api/data/history`,
   `POST /api/data/imports/products/preview` e
   `POST /api/data/imports/products/confirm`), totalizando **111
   rotas**, com exemplos no Postman.
10. **Testes.** Unitário `dados-csv.test.ts` (BOM, separador,
    neutralização de fórmula, limites) e integração
    `integracao/fase4-rodada4b.test.ts`: arquivo confere com o
    banco, período/colunas, registro sem conteúdo, prévia sem
    gravar, novo inativo, duplicidade/erro nomeando linha/campo,
    preço sobrescrito protegido, roundtrip exportar→importar e
    permissão (401/403, perfil personalizado). Falta o teste no
    aparelho da Suelen: baixar os arquivos, abrir no Excel/planilha,
    escolher um arquivo de importação, conferir a prévia e importar.

## 68. Integrações: webhooks e chaves de API (Fase 4, Rodada 4C; 27/12/2026, branch dev)

Decisões A da Suelen: webhooks de eventos do pedido com assinatura e
tentativas, chaves de API somente leitura por escopo e tela
Integrações só da administradora.

1. **Permissão sensível.** A aba **Integrações** aparece só para quem
   tem `integracoes.gerenciar`. A permissão nasce só no perfil
   Administradora (migration V27) e é **sensível**: mesmo gravada num
   perfil personalizado de atendente/designer, só funciona para
   `role=admin` — o servidor confere em cada rota, antes de validar o
   corpo. Sem login = 401; equipe/cliente = 403.
2. **Webhook é aviso para outro sistema.** Ao cadastrar nome, endereço
   e eventos, o sistema mostra um **segredo uma única vez**
   (`whsec_...`): guarde no sistema que recebe. Ele nunca aparece de
   novo na tela nem na API; no banco fica cifrado. Perdeu ou vazou:
   exclua o webhook e cadastre outro. Eventos: pedido criado, status
   mudou, pagamento confirmado, pedido pronto, pedido
   entregue/retirado e pedido abandonado.
3. **Endereço seguro.** Só HTTPS público, porta padrão, sem
   usuário/senha na URL. Localhost, rede interna, IP privado,
   metadata e domínios internos são recusados nomeando o problema
   (`WEBHOOK_URL_INVALIDA`). O envio não segue redirect, espera no
   máximo 5 segundos e lê só o começo da resposta.
4. **Payload mínimo.** Vai `{ id, type, createdAt, data: { order } }`
   com código, cliente (nome), status de produção/pagamento, valores
   em centavos, entrega/retirada, prazo, datas e itens (produto,
   quantidade, variação). **Nunca** vão documento, endereço, WhatsApp,
   e-mail, assinatura do recibo, senha ou segredo.
5. **Assinatura.** Cada POST leva `X-CardGraf-Event`,
   `X-CardGraf-Delivery` e `X-CardGraf-Signature: t=<timestamp>,v1=<hex>`,
   onde o hex é o HMAC-SHA256 do segredo sobre `timestamp.corpo`
   (corpo exatamente como recebido). Quem recebe confere recalculando
   o HMAC com o segredo guardado e comparando.
6. **Tentativas sem travar o pedido.** O evento entra numa fila com
   chave anti-duplicação: o mesmo evento não gera duas entregas para
   o mesmo webhook. Falha (rede, HTTP de erro, redirect) agenda nova
   tentativa com espera crescente (1 min, 5 min, 30 min, 2 h), até 5
   tentativas; o Cron de 30 min processa pendentes. A tela mostra
   entregas recentes, estado, tentativas e erro, com botão
   **Reenviar**. Webhook fora do ar nunca derruba nem atrasa o pedido.
   Se o segredo do servidor (`JWT_SECRET`) trocar, webhooks antigos
   param de assinar e precisam ser recriados.
7. **Chave de API somente leitura.** Ao criar nome + escopos
   (`produtos.ler`, `pedidos.ler`, `clientes.ler`), a chave completa
   aparece **uma única vez**; no banco ficam prefixo e hash. Uso no
   cabeçalho `X-Api-Key` nos GETs `/api/integrations/data/products`,
   `/api/integrations/data/orders` e `/api/integrations/data/customers`,
   conforme o escopo: sem chave/errada/revogada = 401
   `CHAVE_API_INVALIDA`; escopo que falta = 403
   `CHAVE_API_SEM_ESCOPO`. Limite de 60 chamadas por minuto por chave
   (429 ao passar) e último uso registrado. **Nenhuma escrita** é
   aceita com chave. Vazou: **Revogar** na tela corta na hora.
   Produtos saem sem chave interna de foto/gabarito; pedidos e
   clientes saem em resumo mínimo, sem documento/endereço.
8. **Migration e rotas.** V27 aditiva no D1 e no Postgres
   (`webhook_endpoints`, `webhook_deliveries`, `api_keys` + permissão
   no perfil Administradora), aplicada somente no D1 dev. Dez rotas
   novas de `/api/integrations...`, totalizando **121 rotas**, com
   exemplos no Postman (variáveis, nunca segredo real).
9. **Testes.** Unitário `integracoes.test.ts` (SSRF, assinatura HMAC
   conferida com cálculo independente, cifra do segredo, payload
   mínimo, retry/dedupe/redirect com mock, sem rede real) e
   integração `integracao/fase4-rodada4c.test.ts`: permissão sensível
   (401/403, perfil personalizado com a permissão gravada continua
   403), URL interna recusada, segredo só na criação, pedido
   criado/pronto enfileirando entrega pendente com payload mínimo,
   escopo 401/403, chave revogada, escrita recusada e limite 429. No
   ambiente de teste a entrega fica desligada de propósito — nenhum
   endereço externo é chamado. Falta o teste no aparelho da Suelen:
   abrir Integrações logada, cadastrar um webhook dela se quiser,
   guardar o segredo, ver entregas e reenviar, criar chave, testar a
   leitura por escopo e revogar.


## 69. Feed de produtos para a OLX (Fase 4, Rodada 4D; 27/12/2026, branch dev)

Decisões A da Suelen: arquivo estruturado para a OLX primeiro, preço
igual ao site com ajuste percentual opcional definido por ela e
conferência entra/fora antes de gerar.

1. **Onde fica.** Na aba **Dados**, seção **Feed de produtos para a
   OLX**, para quem tem `dados.exportar` (nasce só da administradora;
   servidor confere em cada rota: sem login = 401, sem permissão =
   403). É um **arquivo** CSV ou JSON para conferência/uso manual onde
   a plataforma aceitar — **não** é integração automática com a OLX e
   não promete publicação pela API da plataforma.
2. **Preço igual ao catálogo.** O preço anunciado é o mesmo “a partir
   de” do card: menor tamanho/cor/variação realmente alcançável com a
   maior faixa **vigente** do escopo (faixa de variação substitui a do
   produto; faixa futura/inativa não anuncia). Unidade sai por
   unidade; m² sai por m², sem somar recorte (o adicional do recorte
   vai descrito quando o produto tem recorte). A conta é uma só em
   `@cardgraf/regras/pricing` (`menorPrecoProdutoCentavos`), usada
   pela tela, pelo servidor e pelo feed.
3. **Regras da dona.** Ela marca quais produtos entram e pode definir
   um **ajuste percentual** sobre o preço do site (0 = mesmo preço;
   positivo aumenta, negativo reduz, entre -90% e +1.000%). Taxa ou
   comissão da plataforma **não** é inventada nem entra no cálculo: se
   ela quiser cobrir algum custo, usa o ajuste com o percentual dela.
   Sem regra salva, todos os produtos nascem selecionados e o ajuste
   é 0. A configuração fica em `settings` (`feed_olx_config_v1`), sem
   migration nova.
4. **Conferência antes de baixar.** A prévia lista todos os produtos
   com foto, categoria, preço do catálogo × preço do feed, prazo e o
   motivo de quem fica fora: não selecionado, produto
   inativo/indisponível, sem foto do produto/variação, sem preço
   válido, sem nome ou sem categoria. Alterar seleção/ajuste exige
   **Salvar regras e conferir** de novo; o download amarra o
   `previewHash` da conferência e, se catálogo/regras mudarem depois,
   recusa com 409 pedindo nova conferência — o arquivo baixado é
   exatamente o conferido. Sem nenhum produto dentro, não baixa.
5. **Descrição sem inventar.** Sai a descrição cadastrada mais fatos
   do cadastro: preço a partir de, recorte, faixa vigente como
   “preço cai a partir de N un.” (nunca quantidade mínima),
   variações, tamanhos, cores, acabamentos vinculados ativos, arte
   (valor ou grátis) e prazo de produção em dias úteis após arte
   aprovada e pagamento confirmado. Produto sem acabamento vinculado
   (ex.: tag) não anuncia cordinha/ilhós nem outro acabamento.
6. **Disponibilidade sem estoque.** O arquivo informa produto ativo
   (`sob_encomenda`) + prazo de produção. O sistema não controla
   estoque e o feed não inventa quantidade disponível.
7. **Arquivo e registro.** CSV Excel BR (BOM, ponto e vírgula,
   fórmula neutralizada) ou JSON, com data/hora de geração, preço em
   centavos e reais, preço do catálogo, ajuste, unidade do preço,
   URL absoluta da foto (sem chave interna do R2), faixas vigentes,
   variações e acabamentos. Download só logado com `dados.exportar`,
   `no-store`, sem link público, registrado no histórico da Rodada 4B
   (`data_transfer_log`, entidade produtos, filtros com feed/ajuste/
   hash) sem guardar o conteúdo.
8. **Rotas.** Três novas, totalizando **124 rotas**:
   `GET /api/data/marketplace/olx/preview`,
   `PUT /api/data/marketplace/olx/config` e
   `POST /api/data/marketplace/olx/export`, com exemplos no Postman.
9. **Testes.** Unitário `feed-olx-preco.test.ts` (unidade/m², faixa
   vigente × futura, ajuste) e integração
   `integracao/fase4-rodada4d.test.ts`: preço igual ao catálogo com
   faixa vigente, m², inativo/sem foto/sem preço fora com motivo,
   seleção e ajuste persistidos, CSV/JSON só com quem entra, hash
   desatualizado recusado, registro sem conteúdo e permissão
   401/403. Falta o teste no aparelho da Suelen: abrir a seção no
   celular, selecionar produtos, ajustar o percentual, conferir
   incluídos/excluídos e baixar CSV/JSON.

## 70. Identidade da instalação e nascimento neutro (Fase 5, Rodada 5A; 27/12/2026, branch dev)

Decisões A da Suelen: pilotos isolados só para validar, catálogo
vazio ou exemplo desativado por escolha da gráfica, token temporário
de instalação e administradora criada pela própria gráfica. Esta
rodada **não** cria piloto real nem cobra nada: só prepara o sistema
para nascer sem a identidade de outra gráfica.

1. **Identidade única.** Nome, nome curto, URL pública, WhatsApp,
   Instagram, nome/e-mail do remetente, cidade/UF, fuso horário,
   prefixo do pedido e dados para termos/recibo/orçamento (razão
   social, documento, endereço e observações) moram na tabela
   singleton `installation_identity` (migration **V28** aditiva,
   D1 + Postgres, aplicada só no D1 dev). A versão do sistema
   (`1.0.0`) acompanha a identidade. Instalação que já tinha
   usuários/produtos migra com o retrato atual da CardGraf SG
   (@cardgrafsg, Recife/PE, America/Recife, prefixo CG) e setup
   concluído — o que a cliente vê não muda. Banco novo nasce neutro
   ("Minha Gráfica", prefixo PED, America/Sao_Paulo, sem contatos).
2. **Sem fixo nos fluxos.** E-mail, WhatsApp de código, orçamento,
   recibo, rodapé padrão, login, termos/LGPD, favicon/manifest e
   mensagens de erro usam a identidade da instalação; contato vazio
   é omitido, nunca inventado. Favicon/manifest são dinâmicos
   (`GET /api/installation/icon.svg` por iniciais e
   `GET /api/installation/manifest.webmanifest`); os arquivos
   estáticos são neutros. O e-mail do remetente na identidade só
   vale com o provedor alinhado/verificado (`EMAIL_FROM` continua
   sendo o remetente técnico até esse alinhamento).
3. **Setup com token temporário.** Instalação nova pede o token
   temporário (hash + expiração no banco, ou segredo temporário do
   ambiente com expiração; nunca token em claro no banco/GitHub/
   chat). Token ausente/errado = 403 `SETUP_TOKEN_INVALIDO`,
   expirado = 403 `SETUP_TOKEN_EXPIRADO`, repetido/concluído = 409.
   A reivindicação é atômica (10 min) para dois setups simultâneos
   não criarem duas administradoras. A administradora é criada pela
   gráfica, com a identidade essencial e a escolha do catálogo.
4. **Catálogo por escolha.** `vazio`: nenhum produto, e listar/
   criar pedido não semeia nada. `exemplo`: produtos de exemplo
   **inativos**, marcados (`simulated`, selo "Exemplo — revise o
   preço" na tela interna) e com aviso na descrição; preço de
   exemplo nunca nasce ativo nem vendável. `importar`: nenhum seed;
   a administradora importa depois pela tela Dados (Rodada 4B).
5. **Configuração.** Em **Personalizar**, seção da identidade da
   instalação, só para quem tem `site.identidade` (permissão
   sensível nova, nasce só da administradora; catálogo com **44
   permissões**; servidor confere, tela só mostra/esconde). Salvar
   valida URL sem credenciais, WhatsApp brasileiro ou vazio,
   Instagram, e-mail remetente, UF, fuso IANA e prefixo de 2–6
   letras/números, nomeando o campo. Prefixo novo só vale para
   pedidos novos (códigos antigos ficam); fuso novo vale para
   prazos/janelas/documentos futuros, sem reescrever histórico.
   A leitura pública (`GET /api/installation`) não expõe token nem
   e-mail operacional do remetente.
6. **Rotas.** Cinco novas, totalizando **129 rotas**:
   `GET /api/installation`, `GET /api/installation/settings`,
   `PUT /api/installation`, `GET /api/installation/icon.svg` e
   `GET /api/installation/manifest.webmanifest`, com exemplos no
   Postman. Cabeçalhos de webhook e prefixo de chave ficaram
   neutros (`X-Grafica-*`, `gk_`; chave legada `cgk_` continua
   aceita).
7. **Testes.** Integração `integracao/fase5-rodada5a.test.ts`:
   nascimento neutro sem CardGraf, token ausente/errado/expirado/
   repetido recusado, setup válido com identidade, catálogo
   vazio/exemplo inativo/importar, permissão 401/403, validação
   nomeando campo, prefixo só em pedido novo, ícone/manifest
   dinâmicos com content-type, "Gráfica Exemplo" em orçamento/
   e-mail/recibo sem CardGraf e busca automatizada proibindo fixos
   comerciais nos fluxos fora do permitido estreito. Falta o teste
   no aparelho da Suelen: abrir Personalizar logada, conferir a
   identidade atual, salvar uma alteração e ver topo/rodapé/aba;
   setup de instalação nova só num ambiente próprio de teste.

## 71. Piloto isolado repetível (Fase 5, Rodada 5B; 27/12/2026, branch dev)

Manual primeiro, script depois (decisão A): `docs/PILOTOS.md` traz o
roteiro assistido, o checklist de nascimento/aceite e a ordem de
atualização/backup/rollback por instalação.
`scripts/provisionar-piloto.mjs` e `scripts/atualizar-instalacao.mjs`
só **simulam e fazem pré-voo**: nomes padronizados
(`grafica-<slug>-sistema/-db/-arquivos`), etapas com confirmação,
modelo de wrangler sem segredo, canais desligados, estado idempotente
(repetir não duplica) e recusa de segredo, slug de produção/dev/
CardGraf e recurso existente de outro dono. **Nenhum piloto ou recurso
real foi criado nesta rodada.** `GET /api/health` passa a expor
`systemVersion`, `schemaVersion` e `installationId` (sem dado
comercial) para registrar/conferir atualização. Atualizar é: health,
backup D1+R2, piloto primeiro, migrations aditivas, publicar,
conferir e registrar; rollback de migration aditiva volta só o
Worker. Testes em `integracao/fase5-rodada5b.test.ts`: simulação
repetida, recusas, isolamento de duas instalações locais, restauração
temporária e V27 → V28. Criar piloto real continua exigindo decisão
posterior da dona; produção só com `PUBLICAR`.

## 72. Planos e licença local (Fase 5, Rodada 5C; 27/12/2026, branch dev)

Licença é token assinado `lic1.<payload>.<assinatura>` (Ed25519),
conferido **localmente** com a chave pública configurada no ambiente
(`LICENSE_PUBLIC_KEY`, JWK ou 32 bytes base64url). Não há consulta a
servidor central no login/pedido: central fora do ar não derruba a
gráfica. A chave privada nunca entra na instalação, no repositório
nem no chat; emissão é pela ferramenta local
`scripts/emitir-licenca.mjs`, que recusa chave dentro do repo e não
sobrescreve arquivo. **Nenhuma chave real foi gerada nesta rodada** —
testes usam par descartável em memória. Sem chave pública
configurada, importar avisa honestamente e nada é trancado.

Payload assinado: instalação, plano (`teste` completo pelo período
configurado, `gratuito`, `pago`), recursos, limites configuráveis
(equipe, pedidos/mês, armazenamento, integrações), suporte, início,
vencimento e carência de **30 dias**. Padrões: gratuito 2 de equipe,
100 pedidos/mês de referência, 200 MB e sem novas integrações;
teste/pago 20 de equipe, 5.000 pedidos/mês, 10 GB, integrações e
suporte prioritário. Preço comercial não é definido no código.

Instalação que já existia migra sem licença no modo legado e **não é
trancada**. Instalação nova após setup, sem licença, vale o
gratuito. Vencida entra em carência com tudo funcionando; depois da
carência só recurso **novo** pago pausa (nova integração/chave e novo
usuário de equipe acima do gratuito). Login, leitura, pedidos
existentes/novos, cliente novo e exportação continuam; volume e
armazenamento acima da referência só avisam e nenhum dado é apagado.
Relógio voltando não estende licença (`last_seen_at` nunca anda para
trás). Tela **Plano e licença**, só com `site.licenca` (sensível,
45 permissões), mostra situação, vencimento/carência, recursos, uso
aproximado, planos, ID da instalação, importação e caminho de
renovação externa/exportação. Migration **V29** aditiva D1+Postgres
(`installation_license`, `license_history`, `usage_counters`), duas
rotas novas (**131 rotas**): `GET /api/license` e
`POST /api/license/import`. Testes em
`integracao/fase5-rodada5c.test.ts`: legado sem trava, permissão,
assinada/adulterada/outra instalação, carência, vencida com
login/pedido/exportação, gratuito sem perder dado, relógio e sem
chave pública. Produção só com `PUBLICAR`; sem piloto/cobrança.

## 73. Painel central só de metadados (Fase 5, Rodada 5D; 27/12/2026, branch dev)

App separado em `apps/central` (Worker/D1 próprios **em código e
migration**, `docs/CENTRAL.md`): cadastro de instalações com nome,
contato comercial, URL, plano, vencimento, versão/schema, saúde,
tamanhos aproximados, último backup e status; licenças
preparadas/registradas sem a chave privada entrar no central
(assinatura continua na ferramenta local da 5C); pagamento externo
manual, anotação de suporte, encerramento e auditoria. Autenticação
de uma dona só, desenhada sem credencial real: hash PBKDF2, sessão
HttpOnly/Secure/SameSite=Strict, TOTP quando configurado (obrigatório
na estreia) e atraso progressivo. O central não tem binding nem
credencial para D1/R2 de instalação e não faz login automático nela.

Heartbeat da instalação **desligado por padrão**: só com
`CENTRAL_HEARTBEAT_ENABLED=1`, URL HTTPS e chave Ed25519 própria como
segredo. Payload assinado `hb1...` com lista fechada de metadados
(versão/schema, saúde, plano, vencimento, tamanhos aproximados,
último backup informado); campo extra invalida, janela curta e nonce
único recusam replay. `GET /api/health` da instalação expõe
`centralHeartbeatEnabled` (falso no dev). Central fora não derruba a
gráfica e a licença segue local. **O central não foi publicado e
nenhum recurso/piloto real foi criado**; só o cliente heartbeat
desligado entra no dev. Rotas da instalação seguem **131**; testes em
`apps/central/src/__tests__/central-5d.test.ts` e
`integracao/fase5-rodada5d.test.ts`. Produção só com `PUBLICAR`.

## 74. Operação comercial, LGPD, suporte e saída (Fase 5, Rodada 5E; 27/12/2026, branch dev)

Minuta em `docs/COMERCIAL.md` e na tela **Plano e licença**: gráfica
controladora dos dados dos clientes dela, fornecedora operadora só
para operar/proteger/suporte autorizado/cumprir contrato/devolver na
saída; finalidades, retenção, subprocessadores Cloudflare/Brevo/WAHA
(só quando ativados), direitos, cobrança fora do sistema e saída.
É **minuta operacional, não parecer jurídico**: venda real exige
revisão profissional, preenchimento e aceite registrado.

Suporte sem conta permanente: só a administradora autoriza nome,
contato, escopo (`diagnostico`/`configuracao`/`dados`), motivo e
prazo de 1–72 h, com consentimento explícito. Código `sup_...`
aparece uma vez e o banco guarda só o hash; conferir não cria conta
nem devolve dado, registra uso e revogar/vencer fecha na hora
(`SUPORTE_NAO_AUTORIZADO`).

Saída limpa: abrir com prazo de download (padrão 30 dias) não apaga
nada; exportação completa baixa produtos JSON + pedidos/clientes CSV
com contagens, guardando na instalação só contagens/SHA-256.
Checklist de exportação, arquivos, canais, acessos e cobrança;
confirmar apagamento antes do prazo (`SAIDA_PRAZO_NAO_VENCEU`) ou
sem exportação/checklist (`SAIDA_CHECKLIST_INCOMPLETO`) é recusado.
Confirmar registra decisão/auditoria; apagar Worker/D1/R2/backups é
ação operacional separada. Central local aceita na saída só datas,
contagens, hash e checklist — conteúdo exportado é recusado e
apagamento antes do prazo também. Migration **V30** aditiva
D1+Postgres, permissão sensível `site.operacao` (46 permissões),
7 rotas novas (**138 rotas**). Sem piloto/cobrança/central real;
produção só com `PUBLICAR`.

## 75. Mapa e fluxos de estudo (Rodada 6A; 27/12/2026, branch dev)

Documentação de estudo em `docs/estudo/MAPA.md`, sem mudar
comportamento: pastas e camadas, onde nasce cada regra, tabela
“se quebrar X, olhe Y”, fluxos em Mermaid (pedido; arte/pagamento/
prazo; login/permissões; notificações/webhooks; exportação/
importação; Personalizar; provisionamento de piloto; licença/
central/suporte/saída), índice ligando manual, instalação, operação,
regras, testes, Postman e material privado, e glossário rápido.
Mapa público sem segredo, dado real, IP, token ou estratégia
comercial sensível; material privado continua fora do repositório,
em pasta privada sem compartilhamento/link, atualizado com as
Fases 1–5. Nenhum Worker publicado nesta rodada; produção só com
`PUBLICAR`.

## 76. Exercícios, comentários e branch de estudo (Rodada 6B; 27/12/2026, branch dev)

Estudo sem mudar comportamento: exercícios privados por módulo
(banco/migration, API/DTO, permissão, preço, webhook, backup,
licença/central, suporte/saída) com gabarito em arquivo separado,
fora do repositório público, em pasta privada sem
compartilhamento/link. Lote de comentários de estudo em arquivos-
chave, um por vez, explicando o porquê em português — diff só de
comentário, conferido linha a linha e com check verde. Branch
`estudo` criada a partir da `dev` só para leitura/exercício: não é
produção, não recebe merge cego de volta e se atualiza a partir da
`dev`. Nenhum Worker publicado nesta rodada; produção só com
`PUBLICAR`.
