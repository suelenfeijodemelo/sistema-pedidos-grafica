# Pilotos isolados — provisionamento, aceite e atualização (Fase 5, Rodada 5B)

> **Estado desta rodada:** roteiro + script de **simulação/pré-voo**.
> Nenhum piloto, Worker, D1 ou R2 real foi criado. Criar de verdade é
> decisão posterior da dona, manual assistido, etapa por etapa, com
> confirmação antes de cada comando que escreve na Cloudflare.
> Produção da CardGraf nunca é alvo deste roteiro.

## 1. Princípios

- **Manual primeiro, script depois:** repetir 2 vezes assistido antes
  de automatizar escrita. O script atual só planeja e confere.
- **Isolamento por gráfica:** Worker, D1, R2, segredo e canais próprios.
  Nada de banco compartilhado entre gráficas.
- **Segredo fora de arquivo/chat/Git:** `JWT_SECRET` e `SETUP_TOKEN`
  entram só por `wrangler secret put`/painel, digitados na hora.
- **Canais nascem desligados:** sem `EMAIL_PROVIDER`/`EMAIL_FROM` e sem
  `WAHA_*` até a gráfica configurar e testar o canal dela.
- **Parar se divergir:** recurso com nome esperado mas dono diferente,
  cota estourada ou health inesperado = parar e registrar, sem
  sobrescrever nem apagar.
- **Custo:** na conta gratuita, produção + dev + até 5 pilotos +
  painel central somam 8 dos 10 D1; cotas são da conta inteira e o R2
  pode exigir forma de pagamento mesmo na faixa gratuita. Piloto na
  conta da dona é para validar, não modelo ilimitado.

## 2. Simulação e pré-voo (não cria nada)

```bash
node scripts/provisionar-piloto.mjs --slug exemplo --nome "Gráfica Exemplo" \
  --cidade "São Paulo" --uf SP --fuso America/Sao_Paulo --prefixo GE --catalogo vazio
node scripts/atualizar-instalacao.mjs --slug exemplo --de 1.0.0 --para 1.0.0
```

Saída: nomes padronizados (`grafica-<slug>-sistema`,
`grafica-<slug>-db`, `grafica-<slug>-arquivos`), etapas ordenadas com
comando manual de cada uma, modelo de `wrangler` **sem segredo** e
estado de simulação. Repetir com o mesmo estado/inventário não duplica
etapa (`ja-feita`). O script recusa: segredo na entrada, slug de
produção/dev/CardGraf, recurso existente de outro dono e `--executar`.

Inventário opcional (`--inventario inventario.json`), montado à mão a
partir do painel/`wrangler ... list`, sem segredo:

```json
{ "workers": [], "d1": [], "r2": [] }
```

## 3. Roteiro manual assistido (quando a dona autorizar um piloto real)

Uma etapa por vez, conferindo a saída antes da próxima:

1. **Pré-voo:** conta certa, cotas (D1 ≤ 10 na conta), inventário,
   nome/slug livres, termo do piloto aceito (seção 4).
2. **Criar D1** `grafica-<slug>-db`; anotar o ID fora do Git.
3. **Criar R2** `grafica-<slug>-arquivos`.
4. **Migrations** V1–V29 somente nesse D1; conferir tabelas e
   contagens zeradas (sem usuário/produto de outra gráfica).
5. **Segredos** por `secret put`: `JWT_SECRET` próprio e
   `SETUP_TOKEN` temporário com expiração curta.
6. **Wrangler do piloto** a partir do modelo gerado (bindings DB/FILES/
   ASSETS, Cron `*/30 * * * *`, `run_worker_first` só `/api/*`,
   canais desligados, nenhum segredo no arquivo).
7. **Publicar** o Worker do piloto; conferir bindings/Cron/assets/
   `_headers` sem tocar produção/dev.
8. **Fumaça** somente leitura na URL do piloto:
   `FUMACA_BASE_URL=https://grafica-<slug>-sistema.workers.dev npm run test:fumaca`
   (health com `systemVersion`/`schemaVersion`, setup pendente).
9. **Setup pela gráfica:** ela cria a administradora com o token
   temporário, informa a identidade e escolhe catálogo vazio, exemplo
   inativo ou importar. Token usado/expirado não serve de novo.
10. **Aceite** (seção 4) assinado/registrado antes de uso real.

## 4. Checklist de nascimento e aceite

- [ ] Termo do piloto aceito (prazo, gratuidade/teste, suporte,
      saída/exportação, quem é dono dos dados).
- [ ] Administradora criada pela própria gráfica; senha só dela.
- [ ] Identidade conferida: nome, contatos, cidade/fuso, prefixo,
      termos/recibo/orçamento sem marca de outra gráfica.
- [ ] Produtos e **preços da gráfica** revisados (exemplo inativo
      nunca ativado sem revisar preço).
- [ ] Pontos de retirada/entrega e prazos conferidos.
- [ ] Canais: e-mail/WhatsApp desligados ou configurados e testados
      com mensagem real combinada; nada fingido.
- [ ] Pedido de teste completo: cadastro, pedido, arte, pagamento,
      produção, pronto, entrega com recibo.
- [ ] **Backup inicial** D1+R2 feito e restauração testada em banco
      temporário (contagens conferidas).
- [ ] **Exportação testada** (produtos/pedidos/clientes) e arquivo
      aberto pela gráfica — saída limpa desde o dia 1.
- [ ] Versão/schema registrados (`/api/health`) no controle
      operacional, sem dado comercial.
- [ ] Aceite registrado: quem aceitou, quando, versão e pendências.

## 5. Atualização, backup e rollback por instalação

Plano em simulação: `scripts/atualizar-instalacao.mjs` (seção 2).
Ordem obrigatória:

1. Ler `/api/health` e registrar versão/schema atuais.
2. **Backup D1** (export para pasta privada, fora do Git) e
   **inventário/cópia do R2** com contagens — antes de migration.
3. Atualizar **primeiro um piloto**, nunca todas de uma vez.
4. Aplicar só migrations novas; preferir **aditivas** (código antigo
   ignora tabela/coluna nova).
5. Publicar o Worker preservando bindings, Cron, canais e segredos
   herdados pelo nome (nunca reescrever segredo em arquivo).
6. Conferir: fumaça, health com versão nova, contagens antes/depois,
   login da administradora e um pedido de teste.
7. Registrar a atualização (de/para, quando, quem, resultado) no
   controle operacional — só metadados, sem cliente/pedido/valor.
8. **Rollback:** migration aditiva → voltar só o Worker para a versão
   anterior. Migration não aditiva → restaurar backup D1+R2 em
   ambiente temporário, conferir contagens e só então voltar; nunca
   apagar o ambiente atual antes de validar o restaurado.

Registro operacional dos pilotos fica **fora** do banco da gráfica
(controle da dona/painel central futuro, Rodada 5D: só metadados).

## 6. O que foi testado nesta rodada

Simulação repetida sem duplicar, recusa de segredo/produção/recurso
divergente, plano de atualização (backup antes, piloto primeiro,
rollback), health com versão/schema, duas instalações locais isoladas
(SQLite + R2 mock), backup/restauração em temporário e atualização
V27 → V28 preservando dados. **Não testado:** criar recurso real na
Cloudflare — de propósito, nenhum piloto foi criado.


## Licença do piloto (5C)

Instalação nova sem licença vale o gratuito após o setup. Para
teste/pago, emitir token assinado para o `installationId` dela com a
ferramenta local (`scripts/emitir-licenca.mjs`) e configurar só a
chave pública em `LICENSE_PUBLIC_KEY`; a privada fica fora da
instalação/repositório/chat. Vencimento tem 30 dias de carência e
depois só pausa recurso novo pago — login, pedidos e exportação
continuam. Nenhuma chave real foi gerada na Rodada 5C.

## Central e heartbeat do piloto (5D)

O registro operacional futuro é o painel central de `docs/CENTRAL.md`
(só metadados), ainda **não publicado** e sem recurso real. No aceite
do piloto, decidir se o heartbeat liga: gerar par Ed25519 próprio da
instalação fora do repo, cadastrar só a pública no central, guardar a
privada como segredo do ambiente dela e ligar
`CENTRAL_HEARTBEAT_ENABLED=1` + `CENTRAL_URL` HTTPS. Sem isso, nada é
enviado. Último backup só é informado quando o processo de backup
registrar `CENTRAL_LAST_BACKUP_AT`; não inventar data.

## Operação e saída do piloto (5E)

Antes do aceite, apresentar a minuta de `docs/COMERCIAL.md` e deixar
claro que venda real exige revisão profissional. Suporte só com
consentimento temporário da administradora da gráfica, sem conta
permanente. Cobrança fora do sistema, registro manual só de
metadados. Na saída, exportação completa para a gráfica baixar,
prazo combinado, checklist e confirmação; central nunca recebe o
conteúdo exportado e nada é apagado antes do prazo.
