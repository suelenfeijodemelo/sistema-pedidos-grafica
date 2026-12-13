import type { ColorOption, SizeOption } from './catalogo';
export { descontoPorQuantidade } from './catalogo';

/** Preço unitário em centavos: base × fator do tamanho × fator das cores. */
export function precoUnitarioCentavos(
  produto: { basePriceCents: number; sizes: SizeOption[]; colorOptions: ColorOption[] },
  tamanho: string,
  cores: number,
): number {
  const fatorTamanho = produto.sizes.find((s) => s.label === tamanho)?.factor ?? 1;
  const fatorCores = produto.colorOptions.find((c) => c.colors === cores)?.factor ?? 1;
  return Math.round(produto.basePriceCents * fatorTamanho * fatorCores);
}

export interface ItemCalculado {
  productId: number;
  productName: string;
  size: string;
  colors: number;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
}

/** Calcula itens, subtotal, desconto por quantidade e total (tudo em centavos). */
export function calcularPedido(
  itens: ItemCalculado[],
  descontoPercentual: (quantidadeTotal: number) => number,
): { subtotalCents: number; discountCents: number; totalCents: number } {
  const subtotalCents = itens.reduce((soma, i) => soma + i.totalCents, 0);
  const quantidadeTotal = itens.reduce((soma, i) => soma + i.quantity, 0);
  const discountCents = Math.round(subtotalCents * descontoPercentual(quantidadeTotal));
  return { subtotalCents, discountCents, totalCents: subtotalCents - discountCents };
}

/** Quanto já foi pago (centavos), conforme opção "já pagou"/sinal. */
export function valorPagoCentavos(pedido: {
  totalCents: number;
  depositPercent: number;
  paidOption: string;
}): number {
  if (pedido.paidOption === 'pago') return pedido.totalCents;
  return Math.round((pedido.totalCents * pedido.depositPercent) / 100);
}
