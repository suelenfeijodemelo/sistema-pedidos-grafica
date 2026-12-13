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
  'pago',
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
  pago: 'Pago',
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
 * Fluxo do pedido (etapas exibidas para equipe e cliente), conforme a
 * arte foi contratada ou não:
 * - sem criação de arte: pagamento -> verificação -> produção -> pronto
 *   -> pago -> entregue;
 * - com criação de arte: pagamento -> arte em criação -> arte em
 *   aprovação -> arte aprovada -> produção -> pronto -> pago -> entregue.
 * O prazo de entrega só começa a contar na aprovação da arte.
 */
export const FLUXO_SEM_CRIACAO_ARTE = [
  'aguardando_pagamento',
  'pago_50',
  'pedido_em_verificacao',
  'em_producao',
  'pronto',
  'pago',
  'entregue',
] as const;
export const FLUXO_COM_CRIACAO_ARTE = [
  'aguardando_pagamento',
  'pago_50',
  'arte_em_criacao',
  'arte_em_aprovacao',
  'arte_aprovada',
  'em_producao',
  'pronto',
  'pago',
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
 * - pedido_em_verificacao no fluxo com arte -> pago 50% (etapa anterior);
 * - arte em criação/aprovação/aprovada no fluxo sem arte -> verificação
 *   (última etapa antes da produção).
 */
export function etapaFluxo(status: string, artOption?: string | null): number | null {
  if (!status || status === 'cancelado' || status === 'atrasado' || status.startsWith('custom:')) {
    return null;
  }
  const comArte = artOption === 'contratar';
  const fluxo: readonly string[] = comArte ? FLUXO_COM_CRIACAO_ARTE : FLUXO_SEM_CRIACAO_ARTE;
  const direto = fluxo.indexOf(status);
  if (direto >= 0) return direto;
  const equivalente: Record<string, string> = {
    pagamento_pendente_aprovacao: 'aguardando_pagamento',
    orcamento_enviado: 'aguardando_pagamento',
    pedido_em_verificacao: 'pago_50',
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
}): FluxoPedido {
  const statusAtual = pedido.customStatusId ? `custom:${pedido.customStatusId}` : pedido.status;
  return {
    comCriacaoArte: pedido.artOption === 'contratar',
    steps: etapasFluxo(pedido.artOption),
    currentStep: etapaFluxo(statusAtual, pedido.artOption),
  };
}

export function hojeISO(agora = new Date()): string {
  return agora.toISOString().slice(0, 10);
}

/**
 * Status exibido na tela. Passou do prazo e não entregou/cancelou => "atrasado",
 * sem apagar o status real guardado no banco. O prazo só conta DEPOIS da
 * arte aprovada: pedido sem aprovação nunca aparece atrasado, mesmo que
 * um dueDate antigo (legado) já tenha passado.
 */
export function statusEfetivo(
  pedido: {
    status: string;
    customStatusId: number | null;
    dueDate: string | null;
    approvedAt?: string | null;
  },
  hoje: string = hojeISO(),
): string {
  if (
    pedido.approvedAt &&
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
 * 1. contratou a criação da arte E já pagou o sinal (>= 50% ou pago) =>
 *    'arte_em_criacao' (o designer começa; vence até o 'pago', porque a
 *    arte ainda precisa ser criada/aprovada antes da produção);
 *    arte contratada sem sinal => 'aguardando_pagamento';
 * 2. pago / parcela única / 1ª entrada cobre o total => 'pago';
 * 3. sinal travado de 50% => 'pago_50';
 * 4. 1ª entrada menor que 50% do total (inclui zerada) =>
 *    'aguardando_pagamento';
 * 5. valor manual de 50% ou mais (sem travar a opção) =>
 *    'pedido_em_verificacao' (a equipe confere o valor/comprovante).
 * 'pagamento_pendente_aprovacao' continua status válido (legado/filtro),
 * só não é mais o status inicial.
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
    return sinalMinimo ? 'arte_em_criacao' : 'aguardando_pagamento';
  }
  if (pagoTotal) return 'pago';
  if (op.paidOption === 'pago_50') return 'pago_50';
  if (!sinalMinimo) return 'aguardando_pagamento';
  return 'pedido_em_verificacao';
}
