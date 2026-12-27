# Comercialização, privacidade, suporte e saída — minuta (Fase 5, Rodada 5E)

> **Minuta operacional, não parecer jurídico.** Antes de vender de
> verdade, revisar com profissional, preencher responsáveis/canais/
> prazos/preços e registrar o aceite da gráfica. Nenhum piloto,
> cobrança ou central real foi criado nesta rodada.

## 1. Papéis e privacidade (LGPD)

- A **gráfica é controladora** dos dados dos clientes dela: decide por
  que coleta, o que pede no cadastro/pedido e como atende direitos.
- Quem fornece o sistema é **operador**: trata os dados só para operar
  a instalação, proteger, dar suporte autorizado, cumprir o contrato
  e devolver/exportar na saída. Não usa dado da gráfica para
  finalidade própria, não vende e não mistura instalações.
- **Finalidades:** pedidos, catálogo, arte, produção, entrega,
  recibos, autenticação, prevenção de abuso, avisos contratados,
  backup, segurança, exportação e encerramento.
- **Retenção:** enquanto durar a relação e pelo prazo legal/contratual
  aplicável. Na saída: exportar, aguardar o prazo de download,
  conferir checklist e só então apagar ambiente/backups combinados.
- **Subprocessadores possíveis, só quando ativados:** Cloudflare
  (Worker, D1 e R2 da instalação), Brevo (e-mail transacional) e WAHA
  (WhatsApp). A gráfica precisa saber quais estão ligados na
  instalação dela; canal desligado não recebe dado para envio.
- **Direitos:** titulares pedem acesso, correção, exportação e
  eliminação à gráfica controladora. O operador ajuda dentro do prazo
  e escopo combinados e registra o que fez, sem esconder incidente.
- **Segurança:** instalação isolada, permissões no servidor, segredos
  fora do repositório/chat, backup privado, auditoria de ações
  sensíveis e suporte sem conta permanente.

## 2. Termos do piloto/plano (preencher antes de usar)

1. Identificação da gráfica, da fornecedora, contato comercial e
   canal de privacidade/suporte.
2. Plano contratado (teste/gratuito/pago), recursos, limites, preço,
   vencimento, carência de 30 dias e o que pausa depois dela — nunca
   login, leitura, pedidos existentes ou exportação.
3. Cobrança **fora do sistema** no início (Pix/link/boleto externo);
   o central registra só metadados do pagamento manual.
4. Responsabilidades: gráfica cadastra produtos/preços e atende seus
   clientes; fornecedora mantém o sistema, backup e atualizações
   combinadas, sem prometer canal de terceiro como próprio.
5. Suporte: canais, horário, escopo por plano e regra de consentimento
   temporário abaixo.
6. Saída: prazo de download, formato da exportação, checklist,
   apagamento e confirmação, conforme a seção 4.
7. Aceite registrado (quem, quando, versão dos termos) antes do piloto
   virar uso real.

## 3. Suporte com consentimento temporário

Na instalação, em **Plano e licença → Suporte com consentimento
temporário**, só a administradora da gráfica autoriza:

- nome e contato de quem dará suporte;
- escopo: `diagnostico`, `configuracao` ou `dados`;
- motivo e prazo curto de **1 a 72 horas**;
- confirmação explícita do consentimento.

O sistema gera um código mostrado **uma vez** e guarda só o hash.
Conferir o código não cria conta, não devolve dado de cliente/pedido
e registra uso na auditoria. **Revogar vale na hora**; código vencido
ou revogado responde `SUPORTE_NAO_AUTORIZADO`. Não existe conta
administradora permanente da fornecedora dentro da gráfica.

## 4. Cobrança, exportação e saída limpa

1. Administradora abre a saída e escolhe o prazo de download
   (padrão 30 dias). Abrir **não apaga nada**.
2. Baixa a **exportação completa** (produtos em JSON; pedidos e
   clientes em CSV dentro do arquivo de saída), com contagens no
   manifesto. O arquivo contém dados pessoais: guardar fora do
   sistema, com acesso restrito.
3. Instalação e central guardam só **datas, contagens e SHA-256** —
   nunca o conteúdo exportado.
4. Checklist: exportação baixada, arquivos/contagens conferidos,
   canais desligados/transferidos, acessos/chaves/suporte revogados
   e cobrança externa encerrada/combinada.
5. Confirmar apagamento antes do prazo é recusado
   (`SAIDA_PRAZO_NAO_VENCEU`); sem exportação/checklist também
   (`SAIDA_CHECKLIST_INCOMPLETO`).
6. Confirmar registra a decisão e a auditoria. Apagar Worker/D1/R2 e
   backups continua ação operacional separada, com inventário,
   conferência e confirmação final à gráfica.

## 5. Central sem conteúdo

O painel central (`docs/CENTRAL.md`, ainda local) registra instalação,
plano, vencimento, saúde, pagamento manual e, na saída, só
`downloadUntil`, `deletionNotBefore`, contagens
produtos/pedidos/clientes, hash e checklist confirmado. Campo com
conteúdo exportado é recusado. Confirmar apagamento no central antes
do prazo também é recusado.

## 6. Rotas da instalação (5E)

- `GET /api/operation` — minuta, suportes, saída e auditoria
  (`site.operacao`, sensível, só administradora).
- `POST /api/operation/support-grants` — autorizar suporte temporário.
- `POST /api/operation/support-grants/:id/revoke` — revogar na hora.
- `POST /api/operation/support-access/check` — conferir código sem
  criar conta nem devolver dado.
- `POST /api/operation/exit/start` — abrir saída com prazo.
- `POST /api/operation/exit/export` — baixar exportação completa.
- `POST /api/operation/exit/update` — checklist e confirmação após o
  prazo.
