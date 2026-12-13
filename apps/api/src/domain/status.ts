/** Status fixos do pedido (os personalizados ficam em custom_statuses). */
export const STATUS_FIXOS = [
  'orcamento_enviado',
  'pedido_em_verificacao',
  'arte_em_criacao',
  'arte_em_aprovacao',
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

export function hojeISO(agora = new Date()): string {
  return agora.toISOString().slice(0, 10);
}

/**
 * Status exibido na tela. Passou do prazo e não entregou/cancelou => "atrasado",
 * sem apagar o status real guardado no banco.
 */
export function statusEfetivo(
  pedido: { status: string; customStatusId: number | null; dueDate: string | null },
  hoje: string = hojeISO(),
): string {
  if (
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
 * Status com que o pedido NASCE (regra da dona) — precedência:
 * 1. contratou a criação da arte => 'arte_em_criacao' (vence o pagamento:
 *    o designer precisa começar, mesmo já pago);
 * 2. pago / parcela única / 1ª entrada cobre o total => 'pago';
 * 3. sinal travado de 50% => 'pago_50';
 * 4. 1ª entrada zerada (ainda não pagou) =>
 *    'pagamento_pendente_aprovacao';
 * 5. valor manual parcial (pagou algo, mas não tudo) =>
 *    'pedido_em_verificacao' (a equipe confere o valor/comprovante).
 */
export function statusInicialPedido(op: OpcoesStatusInicial): StatusFixo {
  if (op.artOption === 'contratar') return 'arte_em_criacao';
  if (
    op.paidOption === 'pago' ||
    op.singlePayment ||
    (op.totalCents > 0 && op.entry1AmountCents >= op.totalCents)
  ) {
    return 'pago';
  }
  if (op.paidOption === 'pago_50') return 'pago_50';
  if (op.entry1AmountCents <= 0) return 'pagamento_pendente_aprovacao';
  return 'pedido_em_verificacao';
}
