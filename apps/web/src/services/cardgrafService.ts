import type {
  Acabamento,
  Aparencia,
  AvisosRedefinicaoSenha,
  ClienteCadastrado,
  ClienteResumo,
  ConfiguracaoRecuperacao,
  DadosEntregaPedido,
  EmailReciboPedido,
  DadosRedefinirSenha,
  ModoCobrancaAcabamento,
  ModoSelecaoAcabamento,
  EnderecoCep,
  EnderecoUsuario,
  PagamentoPedido,
  Pedido,
  Perfil,
  PerfilAcesso,
  AuditoriaPermissao,
  PontoRetirada,
  Produto,
  ReciboPedido,
  ResponsaveisPedido,
  EditorAparencia,
  ResultadoEditorAparencia,
  ResultadoRestauracaoPersonalizar,
  VersaoAparencia,
  PreviaFeedOlx,
  PreviaImportacaoProdutos,
  ResultadoImportacaoProdutos,
  RegistroTransferenciaDados,
  ChaveApiIntegracao,
  EntregaWebhook,
  EscopoApi,
  EventoWebhook,
  WebhookIntegracao,
  Resumo,
  Notificacao,
  StatusCopiaRestauracao,
  StatusPersonalizado,
  Usuario,
  IdentidadeInstalacao,
  IdentidadePublica,
  ModoCatalogoInstalacao,
  StatusLicenca,
  StatusOperacao,
} from '../types';
import { api, apiUpload, baixarArquivo } from './apiClient';
import { slugIdentidade } from '@cardgraf/regras/identidade';
import { identidadeAtual } from '../utils/identidade-atual';

/**
 * Services tipados: cada função é uma chamada da API REST.
 * As telas chamam daqui — nunca montam URL/JSON na mão.
 */
const json = (dados: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(dados) });
const jsonPatch = (dados: unknown): RequestInit => ({
  method: 'PATCH',
  body: JSON.stringify(dados),
});

/** Sessão devolvida quando o login/cadastro já pode entrar. */
export interface RespostaSessao {
  token: string;
  user: Usuario;
  needsEmailVerification?: false;
}
/** Cadastro criado aguardando o código de verificação do e-mail. */
export type CanalCodigo = 'email' | 'whatsapp';
export interface RespostaVerificacaoEmail {
  needsEmailVerification: true;
  email: string;
  /** false = envio de e-mail ainda não configurado (não prometer código). */
  emailDeliveryConfigured: boolean;
  emailSent: boolean;
  canaisCodigo?: { email: boolean; whatsapp: boolean };
  canalCodigo?: CanalCodigo;
  codigoEnviado?: boolean;
}

/** PATCH /api/me (sem e-mail: ver trocarEmail). Endereços: máximo 2. */
export interface DadosMeuPerfil {
  name?: string;
  /** Usuário gerado no cadastro; editável em Meu perfil (sem espaços). */
  username?: string;
  whatsapp?: string | null;
  document?: string | null;
  birthDate?: string | null;
  personType?: string | null;
  addresses?: EnderecoUsuario[];
  /** Endereço legado (texto único), mantido por compatibilidade. */
  address?: string | null;
}

/**
 * PATCH /api/users/:id (painel da administradora, inclui e-mail).
 * Senha NÃO vai aqui (Rodada 3B): trocar a senha de outra pessoa é a
 * rota própria resetPassword, com identidade conferida e motivo.
 */
export interface DadosUsuarioAdmin {
  name?: string;
  username?: string;
  email?: string | null;
  emailVerified?: boolean;
  role?: string;
  canDelete?: boolean;
  accessProfileId?: number | null;
  whatsapp?: string | null;
  document?: string | null;
  birthDate?: string | null;
  personType?: string | null;
  addresses?: EnderecoUsuario[];
  address?: string | null;
}

/**
 * POST /api/users (administradora criando conta): a senha informada é
 * temporária — a pessoa é obrigada a trocá-la no primeiro acesso.
 */
export interface DadosCriarUsuarioAdmin {
  name: string;
  username: string;
  email: string;
  password: string;
  role: string;
  canDelete?: boolean;
}

/** Resposta da redefinição: pessoa atualizada + aviso por canal. */
export interface ResultadoRedefinirSenha {
  user: Perfil;
  notices: AvisosRedefinicaoSenha;
}

/** Entrega/correção devolvem o recibo gerado (e o pedido, quando vem). */
export interface ResultadoEntregaPedido {
  receipt: ReciboPedido;
  order?: Pedido;
}

export const authService = {
  statusSetup: () =>
    api<{ needsAdmin: boolean; setupRequired: boolean; setupTokenRequired: boolean }>(
      '/api/setup/status',
    ),
  canaisCodigo: () =>
    api<{ canaisCodigo: { email: boolean; whatsapp: boolean } }>('/api/auth/canais-codigo'),
  setup: (dados: {
    name: string;
    username: string;
    email: string;
    password: string;
    lgpdAccepted?: boolean;
    setupToken: string;
    catalogMode: ModoCatalogoInstalacao;
    identity: Partial<IdentidadeInstalacao> & { businessName: string };
  }) =>
    api<
      | (RespostaSessao & { installation?: IdentidadePublica; catalogMode?: ModoCatalogoInstalacao })
      | (RespostaVerificacaoEmail & {
          installation?: IdentidadePublica;
          catalogMode?: ModoCatalogoInstalacao;
        })
    >('/api/setup', json(dados)),
  /** username aceita usuário OU e-mail; erro EMAIL_NAO_VERIFICADO se pendente. */
  login: (dados: { username: string; password: string }) =>
    api<RespostaSessao>('/api/auth/login', json(dados)),
  registrarCliente: (dados: {
    name: string;
    email: string;
    password: string;
    /** Obrigatório: é por ele que a equipe avisa sobre o pedido. */
    whatsapp: string;
    /** Obrigatória no cadastro; servidor valida 18+ (manual §30). */
    birthDate: string;
    lgpdAccepted?: boolean;
    canalCodigo?: CanalCodigo;
  }) => api<RespostaVerificacaoEmail>('/api/auth/register-client', json(dados)),
  verificarEmail: (dados: { email: string; code: string }) =>
    api<RespostaSessao>('/api/auth/verify-email', json(dados)),
  reenviarVerificacao: (email: string, canalCodigo?: CanalCodigo) =>
    api<{
      ok: boolean;
      emailDeliveryConfigured: boolean;
      canaisCodigo: { email: boolean; whatsapp: boolean };
      canalCodigo: CanalCodigo;
    }>('/api/auth/resend-verification', json({ email, canalCodigo })),
  esqueciSenha: (email: string, canalCodigo?: CanalCodigo) =>
    api<{
      ok: boolean;
      emailDeliveryConfigured: boolean;
      canaisCodigo: { email: boolean; whatsapp: boolean };
      canalCodigo: CanalCodigo;
    }>('/api/auth/forgot-password', json({ email, canalCodigo })),
  redefinirSenha: (dados: { email: string; code: string; password: string }) =>
    api<{ ok: boolean }>('/api/auth/reset-password', json(dados)),
  alterarSenha: (dados: { currentPassword: string; newPassword: string }) =>
    api<RespostaSessao>('/api/auth/change-password', json(dados)),
  meuPerfil: () => api<{ user: Usuario }>('/api/me'),
  /**
   * PATCH /me: NUNCA envia e-mail (troca é pelo fluxo de código abaixo;
   * administradora altera e-mail pelo painel de Perfis).
   */
  atualizarMeuPerfil: (dados: DadosMeuPerfil) =>
    api<{ user: Usuario }>('/api/me', jsonPatch(dados)),
  /**
   * Troca de e-mail por conta própria (uma única vez): pede o código
   * para o novo e-mail. emailDeliveryConfigured=false = envio ainda
   * não ativado, o código NÃO chega agora.
   */
  trocarEmail: (email: string) =>
    api<{
      ok: boolean;
      emailDeliveryConfigured: boolean;
      emailSent: boolean;
      pendingEmail: string | null;
    }>('/api/auth/me/email-change', json({ email })),
  confirmarTrocaEmail: (code: string) =>
    api<{ user: Usuario }>('/api/auth/me/email-change/confirm', json({ code })),
  aceitarLgpd: () => api('/api/me/lgpd-accept', json({})),
};

export const usersService = {
  listar: () => api<{ users: Perfil[] }>('/api/users'),
  criar: (dados: DadosCriarUsuarioAdmin) => api<{ user: Perfil }>('/api/users', json(dados)),
  /**
   * Redefine a senha de outra pessoa (só administradora com
   * pessoas.redefinir_senha): exige identidade conferida + motivo,
   * revoga as sessões da pessoa e a temporária só vale até o próximo
   * acesso, quando a troca é obrigatória. Avisos nunca levam a senha.
   */
  resetPassword: (id: number, dados: DadosRedefinirSenha) =>
    api<ResultadoRedefinirSenha>(`/api/users/${id}/reset-password`, json(dados)),
  atualizar: (id: number, dados: DadosUsuarioAdmin) =>
    api<{ user: Perfil }>(`/api/users/${id}`, jsonPatch(dados)),
  /** Mesmo PATCH /users/:id, nome explícito p/ o painel de Perfis. */
  atualizarUsuario: (id: number, dados: DadosUsuarioAdmin) =>
    api<{ user: Perfil }>(`/api/users/${id}`, jsonPatch(dados)),
  excluir: (id: number) => api(`/api/users/${id}`, { method: 'DELETE' }),
};

export const accessProfilesService = {
  listar: () => api<{ profiles: PerfilAcesso[] }>('/api/access-profiles'),
  historico: () => api<{ audit: AuditoriaPermissao[] }>('/api/access-profiles/audit'),
  criar: (dados: {
    name: string;
    description?: string;
    cloneFromId?: number;
    permissions?: string[];
  }) => api<{ profile: PerfilAcesso }>('/api/access-profiles', json(dados)),
  atualizar: (
    id: number,
    dados: { name?: string; description?: string; active?: boolean; permissions?: string[] },
  ) => api<{ profile: PerfilAcesso }>(`/api/access-profiles/${id}`, jsonPatch(dados)),
};

export const productsService = {
  listar: () => api<{ products: Produto[] }>('/api/products'),
  criar: (dados: unknown) => api('/api/products', json(dados)),
  atualizar: (id: number, dados: unknown) => api(`/api/products/${id}`, jsonPatch(dados)),
  excluir: (id: number) => api(`/api/products/${id}`, { method: 'DELETE' }),
  enviarArquivo: (id: number, tipo: 'photo' | 'template', formulario: FormData) =>
    apiUpload(`/api/products/${id}/${tipo}`, formulario),
  enviarFotoVariacao: (id: number, variationId: string, formulario: FormData) =>
    apiUpload(`/api/products/${id}/variations/${variationId}/photo`, formulario),
  baixarGabarito: (id: number, nome: string) => baixarArquivo(`/api/products/${id}/template`, nome),
};

/** Cadastro/edição de acabamento (só administradora; Rodada 8B). */
export interface DadosAcabamento {
  name: string;
  description: string;
  active: boolean;
  sortOrder: number;
  pricingMode: ModoCobrancaAcabamento;
  priceCents: number;
  additionalDays: number;
  quantityEnabled: boolean;
  minQuantityPerUnit: number | null;
  maxQuantityPerUnit: number | null;
  defaultQuantityPerUnit: number | null;
}

/**
 * Vínculo enviado no cadastro/edição do produto: quando `finishes`
 * vai no payload, substitui os vínculos atuais do produto.
 * priceOverrideCents null = preço do painel; 0 = grátis explícito.
 * variationId null = produto inteiro.
 */
export interface DadosVinculoAcabamento {
  finishId: number;
  variationId: string | null;
  priceOverrideCents: number | null;
  required: boolean;
  selectionMode: ModoSelecaoAcabamento;
  groupKey: string | null;
  active: boolean;
  sortOrder: number;
}

export const finishesService = {
  /** Lista completa do painel (ativos e desativados), só admin. */
  listar: () => api<{ finishes: Acabamento[] }>('/api/finishes'),
  criar: (dados: DadosAcabamento) => api<{ finish: Acabamento }>('/api/finishes', json(dados)),
  atualizar: (id: number, dados: Partial<DadosAcabamento>) =>
    api<{ finish: Acabamento }>(`/api/finishes/${id}`, jsonPatch(dados)),
  /** DELETE desativa (não apaga): pedidos antigos mantêm o retrato. */
  desativar: (id: number) =>
    api<{ finish: Acabamento }>(`/api/finishes/${id}`, { method: 'DELETE' }),
  enviarFoto: (id: number, formulario: FormData) =>
    apiUpload<{ finish: Acabamento }>(`/api/finishes/${id}/photo`, formulario),
};

export const statusesService = {
  listar: () => api<{ statuses: StatusPersonalizado[] }>('/api/statuses'),
  criar: (dados: { name: string; color: string }) => api('/api/statuses', json(dados)),
  atualizar: (id: number, dados: unknown) => api(`/api/statuses/${id}`, jsonPatch(dados)),
  excluir: (id: number) => api(`/api/statuses/${id}`, { method: 'DELETE' }),
};

export interface NovoPedido {
  /**
   * Chave de idempotência da tentativa (Passo 9): toque duplo/retry
   * reenvia a mesma chave e o servidor devolve o pedido já criado,
   * sem duplicar.
   */
  idempotencyKey?: string;
  clientName: string;
  customerId?: number | null;
  whatsapp: string;
  address: string;
  /** CEP/número/referência (o endereço composto continua em address). */
  cep?: string;
  addressNumber?: string;
  addressReference?: string;
  document: string;
  paymentMethod: string;
  items: {
    productId: number;
    size: string;
    colors: number;
    quantity: number;
    variationId?: string;
    variationLabel?: string;
    widthMeters?: number | null;
    heightMeters?: number | null;
    cutOption?: string;
    /** Acabamentos escolhidos nesta linha (Rodada 8B). */
    finishes?: { finishId: number; quantityPerUnit?: number }[];
  }[];
  depositPercent: number;
  paidOption: string;
  entry1AmountCents?: number | null;
  entry2AmountCents?: number | null;
  entry1Method?: string;
  entry2Method?: string;
  entry1Installments?: number;
  entry2Installments?: number;
  singlePayment?: boolean;
  deliveryType?: string;
  pickupPointId?: number | null;
  artOption?: string;
  /** Prazo nasce na aprovação da arte: na criação vai vazio/omitido. */
  dueDate?: string;
  notes: string;
}

export const ordersService = {
  /**
   * Lista pedidos. Chamadas atuais (busca, status) seguem iguais; o
   * objeto opcional filtra por cliente (customerId/clientUserId) e
   * permite pedir uma página maior p/ achar um pedido específico.
   */
  listar: (
    busca: string,
    status: string,
    filtros?: {
      customerId?: number | null;
      clientUserId?: number | null;
      limit?: number;
      ordenar?: string;
      meusPedidos?: boolean;
      semResponsavel?: boolean;
      clientStatus?: string;
      abandonados?: boolean;
    },
  ) => {
    const params = new URLSearchParams({
      page: '1',
      limit: String(Math.min(100, Math.max(1, filtros?.limit ?? 50))),
    });
    if (busca) params.set('busca', busca);
    if (status) params.set('status', status);
    if (filtros?.customerId != null) params.set('customerId', String(filtros.customerId));
    if (filtros?.clientUserId != null) params.set('clientUserId', String(filtros.clientUserId));
    if (filtros?.ordenar) params.set('ordenar', filtros.ordenar);
    if (filtros?.meusPedidos) params.set('meusPedidos', '1');
    if (filtros?.semResponsavel) params.set('semResponsavel', '1');
    if (filtros?.clientStatus) params.set('clientStatus', filtros.clientStatus);
    if (filtros?.abandonados) params.set('abandonados', '1');
    return api<{ orders: Pedido[]; abandonadosTotal?: number }>(`/api/orders?${params.toString()}`);
  },
  criar: (dados: NovoPedido) => api<{ order: Pedido }>('/api/orders', json(dados)),
  obter: (id: number) => api<{ order: Pedido }>(`/api/orders/${id}`),
  atualizarStatus: (id: number, status: string) => api(`/api/orders/${id}`, jsonPatch({ status })),
  atualizarEixos: (
    id: number,
    eixos: { productionStatus?: string; paymentStatus?: string; status?: string },
  ) => api(`/api/orders/${id}`, jsonPatch(eixos)),
  aprovarArte: (id: number) => api(`/api/orders/${id}/approve`, json({})),
  /**
   * Entrega o pedido com recibo assinado (Rodada 3B): é o único
   * caminho para "Entregue" — recebedor + assinatura, sem PATCH
   * direto. Também gera o recibo retroativo de pedido antigo já
   * entregue sem recibo (deliveredAt opcional; vazio = não registrado).
   */
  deliverOrder: (id: number, dados: DadosEntregaPedido) =>
    api<ResultadoEntregaPedido>(`/api/orders/${id}/deliver`, json(dados)),
  /** Recibo vigente + histórico de versões (equipe c/ permissão ou dono). */
  getReceipt: (id: number) =>
    api<{ receipt: ReciboPedido | null; history: ReciboPedido[] }>(`/api/orders/${id}/receipt`),
  /** Baixa o PDF do recibo (versão específica ou a vigente). */
  downloadReceipt: (id: number, version?: number, nomeArquivo?: string) =>
    baixarArquivo(
      `/api/orders/${id}/receipt/download${version != null ? `?version=${version}` : ''}`,
      nomeArquivo ?? `recibo-pedido-${id}${version != null ? `-v${version}` : ''}.pdf`,
    ),
  /** Reenvia o recibo por e-mail (nova tentativa; status volta honesto). */
  resendReceiptEmail: (id: number) =>
    api<{ receipt: ReciboPedido; email: EmailReciboPedido | null }>(
      `/api/orders/${id}/receipt/resend-email`,
      json({}),
    ),
  /** Correção do recibo: nova versão com motivo + nova assinatura. */
  correctReceipt: (id: number, dados: DadosEntregaPedido) =>
    api<ResultadoEntregaPedido>(`/api/orders/${id}/receipt/versions`, json(dados)),
  excluir: (id: number) => api(`/api/orders/${id}`, { method: 'DELETE' }),
  /** Exclusão em massa da seleção; servidor pula quem não tem permissão e conta. */
  excluirEmLote: (ids: number[]) =>
    api<{
      resultado: {
        excluidos: number;
        naoExcluidos: number;
        idsExcluidos: number[];
        detalhesNaoExcluidos: { id: number; codigo: string | null; motivo: string }[];
      };
    }>('/api/orders/bulk-delete', json({ ids })),
  anexarArquivo: (id: number, formulario: FormData) =>
    apiUpload(`/api/orders/${id}/files`, formulario),
  baixarArquivo: (pedidoId: number, fileId: number, nome: string) =>
    baixarArquivo(`/api/orders/${pedidoId}/files/${fileId}/download`, nome),
  excluirArquivo: (pedidoId: number, fileId: number) =>
    api(`/api/orders/${pedidoId}/files/${fileId}`, { method: 'DELETE' }),
  clientes: () => api<{ clients: ClienteResumo[] }>('/api/clients'),
  resumo: () => api<Resumo>('/api/summary'),
  contratarArte: (id: number) => api<{ order: Pedido }>(`/api/orders/${id}/art-service`, json({})),
  // Pagamentos (Passo 8, Rodadas 2–3 — tabela e tela "Registrar pagamento").
  listarPagamentos: (id: number) =>
    api<{
      payments: PagamentoPedido[];
      paidCents: number;
      pendingPaymentCents: number;
      remainingCents: number;
      paymentStatus: string;
    }>(`/api/orders/${id}/payments`),
  registrarPagamento: (
    id: number,
    dados: { amountCents: number; method: string; installments?: number; notes?: string },
  ) => api<{ payment: PagamentoPedido; order: Pedido }>(`/api/orders/${id}/payments`, json(dados)),
  confirmarPagamento: (id: number, paymentId: number) =>
    api<{ payment: PagamentoPedido; order: Pedido }>(
      `/api/orders/${id}/payments/${paymentId}/confirm`,
      json({}),
    ),
  estornarPagamento: (id: number, paymentId: number, notes = '') =>
    api<{ payment: PagamentoPedido; order: Pedido }>(
      `/api/orders/${id}/payments/${paymentId}/reverse`,
      json({ notes }),
    ),
  // Responsáveis por etapa (Rodada 7): só equipe; servidor confere.
  listarResponsaveis: (id: number) =>
    api<{ responsaveis: ResponsaveisPedido }>(`/api/orders/${id}/stage-assignments`),
  atribuirResponsavel: (id: number, etapa: string, responsibleUserId: number | null) =>
    api<{ order: Pedido; responsaveis: ResponsaveisPedido }>(
      `/api/orders/${id}/stage-assignments/${etapa}`,
      { method: 'PUT', body: JSON.stringify({ responsibleUserId }) },
    ),
  recuperarAbandonado: (id: number) =>
    api<{ order: Pedido }>(`/api/orders/${id}/recover-abandoned`, json({})),
  optOutRecuperacao: (id: number, scope: 'pedido' | 'cliente', optOut: boolean) =>
    api<{ order: Pedido }>(`/api/orders/${id}/recovery-opt-out`, jsonPatch({ scope, optOut })),
  statusArmazenamento: () => api<{ disponivel: boolean }>('/api/storage/status'),
  /** Busca o endereço pelo CEP (8 dígitos); erro vem com código/mensagem. */
  // O envelope { data } já é aberto pelo apiClient: volta o endereço direto.
  buscarCep: (cep: string) => api<EnderecoCep>(`/api/cep/${cep.replace(/\D/g, '')}`),
};

export const instalacaoService = {
  publica: () => api<{ installation: IdentidadePublica }>('/api/installation'),
  configuracao: () =>
    api<{ installation: IdentidadeInstalacao; senderEmailNeedsProviderAlignment: boolean }>(
      '/api/installation/settings',
    ),
  atualizar: (dados: Partial<IdentidadeInstalacao>) =>
    api<{ installation: IdentidadeInstalacao }>('/api/installation', {
      method: 'PUT',
      body: JSON.stringify(dados),
    }),
};

export const configService = {
  buscarCep: ordersService.buscarCep,
  aparencia: () => api<{ appearance: Aparencia }>('/api/appearance'),
  salvarAparencia: (dados: Partial<Aparencia>) =>
    api<{ appearance: Aparencia }>('/api/appearance', {
      method: 'PUT',
      body: JSON.stringify(dados),
    }),
  /**
   * Imagem do aparelho já otimizada (data URL); salva na hora no servidor.
   * O destino é genérico: 'logo', 'banner' ou os destinos da vitrine
   * (ex.: banner/categoria específicos) definidos pelo servidor.
   */
  enviarImagemAparencia: (destino: string, dataUrl: string, rascunho = false) =>
    api<{ appearance: Aparencia; imageUrl: string }>(`/api/appearance/images/${destino}`, {
      method: 'PUT',
      body: JSON.stringify({ dataUrl, rascunho }),
    }),
  removerImagemAparencia: (destino: string, rascunho = false) =>
    api<{ appearance: Aparencia; imageUrl: string }>(
      `/api/appearance/images/${destino}${rascunho ? '?rascunho=1' : ''}`,
      { method: 'DELETE' },
    ),
  /** Editor visual (4A): publicado, rascunho, alterações e histórico. */
  editorAparencia: () => api<EditorAparencia>('/api/appearance/editor'),
  salvarRascunhoAparencia: (appearance: Aparencia) =>
    api<ResultadoEditorAparencia>('/api/appearance/draft', {
      method: 'PUT',
      body: JSON.stringify({ appearance }),
    }),
  publicarRascunhoAparencia: () =>
    api<ResultadoEditorAparencia>('/api/appearance/draft/publish', json({})),
  descartarRascunhoAparencia: () =>
    api<ResultadoEditorAparencia>('/api/appearance/draft', { method: 'DELETE' }),
  versoesAparencia: () => api<{ versions: VersaoAparencia[] }>('/api/appearance/versions'),
  voltarVersaoAparencia: (id: number) =>
    api<ResultadoEditorAparencia>(`/api/appearance/versions/${id}/restore`, json({})),
  /** Status da cópia de segurança da restauração (só adm; sem conteúdo). */
  statusCopiaRestauracao: () => api<StatusCopiaRestauracao>('/api/appearance/restore-backup'),
  /**
   * Restaura todo o visual ao padrão. Envia a aparência da tela
   * (inclusive edição não salva) p/ ela virar a cópia do desfazer.
   */
  restaurarPadraoPersonalizar: (aparenciaAtual: Aparencia) =>
    api<ResultadoRestauracaoPersonalizar>(
      '/api/appearance/restore-default',
      json({ aparenciaAtual }),
    ),
  /** Desfaz a restauração usando a cópia guardada no servidor. */
  desfazerRestauracaoPersonalizar: () =>
    api<ResultadoRestauracaoPersonalizar>('/api/appearance/restore-backup', json({})),
  recuperacao: () => api<{ recovery: ConfiguracaoRecuperacao }>('/api/recovery-settings'),
  salvarRecuperacao: (dados: { enabled: boolean; text: string }) =>
    api<{ recovery: ConfiguracaoRecuperacao }>('/api/recovery-settings', {
      method: 'PUT',
      body: JSON.stringify(dados),
    }),
  pontosRetirada: (todos = false) =>
    api<{ pickupPoints: PontoRetirada[] }>(`/api/pickup-points${todos ? '?todos=1' : ''}`),
  criarPontoRetirada: (dados: unknown) => api('/api/pickup-points', json(dados)),
  atualizarPontoRetirada: (id: number, dados: unknown) =>
    api(`/api/pickup-points/${id}`, jsonPatch(dados)),
  excluirPontoRetirada: (id: number) => api(`/api/pickup-points/${id}`, { method: 'DELETE' }),
  clientesCadastrados: () => api<{ customers: ClienteCadastrado[] }>('/api/customers'),
  /** Só clientes ativos p/ selecionar em novo pedido (sem excluídos). */
  clientesSelecionaveis: () =>
    api<{ customers: ClienteCadastrado[] }>('/api/customers?selecionavel=1'),
  reativarCliente: (id: number) =>
    api<{ customer: ClienteCadastrado }>(`/api/customers/${id}/reativar`, json({})),
  cliente: (id: number) => api<{ customer: ClienteCadastrado }>(`/api/customers/${id}`),
  criarCliente: (dados: unknown) => api('/api/customers', json(dados)),
  atualizarCliente: (id: number, dados: unknown) => api(`/api/customers/${id}`, jsonPatch(dados)),
};

export const notificationsService = {
  listar: () =>
    api<{ notifications: Notificacao[]; unreadCount: number }>(
      '/api/notifications?page=1&limit=50',
    ),
  // Poll do sininho sem retry da tela (Passo 10): em 429/erro quem
  // agenda a próxima tentativa é o recuo do componente, respeitando
  // o Retry-After — repetir na hora só queima a cota gratuita.
  contarNaoLidas: () =>
    api<{ unreadCount: number }>('/api/notifications/unread-count', { semRetry: true }),
  marcarLida: (id: number) =>
    api<{ ok: boolean; unreadCount: number }>(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    }),
  marcarTodasLidas: () =>
    api<{ ok: boolean; marcadas: number; unreadCount: number }>(
      '/api/notifications/read-all',
      json({}),
    ),
  /** Limpa as já lidas do próprio usuário; não lidas ficam. */
  limparLidas: () =>
    api<{ ok: boolean; removidas: number; unreadCount: number }>('/api/notifications/read', {
      method: 'DELETE',
    }),
  /** Remove uma notificação já lida do próprio usuário. */
  removerLida: (id: number) =>
    api<{ ok: boolean; removidas: number; unreadCount: number }>(`/api/notifications/${id}`, {
      method: 'DELETE',
    }),
};

/** Exportação/importação (4B): download protegido, sem link público. */
export const dadosService = {
  exportarProdutos: (format: 'csv' | 'json') =>
    baixarArquivo(
      `/api/data/exports/products?format=${format}`,
      `${slugIdentidade(identidadeAtual())}-produtos.${format}`,
    ),
  exportarPedidos: (filtros: { from?: string; to?: string; columns: string[] }) => {
    const params = new URLSearchParams();
    if (filtros.from) params.set('from', filtros.from);
    if (filtros.to) params.set('to', filtros.to);
    if (filtros.columns.length) params.set('columns', filtros.columns.join(','));
    return baixarArquivo(`/api/data/exports/orders?${params}`, `${slugIdentidade(identidadeAtual())}-pedidos.csv`);
  },
  exportarClientes: (filtros: { from?: string; to?: string; columns: string[] }) => {
    const params = new URLSearchParams();
    if (filtros.from) params.set('from', filtros.from);
    if (filtros.to) params.set('to', filtros.to);
    if (filtros.columns.length) params.set('columns', filtros.columns.join(','));
    return baixarArquivo(`/api/data/exports/customers?${params}`, `${slugIdentidade(identidadeAtual())}-clientes.csv`);
  },
  previaFeedOlx: () => api<{ preview: PreviaFeedOlx }>('/api/data/marketplace/olx/preview'),
  salvarConfigFeedOlx: (dados: {
    adjustmentPercentX100: number;
    includedProductIds: number[];
  }) =>
    api<{ preview: PreviaFeedOlx }>('/api/data/marketplace/olx/config', {
      method: 'PUT',
      body: JSON.stringify(dados),
    }),
  exportarFeedOlx: (format: 'csv' | 'json', previewHash: string) =>
    baixarArquivo(`/api/data/marketplace/olx/export`, `${slugIdentidade(identidadeAtual())}-feed-olx.${format}`, {
      method: 'POST',
      body: JSON.stringify({ format, previewHash }),
    }),
  historico: () => api<{ history: RegistroTransferenciaDados[] }>('/api/data/history'),
  previaImportacaoProdutos: (dados: { format: 'csv' | 'json'; fileName: string; content: string }) =>
    api<{ preview: PreviaImportacaoProdutos }>('/api/data/imports/products/preview', json(dados)),
  confirmarImportacaoProdutos: (dados: {
    format: 'csv' | 'json';
    fileName: string;
    content: string;
    previewHash: string;
    confirmPriceChanges: boolean;
  }) =>
    api<{ result: ResultadoImportacaoProdutos }>(
      '/api/data/imports/products/confirm',
      json(dados),
    ),
};

/** Integrações (4C): segredo/chave completa só voltam na criação. */
export const integracoesService = {
  listar: () =>
    api<{ webhooks: WebhookIntegracao[]; deliveries: EntregaWebhook[]; apiKeys: ChaveApiIntegracao[] }>(
      '/api/integrations',
    ),
  criarWebhook: (dados: { name: string; url: string; events: EventoWebhook[] }) =>
    api<{ webhook: WebhookIntegracao; secret: string }>('/api/integrations/webhooks', json(dados)),
  atualizarWebhook: (
    id: number,
    dados: { name?: string; url?: string; events?: EventoWebhook[]; active?: boolean },
  ) =>
    api<{ webhook: WebhookIntegracao }>(`/api/integrations/webhooks/${id}`, jsonPatch(dados)),
  excluirWebhook: (id: number) =>
    api<{ ok: boolean }>(`/api/integrations/webhooks/${id}`, { method: 'DELETE' }),
  reenviarEntrega: (id: number) =>
    api<{ delivery: EntregaWebhook }>(`/api/integrations/webhook-deliveries/${id}/resend`, json({})),
  criarChave: (dados: { name: string; scopes: EscopoApi[] }) =>
    api<{ apiKey: ChaveApiIntegracao; key: string }>('/api/integrations/api-keys', json(dados)),
  revogarChave: (id: number) =>
    api<{ ok: boolean }>(`/api/integrations/api-keys/${id}`, { method: 'DELETE' }),
};

/** Plano e licença local (5C): só administradora. */
export const licencaService = {
  status: () => api<StatusLicenca>('/api/license'),
  importar: (token: string) => api<StatusLicenca>('/api/license/import', json({ token })),
};

/** Operação/LGPD/suporte/saída (5E): só administradora. */
export const operacaoService = {
  status: () => api<StatusOperacao>('/api/operation'),
  criarSuporte: (dados: { supportName: string; supportContact: string; scope: string; reason: string; durationHours: number; consentConfirmed: true }) =>
    api<{ grant: unknown; code: string; codeShownOnce: boolean }>('/api/operation/support-grants', json(dados)),
  revogarSuporte: (id: number) => api(`/api/operation/support-grants/${id}/revoke`, json({})),
  iniciarSaida: (dados: { reason: string; downloadDays: number }) =>
    api('/api/operation/exit/start', json(dados)),
  exportarSaida: () =>
    baixarArquivo('/api/operation/exit/export', 'exportacao-saida.json', { method: 'POST', body: JSON.stringify({}) }),
  atualizarSaida: (dados: { checklist?: Record<string, boolean>; confirmDeletion?: boolean }) =>
    api('/api/operation/exit/update', json(dados)),
};
