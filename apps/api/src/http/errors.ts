/**
 * Exceções da aplicação + catálogo de códigos de erro estáveis.
 *
 * Toda falha "esperada" (validação, permissão, não encontrado, regra de
 * negócio) é lançada como AppError com um código do catálogo abaixo.
 * A resposta HTTP sai padronizada: { codigo, mensagem, detalhes? }
 * — sem stack trace nem dados sensíveis. O log interno guarda o contexto.
 */
export const CODIGOS_ERRO = {
  VALIDACAO: { http: 400, mensagem: 'Dados inválidos. Confira os campos e tente de novo.' },
  NAO_AUTENTICADO: { http: 401, mensagem: 'Faça login para continuar.' },
  CREDENCIAIS_INVALIDAS: { http: 401, mensagem: 'Usuário ou senha incorretos.' },
  SEM_PERMISSAO: { http: 403, mensagem: 'Você não tem permissão para isso.' },
  NAO_ENCONTRADO: { http: 404, mensagem: 'Não encontrado.' },
  PEDIDO_NAO_ENCONTRADO: { http: 404, mensagem: 'Pedido não encontrado.' },
  PRODUTO_NAO_ENCONTRADO: { http: 404, mensagem: 'Produto não encontrado.' },
  PERFIL_NAO_ENCONTRADO: { http: 404, mensagem: 'Perfil não encontrado.' },
  STATUS_NAO_ENCONTRADO: { http: 404, mensagem: 'Status não encontrado.' },
  ARQUIVO_NAO_ENCONTRADO: { http: 404, mensagem: 'Arquivo não encontrado.' },
  CONFLITO: { http: 409, mensagem: 'Esse registro já existe.' },
  PERFIL_ACESSO_JA_EXISTE: { http: 409, mensagem: 'Já existe um perfil de acesso com esse nome.' },
  USUARIO_JA_EXISTE: { http: 409, mensagem: 'Esse usuário já existe. Escolha outro.' },
  ADMIN_JA_CRIADO: { http: 409, mensagem: 'O administrador já foi criado. Faça login.' },
  SETUP_TOKEN_INVALIDO: {
    http: 403,
    mensagem:
      'Token de instalação inválido ou ausente. Confira o token temporário recebido para esta instalação e tente de novo.',
  },
  SETUP_TOKEN_EXPIRADO: {
    http: 403,
    mensagem:
      'O token temporário de instalação expirou. Peça um novo token para concluir a primeira configuração.',
  },
  SETUP_JA_CONCLUIDO: {
    http: 409,
    mensagem: 'A primeira configuração desta instalação já foi concluída. Faça login.',
  },
  SETUP_EM_ANDAMENTO: {
    http: 409,
    mensagem:
      'Outra primeira configuração está em andamento nesta instalação. Aguarde alguns minutos e tente de novo.',
  },
  SUPORTE_NAO_AUTORIZADO: { http: 403, mensagem: 'Acesso de suporte não autorizado, expirado ou revogado.' },
  SAIDA_NAO_ABERTA: { http: 409, mensagem: 'Abra a saída antes de exportar ou confirmar o encerramento.' },
  SAIDA_PRAZO_NAO_VENCEU: { http: 409, mensagem: 'O prazo para baixar a exportação ainda não venceu; nada pode ser apagado antes dele.' },
  SAIDA_CHECKLIST_INCOMPLETO: { http: 409, mensagem: 'Conclua a exportação e todo o checklist de saída antes de confirmar o apagamento.' },
  LICENCA_INVALIDA: { http: 422, mensagem: 'Licença inválida: confira se colou o token completo.' },
  LICENCA_ASSINATURA_INVALIDA: { http: 422, mensagem: 'A assinatura desta licença não conferiu.' },
  LICENCA_OUTRA_INSTALACAO: { http: 422, mensagem: 'Esta licença foi emitida para outra instalação.' },
  LICENCA_CHAVE_PUBLICA_AUSENTE: { http: 503, mensagem: 'A chave pública de licenças ainda não foi configurada neste ambiente.' },
  PLANO_RECURSO_NAO_INCLUIDO: { http: 403, mensagem: 'Este recurso novo não está incluído no plano efetivo atual.' },
  PLANO_LIMITE_EQUIPE: { http: 403, mensagem: 'Limite de usuários de equipe do plano efetivo atual atingido.' },
  IDENTIDADE_INVALIDA: {
    http: 422,
    mensagem: 'Confira os dados da identidade da gráfica e tente de novo.',
  },
  EMAIL_JA_CADASTRADO: {
    http: 409,
    mensagem: 'Esse e-mail já está cadastrado. Faça login ou use outro e-mail.',
  },
  EMAIL_NAO_VERIFICADO: {
    http: 403,
    mensagem:
      'Confirme seu e-mail com o código de 6 dígitos que enviamos para concluir o cadastro e entrar.',
  },
  EMAIL_CODIGO_INVALIDO: {
    http: 400,
    mensagem: 'Código de verificação inválido. Confira o código ou peça um novo.',
  },
  EMAIL_CODIGO_EXPIRADO: {
    http: 400,
    mensagem: 'O código de verificação expirou (vale 30 minutos). Peça um novo código.',
  },
  EMAIL_SOMENTE_ADMIN: {
    http: 403,
    mensagem: 'Só a administradora pode alterar e-mail. Fale com a gráfica.',
  },
  EMAIL_TROCA_JA_USADA: {
    http: 403,
    mensagem:
      'O e-mail só pode ser adicionado uma única vez por você. Para alterar, fale com a administradora da gráfica.',
  },
  MENOR_DE_IDADE: {
    http: 422,
    mensagem: 'O cadastro é só para maiores de 18 anos. Confira a data de nascimento.',
  },
  CAMPO_TRAVADO: {
    http: 403,
    mensagem:
      'Esse dado só pode ser definido uma vez e já foi definido. Para corrigir, fale com a administradora da gráfica.',
  },
  ENDERECOS_LIMITE: {
    http: 422,
    mensagem: 'Você pode ter no máximo 2 endereços cadastrados.',
  },
  PAGAMENTO_NAO_ENCONTRADO: { http: 404, mensagem: 'Pagamento não encontrado.' },
  PAGAMENTO_VALOR_INVALIDO: {
    http: 422,
    mensagem:
      'Informe um valor de pagamento maior que R$ 0,00 e que não passe do que falta pagar neste pedido.',
  },
  PAGAMENTO_JA_CONFIRMADO: {
    http: 422,
    mensagem: 'Este pagamento já está confirmado. Para corrigir, estorne e registre de novo.',
  },
  PAGAMENTO_JA_ESTORNADO: {
    http: 422,
    mensagem: 'Este pagamento já foi estornado e não volta para a conta.',
  },
  PAGAMENTO_NAO_CONFIRMADO: {
    http: 422,
    mensagem:
      'Confirme o pagamento (mínimo de 50%) antes: o prazo de produção só conta após a aprovação da arte e a confirmação de pagamento.',
  },
  EMAIL_NAO_CONFIGURADO: {
    http: 503,
    mensagem:
      'O envio de e-mail ainda não foi ativado, então o código não vai chegar agora. Peça para a administradora confirmar seu e-mail manualmente em Perfis ou fale com a gráfica.',
  },
  EMAIL_ENVIO_FALHOU: {
    http: 502,
    mensagem: 'Não foi possível enviar o e-mail agora. Tente de novo em instantes.',
  },
  SENHA_ATUAL_INVALIDA: { http: 400, mensagem: 'A senha atual está incorreta.' },
  SENHA_NOVA_IGUAL_ATUAL: {
    http: 400,
    mensagem: 'A nova senha precisa ser diferente da senha atual.',
  },
  SENHA_TEMPORARIA_TROCA_OBRIGATORIA: {
    http: 403,
    mensagem: 'Sua senha é temporária: troque por uma senha definitiva para usar o sistema.',
  },
  SENHA_SOMENTE_ACAO_REDEFINIR: {
    http: 400,
    mensagem:
      'Senha não se altera na edição geral do perfil. Use a ação específica "Redefinir senha" em Perfis, com confirmação de identidade e motivo.',
  },
  RESET_CODIGO_INVALIDO: {
    http: 400,
    mensagem: 'Código de recuperação inválido. Confira o código ou peça um novo.',
  },
  RESET_CODIGO_EXPIRADO: {
    http: 400,
    mensagem: 'O código de recuperação expirou (vale 30 minutos). Peça um novo código.',
  },
  PRAZO_ANTES_ARTE_APROVADA: {
    http: 422,
    mensagem:
      'O prazo de produção só conta após a aprovação da arte e a confirmação de pagamento; por isso ele ainda não pode ser definido.',
  },
  ARTE_SEM_LAYOUT: {
    http: 422,
    mensagem: 'Anexe o layout da arte para aprovação antes de aprovar.',
  },
  ARTE_NAO_APROVADA: {
    http: 422,
    mensagem: 'A arte precisa ser aprovada (com layout anexado) antes de ir para produção.',
  },
  PEDIDO_ENCERRADO: {
    http: 422,
    mensagem:
      'Este pedido já foi encerrado (entregue ou cancelado) e não pode voltar de etapa. Fale com a gráfica se precisar de um novo pedido.',
  },
  RESPONSAVEL_INVALIDO: {
    http: 422,
    mensagem:
      'Escolha um funcionário ativo da equipe (administradora, atendente ou designer) como responsável.',
  },
  RESPONSAVEL_ETAPA_INVALIDA: {
    http: 400,
    mensagem: 'Etapa de responsável inválida. Escolha uma das etapas do pedido.',
  },
  PEDIDO_NAO_ABANDONADO: {
    http: 422,
    mensagem:
      'Este pedido não está abandonado agora (sinal confirmado, pagamento em conferência ou etapa já avançou), então não há o que recuperar.',
  },
  RECUPERACAO_CLIENTE_SEM_CADASTRO: {
    http: 422,
    mensagem:
      'Este pedido não tem ficha nem conta de cliente para guardar o opt-out do cliente. Use o opt-out só deste pedido.',
  },
  PEDIDO_NAO_PODE_EXCLUIR: {
    http: 403,
    mensagem:
      'Sem permissão para excluir este pedido. Atendente com permissão só exclui pedido cancelado.',
  },
  GABARITO_FORMATO_INVALIDO: { http: 400, mensagem: 'O gabarito precisa ser CDR ou PDF.' },
  ARQUIVO_AUSENTE: { http: 400, mensagem: 'Nenhum arquivo enviado.' },
  TIPO_ARQUIVO_INVALIDO: { http: 400, mensagem: 'Tipo de arquivo inválido.' },
  STATUS_INVALIDO: { http: 400, mensagem: 'Status inválido.' },
  ARMAZENAMENTO_INDISPONIVEL: {
    http: 503,
    mensagem:
      'O armazenamento de arquivos ainda não foi ativado. Ative o R2 no painel da Cloudflare para anexar fotos e arquivos.',
  },
  VALOR_MANUAL_SOMENTE_EQUIPE: {
    http: 403,
    mensagem:
      'Valor manual é só para a equipe da gráfica. Escolha "Pago 50%" ou "Pago" para finalizar.',
  },
  PEDIDO_VALOR_INVALIDO: {
    http: 422,
    mensagem:
      'O valor total do pedido precisa ser maior que R$ 0,00 para registrar. Confira os itens, quantidades e preços.',
  },
  CONTATO_PEDIDO_OBRIGATORIO: {
    http: 422,
    mensagem:
      'Informe o WhatsApp/telefone do cliente (campo WhatsApp) com DDD para registrar o pedido, ex.: (81) 99999-9999.',
  },
  WHATSAPP_CODIGO_NAO_CONFIGURADO: {
    http: 503,
    mensagem:
      'O envio de código por WhatsApp ainda não foi ativado. Use o e-mail ou peça a confirmação manual para a equipe da gráfica.',
  },
  WHATSAPP_ENVIO_FALHOU: {
    http: 502,
    mensagem: 'Não foi possível enviar o código por WhatsApp agora. Tente de novo em instantes.',
  },
  CLIENTE_SINAL_50: {
    http: 422,
    mensagem: 'Para finalizar, pague 50% do total na primeira entrada (sinal).',
  },
  ARTE_OPCAO_OBRIGATORIA: {
    http: 422,
    mensagem: 'Envie o arquivo da arte ou contrate a criação de arte.',
  },
  LGPD_NAO_ACEITA: {
    http: 422,
    mensagem: 'Aceite os Termos de Uso e a Política de Privacidade (LGPD) para continuar.',
  },
  CLIENTE_NAO_ENCONTRADO: { http: 404, mensagem: 'Cliente não encontrado.' },
  CLIENTE_DUPLICADO: {
    http: 409,
    mensagem:
      'Já existe cliente cadastrado com este WhatsApp ou e-mail. Use o cadastro existente em vez de criar outro.',
  },
  CLIENTE_ARQUIVADO: {
    http: 422,
    mensagem:
      'Este cliente foi excluído do sistema e a ficha dele é só histórico. Cadastre o cliente de novo para registrar um pedido.',
  },
  PRODUTO_INATIVO: {
    http: 422,
    mensagem:
      'Este produto está inativo e não está à venda. Escolha outro produto ou fale com a gráfica.',
  },
  OPCAO_PRODUTO_INVALIDA: {
    http: 422,
    mensagem:
      'Uma das opções escolhidas não existe para este produto. Escolha tamanho, cores e variação entre as opções cadastradas.',
  },
  PONTO_RETIRADA_INVALIDO: {
    http: 422,
    mensagem: 'Escolha um ponto de retirada válido ou selecione entrega.',
  },
  MEDIDAS_OBRIGATORIAS: {
    http: 422,
    mensagem:
      'Informe a largura e a altura (em metros) do banner/adesivo para calcular a área em m².',
  },
  PRECO_M2_NAO_CONFIGURADO: {
    http: 422,
    mensagem:
      'Este produto é vendido por m², mas o preço do m² ainda não foi configurado na tabela de produtos.',
  },
  RECORTE_NAO_DISPONIVEL: {
    http: 422,
    mensagem: 'Este produto não tem a opção com recorte.',
  },
  FAIXA_PRECO_INVALIDA: {
    http: 422,
    mensagem: 'Confira as faixas de preço por quantidade e tente de novo.',
  },
  FAIXA_PRECO_CONFIRMAR_AVISO: {
    http: 422,
    mensagem:
      'Uma faixa maior está com desconto menor que a anterior. Confira e confirme se é intencional.',
  },
  ACABAMENTO_NAO_ENCONTRADO: { http: 404, mensagem: 'Acabamento não encontrado.' },
  ACABAMENTO_INVALIDO: {
    http: 422,
    mensagem: 'Confira os dados do acabamento e tente de novo.',
  },
  ACABAMENTO_INDISPONIVEL: {
    http: 422,
    mensagem:
      'Um dos acabamentos escolhidos não está disponível para este produto/variação. Escolha entre os acabamentos oferecidos.',
  },
  ACABAMENTO_OBRIGATORIO: {
    http: 422,
    mensagem: 'Escolha o acabamento obrigatório deste produto para continuar.',
  },
  ACABAMENTO_DUPLICADO: {
    http: 422,
    mensagem: 'O mesmo acabamento foi escolhido mais de uma vez no mesmo item.',
  },
  ACABAMENTO_SELECAO_INVALIDA: {
    http: 422,
    mensagem: 'Escolha só um acabamento de cada grupo de seleção única.',
  },
  ACABAMENTO_QUANTIDADE_INVALIDA: {
    http: 422,
    mensagem: 'Confira a quantidade do acabamento por peça e tente de novo.',
  },
  NOTIFICACAO_NAO_ENCONTRADA: { http: 404, mensagem: 'Notificação não encontrada.' },
  NOTIFICACAO_NAO_LIDA: {
    http: 422,
    mensagem: 'Leia a notificação antes de removê-la: só notificações lidas podem ser limpas.',
  },
  CEP_INVALIDO: {
    http: 400,
    mensagem: 'CEP inválido. Informe os 8 dígitos do CEP (com ou sem hífen).',
  },
  CEP_NAO_ENCONTRADO: {
    http: 404,
    mensagem: 'CEP não encontrado. Confira os dígitos ou preencha o endereço manualmente.',
  },
  CEP_INDISPONIVEL: {
    http: 502,
    mensagem:
      'A consulta de CEP está indisponível no momento. Preencha o endereço manualmente ou tente de novo em instantes.',
  },
  MUITAS_REQUISICOES: {
    http: 429,
    mensagem: 'Muitas requisições em pouco tempo. Aguarde alguns segundos e tente de novo.',
  },
  LOGIN_AGUARDE: {
    http: 429,
    mensagem:
      'Muitas tentativas de login sem sucesso. Aguarde um pouco e tente de novo com a sua senha.',
  },
  CORPO_MUITO_GRANDE: {
    http: 413,
    mensagem: 'O arquivo ou os dados enviados são grandes demais.',
  },
  IMAGEM_TIPO_INVALIDO: {
    http: 400,
    mensagem: 'Escolha uma imagem JPG, PNG ou WebP.',
  },
  IMAGEM_INVALIDA: {
    http: 400,
    mensagem: 'Não foi possível ler essa imagem. Escolha outra foto ou use uma URL pública.',
  },
  IMAGEM_MUITO_GRANDE: {
    http: 413,
    mensagem:
      'A imagem ficou grande demais mesmo otimizada. Escolha uma imagem menor ou use uma URL pública.',
  },
  IMAGEM_NAO_ENCONTRADA: { http: 404, mensagem: 'Imagem não encontrada.' },
  APARENCIA_SEM_COPIA_RESTAURACAO: {
    http: 409,
    mensagem:
      'Não há cópia de segurança da personalização para desfazer. Restaure o padrão primeiro ou salve a personalização atual.',
  },
  APARENCIA_SEM_RASCUNHO: {
    http: 409,
    mensagem:
      'Não há rascunho da personalização para publicar. Salve o rascunho primeiro e confira as alterações.',
  },
  APARENCIA_VERSAO_NAO_ENCONTRADA: {
    http: 404,
    mensagem: 'Essa versão da personalização não está mais no histórico.',
  },
  IMPORTACAO_INVALIDA: {
    http: 422,
    mensagem: 'O arquivo de importação está inválido. Confira o conteúdo e tente de novo.',
  },
  IMPORTACAO_PREVIA_DIFERENTE: {
    http: 409,
    mensagem: 'O arquivo mudou depois da prévia. Faça a prévia de novo antes de confirmar.',
  },
  IMPORTACAO_COM_RECUSAS: {
    http: 422,
    mensagem: 'Nada foi importado: há linhas recusadas na prévia. Corrija o arquivo e tente de novo.',
  },
  IMPORTACAO_CONFIRMAR_PRECO: {
    http: 409,
    mensagem:
      'Nada foi importado: produtos existentes teriam o preço sobrescrito. Confirme explicitamente a troca de preços.',
  },
  // Integrações: webhooks e chaves de API (Fase 4, Rodada 4C).
  WEBHOOK_NAO_ENCONTRADO: { http: 404, mensagem: 'Webhook não encontrado.' },
  WEBHOOK_URL_INVALIDA: {
    http: 422,
    mensagem: 'Confira o endereço do webhook: precisa ser HTTPS público, sem endereço interno.',
  },
  WEBHOOK_ENTREGA_NAO_ENCONTRADA: { http: 404, mensagem: 'Entrega de webhook não encontrada.' },
  CHAVE_API_NAO_ENCONTRADA: { http: 404, mensagem: 'Chave de API não encontrada.' },
  CHAVE_API_INVALIDA: {
    http: 401,
    mensagem: 'Chave de API inválida, revogada ou ausente. Envie no cabeçalho X-Api-Key.',
  },
  CHAVE_API_SEM_ESCOPO: {
    http: 403,
    mensagem: 'Esta chave de API não tem o escopo de leitura necessário.',
  },
  // Recibo de entrega/retirada (Rodada 3B).
  RECIBO_NAO_ENCONTRADO: { http: 404, mensagem: 'Recibo não encontrado para este pedido.' },
  RECIBO_VERSAO_NAO_ENCONTRADA: {
    http: 404,
    mensagem: 'Essa versão do recibo não existe para este pedido.',
  },
  RECIBO_JA_EMITIDO: {
    http: 409,
    mensagem:
      'Este pedido já foi entregue com recibo assinado. Para corrigir recebedor ou assinatura, gere uma nova versão do recibo com o motivo da correção.',
  },
  RECIBO_IDEMPOTENCIA_CONFLITO: {
    http: 409,
    mensagem:
      'Essa tentativa de entrega já foi registrada com dados diferentes. Confira o recibo atual antes de tentar de novo.',
  },
  RECIBO_ASSINATURA_INVALIDA: {
    http: 422,
    mensagem: 'A assinatura está vazia ou curta demais. Peça para o recebedor assinar de novo.',
  },
  RECIBO_RECEBEDOR_OBRIGATORIO: {
    http: 422,
    mensagem: 'Informe o nome de quem recebeu o pedido para gerar o recibo.',
  },
  RECIBO_CORRECAO_MOTIVO_OBRIGATORIO: {
    http: 422,
    mensagem: 'Informe o motivo da correção para gerar uma nova versão do recibo.',
  },
  RECIBO_PEDIDO_CANCELADO: {
    http: 422,
    mensagem: 'Pedido cancelado não pode ser entregue nem gerar recibo de entrega.',
  },
  PEDIDO_ENTREGA_REQUER_RECIBO: {
    http: 422,
    mensagem:
      'Para marcar como entregue, use a entrega com recibo assinado (nome de quem recebeu + assinatura). O status não muda sem o recibo.',
  },
  PEDIDO_COM_RECIBO_NAO_EXCLUI: {
    http: 422,
    mensagem:
      'Este pedido tem recibo de entrega assinado e não pode ser excluído, para preservar o histórico da entrega.',
  },
  RECIBO_ARQUIVO_DIVERGENTE: {
    http: 502,
    mensagem:
      'O arquivo do recibo guardado não confere com o registro (hash/tamanho). Ele não foi baixado nem enviado; fale com a gráfica.',
  },
  RECIBO_ARQUIVO_AUSENTE: {
    http: 502,
    mensagem:
      'O arquivo do recibo não foi encontrado no armazenamento. Ele não foi baixado nem enviado; fale com a gráfica.',
  },
  ERRO_INTERNO: { http: 500, mensagem: 'Algo deu errado. Tente novamente.' },
} as const;

export type CodigoErro = keyof typeof CODIGOS_ERRO;

/** Exceção base da aplicação. Services lançam; o handler HTTP traduz. */
export class AppError extends Error {
  readonly httpStatus: number;
  constructor(
    readonly codigo: CodigoErro,
    mensagem?: string,
    readonly detalhes?: unknown,
    /** Espera pedida ao cliente (429): vira o cabeçalho Retry-After. */
    readonly retryAfterSeconds?: number,
  ) {
    super(mensagem ?? CODIGOS_ERRO[codigo].mensagem);
    this.name = new.target.name;
    this.httpStatus = CODIGOS_ERRO[codigo].http;
  }
}

/** Erro de validação de entrada (DTO/Zod, parâmetros, arquivo ausente...). */
export class ValidationError extends AppError {
  constructor(mensagem?: string, detalhes?: unknown, codigo: CodigoErro = 'VALIDACAO') {
    super(codigo, mensagem, detalhes);
  }
}

/** Usuário não autenticado ou credenciais inválidas. */
export class UnauthorizedError extends AppError {
  constructor(
    codigo: 'NAO_AUTENTICADO' | 'CREDENCIAIS_INVALIDAS' = 'NAO_AUTENTICADO',
    mensagem?: string,
  ) {
    super(codigo, mensagem);
  }
}

/** Usuário autenticado, mas sem permissão para a ação. */
export class ForbiddenError extends AppError {
  constructor(mensagem?: string, codigo: CodigoErro = 'SEM_PERMISSAO') {
    super(codigo, mensagem);
  }
}

/** Recurso não encontrado (pedido, produto, perfil, status, arquivo). */
export class NotFoundError extends AppError {
  constructor(codigo: CodigoErro = 'NAO_ENCONTRADO', mensagem?: string) {
    super(codigo, mensagem);
  }
}

/** Conflito de estado (ex.: usuário já existe, admin já criado). */
export class ConflictError extends AppError {
  constructor(codigo: CodigoErro = 'CONFLITO', mensagem?: string) {
    super(codigo, mensagem);
  }
}

/** Regra de negócio violada (ex.: aprovar arte sem layout anexado). */
export class BusinessRuleError extends AppError {}

// Atalhos usados pelos services (mantêm a leitura curta e o código estável).
export const badRequest = (msg: string, detalhes?: unknown) => new ValidationError(msg, detalhes);
export const unauthorized = (msg?: string) => new UnauthorizedError('NAO_AUTENTICADO', msg);
export const forbidden = (msg?: string) => new ForbiddenError(msg);
export const conflict = (msg: string) => new ConflictError('CONFLITO', msg);
export function notFound(recurso = 'Recurso'): NotFoundError {
  const mapa: Record<string, CodigoErro> = {
    Pedido: 'PEDIDO_NAO_ENCONTRADO',
    Produto: 'PRODUTO_NAO_ENCONTRADO',
    Perfil: 'PERFIL_NAO_ENCONTRADO',
    Status: 'STATUS_NAO_ENCONTRADO',
    Arquivo: 'ARQUIVO_NAO_ENCONTRADO',
    Foto: 'ARQUIVO_NAO_ENCONTRADO',
    Gabarito: 'ARQUIVO_NAO_ENCONTRADO',
    Cliente: 'CLIENTE_NAO_ENCONTRADO',
    Notificação: 'NOTIFICACAO_NAO_ENCONTRADA',
    Acabamento: 'ACABAMENTO_NAO_ENCONTRADO',
    Webhook: 'WEBHOOK_NAO_ENCONTRADO',
    'Entrega de webhook': 'WEBHOOK_ENTREGA_NAO_ENCONTRADA',
    'Chave de API': 'CHAVE_API_NAO_ENCONTRADA',
  };
  return new NotFoundError(mapa[recurso] ?? 'NAO_ENCONTRADO', `${recurso} não encontrado.`);
}
