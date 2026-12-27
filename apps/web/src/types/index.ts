import type { PermissaoChave } from '@cardgraf/regras/permissoes';
import type {
  IdentidadeInstalacao,
  IdentidadePublica,
  ModoCatalogoInstalacao,
} from '@cardgraf/regras/identidade';

export type { IdentidadeInstalacao, IdentidadePublica, ModoCatalogoInstalacao };

/** Tipos que espelham os DTOs de saída da API (ver apps/api/src/dto). */
export interface SizeOption {
  label: string;
  factor: number;
  description?: string;
  productionDays?: number | null;
}
export interface ColorOption {
  colors: number;
  factor: number;
  description?: string;
  productionDays?: number | null;
}
export interface VariacaoProduto {
  id: string;
  label: string;
  description: string;
  photoUrl: string | null;
  productionDays: number | null;
  factor: number;
}

/**
 * Acabamentos (Fase 1, Rodada 8B): estrutura nasce vazia (decisão 6A) —
 * nenhum acabamento/preço é semeado; a administradora cadastra no
 * painel (decisão 7A) e vincula por produto/variação. O prazo do
 * pedido usa o maior adicional, sem somar (decisão 8A).
 */
export type ModoCobrancaAcabamento = 'linha' | 'unidade' | 'm2' | 'pedido';
export type ModoSelecaoAcabamento = 'unica' | 'multipla';

/** FinishDto da API (cadastro global do acabamento, só adm gerencia). */
export interface Acabamento {
  id: number;
  name: string;
  description: string;
  photoUrl: string | null;
  active: boolean;
  sortOrder: number;
  pricingMode: ModoCobrancaAcabamento;
  priceCents: number;
  additionalDays: number;
  quantityEnabled: boolean;
  minQuantityPerUnit: number | null;
  maxQuantityPerUnit: number | null;
  defaultQuantityPerUnit: number | null;
  createdAt?: string;
  updatedAt?: string;
}

/** Vínculo acabamento × produto (variationId vazio/nulo = produto inteiro). */
export interface VinculoAcabamentoProduto {
  id: number;
  productId: number;
  finishId: number;
  variationId: string | null;
  /** null = preço do painel; 0 = grátis explícito neste vínculo. */
  priceOverrideCents: number | null;
  /** Preço público efetivo (sobrescrito ou do painel), calculado na API. */
  priceCents: number;
  required: boolean;
  selectionMode: ModoSelecaoAcabamento;
  groupKey: string | null;
  active: boolean;
  sortOrder: number;
  finish: Acabamento;
}

/** Escolha de acabamento numa linha do carrinho/formulário. */
export interface EscolhaAcabamento {
  finishId: number;
  quantityPerUnit?: number;
  /** Nome guardado p/ a escolha continuar visível se sair do catálogo. */
  nome?: string;
}

/** Retrato do acabamento no item do pedido (não muda com o painel). */
export interface AcabamentoItemPedido {
  id: number;
  finishId: number | null;
  productFinishId: number | null;
  name: string;
  pricingMode: ModoCobrancaAcabamento;
  priceCents: number;
  quantityPerUnit: number | null;
  totalQuantity: number | null;
  chargedAreaM2?: number | null;
  chargedAreaM2X10000?: number | null;
  totalCents: number;
  additionalDays: number;
  chargedOnce: boolean;
}

export interface FaixaPrecoProduto {
  id: number;
  productId: number;
  variationId: string;
  minQuantity: number;
  discountPercentX100: number;
  active: boolean;
  startsOn: string | null;
  endsOn: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Produto {
  id: number;
  name: string;
  category: string;
  description: string;
  basePriceCents: number;
  sizes: SizeOption[];
  colorOptions: ColorOption[];
  productionDays: number;
  variations: VariacaoProduto[];
  /** 'unidade' ou 'm2' (banner/adesivo: largura × altura × preço do m²). */
  pricingMode: 'unidade' | 'm2';
  pricePerM2Cents: number;
  /** Adesivo: oferece com/sem recorte (adicional por m²). */
  supportsCut: boolean;
  cutExtraPerM2Cents: number;
  /** Criação de arte deste produto (centavos; 0 = grátis). */
  artFeeCents: number;
  minAreaM2X10000?: number | null;
  minWidthMm?: number | null;
  minHeightMm?: number | null;
  globalDiscountWithPriceTiers?: boolean;
  priceTiers?: FaixaPrecoProduto[];
  /** Vínculos de acabamento deste produto (Rodada 8B); vazio = nenhum. */
  finishes?: VinculoAcabamentoProduto[];
  photoUrl: string | null;
  /** Disponibilidade (Fase 1, Rodada 3): false = aparece marcado
   * "Indisponível", sem botão de compra. Ausente em fixture antiga = ativo. */
  active?: boolean;
  /** Só no DTO logado; a vitrine pública não expõe gabarito/internos. */
  hasTemplate?: boolean;
  templateName?: string | null;
  simulated?: boolean;
}

export interface StatusPersonalizado {
  id: number;
  name: string;
  color: string;
}

export interface ItemPedido {
  id: number;
  productId: number | null;
  productName: string;
  size: string;
  colors: number;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  variationLabel: string;
  productionDays: number | null;
  /** Snapshot do item por m² (banner/adesivo); nulo em item por unidade. */
  widthMm: number | null;
  heightMm: number | null;
  areaM2X10000: number | null;
  pricePerM2Cents: number | null;
  cutExtraPerM2Cents: number | null;
  cutOption: string; // '' | 'com_recorte' | 'sem_recorte'
  /** Retrato da arte desta linha (0 = grátis/sem contratação/antigo). */
  artFeeCents: number;
  baseUnitPriceCents?: number | null;
  priceTierMinQuantity?: number | null;
  priceTierDiscountPercentX100?: number;
  priceTierCountedQuantity?: number | null;
  priceTierDiscountCents?: number;
  chargedAreaM2X10000?: number | null;
  minAreaM2X10000?: number | null;
  minWidthMm?: number | null;
  minHeightMm?: number | null;
  widthMeters: number | null;
  heightMeters: number | null;
  areaM2: number | null;
  chargedAreaM2?: number | null;
  /** Retratos dos acabamentos desta linha (vazio em pedido antigo). */
  finishes?: AcabamentoItemPedido[];
  finishesTotalCents?: number;
}

export interface ArquivoPedido {
  id: number;
  kind: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
}

/** Etapa do fluxo visual do pedido (vem da API ou é derivada na tela). */
export interface EtapaFluxoPedido {
  status: string;
  label: string;
}
export interface StatusClientePedido {
  key: 'recebido' | 'arte' | 'producao' | 'pronto' | 'entregue' | 'cancelado' | string;
  label: string;
  detail: string;
  steps: { key: string; label: string }[];
  currentStep: number | null;
  paymentKey: string;
  paymentLabel: string;
  delayed: boolean;
}
export interface MensagemRecuperacao {
  channel: string;
  status: string;
  reason: string | null;
  attempts: number;
  createdAt: string;
  sentAt: string | null;
  nextAttemptAt: string | null;
}
/** Abandonado/recuperação — só equipe recebe (4.5/4.6). */
export interface RecuperacaoPedido {
  isAbandoned: boolean;
  abandonedAt: string | null;
  cycleStartedAt: string;
  recoveredAt: string | null;
  recoveredByName: string | null;
  orderOptOutAt: string | null;
  orderOptOutByName: string | null;
  customerOptOutAt: string | null;
  customerOptOutByName: string | null;
  accountOptOutAt: string | null;
  accountOptOutByName: string | null;
  message: MensagemRecuperacao | null;
}
export interface ConfiguracaoRecuperacao {
  enabled: boolean;
  text: string;
  enabledSince: string | null;
}
export interface FluxoPedidoInfo {
  comCriacaoArte: boolean;
  steps: EtapaFluxoPedido[];
  currentStep: number | null;
}

/** Pagamento do pedido (tabela payments, Passo 8 Rodadas 2–3). */
export interface PagamentoPedido {
  id: number;
  orderId: number;
  amountCents: number;
  method: string;
  installments: number;
  interestCents: number;
  /** pendente (informado) | confirmado (conta como pago) | estornado */
  status: string;
  origin: string;
  legacyEntry: number | null;
  notes: string;
  createdByName: string;
  confirmedByName: string | null;
  confirmedAt: string | null;
  reversedByName: string | null;
  reversedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Responsável vigente de uma etapa interna (Rodada 7) — só equipe. */
export interface ResponsavelEtapa {
  stage: string;
  label: string;
  responsibleUserId: number | null;
  responsibleName: string;
  responsibleRole: string;
  isValid: boolean;
  isCurrentStage: boolean;
  needsResponsible: boolean;
  assignedByName: string;
  assignedAt: string | null;
  action: string;
}
export interface HistoricoResponsavel {
  id: number;
  stage: string;
  label: string;
  action: string;
  previousName: string;
  previousRole: string;
  responsibleName: string;
  responsibleRole: string;
  assignedByName: string;
  isCurrent: boolean;
  createdAt: string;
  endedAt: string | null;
}
export interface FuncionarioResponsavel {
  id: number;
  name: string;
  role: string;
  roleLabel: string;
}
export interface ResponsaveisPedido {
  orderId: number;
  currentStage: string | null;
  assignments: ResponsavelEtapa[];
  history: HistoricoResponsavel[];
  employees: FuncionarioResponsavel[];
}

/** E-mail do recibo de entrega (Rodada 3B): status honesto do envio. */
export interface EmailReciboPedido {
  status: string;
  reason: string | null;
  destination: string | null;
  attempts: number;
  sentAt: string | null;
  nextAttemptAt: string | null;
}

/**
 * Recibo de entrega/retirada assinado (Rodada 3B). O pedido traz o
 * resumo da versão vigente em `receipt`; GET /receipt traz a versão
 * completa + histórico. Documento só existe mascarado aqui.
 */
export interface ReciboPedido {
  id: number;
  orderId: number;
  version: number;
  status: string;
  verificationCode: string;
  /** Nulo no recibo retroativo sem data informada (não registrado). */
  deliveredAt: string | null;
  deliveredByName: string | null;
  receiverName: string;
  receiverDocumentMasked: string | null;
  deliveryType: string;
  pickupPointName: string | null;
  pickupPointAddress: string | null;
  signedAt: string | null;
  generatedAt: string;
  correctionReason: string | null;
  email: EmailReciboPedido | null;
}

/** Resumo do recibo que acompanha o pedido (mesma forma da versão). */
export type ResumoReciboPedido = ReciboPedido;

/** Ponto da assinatura no quadro, normalizado de 0 a 1 (x/y). */
export interface PontoAssinatura {
  x: number;
  y: number;
}

/** Assinatura desenhada: lista de traços, cada um com seus pontos. */
export interface AssinaturaRecibo {
  strokes: PontoAssinatura[][];
}

/**
 * Entrega com recibo (POST /deliver), recibo retroativo de pedido já
 * entregue e correção (POST /receipt/versions, com correctionReason).
 * idempotencyKey é estável por tentativa: retry reenvia a mesma chave.
 */
export interface DadosEntregaPedido {
  receiverName: string;
  receiverDocument?: string;
  signature: AssinaturaRecibo;
  idempotencyKey: string;
  /** Só no retroativo; ausente = data da entrega não registrada. */
  deliveredAt?: string;
  /** Só na correção: motivo de gerar uma nova versão. */
  correctionReason?: string;
}

export interface Pedido {
  id: number;
  code: string;
  clientName: string;
  whatsapp: string;
  /** E-mail do cliente: retrato do pedido ou conta/ficha vinculada. */
  clientEmail?: string | null;
  /** Destino válido do recibo (conta verificada + LGPD). */
  receiptEmailDestination?: string | null;
  receiptEmailBlockedReason?: string | null;
  address: string;
  /** CEP/número/referência da entrega (endereço composto segue em address). */
  cep: string;
  addressNumber: string;
  addressReference: string;
  document: string;
  paymentMethod: string;
  status: string;
  /** Passo 8: produção e pagamento independentes. */
  productionStatus: string;
  paymentStatus: string;
  productionStatusLabel: string;
  paymentStatusLabel: string;
  customStatusId: number | null;
  effectiveStatus: string;
  subtotalCents: number;
  discountCents: number;
  tierDiscountCents?: number;
  globalDiscountCents?: number;
  /** Acabamentos fora de faixa/desconto geral: total = subtotal −
   *  descontos + acabamentos + arte (Rodada 8B). */
  finishesTotalCents?: number;
  totalCents: number;
  depositPercent: number;
  paidOption: string;
  customerId: number | null;
  /** Usuário cliente dono do pedido (quando veio de conta de cliente). */
  clientUserId?: number | null;
  entry1AmountCents: number;
  entry1Method: string;
  entry1Installments: number;
  entry1InterestCents: number;
  entry2AmountCents: number;
  entry2Method: string;
  entry2Installments: number;
  entry2InterestCents: number;
  interestCents: number;
  amountDueCents: number;
  /** Falta pagar: total − pagamentos confirmados. */
  remainingCents: number;
  /** Soma dos pagamentos confirmados. */
  paidCents?: number;
  /** Informado aguardando confirmação (não conta como pago). */
  pendingPaymentCents?: number;
  /** Histórico de pagamentos (pendente/confirmado/estornado). */
  payments?: PagamentoPedido[];
  /** Internos da equipe (Rodada 7); cliente nunca recebe. */
  stageAssignments?: ResponsavelEtapa[];
  currentStage?: string | null;
  currentStageResponsible?: ResponsavelEtapa | null;
  paymentStageResponsible?: ResponsavelEtapa | null;
  needsResponsible?: boolean;
  clientStatus?: StatusClientePedido;
  recovery?: RecuperacaoPedido;
  /** Arte contratada: previsão de envio da arte para aprovação. */
  artApprovalDueDate: string | null;
  /** Arte contratada: previsão do contato do designer no WhatsApp. */
  designerContactDueDate: string | null;
  deliveryType: string;
  pickupPointId: number | null;
  pickupPointName: string;
  artOption: string;
  artFeeCents: number;
  productionDays: number | null;
  /** Nulo até arte aprovada E pagamento confirmado: só então o prazo conta. */
  dueDate: string | null;
  deadlineState?:
    | 'aguardando_aprovacao_arte'
    | 'aguardando_confirmacao_pagamento'
    | 'contando'
    | 'entregue'
    | 'cancelado'
    | string
    | null;
  /** Confirmação do pagamento (sinal): quem confirmou e quando. */
  paymentConfirmedAt?: string | null;
  paymentConfirmedBy?: string | null;
  /** Confirmação do pagamento final (perto da entrega). */
  paymentFinalConfirmedAt?: string | null;
  flow?: FluxoPedidoInfo | null;
  notes: string;
  attendantName: string;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  /** Recibo de entrega vigente (resumo); null = ainda sem recibo. */
  receipt: ResumoReciboPedido | null;
  /** Entrega registrada (recibo); null = não entregue/sem registro. */
  deliveredAt: string | null;
  deliveredByName: string | null;
  receiverName: string | null;
  receiverDocumentMasked: string | null;
  items: ItemPedido[];
  files: ArquivoPedido[];
}

/** Endereço salvo do perfil (máximo de 2; um pode ser o principal). */
export interface EnderecoUsuario {
  id?: number;
  rotulo: string;
  endereco: string;
  cep: string;
  numero: string;
  referencia: string;
  principal: boolean;
}

export interface PerfilAcesso {
  id: number;
  name: string;
  description: string;
  systemKey: string | null;
  active: boolean;
  permissions: PermissaoChave[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Como a identidade foi conferida numa redefinição de senha (3B). */
export type MetodoIdentidadeRedefinicao =
  'presencial' | 'whatsapp_cadastrado' | 'email_verificado' | 'documento' | 'outro';

/** Situação de cada aviso de redefinição de senha (nunca leva a senha). */
export type StatusAvisoRedefinicao =
  | 'enviado'
  | 'nao_configurado'
  | 'sem_email_verificado'
  | 'sem_whatsapp'
  | 'falhou'
  | 'registrado'
  | string;

export interface AvisosRedefinicaoSenha {
  internal: StatusAvisoRedefinicao;
  email: StatusAvisoRedefinicao;
  whatsapp: StatusAvisoRedefinicao;
}

/** POST /api/users/:id/reset-password (só administradora, sensível). */
export interface DadosRedefinirSenha {
  identityConfirmed: true;
  identityMethod: MetodoIdentidadeRedefinicao;
  reason: string;
  temporaryPassword: string;
}

export interface AuditoriaPermissao {
  id: number;
  actorUserId: number | null;
  actorName: string;
  action: string;
  targetType: string;
  targetId: number | null;
  targetName: string;
  before: unknown;
  after: unknown;
  createdAt: string;
  /** Eventos de senha (3B): método de identidade e motivo, sem senha. */
  identityMethod?: MetodoIdentidadeRedefinicao | string | null;
  reason?: string | null;
}

export interface Perfil {
  id: number;
  name: string;
  username: string;
  email: string | null;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  role: string;
  /** Funcionários (admin/atendente/designer) separados de clientes. */
  grupo?: 'funcionario' | 'cliente';
  rotuloPerfil?: string;
  canDelete: boolean;
  accessProfileId?: number | null;
  accessProfileName?: string | null;
  isPrimaryAdmin?: boolean;
  permissions?: PermissaoChave[];
  whatsapp: string | null;
  document?: string | null;
  address?: string | null;
  birthDate?: string | null;
  personType?: string | null;
  lgpdAcceptedAt?: string | null;
  createdAt?: string | null;
  addresses?: EnderecoUsuario[];
  /** Nascimento/tipo de pessoa travam após o 1º preenchimento. */
  birthDateLocked?: boolean;
  personTypeLocked?: boolean;
  /** Troca de e-mail por conta própria: permitida uma única vez. */
  emailChangeAvailable?: boolean;
  pendingEmail?: string | null;
  lastEditedBy?: string | null;
  lastEditedAt?: string | null;
  /** Senha temporária: a pessoa só usa o sistema depois de trocá-la. */
  mustChangePassword: boolean;
  passwordChangedAt: string | null;
}

export interface Usuario {
  id: number;
  name: string;
  username?: string;
  email?: string | null;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
  role: 'admin' | 'atendente' | 'designer' | 'cliente';
  canDelete: boolean;
  accessProfileId?: number | null;
  accessProfileName?: string | null;
  isPrimaryAdmin?: boolean;
  permissions?: PermissaoChave[];
  createdAt?: string | null;
  whatsapp?: string | null;
  address?: string | null;
  document?: string | null;
  birthDate?: string | null;
  personType?: string | null;
  lgpdAcceptedAt?: string | null;
  addresses?: EnderecoUsuario[];
  /** Nascimento/tipo de pessoa travam após o 1º preenchimento. */
  birthDateLocked?: boolean;
  personTypeLocked?: boolean;
  /** Troca de e-mail por conta própria: permitida uma única vez. */
  emailChangeAvailable?: boolean;
  pendingEmail?: string | null;
  lastEditedBy?: string | null;
  lastEditedAt?: string | null;
  /** Senha temporária: a pessoa só usa o sistema depois de trocá-la. */
  mustChangePassword: boolean;
  passwordChangedAt: string | null;
}
export interface ClienteCadastrado {
  id: number;
  userId: number | null;
  /** IDs p/ filtrar pedidos: cadastro de cliente e/ou usuário cliente. */
  customerId?: number | null;
  clientUserId?: number | null;
  email?: string | null;
  name: string;
  whatsapp: string;
  address: string;
  document: string;
  birthDate: string | null;
  personType: string | null;
  /** Ficha de conta excluída: só histórico, fora da seleção de pedido. */
  arquivado?: boolean;
  orders: number;
  totalCents: number;
  receivableCents: number;
  lastOrderAt: string | null;
  pedidos?: { id: number; code: string; status: string; totalCents: number; createdAt: string }[];
}
/** Detalhe do erro CLIENTE_DUPLICADO: cadastro que já existe (equipe). */
export interface ClienteDuplicadoDetalhes {
  campo: 'whatsapp' | 'email';
  clienteExistente: {
    id?: number;
    customerId?: number;
    userId?: number | null;
    name: string;
    whatsapp?: string;
    email?: string | null;
  };
}
export interface PontoRetirada {
  id: number;
  name: string;
  address: string;
  notes: string;
  active: boolean;
}
/** Animações leves da vitrine (banners e seções de produtos). */
export type AnimacaoVitrine = 'rolagem' | 'deslizar' | 'pulso' | 'zoom' | 'brilho' | 'nenhuma';

/** Banner do carrossel principal da página de início. */
export interface BannerVitrine {
  id: string;
  titulo: string;
  texto: string;
  imagemUrl: string;
  animacao: AnimacaoVitrine;
  ativa: boolean;
}

/** Seção de produtos da vitrine, na ordem e direção escolhidas. */
export interface SecaoVitrine {
  id: string;
  titulo: string;
  produtoIds: number[];
  direcao: 'esquerda' | 'direita';
  animacao: AnimacaoVitrine;
  quantidade: number;
  ativa: boolean;
}

/** Categoria redonda (círculo) da vitrine; imagem vazia usa a do produto. */
export interface CategoriaVitrine {
  categoria: string;
  imagemUrl: string;
  ativa: boolean;
}

/** Selo de confiança exibido sob o banner principal. */
export interface SeloVitrine {
  id: string;
  titulo: string;
  texto: string;
  icone: 'entrega' | 'preco' | 'seguranca' | 'qualidade';
  ativa: boolean;
}

/** Configuração completa da vitrine (faixa, banners, seções e selos). */
export interface VitrineConfig {
  faixaAtiva: boolean;
  faixaMensagens: string[];
  banners: BannerVitrine[];
  secoes: SecaoVitrine[];
  categoriasRedondasAtiva: boolean;
  categorias: CategoriaVitrine[];
  selosAtivos: boolean;
  selos: SeloVitrine[];
}

/** Link configurável do rodapé: destino fixo do sistema, rótulo livre. */
export interface LinkRodapeInstitucional {
  destino: 'inicio' | 'fale_conosco' | 'politicas' | 'balcoes';
  rotulo: string;
  visivel: boolean;
}
export interface LinkRodapeMinhaConta {
  destino: 'meus_dados' | 'pagamentos' | 'meus_pedidos' | 'carrinho';
  rotulo: string;
  visivel: boolean;
}

/**
 * Rodapé inteiro configurável pela administradora (Personalizar):
 * títulos, links (rótulo + visível), textos, formas de pagamento,
 * Instagram e cores próprias. Defaults em utils/tema.ts (RODAPE_PADRAO).
 */
export interface RodapeConfig {
  tituloInstitucional: string;
  linksInstitucional: LinkRodapeInstitucional[];
  tituloMinhaConta: string;
  linksMinhaConta: LinkRodapeMinhaConta[];
  tituloFale: string;
  textoFale: string;
  endereco: string;
  horario: string;
  rotuloWhatsapp: string;
  instagram: string;
  mostrarInstagram: boolean;
  tituloPagamento: string;
  formasPagamento: string[];
  tituloEntrega: string;
  textoEntrega: string;
  textoPrazoEntrega: string;
  rotuloBalcoes: string;
  nomeMarca: string;
  avisoPrazo: string;
  avisoImpressao: string;
  textoDireitos: string;
  corFundo: string;
  corTexto: string;
  corTitulo: string;
  corLink: string;
}

export interface Aparencia {
  corPrimaria: string;
  corSecundaria: string;
  corFundo: string;
  corTopo: string;
  /** Tema modular (personalizável pela administradora). */
  corFonteTitulo: string;
  corFonteGeral: string;
  corFonteDescricao: string;
  /** Tamanho da fonte dos títulos, em px (14–40). */
  tamanhoTitulo: number;
  /** Tamanho da fonte das descrições, em px (11–24). */
  tamanhoDescricao: number;
  corCard: string;
  corBanner: string;
  corRodape: string;
  corMenu: string;
  aviso: string;
  bannerTitulo: string;
  bannerTexto: string;
  bannerImagemUrl: string;
  bannerAnimacao: string;
  logoUrl: string;
  /** Altura do banner em px; 0 = automática (padrão). Celular reduz via clamp. */
  bannerAlturaPx: number;
  /** Largura do banner em % da área (60–100); no celular fica total. */
  bannerLarguraPercentual: number;
  /** Textos do rodapé editáveis pela adm; vazio = sem endereço/horário inventado. */
  rodapeEndereco: string;
  rodapeHorario: string;
  rodapeTextoEntrega: string;
  /** Vitrine da página de início (faixa, banners, seções, selos). */
  vitrine: VitrineConfig;
  /** Rodapé configurável (os rodape* legados acima são mantidos). */
  rodape: RodapeConfig;
  /** Avisos ao cliente por e-mail (pedido registrado/status); padrão ligado. */
  notificacoesEmailAtivas: boolean;
  /** Avisos ao cliente por WhatsApp (WAHA); padrão ligado. */
  notificacoesWhatsappAtivas: boolean;
}

/** Cópia de segurança da restauração do Personalizar (só status, sem conteúdo). */
export interface StatusCopiaRestauracao {
  backupDisponivel: boolean;
  backupCriadoEm: string | null;
}

/** Resposta de restaurar padrão/desfazer: aparência aplicada + status da cópia. */
export interface ResultadoRestauracaoPersonalizar extends StatusCopiaRestauracao {
  appearance: Aparencia;
}

/** Editor visual (Fase 4, Rodada 4A): rascunho × publicado + histórico. */
export interface AlteracaoAreaAparencia {
  area: string;
  rotulo: string;
  alterada: boolean;
}
export interface RascunhoAparencia {
  appearance: Aparencia;
  authorId: number | null;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  alteracoes: AlteracaoAreaAparencia[];
}
export interface VersaoAparencia {
  id: number;
  authorId: number | null;
  authorName: string;
  origin: string;
  createdAt: string;
  atual: boolean;
}
export interface EditorAparencia {
  published: Aparencia;
  draft: RascunhoAparencia | null;
  alteracoes: AlteracaoAreaAparencia[];
  versions: VersaoAparencia[];
}
export interface ResultadoEditorAparencia {
  appearance: Aparencia;
  draft: RascunhoAparencia | null;
  alteracoes: AlteracaoAreaAparencia[];
  versions: VersaoAparencia[];
}

export interface ClienteResumo {
  id?: number;
  customerId?: number | null;
  clientUserId?: number | null;
  name: string;
  whatsapp: string;
  orders: number;
  totalCents: number;
  receivableCents: number;
  lastOrderAt: string;
}

export interface Notificacao {
  id: number;
  type: string;
  title: string;
  message: string;
  orderId: number | null;
  /** Destino interno ao tocar (ex.: pedido); pode vir nulo. */
  link: string | null;
  actorName: string;
  isRead: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface Resumo {
  totalOrders: number;
  totalSoldCents: number;
  receivableCents: number;
  overdue: number;
  byStatus: Record<string, number>;
  byProductionStatus: Record<string, number>;
  byPaymentStatus: Record<string, number>;
}

/** Resposta da busca de CEP (GET /api/cep/:cep). */
export interface EnderecoCep {
  cep: string;
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
  complemento: string;
}

/** Exportação/importação (Fase 4, Rodada 4B). */
export interface ItemPreviaImportacao {
  linha: number;
  nome: string;
  acao: 'criar' | 'atualizar' | 'recusar';
  produtoId: number | null;
  mudaPreco: boolean;
  motivos: string[];
}
export interface PreviaImportacaoProdutos {
  previewHash: string;
  total: number;
  criar: number;
  atualizar: number;
  recusar: number;
  mudamPreco: number;
  itens: ItemPreviaImportacao[];
}
export interface ResultadoImportacaoProdutos {
  total: number;
  criados: number;
  atualizados: number;
  recusados: number;
}
export interface ItemFeedOlx {
  productId: number;
  title: string;
  category: string;
  description: string;
  selected: boolean;
  active: boolean;
  included: boolean;
  reasons: string[];
  catalogPriceFromCents: number;
  feedPriceFromCents: number;
  priceUnit: string;
  photoUrl: string | null;
  productionDays: number;
  availability: string;
}
export interface PreviaFeedOlx {
  marketplace: string;
  generatedAt: string;
  previewHash: string;
  config: {
    adjustmentPercentX100: number;
    includedProductIds: number[];
    configured: boolean;
  };
  totals: { products: number; included: number; excluded: number };
  items: ItemFeedOlx[];
  includedItems: ItemFeedOlx[];
  excludedItems: ItemFeedOlx[];
  note: string;
}
export interface RegistroTransferenciaDados {
  id: number;
  direction: 'exportacao' | 'importacao' | string;
  entity: 'produtos' | 'pedidos' | 'clientes' | string;
  format: 'csv' | 'json' | string;
  actorId: number | null;
  actorName: string;
  filters: unknown;
  columns: unknown;
  rowCount: number;
  createdCount: number;
  updatedCount: number;
  rejectedCount: number;
  fileName: string;
  createdAt: string;
}

/** Integrações: webhooks e chaves de API (Fase 4, Rodada 4C). */
export type EventoWebhook =
  | 'order.created'
  | 'order.status_changed'
  | 'order.payment_confirmed'
  | 'order.ready'
  | 'order.delivered'
  | 'order.abandoned';
export type EscopoApi = 'produtos.ler' | 'pedidos.ler' | 'clientes.ler';
export interface WebhookIntegracao {
  id: number;
  name: string;
  url: string;
  events: EventoWebhook[];
  active: boolean;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}
export interface EntregaWebhook {
  id: number;
  endpointId: number;
  orderId: number | null;
  eventType: string;
  eventId: string;
  status: string;
  attempts: number;
  responseStatus: number | null;
  lastError: string | null;
  nextAttemptAt: string | null;
  createdAt: string;
  sentAt: string | null;
}
export interface ChaveApiIntegracao {
  id: number;
  name: string;
  prefix: string;
  scopes: EscopoApi[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdByName: string;
  createdAt: string;
}

/** Plano e licença local (Fase 5, Rodada 5C). */
export interface LimitesPlanoLicenca { teamUsers: number|null; ordersPerMonth: number|null; storageBytes: number|null; integrations: number|null }
export interface DefinicaoPlanoLicenca { plano: string; rotulo: string; recursos: string[]; limites: LimitesPlanoLicenca; suporte: string; descricao: string }
export interface StatusLicenca {
  license: {
    installationId: string; baseMode: string; hasLicense: boolean; signatureValid: boolean|null;
    publicKeyConfigured: boolean; licenseId: string|null; plan: string|null; startsAt: string|null;
    expiresAt: string|null; graceDays: number; graceEndsAt: string|null; importedAt: string|null;
    importedByName: string|null; state: string; contractedPlan: string; effectivePlan: string;
    effectivePlanLabel: string; effectiveFeatures: string[]; effectiveLimits: LimitesPlanoLicenca;
    support: string; daysToExpire: number|null; daysInGraceLeft: number|null; warnings: string[];
    readingAllowed: boolean; exportAllowed: boolean; existingOrdersAllowed: boolean; loginAllowed: boolean;
    renewal: { mode: string; instructions: string; exportPath: string };
  };
  plans: DefinicaoPlanoLicenca[];
  usage: { period: string; teamUsers: number; ordersThisMonth: number; ordersTotal: number; storageBytesApprox: number; integrations: number; products: number; approximate: boolean };
  history: { id: number; licenseId: string|null; plan: string|null; action: string; actorName: string; createdAt: string }[];
}

/** Operação comercial/LGPD/suporte/saída (Fase 5, Rodada 5E). */
export interface SuporteTemporario {
  id: number; supportName: string; supportContact: string; scope: string; reason: string;
  status: string; startsAt: string; expiresAt: string; revokedAt: string|null;
  lastUsedAt: string|null; useCount: number; grantedByName: string; createdAt: string;
}
export interface SaidaInstalacao {
  id: number; status: string; reason: string; requestedByName: string; requestedAt: string;
  downloadUntil: string; deletionNotBefore: string; exportedAt: string|null;
  exportCounts: Record<string, number>; exportSha256: string|null;
  checklist: Record<string, boolean>; checklistComplete: boolean;
  deletionConfirmedAt: string|null;
}
export interface StatusOperacao {
  terms: {
    draft: boolean; warning: string; controller: string; purposes: string[];
    retention: string; subprocessors: { name: string; use: string }[];
    rights: string; support: string; billing: string; exit: string;
  };
  installationId: string|null;
  supportGrants: SuporteTemporario[];
  exit: SaidaInstalacao|null;
  audit: { id: number; action: string; actorName: string; subjectId: number|null; createdAt: string }[];
}
