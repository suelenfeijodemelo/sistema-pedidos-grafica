/**
 * pagamento.ts — regras puras de pagamento: tabela de pagamentos
 * (Passo 8, Rodada 2), duas entradas legadas, cartão parcelado, sinal
 * de 50% do cliente, criação de arte, prazo do produto e tipo de pessoa.
 * Tudo em centavos; testável sem banco (ver __tests__/fase2.test.ts).
 * Fonte única da tela e do servidor (Passo 12, Rodada 1).
 */
import { somarDiasUteis } from './datas';

/**
 * Taxa de juros SIMULADA do cartão de crédito: 2,99% ao mês.
 * É uma taxa realista de parcelamento no Brasil (maquininhas/bancos costumam
 * ficar entre ~1,99% e ~3,99% a.m. no parcelado lojista/cliente). 1x = sem juros.
 * Se a Suelen fechar outra taxa com a maquininha, troque só esta constante
 * (fonte única em @cardgraf/regras — Passo 12, Rodada 1; a tela
 * importa esta mesma constante, sem espelho).
 */
export const TAXA_JUROS_CARTAO_MENSAL = 0.0299;
export const MAX_PARCELAS_CARTAO = 12;
/**
 * Valor PADRÃO da criação de arte de um produto: R$ 40,00. Desde a
 * Rodada 5 o valor real mora em cada produto (editável no painel pela
 * administradora; 0 = arte grátis) e é cobrado uma vez por linha do
 * carrinho — esta constante é só o padrão de produto novo/existente.
 */
export const VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS = 4000;

/** Soma a arte de cada linha do carrinho (nunca por unidade). */
export function somarArteItensCentavos(valoresPorItem: number[]): number {
  return valoresPorItem.reduce((soma, valor) => soma + Math.max(0, Math.round(valor || 0)), 0);
}
export const WHATSAPP_FALE_CONOSCO = '5581996587414';

/**
 * Passo 8, Rodada 2 — cada pagamento é uma linha da tabela `payments`.
 * Só `confirmado` conta como pago/a receber; `pendente` é o valor que
 * o cliente informou e a equipe ainda vai conferir; `estornado` sai
 * da conta, mas continua no histórico (nunca é apagado).
 */
export const STATUS_REGISTRO_PAGAMENTO = ['pendente', 'confirmado', 'estornado'] as const;
export type StatusRegistroPagamento = (typeof STATUS_REGISTRO_PAGAMENTO)[number];

export interface PagamentoResumoEntrada {
  amountCents: number;
  status: string;
}

export interface ResumoPagamentos {
  /** Soma SOMENTE dos pagamentos confirmados (o que está pago). */
  confirmedCents: number;
  /** Informado pelo cliente, aguardando confirmação da equipe. */
  pendingCents: number;
  /** Estornado: fora da conta, preservado no histórico. */
  reversedCents: number;
  /** Falta pagar/a receber: total − confirmado (nunca negativo). */
  remainingCents: number;
}

/** Resume pagamentos em centavos, sem contar pendente/estornado como pago. */
export function resumirPagamentos(
  pagamentos: PagamentoResumoEntrada[],
  totalCents: number,
): ResumoPagamentos {
  let confirmedCents = 0;
  let pendingCents = 0;
  let reversedCents = 0;
  for (const pagamento of pagamentos) {
    const valor = Math.max(0, Math.round(pagamento.amountCents || 0));
    if (pagamento.status === 'confirmado') confirmedCents += valor;
    else if (pagamento.status === 'pendente') pendingCents += valor;
    else if (pagamento.status === 'estornado') reversedCents += valor;
  }
  return {
    confirmedCents,
    pendingCents,
    reversedCents,
    remainingCents: Math.max(0, Math.max(0, Math.round(totalCents)) - confirmedCents),
  };
}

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
  /** Total a pagar do pedido: SEMPRE total + juros, em qualquer modo. */
  amountDueCents: number;
  /**
   * Prévia do restante das duas entradas legadas, em centavos e SEM
   * juros: total − 1ª entrada. No pedido gravado, quem manda é a soma
   * dos pagamentos confirmados da tabela `payments` (Rodada 2).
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
 * 4. Sem paidOption e sem singlePayment: manual SEM auto-completar
 *    (regra nova da dona): cada entrada vale o valor manual informado
 *    (limitado ao total) ou ZERO quando não informado — escolher "valor
 *    manual" na tela zera as duas para a pessoa digitar. Sem manual,
 *    as duas ficam zeradas (ainda não pagou; o restante inteiro fica em
 *    remainingCents). É neste modo que o cliente pode pagar mais de 50%
 *    na 1ª entrada (regra do sinal mínimo).
 *
 * amountDueCents é SEMPRE total + juros (inclusive no manual zerado e
 * nas opções travadas com a 2ª zerada): é o total a pagar do pedido,
 * não a soma do que já foi digitado nas entradas. remainingCents aqui
 * é só a prévia do formulário legado; no pedido gravado, falta pagar
 * = total − pagamentos confirmados (ver resumirPagamentos).
 * Entrada zerada nunca tem forma de pagamento.
 */
export function montarDuasEntradas(op: OpcoesEntradas): DuasEntradas {
  const total = Math.max(0, Math.round(op.totalCents));
  const metade = Math.round(total / 2);
  let base1: number;
  let base2: number;
  if (op.singlePayment || op.paidOption === 'pago') {
    base1 = total;
    base2 = 0;
  } else if (op.paidOption === 'pago_50') {
    base1 = metade;
    base2 = 0;
  } else {
    // Manual sem auto-completar: sem valor informado a entrada fica
    // zerada (não "completa" a outra nem joga o total na 2ª).
    const manual = (valor?: number | null) =>
      typeof valor === 'number' ? Math.min(total, Math.max(0, Math.round(valor))) : 0;
    base1 = manual(op.entry1AmountCents);
    base2 = manual(op.entry2AmountCents);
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
    amountDueCents: total + interestCents,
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
 * O prazo do pedido é o maior prazo entre os itens, em dias ÚTEIS
 * (sábado, domingo e feriado não contam — ver dataPrevistaEntrega).
 */
export function prazoProducaoDias(
  produto: { productionDays?: number | null },
  variacao?: { productionDays?: number | null } | null,
): number {
  const dias = variacao?.productionDays ?? produto.productionDays ?? 7;
  return Math.min(365, Math.max(0, Math.floor(dias) || 0));
}

/**
 * Data prevista somando dias ÚTEIS no fuso da loja (America/Recife),
 * pulando sábado, domingo e feriado nacional (Passo 9 — ver
 * ./datas.ts). dias = 0 devolve o dia da base em Recife.
 * Ex.: sexta + 1 = segunda; quarta 24/12 + 1 = segunda 28/12
 * (25/12 é feriado e 26–27 são fim de semana).
 */
export function dataPrevistaEntrega(diasProducao: number, hoje = new Date()): string {
  return somarDiasUteis(diasProducao, hoje);
}

/**
 * Filtros que o cliente vê em "Meus pedidos" (só estes): todas as etapas
 * dos fluxos com/sem criação de arte, mais os legados que pedidos antigos
 * ainda podem ter (pagamento_pendente_aprovacao/orcamento_enviado).
 */
export const FILTROS_CLIENTE = [
  '',
  'cancelado',
  'entregue',
  'pronto',
  'em_producao',
  'arte_aprovada',
  'arte_em_aprovacao',
  'arte_em_criacao',
  'pedido_em_verificacao',
  'aguardando_pagamento',
  'pagamento_pendente_aprovacao',
  'orcamento_enviado',
  'pago_50',
  'pagamento_confirmado',
  'pago',
  'pagamento_confirmado_final',
] as const;
