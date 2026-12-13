/** Status fixos do pedido (os personalizados ficam em custom_statuses). */
export const STATUS_FIXOS = [
  'orcamento_enviado',
  'arte_em_aprovacao',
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
