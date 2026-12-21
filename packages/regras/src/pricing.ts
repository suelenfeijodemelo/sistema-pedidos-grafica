/** Opção de tamanho p/ preço: só o rótulo e o fator importam aqui. */
export interface OpcaoTamanhoPreco {
  label: string;
  factor: number;
}
/** Opção de cores p/ preço: só a quantidade de cores e o fator. */
export interface OpcaoCoresPreco {
  colors: number;
  factor: number;
}

/**
 * Desconto por quantidade (sobre o subtotal do pedido).
 * Edite aqui se quiser outras faixas — ou, no futuro, mova para a tela de
 * configurações. (Veio de domain/catalogo.ts no Passo 12, Rodada 1.)
 */
export function descontoPorQuantidade(quantidadeTotal: number): number {
  if (quantidadeTotal >= 1000) return 0.15;
  if (quantidadeTotal >= 500) return 0.1;
  if (quantidadeTotal >= 300) return 0.07;
  if (quantidadeTotal >= 100) return 0.05;
  return 0;
}

/**
 * Produtos por metro quadrado (banner, adesivo): o preço é por m² e a peça
 * é calculada pela área (largura × altura, em metros).
 *
 * pricing.ts — preço puro (unidade, m², desconto), fonte única da
 * tela e do servidor (Passo 12, Rodada 1).
 *
 * Decisão documentada (pedido da Suelen): a diferença do adesivo com
 * recorte é de R$ 20,00 **por m²** (não por peça) — ou seja, com recorte o
 * m² custa `preço do m² + R$ 20,00`. O adicional é editável no cadastro do
 * produto (`cutExtraPerM2Cents`); este é só o padrão inicial.
 */
export const RECORTE_EXTRA_PADRAO_CENTAVOS = 2000; // R$ 20,00 por m²

/** Preço do m² aplicado: base + adicional do recorte (quando houver). */
export function precoM2AplicadoCentavos(
  precoM2Centavos: number,
  comRecorte?: boolean,
  recorteExtraM2Centavos?: number,
): number {
  return (
    precoM2Centavos + (comRecorte ? (recorteExtraM2Centavos ?? RECORTE_EXTRA_PADRAO_CENTAVOS) : 0)
  );
}

/** Área em m² a partir das medidas em metros (largura × altura). */
export function areaM2(larguraMetros: number, alturaMetros: number): number {
  return larguraMetros * alturaMetros;
}

export interface PrecoPorM2 {
  larguraMm: number;
  alturaMm: number;
  /** Área exata em m² (medidas guardadas em milímetros, sem erro de float). */
  areaM2: number;
  /** Área × 10.000 (inteiro p/ banco): 0,96 m² = 9600. */
  areaM2X10000: number;
  /** Preço do m² aplicado, já com o adicional do recorte quando houver. */
  precoM2AplicadoCentavos: number;
  /** Valor de UMA peça: área × preço do m² aplicado, em centavos. */
  unitPriceCents: number;
}

/**
 * Calcula o valor de uma peça vendida por m².
 * Ex.: banner 1,20 m × 0,80 m = 0,96 m² × R$ 60,00/m² = R$ 57,60.
 * Adesivo 1,00 × 0,50 m = 0,50 m²: sem recorte a R$ 80/m² = R$ 40,00;
 * com recorte a R$ 100/m² (80 + 20) = R$ 50,00.
 */
export function calcularPrecoPorM2(op: {
  larguraMetros: number;
  alturaMetros: number;
  precoM2Centavos: number;
  comRecorte?: boolean;
  recorteExtraM2Centavos?: number;
}): PrecoPorM2 {
  const { larguraMetros, alturaMetros } = op;
  if (
    !Number.isFinite(larguraMetros) ||
    !Number.isFinite(alturaMetros) ||
    larguraMetros <= 0 ||
    alturaMetros <= 0
  ) {
    throw new RangeError('Largura e altura precisam ser maiores que zero.');
  }
  // Medidas em milímetros (inteiro): a área sai exata e o snapshot do
  // pedido não depende de como o número decimal foi digitado.
  const larguraMm = Math.round(larguraMetros * 1000);
  const alturaMm = Math.round(alturaMetros * 1000);
  const area = (larguraMm * alturaMm) / 1_000_000;
  const precoM2Aplicado = precoM2AplicadoCentavos(
    op.precoM2Centavos,
    op.comRecorte,
    op.recorteExtraM2Centavos,
  );
  return {
    larguraMm,
    alturaMm,
    areaM2: area,
    areaM2X10000: Math.round(area * 10_000),
    precoM2AplicadoCentavos: precoM2Aplicado,
    unitPriceCents: Math.round(area * precoM2Aplicado),
  };
}

/** Formata metros em pt-BR p/ snapshot ("1,20"), sem zeros desnecessários. */
export function formatarMetros(metros: number): string {
  return metros
    .toFixed(3)
    .replace(/0+$/, '')
    .replace(/\.$/, ',00')
    .replace('.', ',')
    .replace(/,(\d)$/, ',$10');
}

/** Preço unitário em centavos: base × fator do tamanho × fator das cores. */
export function precoUnitarioCentavos(
  produto: { basePriceCents: number; sizes: OpcaoTamanhoPreco[]; colorOptions: OpcaoCoresPreco[] },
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
  entry1AmountCents?: number;
  entry1InterestCents?: number;
}): number {
  // Fase 2: a 1ª entrada (sinal) é o que já foi pago; pedidos antigos caem
  // na regra anterior (opção "já pagou" / percentual do sinal).
  if (typeof pedido.entry1AmountCents === 'number' && pedido.entry1AmountCents > 0) {
    return pedido.entry1AmountCents + (pedido.entry1InterestCents ?? 0);
  }
  if (pedido.paidOption === 'pago') return pedido.totalCents;
  if (pedido.paidOption === 'pago_50') return Math.round(pedido.totalCents / 2);
  return 0;
}

/** Quanto ainda falta receber (com juros do cartão, quando houver). */
export function valorAReceberCentavos(pedido: {
  totalCents: number;
  depositPercent: number;
  paidOption: string;
  entry1AmountCents?: number;
  entry1InterestCents?: number;
  entry2AmountCents?: number;
  entry2InterestCents?: number;
  amountDueCents?: number;
}): number {
  if (
    typeof pedido.entry2AmountCents === 'number' &&
    pedido.entry2AmountCents > 0 &&
    pedido.amountDueCents
  ) {
    // Manual/antigo: a 2ª entrada planejada é o que falta receber.
    return pedido.entry2AmountCents + (pedido.entry2InterestCents ?? 0);
  }
  if (typeof pedido.entry1AmountCents === 'number') {
    // "Pago 50%" novo: 2ª zerada e o restante é a outra metade
    // (total − 1ª entrada, sem juros) — ver ./pagamento.ts.
    return Math.max(0, pedido.totalCents - pedido.entry1AmountCents);
  }
  return Math.max(0, pedido.totalCents - valorPagoCentavos(pedido));
}
