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
5. **Trabalhar na branch `dev`** e publicar somente no ambiente **dev**.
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
    fazer backup do D1 de produção, confirmar o CI verde e listar as
    migrations que serão aplicadas; a `main` é protegida (ruleset criado
    pela dona em 14/12/2026: pull request obrigatório + status check
    `check` aprovado, sem force push e sem exclusão); depois, conferir
    o sistema no ar.
18. **Status inicial do valor manual** (decisão da Suelen em
    14/12/2026): pedido registrado pela equipe com valor manual zerado
    ou parcial abaixo de 50% do total nasce em **Pagamento pendente de
    aprovação** (`pagamento_pendente_aprovacao`). Manual de 50% ou mais
    segue em Pedido em verificação e arte contratada continua sempre em
    Pedido em verificação. O código ainda nasce em Aguardando pagamento
    nesse caso — erro conhecido nº 10 em `docs/TESTES.md` §8, correção
    em rodada própria com OK dela.

## Ambientes

| Ambiente   | Branch | Worker                 | Banco D1          | Bucket R2                | E-mail/WhatsApp |
| ---------- | ------ | ---------------------- | ----------------- | ------------------------ | --------------- |
| dev        | `dev`  | `cardgraf-sistema-dev` | `cardgraf-db-dev` | `cardgraf-arquivos-dev`  | desligados      |
| produção   | `main` | `cardgraf-sistema`     | `cardgraf-db`     | `cardgraf-arquivos`      | conforme a dona |

- O ambiente dev não tem dados de clientes, não envia e-mail e não envia
  WhatsApp. Serve para testar antes de qualquer publicação.
- Publicar em produção exige a palavra `PUBLICAR` da Suelen (regra 6).
