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
  /**
   * '' = sem opção travada (manual/duas entradas) · 'pago_50' = sinal de
   * 50% travado · 'pago' = 100% travado. Ver montarDuasEntradas.
   */
  paidOption: string;
  entry1AmountCents?: number | null;
  entry2AmountCents?: number | null;
  entry1Method?: string;
  entry2Method?: string;
  entry1Installments?: number;
  entry2Installments?: number;
  /** Pagamento único: uma forma só (tudo na 1ª entrada). Vence paidOption. */
  singlePayment?: boolean;
}

export interface DuasEntradas {
  entry1: EntradaPagamento;
  entry2: EntradaPagamento;
  interestCents: number;
  /** Total a pagar do pedido: total + juros (nas opções travadas/única). */
  amountDueCents: number;
  /**
   * Restante a pagar na retirada/antes da entrega, em centavos e SEM
   * juros. 'pago_50' = a outra metade; 'pago'/único = 0; manual/sem opção
   * = total − 1ª entrada (inclui a 2ª entrada planejada).
   */
  remainingCents: number;
  depositPercent: number;
}

/**
 * Duas entradas de pagamento — interpretação da Suelen:
 *
 * Precedência (da mais forte para a mais fraca):
 * 1. singlePayment (pagamento único) vence tudo, inclusive paidOption:
 *    tudo na 1ª entrada, 2ª zerada sem forma, remainingCents = 0.
 * 2. paidOption 'pago': 1ª travada em 100% do total, 2ª zerada sem forma,
 *    remainingCents = 0. Valor manual divergente é IGNORADO.
 * 3. paidOption 'pago_50': 1ª travada em 50% do total (sinal), 2ª entrada
 *    ZERADA e sem forma — a outra metade NÃO é uma "2ª entrada", é o
 *    restante a pagar na retirada/antes da entrega (remainingCents).
 *    Valor manual divergente é IGNORADO. Para editar valores na mão, a
 *    tela precisa voltar paidOption para ''.
 * 4. Sem paidOption e sem singlePayment: manual/duas entradas como antes —
 *    valores manuais (entry1/2AmountCents) limitados ao total; se só um
 *    for manual, o outro completa o restante; sem manual, 1ª zerada
 *    (não pagou) e restante inteiro na 2ª. É neste modo que o cliente
 *    pode pagar mais de 50% na 1ª entrada (regra do sinal mínimo).
 *
 * Nas opções travadas/única, amountDueCents continua sendo total + juros
 * (juros só da 1ª entrada, ex.: sinal no cartão parcelado) mesmo com a 2ª
 * zerada. No modo manual, amountDueCents é a soma das duas entradas com
 * juros, como antes. Entrada zerada nunca tem forma de pagamento.
 */
export function montarDuasEntradas(op: OpcoesEntradas): DuasEntradas {
  const total = Math.max(0, Math.round(op.totalCents));
  const metade = Math.round(total / 2);
  const travado =
    Boolean(op.singlePayment) || op.paidOption === 'pago' || op.paidOption === 'pago_50';
  let base1: number;
  let base2: number;
  if (op.singlePayment || op.paidOption === 'pago') {
    base1 = total;
    base2 = 0;
  } else if (op.paidOption === 'pago_50') {
    base1 = metade;
    base2 = 0;
  } else {
    base1 = 0;
    base2 = total;
    const manual1 =
      typeof op.entry1AmountCents === 'number'
        ? Math.min(total, Math.max(0, Math.round(op.entry1AmountCents)))
        : null;
    const manual2 =
      typeof op.entry2AmountCents === 'number'
        ? Math.min(total, Math.max(0, Math.round(op.entry2AmountCents)))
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
  }
  const entry1 = montarEntrada(base1, op.entry1Method || 'Pix', op.entry1Installments ?? 1);
  const entry2 = montarEntrada(
    base2,
    op.entry2Method || op.entry1Method || 'Pix',
    op.entry2Installments ?? 1,
  );
  const interestCents = entry1.interestCents + entry2.interestCents;
  return {
    entry1,
    entry2,
    interestCents,
    amountDueCents: travado ? total + interestCents : entry1.totalCents + entry2.totalCents,
    remainingCents: Math.max(0, total - entry1.amountCents),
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
