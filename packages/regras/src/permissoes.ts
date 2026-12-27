/**
 * Catálogo único de permissões da equipe (Fase 3, Rodada 3A).
 *
 * A tela usa este catálogo para montar os interruptores e esconder ações;
 * o servidor usa as mesmas chaves para barrar a chamada de verdade.
 * Cliente e visitante NÃO usam perfil personalizado: continuam presos às
 * regras fixas de dono do pedido/conta própria.
 */
export const PERMISSOES = [
  // Pedidos
  { chave: 'pedidos.ver_todos', area: 'Pedidos', rotulo: 'Ver todos os pedidos', descricao: 'Abre a lista completa e o detalhe de pedidos de qualquer cliente.' },
  { chave: 'pedidos.criar_equipe', area: 'Pedidos', rotulo: 'Criar pedido pela equipe', descricao: 'Lança pedido em nome de um cliente pelo balcão/atendimento.' },
  { chave: 'pedidos.editar', area: 'Pedidos', rotulo: 'Editar pedido e entrega/retirada', descricao: 'Altera dados, itens, entrega, retirada e observações do pedido.' },
  { chave: 'pedidos.alterar_status', area: 'Pedidos', rotulo: 'Alterar status de produção/pagamento', descricao: 'Move o pedido entre as etapas internas e o eixo de pagamento.' },
  { chave: 'pedidos.aprovar_arte', area: 'Pedidos', rotulo: 'Aprovar arte', descricao: 'Aprova a arte quando existe layout de aprovação anexado.' },
  { chave: 'pedidos.arquivos_enviar', area: 'Pedidos', rotulo: 'Enviar arquivos do pedido', descricao: 'Anexa layout, arquivo de produção e comprovantes ao pedido.' },
  { chave: 'pedidos.arquivos_baixar', area: 'Pedidos', rotulo: 'Baixar arquivos do pedido', descricao: 'Baixa anexos de pedidos da equipe.' },
  { chave: 'pedidos.arquivos_excluir', area: 'Pedidos', rotulo: 'Excluir arquivo do pedido', descricao: 'Remove anexo gravado no pedido.' },
  { chave: 'pedidos.pagamentos_ver', area: 'Pedidos', rotulo: 'Ver pagamentos', descricao: 'Vê o histórico e os valores de pagamento dos pedidos.' },
  { chave: 'pedidos.pagamentos_registrar', area: 'Pedidos', rotulo: 'Registrar pagamento confirmado', descricao: 'Registra pagamento já confirmado pela equipe.' },
  { chave: 'pedidos.pagamentos_confirmar', area: 'Pedidos', rotulo: 'Confirmar/recusar pagamento informado', descricao: 'Confere pagamento informado pelo cliente.' },
  { chave: 'pedidos.pagamentos_estornar', area: 'Pedidos', rotulo: 'Estornar pagamento', descricao: 'Estorna pagamento confirmado, preservando o histórico.' },
  { chave: 'pedidos.responsaveis', area: 'Pedidos', rotulo: 'Atribuir responsáveis por etapa', descricao: 'Vê, assume, troca e remove responsáveis do pedido.' },
  { chave: 'pedidos.recuperar_abandonado', area: 'Pedidos', rotulo: 'Recuperar pedido abandonado', descricao: 'Devolve pedido abandonado à lista principal e reinicia o relógio.' },
  { chave: 'pedidos.recuperacao_optout', area: 'Pedidos', rotulo: 'Ligar/desligar recuperação por pedido/cliente', descricao: 'Registra que a pessoa não quer mensagem automática de recuperação.' },
  { chave: 'pedidos.excluir_cancelado', area: 'Pedidos', rotulo: 'Excluir pedido cancelado', descricao: 'Exclui somente pedido cancelado, sem status personalizado.' },
  { chave: 'pedidos.excluir_qualquer', area: 'Pedidos', rotulo: 'Excluir pedido em qualquer status', descricao: 'Exclui pedido mesmo que não esteja cancelado.' },
  { chave: 'pedidos.recibo_gerar', area: 'Pedidos', rotulo: 'Gerar/baixar recibo de retirada', descricao: 'Baixa o recibo vigente/histórico e corrige criando nova versão.' },
  { chave: 'pedidos.recibo_enviar', area: 'Pedidos', rotulo: 'Enviar recibo por e-mail', descricao: 'Envia/reenvia o recibo vigente por e-mail, com registro da tentativa.' },

  // Clientes
  { chave: 'clientes.ver', area: 'Clientes', rotulo: 'Ver fichas de clientes', descricao: 'Abre listas e fichas de clientes da equipe.' },
  { chave: 'clientes.criar', area: 'Clientes', rotulo: 'Criar ficha de cliente', descricao: 'Cadastra nova ficha de cliente.' },
  { chave: 'clientes.editar', area: 'Clientes', rotulo: 'Editar ficha de cliente', descricao: 'Altera dados da ficha de cliente.' },
  { chave: 'clientes.reativar', area: 'Clientes', rotulo: 'Reativar cliente arquivado', descricao: 'Traz de volta ficha arquivada/excluída das listas.' },

  // Produtos e preços
  { chave: 'produtos.ver_interno', area: 'Produtos e preços', rotulo: 'Ver cadastro interno completo', descricao: 'Vê faixas e acabamentos inativos/futuros para edição.' },
  { chave: 'produtos.criar_editar', area: 'Produtos e preços', rotulo: 'Criar/editar/desativar produto', descricao: 'Cadastra, edita dados gerais, foto/gabarito e ativa/desativa produto.' },
  { chave: 'produtos.precos', area: 'Produtos e preços', rotulo: 'Editar preços, arte, faixas e área mínima', descricao: 'Altera preço, fatores, arte, faixas, m² e mínimos de cobrança.' },
  { chave: 'produtos.acabamentos', area: 'Produtos e preços', rotulo: 'Gerenciar acabamentos', descricao: 'Cadastra acabamentos e vínculos com produtos/variações.' },
  { chave: 'produtos.gabarito_baixar', area: 'Produtos e preços', rotulo: 'Baixar gabarito', descricao: 'Baixa o arquivo de gabarito cadastrado no produto.' },

  // Status personalizados
  { chave: 'status.criar_editar', area: 'Status personalizados', rotulo: 'Criar/editar status', descricao: 'Cria e altera nome/cor de status personalizados.' },
  { chave: 'status.excluir', area: 'Status personalizados', rotulo: 'Excluir status', descricao: 'Exclui status personalizado e devolve pedidos ao orçamento enviado.' },

  // Site e configurações
  { chave: 'site.personalizar', area: 'Site e configurações', rotulo: 'Personalizar aparência, vitrine e rodapé', descricao: 'Altera visual, banner, logo, vitrine e rodapé do site.' },
  { chave: 'site.restaurar_padrao', area: 'Site e configurações', rotulo: 'Restaurar padrão/desfazer restauração', descricao: 'Restaura o visual padrão da instalação ou desfaz com a cópia guardada.' },
  { chave: 'site.pontos_retirada', area: 'Site e configurações', rotulo: 'Gerenciar pontos de retirada', descricao: 'Cadastra, edita e exclui balcões/pontos de retirada.' },
  { chave: 'site.licenca', area: 'Site e configurações', rotulo: 'Gerenciar plano e licença', descricao: 'Sensível: ver plano/uso e importar licença assinada. Só administradora, sem delegar nesta rodada.' },
  { chave: 'site.operacao', area: 'Site e configurações', rotulo: 'Gerenciar suporte consentido e saída', descricao: 'Sensível: autorizar suporte temporário, exportação de saída e encerramento. Só administradora, sem delegar nesta rodada.' },
  { chave: 'site.identidade', area: 'Site e configurações', rotulo: 'Gerenciar identidade da instalação', descricao: 'Sensível: nome, contatos, cidade/fuso, prefixo do pedido e dados de termos/recibo/orçamento. Só administradora, sem delegar nesta rodada.' },
  { chave: 'site.recuperacao_automatica', area: 'Site e configurações', rotulo: 'Gerenciar recuperação automática', descricao: 'Altera interruptor, texto e horário da recuperação de pedidos.' },

  // Pessoas e segurança
  { chave: 'pessoas.ver_perfis', area: 'Pessoas e segurança', rotulo: 'Ver perfis de acesso', descricao: 'Vê usuários, perfis de acesso e histórico de permissões.' },
  { chave: 'pessoas.gerenciar_usuarios', area: 'Pessoas e segurança', rotulo: 'Criar/editar/excluir usuários', descricao: 'Gerencia contas de equipe e clientes no painel de perfis.' },
  { chave: 'pessoas.redefinir_senha', area: 'Pessoas e segurança', rotulo: 'Redefinir senha de outra pessoa', descricao: 'Sensível: só administradora, sem delegar nesta rodada.' },
  { chave: 'pessoas.alterar_email', area: 'Pessoas e segurança', rotulo: 'Alterar e-mail de outra pessoa', descricao: 'Sensível: só administradora, sem delegar nesta rodada.' },
  { chave: 'pessoas.gerenciar_permissoes', area: 'Pessoas e segurança', rotulo: 'Gerenciar permissões e perfis personalizados', descricao: 'Sensível: só administradora, sem delegar nesta rodada.' },

  // Dados (exportação/importação, Fase 4 Rodada 4B): nascem só da
  // administradora; ela pode delegar depois num perfil personalizado.
  { chave: 'dados.exportar', area: 'Dados', rotulo: 'Exportar produtos, pedidos e clientes', descricao: 'Baixa arquivos CSV/JSON; clientes e pedidos contêm dados pessoais e ficam registrados.' },
  { chave: 'dados.importar', area: 'Dados', rotulo: 'Importar produtos', descricao: 'Prévia e confirmação de importação de produtos; produto novo nasce inativo.' },

  // Integrações (webhooks/chaves de API, Fase 4 Rodada 4C): sensível,
  // só administradora, sem delegar no início.
  { chave: 'integracoes.gerenciar', area: 'Integrações', rotulo: 'Gerenciar webhooks e chaves de API', descricao: 'Sensível: só administradora, sem delegar nesta rodada.' },

  // Resumo
  { chave: 'resumo.ver', area: 'Resumo', rotulo: 'Ver resumo/relatórios agregados', descricao: 'Abre os números agregados do resumo da equipe.' },
] as const;

export type PermissaoChave = (typeof PERMISSOES)[number]['chave'];
export const CHAVES_PERMISSAO = PERMISSOES.map((p) => p.chave) as PermissaoChave[];
const CONJUNTO_CHAVES = new Set<string>(CHAVES_PERMISSAO);
export const ehChavePermissao = (valor: string): valor is PermissaoChave =>
  CONJUNTO_CHAVES.has(valor);

/** Sensíveis: mesmo gravadas num perfil, só funcionam para role=admin. */
export const PERMISSOES_SENSIVEIS: PermissaoChave[] = [
  'pessoas.redefinir_senha',
  'pessoas.alterar_email',
  'pessoas.gerenciar_permissoes',
  'integracoes.gerenciar',
  'site.identidade',
  'site.licenca',
  'site.operacao',
];
export const ehPermissaoSensivel = (chave: string) =>
  (PERMISSOES_SENSIVEIS as string[]).includes(chave);

/** Permissões que atendente/designer já tinham antes da Rodada 3A. */
export const PERMISSOES_EQUIPE_PADRAO: PermissaoChave[] = [
  'pedidos.ver_todos',
  'pedidos.criar_equipe',
  'pedidos.editar',
  'pedidos.alterar_status',
  'pedidos.aprovar_arte',
  'pedidos.arquivos_enviar',
  'pedidos.arquivos_baixar',
  'pedidos.arquivos_excluir',
  'pedidos.pagamentos_ver',
  'pedidos.pagamentos_registrar',
  'pedidos.pagamentos_confirmar',
  'pedidos.pagamentos_estornar',
  'pedidos.responsaveis',
  'pedidos.recuperacao_optout',
  'clientes.ver',
  'clientes.criar',
  'clientes.editar',
  'produtos.gabarito_baixar',
  'status.criar_editar',
  'resumo.ver',
];

export const PERMISSOES_ADMIN_PADRAO: PermissaoChave[] = [...CHAVES_PERMISSAO];

/**
 * Equivalência legada usada só quando um objeto de sessão antigo/teste
 * ainda não traz a lista efetiva. Sessão real sempre relê do banco.
 */
export function permissoesLegadas(role: string, canDelete = false): PermissaoChave[] {
  if (role === 'admin') return [...PERMISSOES_ADMIN_PADRAO];
  if (role === 'atendente' || role === 'designer') {
    return canDelete
      ? [...PERMISSOES_EQUIPE_PADRAO, 'pedidos.excluir_cancelado']
      : [...PERMISSOES_EQUIPE_PADRAO];
  }
  return [];
}
