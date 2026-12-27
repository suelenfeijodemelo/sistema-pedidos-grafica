/**
 * status.ts — status, eixos, fluxo e prazo do pedido: fonte única da
 * tela e do servidor (Passo 12, Rodada 1).
 * Status fixos do pedido (os personalizados ficam em custom_statuses).
 */
import { hojeNaLoja } from './datas';
export const STATUS_FIXOS = [
  'orcamento_enviado',
  'pedido_em_verificacao',
  'arte_em_criacao',
  'arte_em_aprovacao',
  'arte_aprovada',
  'pagamento_pendente_aprovacao',
  'aguardando_pagamento',
  'pago_50',
  // Pagamento do sinal conferido pela equipe (etapa própria do fluxo,
  // depois de "Pago 50%") e confirmação do pagamento total, antes da
  // entrega. Os dois exibem "Pagamento confirmado"; são status
  // separados para a linha do tempo saber em qual ocorrência está.
  'pagamento_confirmado',
  'pago',
  'pagamento_confirmado_final',
  'em_producao',
  'pronto',
  'entregue',
  'cancelado',
] as const;
export type StatusFixo = (typeof STATUS_FIXOS)[number];

/**
 * Passo 8 (Rodada 1): produção e pagamento são acompanhamentos
 * INDEPENDENTES. Um pedido pode estar, ao mesmo tempo, "em produção"
 * (productionStatus) e "pago 50%" (paymentStatus), sem um esconder o
 * outro. A coluna antiga `status` continua gravada como projeção de
 * compatibilidade (filtros/notificações/clientes antigos), mas a fonte
 * da verdade passa a ser estes dois campos. Status personalizado é um
 * rótulo da equipe sobre a produção (customStatusId), sem apagar
 * nenhum dos dois eixos.
 */
export const STATUS_PRODUCAO = [
  'orcamento_enviado',
  'pedido_em_verificacao',
  'arte_em_criacao',
  'arte_em_aprovacao',
  'arte_aprovada',
  'em_producao',
  'pronto',
  'entregue',
  'cancelado',
] as const;
export type StatusProducao = (typeof STATUS_PRODUCAO)[number];

export const STATUS_PAGAMENTO = [
  'aguardando_pagamento',
  'pagamento_pendente_aprovacao',
  'pago_50',
  'pago',
] as const;
export type StatusPagamento = (typeof STATUS_PAGAMENTO)[number];

export const ehStatusProducao = (v: string): v is StatusProducao =>
  (STATUS_PRODUCAO as readonly string[]).includes(v);
export const ehStatusPagamento = (v: string): v is StatusPagamento =>
  (STATUS_PAGAMENTO as readonly string[]).includes(v);

/** Rótulos em pt-BR de cada status fixo (e do efetivo 'atrasado'). */
export const ROTULOS_STATUS: Record<string, string> = {
  orcamento_enviado: 'Orçamento enviado',
  pedido_em_verificacao: 'Pedido em verificação',
  arte_em_criacao: 'Arte em processo de criação',
  arte_em_aprovacao: 'Arte em aprovação',
  arte_aprovada: 'Arte aprovada',
  pagamento_pendente_aprovacao: 'Pagamento pendente de aprovação',
  aguardando_pagamento: 'Aguardando pagamento',
  pago_50: 'Pago 50%',
  pagamento_confirmado: 'Pagamento confirmado',
  pago: 'Pago',
  pagamento_confirmado_final: 'Pagamento confirmado',
  em_producao: 'Em produção',
  pronto: 'Pronto',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
  atrasado: 'Atrasado',
};

export function rotuloStatusFixo(status: string): string {
  return ROTULOS_STATUS[status] ?? status;
}

/**
 * Responsável por etapa (Fase 1, Rodada 7): etapas internas de trabalho
 * da equipe, sem mudar os status/fluxo que o cliente vê. Pagamento é uma
 * etapa paralela porque o eixo de pagamento anda junto com a produção.
 */
export const ETAPAS_RESPONSAVEL_PEDIDO = [
  'atendimento_verificacao',
  'arte',
  'producao',
  'entrega',
  'pagamento',
] as const;
export type EtapaResponsavelPedido = (typeof ETAPAS_RESPONSAVEL_PEDIDO)[number];
export const ROTULOS_ETAPA_RESPONSAVEL: Record<EtapaResponsavelPedido, string> = {
  atendimento_verificacao: 'Atendimento/verificação',
  arte: 'Arte',
  producao: 'Produção',
  entrega: 'Entrega',
  pagamento: 'Pagamento',
};
export const ehEtapaResponsavelPedido = (v: string): v is EtapaResponsavelPedido =>
  (ETAPAS_RESPONSAVEL_PEDIDO as readonly string[]).includes(v);
export const rotuloEtapaResponsavel = (etapa: string): string =>
  ROTULOS_ETAPA_RESPONSAVEL[etapa as EtapaResponsavelPedido] ?? etapa;

/** Etapa interna correspondente ao status de produção; cancelado não tem atual. */
export function etapaResponsavelDaProducao(
  productionStatus: string,
): EtapaResponsavelPedido | null {
  switch (productionStatus) {
    case 'orcamento_enviado':
    case 'pedido_em_verificacao':
      return 'atendimento_verificacao';
    case 'arte_em_criacao':
    case 'arte_em_aprovacao':
    case 'arte_aprovada':
      return 'arte';
    case 'em_producao':
      return 'producao';
    case 'pronto':
    case 'entregue':
      return 'entrega';
    default:
      return null;
  }
}

/**
 * Pedido encerrado não volta de etapa por ação de arte: entregue e
 * cancelado são estados finais do fluxo. Reabrir, se um dia for
 * necessário, precisa ser uma ação explícita da equipe — nunca efeito
 * colateral de aprovar ou contratar arte.
 */
export function pedidoEncerrado(status: string): boolean {
  return status === 'entregue' || status === 'cancelado';
}

/**
 * Fluxo do pedido (etapas exibidas para equipe e cliente), conforme a
 * arte foi contratada ou não — fluxo oficial da dona:
 * - sem criação de arte: aguardando pagamento -> pago 50% -> pagamento
 *   confirmado -> pedido em verificação -> em produção -> pronto ->
 *   pago -> pagamento confirmado -> entregue;
 * - com criação de arte: aguardando pagamento -> pago 50% -> pagamento
 *   confirmado -> pedido em verificação -> arte em processo de criação ->
 *   arte em aprovação -> arte aprovada -> em produção -> pronto -> pago ->
 *   pagamento confirmado -> entregue. Com arte contratada, o pedido
 *   NASCE em "pedido em verificação" (etapa 4, logo depois da etapa 3
 *   "pagamento confirmado"), independente do valor pago.
 * O prazo de produção só conta após a aprovação da arte E a
 * confirmação do pagamento (mínimo de 50%).
 */
export const FLUXO_SEM_CRIACAO_ARTE = [
  'aguardando_pagamento',
  'pago_50',
  'pagamento_confirmado',
  'pedido_em_verificacao',
  'em_producao',
  'pronto',
  'pago',
  'pagamento_confirmado_final',
  'entregue',
] as const;
export const FLUXO_COM_CRIACAO_ARTE = [
  'aguardando_pagamento',
  'pago_50',
  'pagamento_confirmado',
  'pedido_em_verificacao',
  'arte_em_criacao',
  'arte_em_aprovacao',
  'arte_aprovada',
  'em_producao',
  'pronto',
  'pago',
  'pagamento_confirmado_final',
  'entregue',
] as const;

export interface EtapaFluxo {
  status: string;
  label: string;
}
export interface FluxoPedido {
  comCriacaoArte: boolean;
  steps: EtapaFluxo[];
  currentStep: number | null;
}

/** Etapas do fluxo (status + rótulo) conforme a opção de arte do pedido. */
export function etapasFluxo(artOption?: string | null): EtapaFluxo[] {
  const fluxo = artOption === 'contratar' ? FLUXO_COM_CRIACAO_ARTE : FLUXO_SEM_CRIACAO_ARTE;
  return fluxo.map((status) => ({ status, label: rotuloStatusFixo(status) }));
}

/**
 * Em qual etapa do fluxo o pedido está (índice em `etapasFluxo`), ou null
 * quando está fora do fluxo (cancelado, atrasado, status personalizado ou
 * desconhecido). Status legados/fora do fluxo escolhido apontam para a
 * etapa equivalente mais próxima já alcançada:
 * - pagamento_pendente_aprovacao/orcamento_enviado -> aguardando pagamento;
 * - arte em criação/aprovação/aprovada no fluxo sem arte -> verificação
 *   (última etapa antes da produção);
 * - 'pago' antes da arte aprovada (pagou tudo no início) -> etapa de
 *   verificação/criação, nunca a etapa "Pago" perto da entrega.
 */
export function etapaFluxo(
  status: string,
  artOption?: string | null,
  aprovado = false,
): number | null {
  if (!status || status === 'cancelado' || status === 'atrasado' || status.startsWith('custom:')) {
    return null;
  }
  const comArte = artOption === 'contratar';
  const fluxo: readonly string[] = comArte ? FLUXO_COM_CRIACAO_ARTE : FLUXO_SEM_CRIACAO_ARTE;
  if (status === 'pago' && !aprovado) {
    // Pago tudo no início: com arte contratada o pedido fica na
    // verificação (etapa 4); sem arte, idem.
    return fluxo.indexOf('pedido_em_verificacao');
  }
  const direto = fluxo.indexOf(status);
  if (direto >= 0) return direto;
  const equivalente: Record<string, string> = {
    pagamento_pendente_aprovacao: 'aguardando_pagamento',
    orcamento_enviado: 'aguardando_pagamento',
    arte_em_criacao: 'pedido_em_verificacao',
    arte_em_aprovacao: 'pedido_em_verificacao',
    arte_aprovada: 'pedido_em_verificacao',
  };
  const alvo = equivalente[status];
  const indice = alvo ? fluxo.indexOf(alvo) : -1;
  return indice >= 0 ? indice : null;
}

/** Fluxo completo do pedido para o DTO (etapas + etapa atual). */
export function fluxoPedido(pedido: {
  status: string;
  productionStatus?: string | null;
  paymentStatus?: string | null;
  customStatusId: number | null;
  artOption?: string | null;
  approvedAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
}): FluxoPedido {
  return {
    comCriacaoArte: pedido.artOption === 'contratar',
    steps: etapasFluxo(pedido.artOption),
    // Linha do tempo montada a partir dos DOIS eixos (produção +
    // pagamento + confirmações), mantendo as 9/12 etapas de sempre.
    currentStep: etapaFluxoEixos(pedido),
  };
}

/**
 * O pagamento (mínimo de 50%) já foi confirmado pela equipe? Vale o
 * carimbo `paymentConfirmedAt` ou, em pedido antigo sem carimbo, um
 * status que só existe depois da confirmação. 'pago_50'/'pago' sozinhos
 * NÃO confirmam: são o cliente dizendo que pagou; a equipe confirma.
 */
export function pagamentoConfirmado(pedido: {
  status: string;
  productionStatus?: string | null;
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
}): boolean {
  if (pedido.paymentConfirmedAt || pedido.paymentFinalConfirmedAt) return true;
  // Arte em criação/aprovação/aprovada NÃO inferem confirmação: a arte
  // pode andar antes de a equipe confirmar o sinal. Produção/pronto/
  // entregue só existem depois da confirmação (trava do service).
  if (['em_producao', 'pronto', 'entregue'].includes(pedido.productionStatus ?? '')) return true;
  return [
    'pagamento_confirmado',
    'em_producao',
    'pronto',
    'pagamento_confirmado_final',
    'entregue',
  ].includes(pedido.status);
}

/** Estado do prazo de produção (arte aprovada + pagamento confirmado). */
export type EstadoPrazo =
  | 'aguardando_aprovacao_arte'
  | 'aguardando_confirmacao_pagamento'
  | 'contando'
  | 'entregue'
  | 'cancelado';

export function estadoPrazo(pedido: {
  status: string;
  productionStatus?: string | null;
  approvedAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
}): EstadoPrazo {
  const producao = pedido.productionStatus || pedido.status;
  if (producao === 'cancelado') return 'cancelado';
  if (producao === 'entregue') return 'entregue';
  if (!pedido.approvedAt) return 'aguardando_aprovacao_arte';
  if (!pagamentoConfirmado(pedido)) return 'aguardando_confirmacao_pagamento';
  return 'contando';
}

/**
 * "Hoje" para prazo/atrasado segue o fuso da instalação
 * (Passo 9): às 21h30 locais o UTC já virou o dia, mas na loja
 * ainda é o mesmo dia — o pedido não fica atrasado antes da hora.
 */
export function hojeISO(agora = new Date(), fuso?: string | null): string {
  return hojeNaLoja(agora, fuso);
}

/**
 * Status exibido na tela. Passou do prazo e não entregou/cancelou => "atrasado",
 * sem apagar o status real guardado no banco. O prazo só conta depois da
 * arte aprovada E da confirmação do pagamento: sem as duas, o pedido
 * nunca aparece atrasado, mesmo com dueDate antigo (legado) vencido.
 */
export function statusEfetivo(
  pedido: {
    status: string;
    productionStatus?: string | null;
    paymentStatus?: string | null;
    customStatusId: number | null;
    dueDate: string | null;
    approvedAt?: string | null;
    paymentConfirmedAt?: string | null;
    paymentFinalConfirmedAt?: string | null;
  },
  hoje: string = hojeISO(),
): string {
  if (
    estadoPrazo(pedido) === 'contando' &&
    pedido.dueDate &&
    pedido.dueDate < hoje &&
    (pedido.productionStatus || pedido.status) !== 'entregue' &&
    (pedido.productionStatus || pedido.status) !== 'cancelado'
  ) {
    return 'atrasado';
  }
  if (pedido.customStatusId) return `custom:${pedido.customStatusId}`;
  // Eixo de produção manda na exibição quando já avançou; antes disso
  // (orçamento) quem aparece é o eixo de pagamento/confirmação legado.
  const producao = pedido.productionStatus;
  if (producao && producao !== 'orcamento_enviado') {
    if (producao === 'pronto' && pedido.paymentStatus === 'pago' && !pedido.paymentFinalConfirmedAt)
      return 'pago';
    if (producao === 'pedido_em_verificacao' && pedido.paymentStatus === 'pago') return 'pago';
    return producao;
  }
  return pedido.status;
}

export interface OpcoesStatusInicial {
  /** '' | 'enviar' | 'contratar' (criação de arte contratada). */
  artOption?: string | null;
  /** '' (manual) | 'pago_50' | 'pago'. */
  paidOption?: string | null;
  /** Pagamento único (parcela única): tudo na 1ª entrada. */
  singlePayment?: boolean;
  /** Valor da 1ª entrada já calculado (centavos). */
  entry1AmountCents: number;
  totalCents: number;
  /**
   * Passo 8, Rodada 2: soma dos pagamentos CONFIRMADOS. Quando vem
   * informada, ela manda no status — opção travada ou valor informado
   * pelo cliente (pendente) nunca marca como pago sozinho.
   */
  confirmedCents?: number;
  /** Valor informado aguardando confirmação (não conta como pago). */
  pendingCents?: number;
}

/**
 * Status com que o pedido NASCE (fluxo da dona, começando em
 * "Aguardando pagamento") — precedência:
 * 1. contratou a criação da arte => 'pedido_em_verificacao' SEMPRE,
 *    independente do valor pago (50%, pago total ou valor manual/zerado):
 *    é a etapa 4 do fluxo com arte, logo depois da etapa 3 "pagamento
 *    confirmado" e antes de "arte em processo de criação". Vale para
 *    todos os perfis (cliente, atendente, designer e administradora);
 * 2. pago / parcela única / 1ª entrada cobre o total => 'pago';
 * 3. sinal travado de 50% => 'pago_50';
 * 4. valor manual zerado ou parcial abaixo de 50% do total =>
 *    'pagamento_pendente_aprovacao' (decisão da dona em 14/12/2026,
 *    docs/REGRAS.md regra 18);
 * 5. valor manual de 50% ou mais (sem travar a opção) =>
 *    'pedido_em_verificacao' (a equipe confere o valor/comprovante).
 * 'aguardando_pagamento' continua sendo a 1ª etapa do fluxo exibido e
 * status válido para pedidos antigos/ajuste da equipe; o manual abaixo
 * do sinal mínimo nasce aguardando a aprovação do pagamento.
 */
export function statusInicialPedido(op: OpcoesStatusInicial): StatusFixo {
  if (op.artOption === 'contratar') {
    return 'pedido_em_verificacao';
  }
  // Rodada 2: com a soma confirmada conhecida, só ela marca pago.
  // Cliente informando 50%/100% nasce pendente até a equipe confirmar.
  if (op.confirmedCents !== undefined) {
    if (op.totalCents > 0 && op.confirmedCents >= op.totalCents) return 'pago';
    if (op.totalCents > 0 && op.confirmedCents * 2 >= op.totalCents) {
      // Manual confirmado de 50%+ (sem opção travada) entra em
      // verificação p/ a equipe conferir; opção travada da equipe
      // aparece como Pago 50%.
      return op.paidOption === 'pago_50' || op.singlePayment ? 'pago_50' : 'pedido_em_verificacao';
    }
    return 'pagamento_pendente_aprovacao';
  }
  const pagoTotal =
    op.paidOption === 'pago' ||
    op.singlePayment === true ||
    (op.totalCents > 0 && op.entry1AmountCents >= op.totalCents);
  const sinalMinimo =
    pagoTotal ||
    op.paidOption === 'pago_50' ||
    (op.totalCents > 0 && op.entry1AmountCents * 2 >= op.totalCents);
  if (pagoTotal) return 'pago';
  if (op.paidOption === 'pago_50') return 'pago_50';
  if (!sinalMinimo) return 'pagamento_pendente_aprovacao';
  return 'pedido_em_verificacao';
}

/**
 * Status de pagamento calculado SOMENTE da soma confirmada
 * (Passo 8, Rodada 2): total confirmado = pago; 50% ou mais = pago
 * 50%; confirmado abaixo do sinal, valor pendente informado ou manual
 * zerado = pagamento pendente de aprovação; nada consta = aguardando.
 */
export function statusPagamentoPorConfirmado(op: {
  totalCents: number;
  confirmedCents: number;
  pendingCents?: number;
  manualZeradoPendente?: boolean;
  /** Preserva pendente/aguardando de pedido antigo sem pagamento. */
  statusAtual?: string | null;
}): StatusPagamento {
  const total = Math.max(0, op.totalCents);
  const confirmado = Math.max(0, op.confirmedCents);
  if (total > 0 && confirmado >= total) return 'pago';
  if (total > 0 && confirmado * 2 >= total) return 'pago_50';
  if (
    confirmado > 0 ||
    (op.pendingCents ?? 0) > 0 ||
    op.manualZeradoPendente ||
    op.statusAtual === 'pagamento_pendente_aprovacao'
  )
    return 'pagamento_pendente_aprovacao';
  return 'aguardando_pagamento';
}

/** Status de pagamento derivado dos valores registrados (centavos). */
export function statusPagamentoPorValores(op: {
  totalCents: number;
  entry1AmountCents: number;
  entry2AmountCents?: number;
  paidOption?: string | null;
  singlePayment?: boolean;
  /** Manual zerado nasce pendente de aprovação (regra 18), não aguardando. */
  manualZeradoPendente?: boolean;
}): StatusPagamento {
  const total = op.totalCents;
  if (
    op.paidOption === 'pago' ||
    op.singlePayment === true ||
    (total > 0 && op.entry1AmountCents >= total)
  )
    return 'pago';
  if (op.paidOption === 'pago_50' || (total > 0 && op.entry1AmountCents * 2 >= total))
    return 'pago_50';
  if (op.entry1AmountCents > 0 || op.manualZeradoPendente) return 'pagamento_pendente_aprovacao';
  return 'aguardando_pagamento';
}

export interface StatusIniciaisPedido {
  productionStatus: StatusProducao;
  paymentStatus: StatusPagamento;
  /** Projeção legada gravada na coluna `status` (compatibilidade). */
  status: StatusFixo;
}

/**
 * Eixos com que o pedido NASCE. Produção começa em orçamento enviado
 * (ainda não entrou em verificação) ou direto em verificação quando a
 * regra manda: arte contratada sempre (independente do valor pago) e
 * valor manual de 50% ou mais registrado pela equipe. Pagamento nasce
 * pelo valor: pago, pago 50% ou pendente de aprovação (manual zerado
 * ou abaixo de 50% — regra 18).
 */
export function statusesIniciaisPedido(
  op: OpcoesStatusInicial & { equipeConfirmouPagamento?: boolean },
): StatusIniciaisPedido {
  const paymentStatus =
    op.confirmedCents !== undefined
      ? statusPagamentoPorConfirmado({
          totalCents: op.totalCents,
          confirmedCents: op.confirmedCents,
          pendingCents: op.pendingCents,
          manualZeradoPendente: true,
        })
      : statusPagamentoPorValores({
          totalCents: op.totalCents,
          entry1AmountCents: op.entry1AmountCents,
          paidOption: op.paidOption,
          singlePayment: op.singlePayment,
          manualZeradoPendente: true,
        });
  const baseSinal = op.confirmedCents ?? op.entry1AmountCents;
  const manualSinal =
    !op.paidOption && !op.singlePayment && op.totalCents > 0 && baseSinal * 2 >= op.totalCents;
  const productionStatus: StatusProducao =
    op.artOption === 'contratar' ||
    manualSinal ||
    (paymentStatus === 'pago' && op.equipeConfirmouPagamento)
      ? 'pedido_em_verificacao'
      : 'orcamento_enviado';
  return { productionStatus, paymentStatus, status: statusInicialPedido(op) };
}

/**
 * Conversão determinística do status único antigo para os dois eixos
 * (migration V13; esta função é o espelho testável do SQL):
 * - status de produção antigo vira productionStatus; o pagamento é
 *   derivado dos valores/carimbos (pago se 1ª entrada cobre o total ou
 *   confirmação final; pago 50% se sinal registrado/confirmado ou
 *   produção já passou da trava; pendente se há valor abaixo do sinal;
 *   aguardando se nada consta);
 * - status de pagamento antigo vira paymentStatus e a produção fica em
 *   orçamento enviado (ainda não entrou em verificação), exceto "pago"
 *   com arte aprovada, que já estava pronto aguardando a confirmação
 *   final;
 * - pagamento confirmado (sinal) => produção em orçamento, pagamento
 *   pago 50% (ou pago, se o total já consta); confirmação final =>
 *   produção pronto, pagamento pago;
 * - verificação mantém a produção e deriva o pagamento (zerado vira
 *   pendente de aprovação: arte contratada/manual aguardando conferência);
 * - cancelado/entregue mantêm a produção e derivam o pagamento dos
 *   valores, sem inventar pagamento que não consta.
 * Nenhum histórico é apagado: a coluna `status` antiga é preservada.
 */
export function migrarStatusLegado(pedido: {
  status: string;
  totalCents?: number;
  entry1AmountCents?: number;
  entry2AmountCents?: number;
  paidOption?: string | null;
  approvedAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
}): { productionStatus: StatusProducao; paymentStatus: StatusPagamento } {
  const total = pedido.totalCents ?? 0;
  const entrada1 = pedido.entry1AmountCents ?? 0;
  const derivado = (): StatusPagamento => {
    if (
      pedido.paymentFinalConfirmedAt ||
      pedido.paidOption === 'pago' ||
      (total > 0 && entrada1 >= total)
    )
      return 'pago';
    if (
      pedido.paymentConfirmedAt ||
      pedido.paidOption === 'pago_50' ||
      (total > 0 && entrada1 * 2 >= total) ||
      ['em_producao', 'pronto', 'entregue', 'pagamento_confirmado'].includes(pedido.status)
    )
      return 'pago_50';
    if (entrada1 > 0) return 'pagamento_pendente_aprovacao';
    return 'aguardando_pagamento';
  };
  switch (pedido.status) {
    case 'aguardando_pagamento':
    case 'pagamento_pendente_aprovacao':
    case 'pago_50':
      return { productionStatus: 'orcamento_enviado', paymentStatus: pedido.status };
    case 'pago':
      return {
        productionStatus: pedido.approvedAt ? 'pronto' : 'orcamento_enviado',
        paymentStatus: 'pago',
      };
    case 'pagamento_confirmado':
      return {
        productionStatus: 'orcamento_enviado',
        paymentStatus: derivado() === 'pago' ? 'pago' : 'pago_50',
      };
    case 'pagamento_confirmado_final':
      return { productionStatus: 'pronto', paymentStatus: 'pago' };
    case 'pedido_em_verificacao': {
      const pagamento = derivado();
      return {
        productionStatus: 'pedido_em_verificacao',
        paymentStatus:
          pagamento === 'aguardando_pagamento' ? 'pagamento_pendente_aprovacao' : pagamento,
      };
    }
    default:
      if (ehStatusProducao(pedido.status)) {
        return { productionStatus: pedido.status, paymentStatus: derivado() };
      }
      return { productionStatus: 'orcamento_enviado', paymentStatus: derivado() };
  }
}

/** Eixos do pedido, derivando do legado quando a linha ainda não tem os campos. */
export function eixosDoPedido(pedido: {
  status: string;
  productionStatus?: string | null;
  paymentStatus?: string | null;
  totalCents?: number;
  entry1AmountCents?: number;
  entry2AmountCents?: number;
  paidOption?: string | null;
  approvedAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
}): { productionStatus: StatusProducao; paymentStatus: StatusPagamento } {
  if (
    pedido.productionStatus &&
    ehStatusProducao(pedido.productionStatus) &&
    pedido.paymentStatus &&
    ehStatusPagamento(pedido.paymentStatus)
  ) {
    return {
      productionStatus: pedido.productionStatus,
      paymentStatus: pedido.paymentStatus,
    };
  }
  return migrarStatusLegado(pedido);
}

/**
 * Etapa atual da linha do tempo (9/12 etapas) montada dos dois eixos:
 * produção avançada manda; pronto + pago é a etapa "Pago"; confirmação
 * final é a etapa própria antes da entrega; antes da verificação quem
 * manda é o pagamento (aguardando/pendente, pago 50%, confirmado).
 */
export function etapaFluxoEixos(pedido: {
  status: string;
  productionStatus?: string | null;
  paymentStatus?: string | null;
  customStatusId?: number | null;
  artOption?: string | null;
  approvedAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
  totalCents?: number;
  entry1AmountCents?: number;
  paidOption?: string | null;
}): number | null {
  if (pedido.customStatusId) return null;
  const { productionStatus: producao, paymentStatus: pagamento } = eixosDoPedido(pedido);
  if (producao === 'cancelado') return null;
  const comArte = pedido.artOption === 'contratar';
  const fluxo: readonly string[] = comArte ? FLUXO_COM_CRIACAO_ARTE : FLUXO_SEM_CRIACAO_ARTE;
  const indice = (chave: string) => {
    const i = fluxo.indexOf(chave);
    return i >= 0 ? i : null;
  };
  if (producao === 'entregue') return indice('entregue');
  // Confirmação do sinal é etapa própria da linha do tempo, mesmo com
  // a arte já aprovada (comportamento anterior preservado).
  if (
    pedido.status === 'pagamento_confirmado' &&
    !['em_producao', 'pronto', 'cancelado'].includes(producao)
  )
    return indice('pagamento_confirmado');
  if (pedido.paymentFinalConfirmedAt || pedido.status === 'pagamento_confirmado_final')
    return indice('pagamento_confirmado_final');
  if (producao === 'pronto') return indice(pagamento === 'pago' ? 'pago' : 'pronto');
  if (producao === 'em_producao') return indice('em_producao');
  if (
    producao === 'arte_em_criacao' ||
    producao === 'arte_em_aprovacao' ||
    producao === 'arte_aprovada'
  )
    return comArte ? indice(producao) : indice('pedido_em_verificacao');
  if (producao === 'pedido_em_verificacao') return indice('pedido_em_verificacao');
  // Orçamento enviado: ainda não entrou em verificação.
  if (pedido.status === 'pagamento_confirmado') return indice('pagamento_confirmado');
  if (pagamento === 'pago') return indice('pedido_em_verificacao');
  if (pagamento === 'pago_50') return indice('pago_50');
  return indice('aguardando_pagamento');
}

/**
 * Projeção legada (`status`) a partir dos eixos, para compatibilidade:
 * produção avançada aparece; pronto/verificação com pagamento total
 * aparece "Pago"; antes da verificação aparece o pagamento. As etapas
 * de confirmação (pagamento_confirmado/final) continuam gravadas pelo
 * service quando a equipe confirma, sem apagar os eixos.
 */
export function statusLegadoDosEixos(
  productionStatus: StatusProducao,
  paymentStatus: StatusPagamento,
): StatusFixo {
  if (productionStatus === 'orcamento_enviado') return paymentStatus;
  if (
    (productionStatus === 'pronto' || productionStatus === 'pedido_em_verificacao') &&
    paymentStatus === 'pago'
  )
    return 'pago';
  return productionStatus;
}

/**
 * Status simplificado do cliente (Fase 2, item 4.3): a equipe continua
 * vendo os eixos detalhados e o status personalizado; o cliente vê só
 * Recebido -> Arte -> Produção -> Pronto -> Entregue, com o pagamento
 * em selo separado. O nome de um status personalizado nunca vaza aqui:
 * vale sempre o eixo de produção que está por baixo dele.
 */
export const STATUS_CLIENTE = [
  'recebido',
  'arte',
  'producao',
  'pronto',
  'entregue',
  'cancelado',
] as const;
export type StatusClienteChave = (typeof STATUS_CLIENTE)[number];

export const ETAPAS_STATUS_CLIENTE = [
  { key: 'recebido', label: 'Recebido' },
  { key: 'arte', label: 'Arte' },
  { key: 'producao', label: 'Produção' },
  { key: 'pronto', label: 'Pronto' },
  { key: 'entregue', label: 'Entregue' },
] as const;

export type PagamentoClienteChave =
  'aguardando_pagamento' | 'pagamento_em_conferencia' | 'sinal_confirmado' | 'pago';

export interface StatusCliente {
  key: StatusClienteChave;
  label: string;
  detail: string;
  steps: Array<{ key: string; label: string }>;
  currentStep: number | null;
  paymentKey: PagamentoClienteChave;
  paymentLabel: string;
  delayed: boolean;
}

const MAPA_STATUS_CLIENTE: Record<
  StatusProducao,
  { key: StatusClienteChave; label: string; detail: string; currentStep: number | null }
> = {
  orcamento_enviado: {
    key: 'recebido',
    label: 'Recebido',
    detail: 'Orçamento enviado',
    currentStep: 0,
  },
  pedido_em_verificacao: {
    key: 'recebido',
    label: 'Recebido',
    detail: 'Em verificação pela equipe',
    currentStep: 0,
  },
  arte_em_criacao: { key: 'arte', label: 'Arte', detail: 'Arte em criação', currentStep: 1 },
  arte_em_aprovacao: {
    key: 'arte',
    label: 'Arte',
    detail: 'Aguardando sua aprovação',
    currentStep: 1,
  },
  arte_aprovada: {
    key: 'arte',
    label: 'Arte',
    detail: 'Arte aprovada, aguardando produção',
    currentStep: 1,
  },
  em_producao: { key: 'producao', label: 'Produção', detail: 'Em produção', currentStep: 2 },
  pronto: {
    key: 'pronto',
    label: 'Pronto',
    detail: 'Pronto para retirada/entrega',
    currentStep: 3,
  },
  entregue: { key: 'entregue', label: 'Entregue', detail: 'Entregue', currentStep: 4 },
  // Cancelado fica fora da linha do tempo (currentStep nulo).
  cancelado: {
    key: 'cancelado',
    label: 'Cancelado',
    detail: 'Pedido cancelado',
    currentStep: null,
  },
};

/** Grupo simplificado de um status de produção (filtro do cliente). */
export function statusClienteDaProducao(productionStatus: string): StatusClienteChave | null {
  return ehStatusProducao(productionStatus) ? MAPA_STATUS_CLIENTE[productionStatus].key : null;
}

/** Produções que pertencem a um grupo do filtro simplificado. */
export function producoesDoStatusCliente(key: string): StatusProducao[] {
  return STATUS_PRODUCAO.filter((producao) => MAPA_STATUS_CLIENTE[producao].key === key);
}

export const ehStatusCliente = (v: string): v is StatusClienteChave =>
  (STATUS_CLIENTE as readonly string[]).includes(v);

/**
 * Selo de pagamento do cliente. Quando as somas reais vêm informadas,
 * elas mandam: confirmado abaixo de 50% nunca vira "sinal confirmado"
 * por causa de um eixo legado, e valor pendente é "em conferência".
 */
export function pagamentoCliente(pedido: {
  paymentStatus?: string | null;
  totalCents?: number;
  confirmedCents?: number;
  pendingCents?: number;
}): { key: PagamentoClienteChave; label: string } {
  const total = Math.max(0, pedido.totalCents ?? 0);
  if (pedido.confirmedCents !== undefined || pedido.pendingCents !== undefined) {
    const confirmado = Math.max(0, pedido.confirmedCents ?? 0);
    const pendente = Math.max(0, pedido.pendingCents ?? 0);
    if (total > 0 && confirmado >= total) return { key: 'pago', label: 'Pago' };
    if (total > 0 && confirmado * 2 >= total)
      return { key: 'sinal_confirmado', label: 'Sinal de 50% confirmado' };
    if (confirmado > 0 || pendente > 0 || pedido.paymentStatus === 'pagamento_pendente_aprovacao')
      return { key: 'pagamento_em_conferencia', label: 'Pagamento em conferência' };
    return { key: 'aguardando_pagamento', label: 'Aguardando pagamento' };
  }
  switch (pedido.paymentStatus) {
    case 'pago':
      return { key: 'pago', label: 'Pago' };
    case 'pago_50':
      return { key: 'sinal_confirmado', label: 'Sinal de 50% confirmado' };
    case 'pagamento_pendente_aprovacao':
      return { key: 'pagamento_em_conferencia', label: 'Pagamento em conferência' };
    default:
      return { key: 'aguardando_pagamento', label: 'Aguardando pagamento' };
  }
}

/** Status simplificado completo p/ DTO, tela, orçamento e mensagens. */
export function statusCliente(
  pedido: {
    status: string;
    productionStatus?: string | null;
    paymentStatus?: string | null;
    customStatusId?: number | null;
    dueDate?: string | null;
    approvedAt?: string | null;
    paymentConfirmedAt?: string | null;
    paymentFinalConfirmedAt?: string | null;
    totalCents?: number;
    entry1AmountCents?: number;
    paidOption?: string | null;
    confirmedCents?: number;
    pendingCents?: number;
  },
  hoje: string = hojeISO(),
): StatusCliente {
  const { productionStatus, paymentStatus } = eixosDoPedido(pedido);
  const base = MAPA_STATUS_CLIENTE[productionStatus];
  const pagamento = pagamentoCliente({ ...pedido, paymentStatus });
  // Atrasado é aviso, não etapa: a etapa continua sendo a produção.
  const delayed =
    statusEfetivo(
      {
        ...pedido,
        productionStatus,
        paymentStatus,
        customStatusId: null,
        dueDate: pedido.dueDate ?? null,
      },
      hoje,
    ) === 'atrasado';
  return {
    ...base,
    steps: ETAPAS_STATUS_CLIENTE.map((etapa) => ({ ...etapa })),
    paymentKey: pagamento.key,
    paymentLabel: pagamento.label,
    delayed,
  };
}
