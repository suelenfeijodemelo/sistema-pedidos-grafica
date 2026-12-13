import type { ItemPedido, Pedido, Produto } from '../types';

/** Constantes e formatações compartilhadas pelas telas. */
export const STATUS_ROTULOS: Record<string, { rotulo: string; cor: string }> = {
  orcamento_enviado: { rotulo: 'Orçamento enviado', cor: '#2563eb' },
  arte_em_aprovacao: { rotulo: 'Arte em aprovação', cor: '#ea580c' },
  aguardando_pagamento: { rotulo: 'Aguardando pagamento', cor: '#ca8a04' },
  pago_50: { rotulo: 'Pago 50%', cor: '#0891b2' },
  pago: { rotulo: 'Pago', cor: '#16a34a' },
  em_producao: { rotulo: 'Em produção', cor: '#ff2e88' },
  pronto: { rotulo: 'Pronto', cor: '#7c3aed' },
  entregue: { rotulo: 'Entregue', cor: '#15803d' },
  cancelado: { rotulo: 'Cancelado', cor: '#6b7280' },
  atrasado: { rotulo: 'Atrasado', cor: '#dc2626' },
};

export const FORMAS_PAGAMENTO = [
  'Pix',
  'Dinheiro',
  'Cartão de crédito',
  'Cartão de débito',
  'Transferência',
  'Boleto',
  'A combinar',
];

export function reais(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function dataBR(iso: string | null): string {
  if (!iso) return '—';
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

export function precoUnitario(produto: Produto, tamanho: string, cores: number): number {
  const fatorTamanho = produto.sizes.find((s) => s.label === tamanho)?.factor ?? 1;
  const fatorCores = produto.colorOptions.find((c) => c.colors === cores)?.factor ?? 1;
  return Math.round(produto.basePriceCents * fatorTamanho * fatorCores);
}

/**
 * Banner/adesivo por m² — espelho do servidor (domain/pricing.ts).
 * O recorte soma o adicional do produto POR M² (padrão +R$ 20,00/m²),
 * não por peça. O cálculo oficial é sempre o do servidor; aqui é só a
 * prévia na tela.
 */
export const ehPorM2 = (produto: Produto) => produto.pricingMode === 'm2';

/** Preço do m² aplicado (com o adicional do recorte, quando houver). */
export function precoM2Aplicado(produto: Produto, comRecorte: boolean): number {
  return produto.pricePerM2Cents + (comRecorte ? produto.cutExtraPerM2Cents : 0);
}

/** Área (m²) e valor de UMA peça: largura × altura × preço do m². */
export function calcularItemPorM2(
  produto: Produto,
  larguraMetros: number,
  alturaMetros: number,
  comRecorte: boolean,
): { areaM2: number; precoM2Cents: number; unitarioCents: number } {
  const areaM2 = Math.max(0, larguraMetros) * Math.max(0, alturaMetros);
  const precoM2Cents = precoM2Aplicado(produto, comRecorte);
  return { areaM2, precoM2Cents, unitarioCents: Math.round(areaM2 * precoM2Cents) };
}

/** Número em pt-BR com 2 a 4 casas, sem zeros desnecessários (0,96 / 1,20). */
export function formatarNumero(valor: number): string {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}
export const formatarAreaM2 = (areaM2: number) => `${formatarNumero(areaM2)} m²`;

/** Rótulo de preço do produto (catálogo/tabela): unidade ou por m². */
export function rotuloPrecoProduto(produto: Produto): string {
  if (!ehPorM2(produto)) return `a partir de ${reais(produto.basePriceCents)}`;
  const recorte = produto.supportsCut
    ? ` • com recorte ${reais(precoM2Aplicado(produto, true))}/m²`
    : '';
  return `${reais(produto.pricePerM2Cents)}/m²${recorte}`;
}

/**
 * Descrição completa de um item do pedido (orçamento, lista, WhatsApp).
 * Item por m² mostra medidas, área, preço do m² e o recorte explícito:
 * "Adesivo (com recorte): 1,00 m × 0,50 m = 0,50 m² × R$ 100,00/m²
 *  (R$ 80,00 + R$ 20,00 do recorte) = R$ 50,00 por peça × 2"
 */
export function descricaoItemPedido(i: ItemPedido): string {
  const variacao = i.variationLabel ? ` — ${i.variationLabel}` : '';
  if (i.areaM2 != null && i.widthMeters != null && i.heightMeters != null) {
    const comRecorte = i.cutOption === 'com_recorte';
    const rotuloRecorte =
      i.cutOption === 'com_recorte'
        ? ' (com recorte)'
        : i.cutOption === 'sem_recorte'
          ? ' (sem recorte)'
          : '';
    const precoBase = i.pricePerM2Cents ?? 0;
    const extra = i.cutExtraPerM2Cents ?? 0;
    const detalheRecorte =
      comRecorte && extra > 0 ? ` (${reais(precoBase)} + ${reais(extra)} do recorte)` : '';
    return (
      `${i.productName}${variacao}${rotuloRecorte}: ` +
      `${formatarNumero(i.widthMeters)} m × ${formatarNumero(i.heightMeters)} m = ` +
      `${formatarAreaM2(i.areaM2)} × ${reais(precoBase + extra)}/m²${detalheRecorte} = ` +
      `${reais(i.unitPriceCents)} por peça × ${i.quantity}`
    );
  }
  return (
    `${i.productName}${variacao}` +
    `${i.size ? ` (${i.size} · ${i.colors} cor${i.colors > 1 ? 'es' : ''})` : ''}: ` +
    `${reais(i.unitPriceCents)} × ${i.quantity}`
  );
}

export function descontoPorQuantidade(qtd: number): number {
  if (qtd >= 1000) return 0.15;
  if (qtd >= 500) return 0.1;
  if (qtd >= 300) return 0.07;
  if (qtd >= 100) return 0.05;
  return 0;
}

/** "Fale conosco": link do WhatsApp comercial (o número não é exibido). */
export const LINK_FALE_CONOSCO = 'https://wa.me/5581996587414';

/** Texto do orçamento, usado no WhatsApp, na cópia e no compartilhamento. */
export function textoOrcamento(pedido: Pedido): string {
  const linhas = [
    `*CARD GRAF SG — Gráfica Online • Recife*`,
    `Orçamento ${pedido.code}`,
    `Cliente: ${pedido.clientName}`,
    '',
    ...pedido.items.map((i) => `• ${descricaoItemPedido(i)} = ${reais(i.totalCents)}`),
    '',
    `Subtotal: ${reais(pedido.subtotalCents)}`,
  ];
  if (pedido.discountCents > 0)
    linhas.push(`Desconto por quantidade: -${reais(pedido.discountCents)}`);
  if (pedido.artFeeCents > 0) linhas.push(`Criação de arte: ${reais(pedido.artFeeCents)}`);
  linhas.push(`*TOTAL: ${reais(pedido.totalCents)}*`);
  const e1 = {
    amountCents: pedido.entry1AmountCents,
    method: pedido.entry1Method,
    installments: pedido.entry1Installments,
    interestCents: pedido.entry1InterestCents,
    totalCents: pedido.entry1AmountCents + pedido.entry1InterestCents,
    installmentValueCents:
      pedido.entry1Installments > 0
        ? Math.round(
            (pedido.entry1AmountCents + pedido.entry1InterestCents) / pedido.entry1Installments,
          )
        : 0,
  };
  const e2 = {
    amountCents: pedido.entry2AmountCents,
    method: pedido.entry2Method,
    installments: pedido.entry2Installments,
    interestCents: pedido.entry2InterestCents,
    totalCents: pedido.entry2AmountCents + pedido.entry2InterestCents,
    installmentValueCents:
      pedido.entry2Installments > 0
        ? Math.round(
            (pedido.entry2AmountCents + pedido.entry2InterestCents) / pedido.entry2Installments,
          )
        : 0,
  };
  linhas.push(textoEntrada('1ª entrada (sinal)', e1), textoEntrada('2ª entrada (restante)', e2));
  if (pedido.interestCents > 0)
    linhas.push(`Total com juros do cartão: ${reais(pedido.amountDueCents)}`);
  if (pedido.dueDate)
    linhas.push(
      `Prazo de produção: ${pedido.productionDays ?? '—'} dia(s) • previsão: ${dataBR(pedido.dueDate)}`,
    );
  if (pedido.deliveryType === 'retirada')
    linhas.push(`Retirada: ${pedido.pickupPointName || 'ponto a combinar'}`);
  else if (pedido.address) linhas.push(`Entrega no endereço: ${pedido.address}`);
  linhas.push('', `Fale conosco no WhatsApp: ${LINK_FALE_CONOSCO}`, 'Instagram: @cardgrafsg');
  return linhas.join('\n');
}

export function linkWhatsApp(numero: string, texto: string): string {
  const digitos = numero.replace(/\D/g, '');
  const comPais = digitos.startsWith('55') ? digitos : `55${digitos}`;
  return `https://wa.me/${comPais}?text=${encodeURIComponent(texto)}`;
}

/** Fase 2 — espelho das regras de pagamento do servidor (domain/pagamento.ts). */
export const TAXA_JUROS_CARTAO_MENSAL = 0.0299; // 2,99% a.m. simulado; 1x sem juros
export const VALOR_CRIACAO_ARTE_CENTAVOS = 4000;

export function simularParcelas(valorCents: number, parcelas: number) {
  const n = Math.min(12, Math.max(1, Math.floor(parcelas) || 1));
  if (valorCents <= 0 || n === 1)
    return {
      parcelas: n,
      valorParcelaCents: Math.max(0, valorCents),
      totalCents: Math.max(0, valorCents),
      jurosCents: 0,
    };
  const i = TAXA_JUROS_CARTAO_MENSAL;
  const parcela = Math.round((valorCents * i) / (1 - Math.pow(1 + i, -n)));
  return {
    parcelas: n,
    valorParcelaCents: parcela,
    totalCents: parcela * n,
    jurosCents: parcela * n - valorCents,
  };
}

export const ehCartaoCredito = (forma: string) => forma.toLowerCase().includes('crédito');

export interface EntradaResumo {
  amountCents: number;
  method: string;
  installments: number;
  interestCents: number;
  totalCents: number;
  installmentValueCents: number;
}

export function montarEntradas(op: {
  totalCents: number;
  paidOption: string;
  entry1AmountCents?: number | null;
  entry2AmountCents?: number | null;
  entry1Method: string;
  entry2Method: string;
  entry1Installments: number;
  entry2Installments: number;
  singlePayment?: boolean;
}): {
  entry1: EntradaResumo;
  entry2: EntradaResumo;
  interestCents: number;
  amountDueCents: number;
  /** O que ainda falta pagar depois das duas entradas (ex.: os outros
   *  50% do "pago 50%", pagos na retirada ou antes da entrega). */
  remainingCents: number;
} {
  const total = Math.max(0, Math.round(op.totalCents));
  let base1 = 0;
  let base2 = total;
  // Regras travadas (espelho do servidor): "pago 50%" fixa a 1ª entrada na
  // metade e zera a 2ª (o restante é pago na retirada/antes da entrega);
  // "pago" fixa a 1ª em 100% e zera a 2ª; parcela única concentra tudo na
  // 1ª forma. Nesses casos o valor manual é ignorado.
  if (op.singlePayment || op.paidOption === 'pago') {
    base1 = total;
    base2 = 0;
  } else if (op.paidOption === 'pago_50') {
    base1 = Math.round(total / 2);
    base2 = 0;
  } else {
    // Sem opção travada, a equipe pode ajustar os valores manualmente.
    const m1 =
      typeof op.entry1AmountCents === 'number'
        ? Math.min(total, Math.max(0, op.entry1AmountCents))
        : null;
    const m2 =
      typeof op.entry2AmountCents === 'number'
        ? Math.min(total, Math.max(0, op.entry2AmountCents))
        : null;
    if (m1 !== null && m2 !== null) {
      base1 = m1;
      base2 = m2;
    } else if (m1 !== null) {
      base1 = m1;
      base2 = total - base1;
    } else if (m2 !== null) {
      base2 = m2;
      base1 = total - base2;
    }
  }
  const montar = (base: number, method: string, inst: number): EntradaResumo => {
    const sim =
      base > 0 && ehCartaoCredito(method)
        ? simularParcelas(base, inst)
        : { parcelas: 1, valorParcelaCents: base, totalCents: base, jurosCents: 0 };
    return {
      amountCents: base,
      method: base > 0 ? method : '',
      installments: sim.parcelas,
      interestCents: sim.jurosCents,
      totalCents: sim.totalCents,
      installmentValueCents: sim.valorParcelaCents,
    };
  };
  const entry1 = montar(base1, op.entry1Method, op.entry1Installments);
  const entry2 = montar(base2, op.entry2Method, op.entry2Installments);
  return {
    entry1,
    entry2,
    interestCents: entry1.interestCents + entry2.interestCents,
    amountDueCents: entry1.totalCents + entry2.totalCents,
    remainingCents: Math.max(0, total - entry1.amountCents - entry2.amountCents),
  };
}

export function textoEntrada(rotulo: string, e: EntradaResumo): string {
  if (e.amountCents <= 0) return `${rotulo}: ${reais(0)}`;
  const parcelas =
    e.installments > 1
      ? ` em ${e.installments}× de ${reais(e.installmentValueCents)} (juros de ${reais(e.interestCents)})`
      : '';
  return `${rotulo}: ${reais(e.totalCents)} — ${e.method}${parcelas}`;
}
