/** Status fixos do pedido (os personalizados ficam em custom_statuses). */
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
  customStatusId: number | null;
  artOption?: string | null;
  approvedAt?: string | null;
}): FluxoPedido {
  const statusAtual = pedido.customStatusId ? `custom:${pedido.customStatusId}` : pedido.status;
  return {
    comCriacaoArte: pedido.artOption === 'contratar',
    steps: etapasFluxo(pedido.artOption),
    currentStep: etapaFluxo(statusAtual, pedido.artOption, Boolean(pedido.approvedAt)),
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
  paymentConfirmedAt?: string | null;
}): boolean {
  if (pedido.paymentConfirmedAt) return true;
  // Arte em criação/aprovação/aprovada NÃO inferem confirmação: no
  // fluxo novo a arte pode andar antes de a equipe confirmar o sinal
  // (pedidos antigos foram carimbados na migration V9).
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
  approvedAt?: string | null;
  paymentConfirmedAt?: string | null;
}): EstadoPrazo {
  if (pedido.status === 'cancelado') return 'cancelado';
  if (pedido.status === 'entregue') return 'entregue';
  if (!pedido.approvedAt) return 'aguardando_aprovacao_arte';
  if (!pagamentoConfirmado(pedido)) return 'aguardando_confirmacao_pagamento';
  return 'contando';
}

export function hojeISO(agora = new Date()): string {
  return agora.toISOString().slice(0, 10);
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
    customStatusId: number | null;
    dueDate: string | null;
    approvedAt?: string | null;
    paymentConfirmedAt?: string | null;
  },
  hoje: string = hojeISO(),
): string {
  if (
    estadoPrazo(pedido) === 'contando' &&
    pedido.dueDate &&
    pedido.dueDate < hoje &&
    pedido.status !== 'entregue' &&
    pedido.status !== 'cancelado'
  ) {
    return 'atrasado';
  }
  return pedido.customStatusId ? `custom:${pedido.customStatusId}` : pedido.status;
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
  const pagoTotal =
    op.paidOption === 'pago' ||
    op.singlePayment === true ||
    (op.totalCents > 0 && op.entry1AmountCents >= op.totalCents);
  const sinalMinimo =
    pagoTotal ||
    op.paidOption === 'pago_50' ||
    (op.totalCents > 0 && op.entry1AmountCents * 2 >= op.totalCents);
  if (op.artOption === 'contratar') {
    return 'pedido_em_verificacao';
  }
  if (pagoTotal) return 'pago';
  if (op.paidOption === 'pago_50') return 'pago_50';
  if (!sinalMinimo) return 'pagamento_pendente_aprovacao';
  return 'pedido_em_verificacao';
}
