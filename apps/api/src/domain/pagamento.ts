/**
 * pagamento.ts — regras puras da Fase 2: duas entradas, cartão parcelado,
 * sinal de 50% do cliente, criação de arte, prazo do produto e tipo de pessoa.
 * Tudo em centavos; testável sem banco (ver __tests__/fase2.test.ts).
 */

/**
 * Taxa de juros SIMULADA do cartão de crédito: 2,99% ao mês.
 * É uma taxa realista de parcelamento no Brasil (maquininhas/bancos costumam
 * ficar entre ~1,99% e ~3,99% a.m. no parcelado lojista/cliente). 1x = sem juros.
 * Se a Suelen fechar outra taxa com a maquininha, troque só esta constante
 * (o frontend espelha o mesmo valor em apps/web/src/utils/format.ts).
 */
export const TAXA_JUROS_CARTAO_MENSAL = 0.0299;
export const MAX_PARCELAS_CARTAO = 12;
/** Criação de arte contratada pelo cliente: R$ 40,00. */
export const VALOR_CRIACAO_ARTE_CENTAVOS = 4000;
export const WHATSAPP_FALE_CONOSCO = '5581996587414';

export interface SimulacaoParcelas {
  parcelas: number;
  valorParcelaCents: number;
  totalCents: number;
  jurosCents: number;
  taxaMensal: number;
}

/** Tabela Price: parcela fixa = P·i / (1 − (1+i)^−n). 1x não tem juros. */
export function simularParcelas(valorCents: number, parcelas: number): SimulacaoParcelas {
  const n = Math.min(MAX_PARCELAS_CARTAO, Math.max(1, Math.floor(parcelas) || 1));
  if (valorCents <= 0 || n === 1) {
    return {
      parcelas: n,
      valorParcelaCents: Math.max(0, valorCents),
      totalCents: Math.max(0, valorCents),
      jurosCents: 0,
      taxaMensal: TAXA_JUROS_CARTAO_MENSAL,
    };
  }
  const i = TAXA_JUROS_CARTAO_MENSAL;
  const parcela = Math.round((valorCents * i) / (1 - Math.pow(1 + i, -n)));
  const total = parcela * n;
  return {
    parcelas: n,
    valorParcelaCents: parcela,
    totalCents: total,
    jurosCents: total - valorCents,
    taxaMensal: i,
  };
}

export const ehCartaoCredito = (forma: string) =>
  forma.toLowerCase().includes('crédito') || forma.toLowerCase().includes('credito');

export interface EntradaPagamento {
  /** Valor-base da entrada (sem juros), editável manualmente na tela. */
  amountCents: number;
  method: string;
  installments: number;
  interestCents: number;
  /** Valor final da entrada (base + juros do cartão). */
  totalCents: number;
  installmentValueCents: number;
}

function montarEntrada(
  amountCents: number,
  method: string,
  installments: number,
): EntradaPagamento {
  const base = Math.max(0, Math.round(amountCents));
  const sim =
    base > 0 && ehCartaoCredito(method)
      ? simularParcelas(base, installments)
      : {
          parcelas: 1,
          valorParcelaCents: base,
          totalCents: base,
          jurosCents: 0,
          taxaMensal: TAXA_JUROS_CARTAO_MENSAL,
        };
  return {
    amountCents: base,
    method: base > 0 ? method : '',
    installments: sim.parcelas,
    interestCents: sim.jurosCents,
    totalCents: sim.totalCents,
    installmentValueCents: sim.valorParcelaCents,
  };
}

export interface OpcoesEntradas {
  totalCents: number;
  /** '' = não pagou (1ª entrada zerada) · 'pago_50' = metade · 'pago' = 100%. */
  paidOption: string;
  entry1AmountCents?: number | null;
  entry2AmountCents?: number | null;
  entry1Method?: string;
  entry2Method?: string;
  entry1Installments?: number;
  entry2Installments?: number;
  /** Parcela/pagamento único: uma forma só (tudo na 1ª entrada). */
  singlePayment?: boolean;
}

export interface DuasEntradas {
  entry1: EntradaPagamento;
  entry2: EntradaPagamento;
  interestCents: number;
  amountDueCents: number;
  depositPercent: number;
}

/**
 * Duas entradas de pagamento. A 1ª é o sinal:
 * - não pagou ('')  -> 1ª zerada, restante inteiro na 2ª;
 * - pago 50%        -> metade em cada;
 * - pago (100%)     -> tudo na 1ª, restante zerado.
 * Valores manuais (entry1/2AmountCents) têm prioridade e são limitados ao
 * total; se só um for manual, o outro completa o restante. Cada entrada tem
 * forma de pagamento própria; entrada zerada não tem forma (parcela única =
 * uma forma só).
 */
export function montarDuasEntradas(op: OpcoesEntradas): DuasEntradas {
  const total = Math.max(0, Math.round(op.totalCents));
  const metade = Math.round(total / 2);
  let base1 = op.paidOption === 'pago' ? total : op.paidOption === 'pago_50' ? metade : 0;
  let base2 = total - base1;
  const manual1 =
    typeof op.entry1AmountCents === 'number'
      ? Math.min(total, Math.max(0, op.entry1AmountCents))
      : null;
  const manual2 =
    typeof op.entry2AmountCents === 'number'
      ? Math.min(total, Math.max(0, op.entry2AmountCents))
      : null;
  if (manual1 !== null && manual2 !== null) {
    base1 = manual1;
    base2 = manual2;
  } else if (manual1 !== null) {
    base1 = manual1;
    base2 = total - base1;
  } else if (manual2 !== null) {
    base2 = manual2;
    base1 = total - base2;
  }
  if (op.singlePayment) {
    base1 = total;
    base2 = 0;
  }
  const entry1 = montarEntrada(base1, op.entry1Method || 'Pix', op.entry1Installments ?? 1);
  const entry2 = montarEntrada(
    base2,
    op.entry2Method || op.entry1Method || 'Pix',
    op.entry2Installments ?? 1,
  );
  return {
    entry1,
    entry2,
    interestCents: entry1.interestCents + entry2.interestCents,
    amountDueCents: entry1.totalCents + entry2.totalCents,
    depositPercent: total > 0 ? Math.round((entry1.amountCents / total) * 100) : 0,
  };
}

/** Cliente só finaliza pagando pelo menos 50% do total na 1ª entrada. */
export function clientePagouSinalMinimo(totalCents: number, entrada1Cents: number): boolean {
  return entrada1Cents >= Math.ceil(totalCents / 2);
}

/** CPF (11 dígitos) = pessoa física; CNPJ (14) = jurídica; senão null. */
export function tipoPessoaPorDocumento(documento: string): 'fisica' | 'juridica' | null {
  const digitos = (documento ?? '').replace(/\D/g, '');
  if (digitos.length === 11) return 'fisica';
  if (digitos.length === 14) return 'juridica';
  return null;
}

/**
 * Prazo de produção: o da variação escolhida vence o do produto.
 * O prazo do pedido é o maior prazo entre os itens (dias corridos).
 */
export function prazoProducaoDias(
  produto: { productionDays?: number | null },
  variacao?: { productionDays?: number | null } | null,
): number {
  const dias = variacao?.productionDays ?? produto.productionDays ?? 7;
  return Math.min(365, Math.max(0, Math.floor(dias) || 0));
}

export function dataPrevistaEntrega(diasProducao: number, hoje = new Date()): string {
  const data = new Date(hoje);
  data.setDate(data.getDate() + diasProducao);
  return data.toISOString().slice(0, 10);
}

/** Filtros que o cliente vê em "Meus pedidos" (só estes). */
export const FILTROS_CLIENTE = [
  '',
  'cancelado',
  'entregue',
  'pronto',
  'em_producao',
  'aguardando_pagamento',
  'arte_em_aprovacao',
] as const;
