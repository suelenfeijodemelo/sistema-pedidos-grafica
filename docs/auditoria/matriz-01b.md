# CardGraf SG — Matriz da Rodada 01B

148 entradas da auditoria de 6a2bf3f. A origem indica o texto em 41a07c1. L é a linha inicial. Os itens sem número usam a linha original como identificador. A preservação considera as decisões explícitas de Suelen na 01B. A matriz rastreia obrigações documentais e não atesta execução funcional.

N01 — Notificações aprovadas e parcialmente implementadas. P01 — Prazo aprovado e implementado. A01 — Aprovação interna aprovada e implementada. Evidências em docs/REGRAS.md, seção Decisões da Rodada 01B.

Os destinos e as linhas refletem o fechamento local sobre `102bf46`. As origens continuam em `41a07c1`. As ressalvas distinguem os complementos de governança das regras originais.

## Trabalho

| Identificador original | Origem em 41a07c1 | Resumo da regra | Arquivo de destino | Seção de destino na 01B | Preservação | Ressalvas |
| --- | --- | --- | --- | --- | --- | --- |
| Trabalho 1 | docs/REGRAS.md · L9 | Custo zero e autorização para dependências ou serviços pagos | docs/REGRAS.md | Regras · L9 | Sim | Sem ressalva adicional. |
| Trabalho 2 | docs/REGRAS.md · L11 | Preservar a tela Personalizar | docs/REGRAS.md | Regras · L11 | Sim | Sem ressalva adicional. |
| Trabalho 3 | docs/REGRAS.md · L13 | Até três itens, sem extras | docs/REGRAS.md | Regras · L13 | Sim | Sem ressalva adicional. |
| Trabalho 4 | docs/REGRAS.md · L15 | Explicar plano e aguardar OK para mudanças relevantes | docs/REGRAS.md | Regras · L15 | Sim | Sem ressalva adicional. |
| Trabalho 5 | docs/REGRAS.md · L17 | Dev como base, branches por frente e proteção de produção | docs/REGRAS.md | Regras · L17 | Sim, conforme decisão 01B | Uma branch por frente a partir de dev. Estudo somente para leitura e exercícios. Merge exige aprovação explícita. Ver governança e instalação §11.2. |
| Trabalho 6 | docs/REGRAS.md · L18 | Produção somente com PUBLICAR escrito por Suelen | docs/REGRAS.md | Regras · L19 | Sim | Sem ressalva adicional. |
| Trabalho 7 | docs/REGRAS.md · L20 | Exclusão de banco, bucket, dados ou segredos exige confirmação | docs/REGRAS.md | Regras · L21 | Sim | Sem ressalva adicional. |
| Trabalho 8 | docs/REGRAS.md · L22 | Manter senhas, chaves e backups fora de GitHub e chat | docs/REGRAS.md | Regras · L23 | Sim | Sem ressalva adicional. |
| Trabalho 9 | docs/REGRAS.md · L25 | Não editar migration aplicada, criar a próxima em D1 e PostgreSQL | docs/REGRAS.md | Regras · L26 | Sim | Sem ressalva adicional. |
| Trabalho 10 | docs/REGRAS.md · L29 | Calcular no servidor em centavos | docs/REGRAS.md | Regras · L30 | Sim | Sem ressalva adicional. |
| Trabalho 11 | docs/REGRAS.md · L30 | Reproduzir cada erro corrigido com teste | docs/REGRAS.md | Regras · L31 | Sim | Sem ressalva adicional. |
| Trabalho 12 | docs/REGRAS.md · L31 | Relatar resultados reais e verificações omitidas | docs/REGRAS.md | Regras · L32 | Sim | Sem ressalva adicional. |
| Trabalho 13 | docs/REGRAS.md · L33 | Comunicar contradições antes de executar | docs/REGRAS.md | Regras · L34 | Sim | Sem ressalva adicional. |
| Trabalho 14 | docs/REGRAS.md · L35 | Backup de produção semanal e antes de mudar banco, privado e sem link. Dev e local dispensados | docs/REGRAS.md | Regras · L36 | Sim | Sem ressalva adicional. |
| Trabalho 15 | docs/REGRAS.md · L42 | Relatar mudanças, testes, lacunas, link e atualizar changelog | docs/REGRAS.md | Regras · L43 | Sim | Sem ressalva adicional. |
| Trabalho 16 | docs/REGRAS.md · L46 | Excluir banco temporário de restauração apenas no próximo backup, salvo pedido anterior da dona | docs/REGRAS.md | Regras · L47 | Sim | Sem ressalva adicional. |
| Trabalho 17 | docs/REGRAS.md · L49 | PUBLICAR, plano de rollback, backup, CI verde, migrations, PR obrigatório, proteção de main e conferência posterior | docs/REGRAS.md | Regras · L50 | Sim | Fechamento 01B. Exigir plano de rollback antes da produção, com compatibilidade das migrations, critérios de retorno e verificações posteriores. |
| Trabalho 18 | docs/REGRAS.md · L55 | Manual abaixo de 50% fica pendente, 50% ou mais em verificação. Arte contratada sempre em verificação | docs/REGRAS.md | Regras · L57 | Sim | Sem ressalva adicional. |

## Regras numeradas e 18B

| Identificador original | Origem em 41a07c1 | Resumo da regra | Arquivo de destino | Seção de destino na 01B | Preservação | Ressalvas |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | AGENTS.md · L87 | Produtos e exclusão de status | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L47 | Sim | Sem ressalva adicional. |
| 2 | AGENTS.md · L88 | Exclusão de pedidos e exceção para cancelados | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L48 | Sim | Sem ressalva adicional. |
| 3 | AGENTS.md · L90 | Propriedade do pedido e identidade do cliente | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L50 | Sim | Sem ressalva adicional. |
| 4 | AGENTS.md · L92 | Precedência do status inicial, layout e aprovação | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L52 | Sim, conforme decisão 01B | A01 e P01. Mantidos layout, autoria e data. A aprovação interna registra arte_aprovada. Produção exige também pagamento confirmado. |
| 5 | AGENTS.md · L101 | Atraso efetivo sem apagar o status | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L63 | Sim | Sem ressalva adicional. |
| 6 | AGENTS.md · L103 | Status personalizados e destino na exclusão | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L65 | Sim | Sem ressalva adicional. |
| 7 | AGENTS.md · L105 | Foto, gabarito e anexos | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L67 | Sim | Sem ressalva adicional. |
| 8 | AGENTS.md · L108 | Restrições dos produtos e quantidades | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L70 | Sim | Sem ressalva adicional. |
| 9 | AGENTS.md · L111 | Contato único sem número visível | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L73 | Sim | Contatos da CardGraf lidos em conjunto com a identidade por instalação da regra 62. |
| 10 | AGENTS.md · L115 | Sinal, parcelas e juros | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L77 | Sim | Preservar modalidades. O alcance de valor manual para perfis personalizados continua em análise. |
| 11 | AGENTS.md · L121 | Finalização com sinal de 50% ou pagamento integral, arte, R2 e início do prazo | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L83 | Sim | O saldo do sinal vence na retirada ou antes da entrega. Finalizar não inicia o prazo. P01 exige arte aprovada e pagamento exigido confirmado, em qualquer ordem. |
| 12 | AGENTS.md · L126 | Variações, marca e consentimento LGPD | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L95 | Sim | Sem ressalva adicional. |
| 13 | AGENTS.md · L130 | Personalização, retirada e filtros | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L99 | Sim | Sem ressalva adicional. |
| 14 | AGENTS.md · L133 | Preço por área e recorte | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L102 | Sim | Sem ressalva adicional. |
| 15 | AGENTS.md · L143 | Notificações, destinatários e polling | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L112 | Sim, conforme decisão 01B | N01 aprovada. Cobertura parcial de acesso financeiro, pendência no Roadmap. |
| 16 | AGENTS.md · L155 | Tema e responsividade | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L125 | Sim | Sem ressalva adicional. |
| 17 | AGENTS.md · L160 | Carrinho, entradas e CEP | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L130 | Sim | O saldo devido na opção de sinal não é uma segunda entrada já paga. Ver regra 11. |
| 18 | AGENTS.md · L168 | Concorrência, limites e tentativas de login | docs/REFERENCIA.md | Regras de negócio que NÃO podem quebrar · L138 | Sim | Sem ressalva adicional. |
| 18 (segunda) | AGENTS.md · L233 | Visitante, login, carrinho, sino e modais | docs/REFERENCIA.md | 18B. Visitante só conclui logado · L153 | Sim | Identificador 18B mantido. Separado do exemplo de revisão. |
| 19 | AGENTS.md · L240 | Prévia, imagens, banner e navegação | docs/REFERENCIA.md | 19. Ver como cliente / imagem do aparelho / banner / hambúrguer · L164 | Sim | Título separado da antiga segunda regra 18. |
| 20 | AGENTS.md · L255 | Correções do uso real, CEP, dias úteis e entradas | docs/REFERENCIA.md | Interface e vitrine · L182 | Sim | Sem ressalva adicional. |
| 21 | AGENTS.md · L267 | Tipos MIME, cache e proteção da API | docs/REFERENCIA.md | Interface e vitrine · L194 | Sim | Sem ressalva adicional. |
| 22 | AGENTS.md · L281 | Vitrine, limites e acessibilidade | docs/REFERENCIA.md | Interface e vitrine · L208 | Sim | Sem ressalva adicional. |
| 23 | AGENTS.md · L333 | Rodapé, perfil e confirmação de pagamento | docs/REFERENCIA.md | Perfis, pedidos e notificações · L263 | Sim | P01 e A01. O prazo começa no segundo marco. O sinal confirmado pode bastar. Conferir o efeito de confirmar pendências com permissão. |
| 24 | AGENTS.md · L355 | Valor do carrinho no topo | docs/REFERENCIA.md | Perfis, pedidos e notificações · L285 | Sim | Sem ressalva adicional. |
| 25 | AGENTS.md · L363 | Funcionários, clientes e designer | docs/REFERENCIA.md | Perfis, pedidos e notificações · L293 | Sim | Mesmas permissões iniciais. Observar alterações por perfil da regra 55. |
| 26 | AGENTS.md · L373 | Seleção em massa e ordenação | docs/REFERENCIA.md | Perfis, pedidos e notificações · L303 | Sim | Sem ressalva adicional. |
| 27 | AGENTS.md · L384 | Limpeza do carrinho e avisos lidos | docs/REFERENCIA.md | Perfis, pedidos e notificações · L314 | Sim | Sem ressalva adicional. |
| 28 | AGENTS.md · L394 | Seleção, total, armazenamento e canais | docs/REFERENCIA.md | Perfis, pedidos e notificações · L324 | Sim | Sem ressalva adicional. |
| 29 | AGENTS.md · L411 | Pontos de retirada | docs/REFERENCIA.md | Perfis, pedidos e notificações · L341 | Sim | Sem ressalva adicional. |
| 30 | AGENTS.md · L418 | Correções de perfil | docs/REFERENCIA.md | Perfis, pedidos e notificações · L348 | Sim | Sem ressalva adicional. |
| 31 | AGENTS.md · L430 | Notificações externas | docs/REFERENCIA.md | Perfis, pedidos e notificações · L360 | Sim | Sem ressalva adicional. |
| 32 | AGENTS.md · L447 | Clientes arquivados | docs/REFERENCIA.md | Perfis, pedidos e notificações · L377 | Sim | Sem ressalva adicional. |
| 33 | AGENTS.md · L457 | Regras de trabalho e ambientes | docs/REFERENCIA.md | Operação, testes e arquitetura · L389 | Sim, conforme decisão 01B | Ver governança em REGRAS.md. Estudo restrito, Preview apenas planejado e condicionado a custo zero, aprovação e isolamento. Segredo próprio de dev mantido. |
| 34 | AGENTS.md · L471 | Integração e fumaça | docs/REFERENCIA.md | Operação, testes e arquitetura · L393 | Sim | Na base 41a07c1, 138 pares distintos de método e caminho em apps/api/src/__tests__/integracao/rotas.ts. Totais anteriores são históricos. Inventário não mede aprovação dos testes. |
| 35 | AGENTS.md · L509 | Separação de produção e pagamento | docs/REFERENCIA.md | Operação, testes e arquitetura · L431 | Sim | Sem ressalva adicional. |
| 36 | AGENTS.md · L535 | Confiabilidade e idempotência | docs/REFERENCIA.md | Operação, testes e arquitetura · L457 | Sim | Sem ressalva adicional. |
| 37 | AGENTS.md · L553 | Cotas gratuitas | docs/REFERENCIA.md | Operação, testes e arquitetura · L475 | Sim | Sem ressalva adicional. |
| 38 | AGENTS.md · L581 | Cadastro simplificado | docs/REFERENCIA.md | Operação, testes e arquitetura · L503 | Sim | Sem ressalva adicional. |
| 39 | AGENTS.md · L590 | Regras compartilhadas | docs/REFERENCIA.md | Operação, testes e arquitetura · L512 | Sim | Sem ressalva adicional. |
| 40 | AGENTS.md · L603 | Serviços de pedidos | docs/REFERENCIA.md | Operação, testes e arquitetura · L525 | Sim | Sem ressalva adicional. |
| 41 | AGENTS.md · L610 | Formulário em blocos | docs/REFERENCIA.md | Operação, testes e arquitetura · L532 | Sim | Sem ressalva adicional. |
| 42 | AGENTS.md · L619 | Componentes do App | docs/REFERENCIA.md | Operação, testes e arquitetura · L541 | Sim | Sem ressalva adicional. |
| 43 | AGENTS.md · L631 | Contato obrigatório e acesso | docs/REFERENCIA.md | Fase 1 e experiência de compra · L555 | Sim | Sem ressalva adicional. |
| 44 | AGENTS.md · L642 | Prevenção de duplicidade | docs/REFERENCIA.md | Fase 1 e experiência de compra · L566 | Sim | Sem ressalva adicional. |
| 45 | AGENTS.md · L655 | Produto indisponível | docs/REFERENCIA.md | Fase 1 e experiência de compra · L579 | Sim | Sem ressalva adicional. |
| 46 | AGENTS.md · L669 | Favicon e cadastro sem estado civil | docs/REFERENCIA.md | Fase 1 e experiência de compra · L593 | Sim | Sem ressalva adicional. |
| 47 | AGENTS.md · L680 | Arte por linha de produto | docs/REFERENCIA.md | Fase 1 e experiência de compra · L604 | Sim | Sem ressalva adicional. |
| 48 | AGENTS.md · L695 | Restauração do visual e desfazer | docs/REFERENCIA.md | Fase 1 e experiência de compra · L619 | Sim | Sem ressalva adicional. |
| 49 | AGENTS.md · L709 | Responsável por etapa | docs/REFERENCIA.md | Fase 1 e experiência de compra · L633 | Sim | Sem ressalva adicional. |
| 50 | AGENTS.md · L729 | Faixas e área mínima | docs/REFERENCIA.md | Fase 1 e experiência de compra · L653 | Sim | Sem ressalva adicional. |
| 51 | AGENTS.md · L748 | Acabamentos configuráveis | docs/REFERENCIA.md | Fase 1 e experiência de compra · L672 | Sim | Sem ressalva adicional. |
| 52 | AGENTS.md · L776 | Simplificação da compra | docs/REFERENCIA.md | Fase 1 e experiência de compra · L700 | Sim | Sem ressalva adicional. |
| 53 | AGENTS.md · L785 | Sessão expirada e saída no celular | docs/REFERENCIA.md | Fase 1 e experiência de compra · L709 | Sim | Sem ressalva adicional. |
| 54 | AGENTS.md · L797 | Status do cliente e recuperação | docs/REFERENCIA.md | Fases 2 e 3 · L723 | Sim | Sem ressalva adicional. |
| 55 | AGENTS.md · L825 | Permissões personalizadas | docs/REFERENCIA.md | Fases 2 e 3 · L751 | Sim | Preservadas permissões por ação. Aplicar também A01 e N01. |
| 56 | AGENTS.md · L847 | Senha temporária e recibo assinado | docs/REFERENCIA.md | Fases 2 e 3 · L773 | Sim | Sem ressalva adicional. |
| 57 | AGENTS.md · L873 | E-mail do pedido e recibo | docs/REFERENCIA.md | Fases 2 e 3 · L799 | Sim | Sem ressalva adicional. |
| 58 | AGENTS.md · L892 | Editor, rascunho e versões | docs/REFERENCIA.md | Fase 4 · L820 | Sim | Sem ressalva adicional. |
| 59 | AGENTS.md · L908 | Importação e exportação | docs/REGRAS.md | Regras 59 a 66 · L807 | Sim | Consolidada na seção existente, sem segunda cópia. |
| 60 | AGENTS.md · L922 | Webhooks e chaves de leitura | docs/REGRAS.md | Regras 59 a 66 · L821 | Sim | Consolidada na seção existente, sem segunda cópia. |
| 61 | AGENTS.md · L937 | Feed OLX | docs/REGRAS.md | Regras 59 a 66 · L838 | Sim | Consolidada na seção existente, sem segunda cópia. |
| 62 | AGENTS.md · L951 | Identidade e instalação neutra | docs/REGRAS.md | Regras 59 a 66 · L852 | Sim | Consolidada na seção existente, sem segunda cópia. |
| 63 | AGENTS.md · L968 | Piloto isolado | docs/REGRAS.md | Regras 59 a 66 · L869 | Sim | Consolidada na seção existente, sem segunda cópia. |
| 64 | AGENTS.md · L980 | Planos, licença local e carência | docs/REGRAS.md | Regras 59 a 66 · L882 | Sim | Consolidada a chave pública e o alcance da carência. SEC-02 permanece aberta. |
| 65 | AGENTS.md · L993 | Central de metadados | docs/REGRAS.md | Regras 59 a 66 · L898 | Sim | Consolidado CENTRAL_DB, sem credenciais de instalação. |
| 66 | AGENTS.md · L1006 | LGPD, suporte e saída | docs/REGRAS.md | Regras 59 a 66 · L914 | Sim | Consolidada na seção existente, sem segunda cópia. |

## Instruções complementares

| Identificador original | Origem em 41a07c1 | Resumo da regra | Arquivo de destino | Seção de destino na 01B | Preservação | Ressalvas |
| --- | --- | --- | --- | --- | --- | --- |
| L3 | AGENTS.md · L3 | Preservar decisões validadas | AGENTS.md | Introdução · L3 | Sim | Sem ressalva adicional. |
| L6 | AGENTS.md · L6 | Ler README, manual e instalação | AGENTS.md | Introdução · L6 | Sim | Sem ressalva adicional. |
| L8 | AGENTS.md · L8 | Consultar regras antes de começar | AGENTS.md | Introdução · L8 | Sim | Sem ressalva adicional. |
| L10 | AGENTS.md · L10 | Custo, três itens e PUBLICAR | AGENTS.md | Introdução · L10 | Sim, conforme decisão 01B | A 01B substitui o desenvolvimento direto em dev por branches autorizadas. |
| L11 | AGENTS.md · L11 | Avisar sobre conflito antes de agir | AGENTS.md | Introdução · L11 | Sim | Sem ressalva adicional. |
| L19 | AGENTS.md · L19 | Cloudflare gratuita e Docker local | AGENTS.md | O projeto em uma frase · L31 | Sim | Sem ressalva adicional. |
| L22 | AGENTS.md · L22 | Verificações antes da entrega | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L108 | Sim | Sem ressalva adicional. |
| L25 | AGENTS.md · L25 | Instalação | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L111 | Sim, conforme decisão 01B | npm ci em checkout novo com lockfile válido. INSTALACAO.md §11 separa repositório novo do fluxo existente da CardGraf. |
| L26 | AGENTS.md · L26 | Typecheck | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L112 | Sim | Sem ressalva adicional. |
| L27 | AGENTS.md · L27 | ESLint | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L113 | Sim | Sem ressalva adicional. |
| L28 | AGENTS.md · L28 | Testes Vitest | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L114 | Sim | Sem ressalva adicional. |
| L29 | AGENTS.md · L29 | Integração real | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L115 | Sim | Sem ressalva adicional. |
| L30 | AGENTS.md · L30 | Fumaça somente em dev | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L116 | Sim | Sem ressalva adicional. |
| L31 | AGENTS.md · L31 | Cobertura do domínio | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L117 | Sim | Sem ressalva adicional. |
| L32 | AGENTS.md · L32 | Build | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L118 | Sim | Sem ressalva adicional. |
| L33 | AGENTS.md · L33 | Sequência de check | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L119 | Sim | A sequência real do script é typecheck, lint, testes e build. |
| L34 | AGENTS.md · L34 | Formatação | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L120 | Sim, conforme decisão 01B | Checar antes de formatar. Reescrita só no escopo autorizado. |
| L37 | AGENTS.md · L37 | Inicialização local e Docker | AGENTS.md | Comandos (rode antes de entregar qualquer mudança) · L124 | Sim | Sem ressalva adicional. |
| L43 | AGENTS.md · L43 | Direção das dependências | docs/REFERENCIA.md | Arquitetura e onde mexer · L13 | Sim | Sem ressalva adicional. |
| L46 | AGENTS.md · L46 | Rotas finas | docs/REFERENCIA.md | Arquitetura e onde mexer · L16 | Sim | Sem ressalva adicional. |
| L47 | AGENTS.md · L47 | Serviços de negócio | docs/REFERENCIA.md | Arquitetura e onde mexer · L17 | Sim | Sem ressalva adicional. |
| L48 | AGENTS.md · L48 | Repositórios e arquivos | docs/REFERENCIA.md | Arquitetura e onde mexer · L18 | Sim | Sem ressalva adicional. |
| L49 | AGENTS.md · L49 | Domínio puro | docs/REFERENCIA.md | Arquitetura e onde mexer · L19 | Sim | Sem ressalva adicional. |
| L50 | AGENTS.md · L50 | Regras compartilhadas | docs/REFERENCIA.md | Arquitetura e onde mexer · L20 | Sim | Sem ressalva adicional. |
| L52 | AGENTS.md · L52 | DTOs entrada e saída | docs/REFERENCIA.md | Arquitetura e onde mexer · L22 | Sim | Sem ressalva adicional. |
| L53 | AGENTS.md · L53 | HTTP e erros | docs/REFERENCIA.md | Arquitetura e onde mexer · L23 | Sim | Sem ressalva adicional. |
| L54 | AGENTS.md · L54 | JWT | docs/REFERENCIA.md | Arquitetura e onde mexer · L24 | Sim | Sem ressalva adicional. |
| L55 | AGENTS.md · L55 | Schema e migrations | docs/REFERENCIA.md | Arquitetura e onde mexer · L25 | Sim | Sem ressalva adicional. |
| L56 | AGENTS.md · L56 | Injeção de dependências | docs/REFERENCIA.md | Arquitetura e onde mexer · L26 | Sim | Sem ressalva adicional. |
| L57 | AGENTS.md · L57 | Adaptadores locais fora do Worker | docs/REFERENCIA.md | Arquitetura e onde mexer · L27 | Sim | Sem ressalva adicional. |
| L63 | AGENTS.md · L63 | Estrutura de páginas e componentes | docs/REFERENCIA.md | Arquitetura e onde mexer · L33 | Sim | Sem ressalva adicional. |
| L65 | AGENTS.md · L65 | Chamadas tipadas sem montagem manual | docs/REFERENCIA.md | Arquitetura e onde mexer · L35 | Sim | Sem ressalva adicional. |
| L66 | AGENTS.md · L66 | Carregamento sob demanda | docs/REFERENCIA.md | Arquitetura e onde mexer · L36 | Sim | Sem ressalva adicional. |
| L70 | AGENTS.md · L70 | REST, envelopes, códigos e sigilo | AGENTS.md | Convenções · L193 | Sim | Sem ressalva adicional. |
| L74 | AGENTS.md · L74 | Zod e proteção de campos internos | AGENTS.md | Convenções · L197 | Sim | Sem ressalva adicional. |
| L76 | AGENTS.md · L76 | Centavos no servidor | AGENTS.md | Convenções · L199 | Sim | Sem ressalva adicional. |
| L77 | AGENTS.md · L77 | Erros visíveis com mensagem da API | AGENTS.md | Convenções · L200 | Sim | Sem ressalva adicional. |
| L79 | AGENTS.md · L79 | Paginação, lotes, índices, cache, imagens e bibliotecas | AGENTS.md | Convenções · L202 | Sim | Sem ressalva adicional. |
| L82 | AGENTS.md · L82 | Português e comentários explicativos | AGENTS.md | Convenções · L205 | Sim | Sem ressalva adicional. |
| L185 | AGENTS.md · L185 | Segredos fora do Git | AGENTS.md | Nunca faça · L141 | Sim | Sem ressalva adicional. |
| L188 | AGENTS.md · L188 | Migrations aplicadas imutáveis | AGENTS.md | Nunca faça · L144 | Sim | Sem ressalva adicional. |
| L190 | AGENTS.md · L190 | Preservar autenticação e autorização | AGENTS.md | Nunca faça · L146 | Sim | Sem ressalva adicional. |
| L191 | AGENTS.md · L191 | Não trocar hospedagem sem acordo | AGENTS.md | Nunca faça · L147 | Sim | Sem ressalva adicional. |
| L192 | AGENTS.md · L192 | Sincronizar contratos, tela, testes, Postman e manual | AGENTS.md | Nunca faça · L148 | Sim | Sem ressalva adicional. |
| L197 | AGENTS.md · L197 | Commit separado por tema em português | AGENTS.md | Convenção de commits no GitHub (pedido da Suelen) · L153 | Sim | Sem ressalva adicional. |
| L209 | AGENTS.md · L209 | Prefixos convencionais | AGENTS.md | Convenção de commits no GitHub (pedido da Suelen) · L165 | Sim | Sem ressalva adicional. |
| L211 | AGENTS.md · L211 | Descrever o que mudou e a motivação | AGENTS.md | Convenção de commits no GitHub (pedido da Suelen) · L167 | Sim | Sem ressalva adicional. |
| L213 | AGENTS.md · L213 | Separação temática e ordem de execução | AGENTS.md | Convenção de commits no GitHub (pedido da Suelen) · L169 | Sim | Sem ressalva adicional. |
| L219 | AGENTS.md · L219 | Check verde | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L175 | Sim | Sem ressalva adicional. |
| L220 | AGENTS.md · L220 | Testes de regras | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L176 | Sim | Sem ressalva adicional. |
| L221 | AGENTS.md · L221 | Inventário de rotas e tratamento de falhas | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L177 | Sim | Sem ressalva adicional. |
| L222 | AGENTS.md · L222 | DTOs sem vazamento | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L178 | Sim | Sem ressalva adicional. |
| L223 | AGENTS.md · L223 | Erro catalogado e comunicação na tela | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L179 | Sim | Sem ressalva adicional. |
| L224 | AGENTS.md · L224 | Listagens, filtros e índices | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L180 | Sim | Sem ressalva adicional. |
| L225 | AGENTS.md · L225 | Migration nova e schema | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L181 | Sim | Sem ressalva adicional. |
| L226 | AGENTS.md · L226 | Documentos e Postman sincronizados | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L182 | Sim | Sem ressalva adicional. |
| L227 | AGENTS.md · L227 | Sem segredos ou dados reais | AGENTS.md | Checklist de revisão (para o assistente e para a Suelen) · L183 | Sim | Sem ressalva adicional. |
| L231 | AGENTS.md · L231 | Exemplo de revisão, sem autorização adicional | AGENTS.md | Como pedir uma revisão ao assistente · L187 | Sim | Exemplo de prompt limitado a correções autorizadas. |
| L303 | AGENTS.md · L303 | Prazo, fluxo e pagamento manual | docs/REFERENCIA.md | Rodada fluxo/e-mail/perfil (não quebrar) · L230 | Sim, conforme decisão 01B | P01. Conta o segundo marco, independentemente da ordem. Finalizar não inicia o prazo de produção. |
| L311 | AGENTS.md · L311 | Destinatários e link do pedido | docs/REFERENCIA.md | Rodada fluxo/e-mail/perfil (não quebrar) · L238 | Sim, conforme decisão 01B | N01 aprovada. Destinatários por evento e acesso. Pendência funcional de visibilidade. |
| L314 | AGENTS.md · L314 | E-mail, exceção de legado, provedor e revogação de sessões | docs/REFERENCIA.md | Rodada fluxo/e-mail/perfil (não quebrar) · L242 | Sim | Sem ressalva adicional. |
| L323 | AGENTS.md · L323 | Perfil e consulta de pedidos por cliente | docs/REFERENCIA.md | Rodada fluxo/e-mail/perfil (não quebrar) · L251 | Sim | Sem ressalva adicional. |
| L325 | AGENTS.md · L325 | Rodapé, links, CTA e proibição de copiar dados | docs/REFERENCIA.md | Rodada fluxo/e-mail/perfil (não quebrar) · L253 | Sim | Sem ressalva adicional. |
