# Cadastro menor — proposta aprovada e implementada no dev

Proposta escrita no Passo 11 (20/12/2026). Suelen viu as 3
recomendações, confirmou as três e mandou implementar em 20/12/2026.
Implementado só no dev (manual §46); produção só muda com `PUBLICAR`.
Abaixo fica o registro da proposta como foi apresentada.

## Como o cadastro de cliente é hoje

Na tela de cadastro (`apps/web/src/pages/TelaLogin.tsx`) e na validação
do servidor (`registrarClienteSchema` em `apps/api/src/dto/auth.dto.ts`):

| Campo | Obrigatório hoje? | Para que serve |
| --- | --- | --- |
| Nome | Sim | Identificar o cliente no pedido e no orçamento |
| Usuário (sem espaços) | Sim | Entrar no sistema (login também aceita o e-mail) |
| E-mail | Sim, único e confirmado por código de 6 dígitos | Confirmar a conta, recuperar senha e receber avisos do pedido |
| Senha | Sim | Entrar no sistema |
| WhatsApp com DDD | Não na validação, mas aparece no formulário | Contato da equipe, avisos e futura automação |
| Endereço | Não | Entrega |
| CPF/CNPJ | Não | Orçamento/nota quando o cliente pede |
| Data de nascimento | Sim, só maiores de 18 anos | Regra da dona: conta só para maiores de idade; trava após o cadastro |
| Aceite dos termos (LGPD) | Sim | Registrar o consentimento |

Estado civil e tipo de pessoa **não** estão no cadastro: só aparecem
depois, em Meu perfil, e travam na primeira definição.

O problema: são 8 campos visíveis antes de a pessoa ver preço ou fazer
o primeiro pedido. Campo opcional no meio do formulário ainda custa
tempo e gera dúvida ("preciso preencher isso?"), principalmente no
celular.

## O que pode sair do primeiro cadastro

### 1. Endereço e CPF/CNPJ — sair do cadastro, pedir no pedido
Hoje já são opcionais. A proposta é tirar os dois da tela de cadastro e
pedir só quando fizerem falta: endereço na hora da entrega, CPF/CNPJ no
pedido quando o cliente quiser no orçamento. Os dois já existem no
formulário de pedido e em Meu perfil.
**Risco:** baixo. Quem compra para retirar nunca precisa informar.
**Ganho:** dois campos a menos e menos dado pessoal guardado sem uso.

### 2. Usuário — gerar sozinho a partir do e-mail
O login já aceita e-mail, então o campo "usuário" é uma segunda
identidade para a pessoa inventar e lembrar. A proposta é gerar o
usuário automaticamente (parte do e-mail antes do @, com número se já
existir) e deixar a pessoa trocar depois em Meu perfil, se quiser.
**Risco:** baixo a médio. Contas antigas continuam entrando como hoje;
é preciso garantir que o usuário gerado nunca colida e que a pessoa
saiba que entra com o e-mail. Equipe e administradora continuam com
usuário escolhido pela dona, sem mudança.
**Ganho:** um campo a menos e uma senha a menos para lembrar — entra
com e-mail e senha, igual a quase todo site.

### 3. WhatsApp — manter, mas deixar claro que é o canal de contato
É o campo que a equipe mais usa: chamar sobre a arte, avisar que ficou
pronto e cobrar a segunda metade. Tirar do cadastro empurra a pergunta
para o primeiro pedido, quando a pressa é maior.
**Recomendação:** manter no cadastro, obrigatório, com o texto "é por
ele que avisamos sobre seu pedido". Se a dona preferir cadastro ainda
menor, a alternativa é pedir no primeiro pedido e bloquear finalizar
sem WhatsApp — funciona, mas atrasa justamente quem já decidiu comprar.

### 4. Data de nascimento — manter (regra da dona)
É a trava de maioridade decidida pela Suelen e já nasce travada. Tirar
mudaria a regra do negócio, não só a tela.
**Recomendação:** manter obrigatória. Se um dia a regra mudar, vira
campo de Meu perfil como os outros.

### 5. Nome, e-mail, senha e aceite — manter
São o mínimo para conta de verdade: identificar, confirmar por código,
recuperar senha, receber aviso do pedido e registrar consentimento.
Sem e-mail confirmado, volta o problema de conta falsa e cliente que
não recebe o orçamento.

## Como ficaria o cadastro proposto

**5 campos:** nome, e-mail, senha, WhatsApp e data de nascimento, mais
o aceite dos termos. Endereço e CPF/CNPJ só no pedido/perfil, usuário
gerado sozinho e editável depois.

## Decisão da Suelen (20/12/2026: confirmadas as 3)

1. Aprova tirar endereço e CPF/CNPJ da tela de cadastro? (recomendado)
2. Aprova gerar o usuário sozinho a partir do e-mail? (recomendado)
3. WhatsApp continua no cadastro ou vai para o primeiro pedido?
   (recomendado: continua no cadastro)

Implementação (20/12/2026, dev): cadastro novo entra com e-mail e
senha, usuário gerado sem colidir e editável em Meu perfil, conta
antiga continua entrando, WhatsApp obrigatório nomeando o campo,
endereço/CPF só no pedido/perfil e nenhum dado já cadastrado se
perde. Testes em `cadastro-menor.test.ts` e integração
`conta-acesso.test.ts`.
