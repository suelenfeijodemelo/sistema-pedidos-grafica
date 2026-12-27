# Painel central — só metadados (Fase 5, Rodada 5D)

Estado desta rodada: **código local em `apps/central`, sem publicação,
sem Worker/D1/R2 real criado, sem piloto e sem cobrança**. O
`database_id` do `apps/central/wrangler.toml` é um marcador inválido
de propósito; publicar o central exige decisão posterior da dona,
com custo/limites conferidos antes.

## O que o central enxerga — e o que nunca enxerga

Cadastro por instalação: nome da gráfica, contato comercial, URL,
plano, vencimento, versão/schema, saúde, tamanho aproximado de
banco/arquivos, último backup informado, último heartbeat e status
(ativa/encerrada). Também registra licenças emitidas (metadados +
hash do token), pagamentos externos manuais, anotações de suporte e
auditoria de quem fez o quê.

Nunca: cliente, pedido, produto, valor de pedido, arquivo, endereço,
documento, senha ou segredo da gráfica. O único binding de dados é
`CENTRAL_DB`, o D1 do próprio central. Não há binding, credencial ou
código para ler D1/R2 de instalação, nem login automático nela.

## Heartbeat da instalação

Desligado por padrão. Só envia com `CENTRAL_HEARTBEAT_ENABLED=1`,
`CENTRAL_URL` HTTPS e `CENTRAL_HEARTBEAT_PRIVATE_KEY` (JWK Ed25519
própria da instalação, como segredo do ambiente dela) configurados;
a chave pública correspondente fica cadastrada no central. No Cron
de 30 min, a instalação assina `hb1.<payload>.<assinatura>` com a
lista **fechada** de campos de `packages/regras/src/heartbeat.ts`:
instalação, instante, nonce, versão/schema, saúde, plano,
vencimento, tamanhos aproximados e último backup informado
(`CENTRAL_LAST_BACKUP_AT`, quando o processo de backup registrar).
Campo extra invalida; janela de 15 min e nonce único recusam replay;
assinatura errada, instalação desconhecida/encerrada são recusadas.
Central fora do ar não derruba login, pedido nem o Cron principal, e
a licença continua conferida localmente (5C).

## Autenticação da dona

Uma única conta dona, desenhada sem credencial real nesta rodada:
`CENTRAL_OWNER_EMAIL` (var), `CENTRAL_OWNER_PASSWORD_HASH` (hash
PBKDF2-SHA256, segredo), `CENTRAL_SESSION_SECRET` (segredo, mínimo
32 caracteres) e `CENTRAL_TOTP_SECRET` (segredo Base32 do
autenticador; o código passa a ser exigido quando configurado — no
roteiro de estreia ele é obrigatório). Sessão em cookie
HttpOnly/Secure/SameSite=Strict de 8 h, tentativas com atraso
progressivo e auditoria de login recusado/aceito. Sem configuração
completa, login responde `CENTRAL_NAO_CONFIGURADO`, sem fingir acesso.

## Licenças, pagamento, suporte e encerramento

Emitir/renovar continua fora do central: a rota de preparo devolve o
comando da ferramenta local da 5C (`scripts/emitir-licenca.mjs`); a
chave privada nunca entra no central nem no repositório. Depois, o
token assinado é registrado: o central confere formato, instalação e
— com `LICENSE_PUBLIC_KEY` configurada — a assinatura, guardando só
metadados e o hash do token. Pagamento é registro manual de cobrança
externa (Pix/link/boleto fora do sistema nesta fase). Suporte é
anotação; acesso de suporte com consentimento é a Rodada 5E.
Encerrar marca a instalação como encerrada e para de aceitar
heartbeat; apagar ambiente/dados é processo da 5E, com exportação e
prazo combinados.

## Rotas do central (app separado, fora das 138 rotas da instalação)

- `GET /` tela simples; `GET /api/health`
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET/POST /api/installations`, `PATCH /api/installations/:id`,
  `POST /api/installations/:id/end`
- `POST /api/heartbeat` (assinado, lista fechada)
- `POST /api/installations/:id/licenses/prepare`,
  `POST /api/installations/:id/licenses/register`
- `POST /api/installations/:id/payments`,
  `POST /api/installations/:id/support-notes`
- `GET /api/audit`

Exemplos no Postman, grupo “Painel central (5D, local)”, usando
`{{centralUrl}}` — nenhum endereço real existe ainda.

## Estreia futura (decisão posterior, não nesta rodada)

1. Conferir custo/limites da conta (D1 gratuito é da conta toda).
2. Criar Worker/D1 próprios do central e aplicar
   `apps/central/migrations/0001_central_metadados.sql` e
   `0002_saida_metadados.sql`.
3. Gerar hash de senha, segredo de sessão e TOTP fora do repo/chat;
   cadastrar como segredos; configurar só a chave pública de licenças.
4. Cadastrar a primeira instalação com a chave pública de heartbeat
   dela; ligar o heartbeat nela e conferir um envio + replay recusado.
5. Conferir auditoria, backup do D1 central e saída/exportação.
