# Mapa do projeto — para estudar e se localizar

> Rodada 6A (27/12/2026): documentação de estudo do sistema **como ele
> está** após as Fases 1–5 (138 rotas `/api`, schema V30, 46
> permissões). Este mapa não muda comportamento. Sem segredo, dado
> real, IP, token ou estratégia comercial sensível — material privado
> de estudo fica fora do repositório público.

## 1. Visão em uma frase

Pedidos e orçamentos de uma gráfica online: catálogo, carrinho,
pedido com arte/pagamento/prazo, produção por status, permissões por
perfil, personalização visual, dados/integrações e preparação para
outras gráficas com instalações isoladas. Roda em Cloudflare gratuita
(Worker + D1/SQLite + R2); Docker/local é só desenvolvimento.

## 2. Pastas e camadas

```text
apps/web/          tela (React): pages, components, hooks, services, utils
apps/api/          servidor (Hono): routes → services → repositories
  src/routes/      controllers finos: validam DTO, chamam service
  src/services/    regras de negócio (pedido, arte, pagamento, licença…)
  src/repositories/ acesso a dados (D1/Drizzle) e arquivos (R2)
  src/domain/      regras puras do servidor (permissões, vitrine…)
  src/dto/         entrada validada (Zod) e saída sem campo interno
  src/http/        envelope, códigos de erro, paginação
  src/middleware/  autenticação e limite de tentativas
  src/local/       adaptadores locais SQLite/Postgres (não vai ao Worker)
  migrations/      D1 (V1–V30, aplicada não se edita)
  migrations-postgres/ espelho Postgres
apps/central/      painel central só de metadados (local, não publicado)
packages/regras/   regras puras compartilhadas tela × servidor
docs/              manual, instalação, operação, regras, testes, estudo
scripts/           fumaça, piloto (simulação), licença, atualização
```

Regra de direção: a tela nunca monta URL/JSON na mão (usa
`apps/web/src/services`); rota não tem regra de negócio; service não
monta SQL solto; regra pura usada nos dois lados nasce em
`packages/regras`, nunca copiada.

## 3. Onde nasce cada regra

| Assunto | Fonte da verdade | Tela que mostra |
|---|---|---|
| Preço, m², faixas, acabamentos, arte | `packages/regras/src/pricing.ts` + services de pedido | catálogo, carrinho, Produtos |
| Status, fluxo, prazo | `packages/regras/src/status.ts` | Pedidos, detalhe, orçamento |
| Pagamento 50%/100%, juros | `packages/regras/src/pagamento.ts` | carrinho, Pagamentos |
| Datas/dias úteis/feriados | `packages/regras/src/datas.ts` (America/Recife) | prazo e vencimentos |
| Permissões | `packages/regras/src/permissoes.ts` + servidor relê do banco | Perfis de acesso |
| Identidade da instalação | `packages/regras/src/identidade.ts` + `installation.service.ts` | Personalizar |
| Licença/planos | `packages/regras/src/licenca.ts` + `license.service.ts` | Plano e licença |
| Heartbeat do central | `packages/regras/src/heartbeat.ts` (desligado) | — (health) |
| Recibo de entrega | `packages/regras/src/recibo.ts` + `pedidos-recibo.service.ts` | detalhe do pedido |
| Recuperação/abandonados | `packages/regras/src/recuperacao.ts` | Pedidos, Personalizar |
| Aparência/editor | `packages/regras/src/aparencia-editor.ts` + `config.service.ts` | Personalizar |
| Exportar/importar/feed | `domain/dados.ts` + `dados.service.ts` | Dados |
| Webhooks/chaves | `domain/integracoes.ts` + `integracoes.service.ts` | Integrações |
| Suporte/saída/LGPD | `operation.service.ts` + `docs/COMERCIAL.md` | Plano e licença |

Dinheiro é sempre centavos inteiros, calculado no servidor. Pedido
guarda retrato (preço, arte, faixa, acabamento) para o painel mudar
depois sem alterar pedido antigo.

## 4. Se quebrar X, olhe Y

| Sintoma | Primeiro lugar | Depois |
|---|---|---|
| Preço errado na tela | `packages/regras/src/pricing.ts` | service do pedido, retrato no item |
| Prazo errado | `status.ts` (`estadoPrazo`) | arte aprovada + pagamento confirmado? |
| Cliente vê status interno | mapa do status do cliente em `status.ts` | DTO do pedido |
| Sem permissão indevido | catálogo em `permissoes.ts` | perfil no banco, matriz de rotas |
| Login/sessão | `auth.service.ts`, middleware | tentativas, troca obrigatória |
| E-mail/WhatsApp não saiu | fila `external_notifications` | canal ativo? destino válido? motivo gravado |
| Webhook não entregou | `integracoes.service.ts` | assinatura, tentativas, URL pública HTTPS |
| Importação recusou | `dados.service.ts` | prévia nomeia linha/campo |
| Personalizar vazou rascunho | `config.service.ts` | rascunho × publicado, versões |
| Licença recusada | `licenca.ts` | instalação certa? carência? chave pública do ambiente |
| Central sem sinal | heartbeat desligado por padrão | `docs/CENTRAL.md`, health |
| Suporte não entra | `operation.service.ts` | prazo, revogação, escopo |
| Tela branca/download | assets/`_headers` | manual §20–§21, fumaça do dev |

## 5. Fluxos

### 5.1 Pedido

```mermaid
flowchart TD
  A[Catálogo] --> B[Configurar produto]
  B --> C[Carrinho]
  C --> D{Logado?}
  D -- não --> E[Login/cadastro] --> C
  D -- sim --> F[Contato e entrega/retirada]
  F --> G[Arte: enviar ou contratar]
  G --> H[Pagamento 50% ou 100%]
  H --> I[Servidor recalcula e grava retrato]
  I --> J[Pedido criado + avisos]
```

### 5.2 Arte, pagamento e prazo

```mermaid
flowchart TD
  A[Pedido] --> B{Contratou arte?}
  B -- sim --> C[Verificação e criação]
  B -- não --> D[Layout enviado]
  C --> D
  D --> E[Aprovar só com layout anexado]
  E --> F{Pagamento confirmado?}
  F -- não --> G[Aguardando pagamento]
  F -- sim --> H[Prazo conta em dias úteis]
  G --> F
  H --> I[Produção] --> J[Pronto] --> K[Entregue com recibo assinado]
```

### 5.3 Login e permissões

```mermaid
flowchart TD
  A[Login] --> B{Senha temporária?}
  B -- sim --> C[Troca obrigatória]
  B -- não --> D[Sessão]
  C --> D
  D --> E[Servidor relê perfil e permissões do banco]
  E --> F{Rota permitida?}
  F -- não --> G[403 sem vazar dado]
  F -- sim --> H[Executa]
```

### 5.4 Notificações e webhooks

```mermaid
flowchart TD
  A[Evento do pedido] --> B[Sininho interno]
  A --> C[Fila externa com anti-duplicação]
  C --> D{Canal ativo e destino válido?}
  D -- não --> E[Registra não enviado com motivo]
  D -- sim --> F[E-mail/WhatsApp]
  A --> G[Webhook assinado, se cadastrado]
  G --> H[Tentativas com espera, sem travar o pedido]
```

### 5.5 Exportação e importação

```mermaid
flowchart TD
  A[Tela Dados] --> B{Exportar ou importar?}
  B -- exportar --> C[CSV/JSON protegido + registro sem conteúdo]
  B -- importar --> D[Prévia: entra, atualiza, recusa]
  D --> E{Confirmou o mesmo arquivo?}
  E -- não --> F[Nada grava]
  E -- sim --> G[Produto novo nasce inativo]
```

### 5.6 Personalizar

```mermaid
flowchart TD
  A[Clicar numa área da prévia] --> B[Editar no painel]
  B --> C[Salvar rascunho]
  C --> D{Publicar?}
  D -- não --> E[Visitante segue vendo o publicado]
  D -- sim --> F[Confirma áreas alteradas]
  F --> G[Publica e guarda versão]
  G --> H[Voltar versão, se precisar]
```

### 5.7 Provisionamento de piloto (simulação)

```mermaid
flowchart TD
  A[Roteiro assistido] --> B[Pré-voo: nomes e recursos]
  B --> C{Algo existe diferente?}
  C -- sim --> D[Para e explica]
  C -- não --> E[Worker, D1 e R2 isolados]
  E --> F[Migrations e segredos fora do chat]
  F --> G[Identidade, canais desligados, setup com token]
  G --> H[Checklist de aceite, backup e exportação]
```

### 5.8 Licença, central, suporte e saída

```mermaid
flowchart TD
  A[Licença assinada fora do central] --> B[Instalação confere localmente]
  B --> C{Venceu?}
  C -- carência --> D[Tudo segue, com aviso]
  C -- após carência --> E[Só recurso novo pago pausa]
  E --> F[Login, leitura, pedidos e exportação seguem]
  G[Heartbeat desligado] -. se ligar .-> H[Central só com metadados]
  I[Suporte] --> J[Consentimento temporário e revogável]
  K[Saída] --> L[Exportar, prazo para baixar, checklist]
  L --> M[Apagamento só depois do prazo]
```

## 6. Índice da documentação

- Uso e histórico: [MANUAL.md](../MANUAL.md) (§51–§74 são as Fases 1–5)
- Instalar e rodar: [INSTALACAO.md](../INSTALACAO.md)
- Operação, backup e publicação: [OPERACAO.md](../OPERACAO.md)
- Regras de trabalho: [REGRAS.md](../REGRAS.md)
- Testes e inventário de rotas: [TESTES.md](../TESTES.md)
- API para testar na mão: [postman/](../postman/)
- Pilotos: [PILOTOS.md](../PILOTOS.md) · Central: [CENTRAL.md](../CENTRAL.md)
- Comercial/LGPD: [COMERCIAL.md](../COMERCIAL.md)
- Atendente sem termos técnicos: [GUIA-ATENDENTE.md](../GUIA-ATENDENTE.md)
- Material privado de estudo: fora do repositório, em pasta privada
  sem compartilhamento/link (diário de atualizações, módulos,
  exercícios por módulo com gabarito separado — Rodada 6B).
- Branch `estudo`: cópia da `dev` só para leitura e exercício.
  Não é branch de produção, não recebe merge cego de volta e é
  atualizada a partir da `dev` quando o estudo pedir.

## 7. Glossário rápido

- **DTO**: formato combinado de entrada/saída da API; saída nunca leva
  campo interno.
- **Migration**: mudança versionada do banco; aplicada não se edita,
  cria-se a próxima (D1 e Postgres).
- **Retrato/snapshot**: cópia do valor no pedido, para o passado não
  mudar quando o painel muda.
- **Idempotência**: repetir o envio não duplica pedido, recibo ou aviso.
- **Rascunho × publicado**: edição guardada sem o visitante ver.
- **Heartbeat**: sinal mínimo de saúde da instalação para o central.
- **Carência**: período após o vencimento em que nada é trancado.
- **Controladora × operadora**: a gráfica decide sobre os dados dos
  clientes dela; a fornecedora só opera o sistema.
