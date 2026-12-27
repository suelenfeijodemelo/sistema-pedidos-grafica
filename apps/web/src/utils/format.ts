import {
  FLUXO_COM_CRIACAO_ARTE as FLUXO_COM_CRIACAO_ARTE_CHAVES,
  FLUXO_SEM_CRIACAO_ARTE as FLUXO_SEM_CRIACAO_ARTE_CHAVES,
  ROTULOS_STATUS,
  STATUS_PAGAMENTO,
  STATUS_PRODUCAO,
  TAXA_JUROS_CARTAO_MENSAL,
  VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS,
  aplicarFaixaPrecoCentavos,
  calcularPrecoPorM2,
  descontoPorQuantidade,
  ehFeriadoNacional,
  faixasPrecoAplicaveis,
  hojeNaLoja,
  precoM2AplicadoCentavos,
  precoUnitarioCentavos,
  simularParcelas,
  somarDiasUteis,
  statusCliente,
} from '@cardgraf/regras';
import type {
  AcabamentoItemPedido,
  FluxoPedidoInfo,
  ItemPedido,
  Pedido,
  Produto,
  StatusClientePedido,
} from '../types';

// Passo 12, Rodada 1: as regras puras abaixo têm fonte única em
// @cardgraf/regras (a mesma do servidor) e são só re-exportadas aqui
// para as telas continuarem importando de utils/format. Antes eram
// cópias espelhadas à mão neste arquivo.
export {
  STATUS_PAGAMENTO,
  STATUS_PRODUCAO,
  TAXA_JUROS_CARTAO_MENSAL,
  VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS,
  descontoPorQuantidade,
  ehFeriadoNacional,
  simularParcelas,
};

/** Constantes e formatações compartilhadas pelas telas. */

/** Frase oficial do prazo (pedido, rodapé, termos): arte + pagamento. */
export const FRASE_PRAZO_OFICIAL =
  'O prazo de produção conta após a aprovação da arte e confirmação de pagamento.';
export const STATUS_ROTULOS: Record<string, { rotulo: string; cor: string }> = {
  orcamento_enviado: { rotulo: 'Orçamento enviado', cor: '#2563eb' },
  arte_em_aprovacao: { rotulo: 'Arte em aprovação', cor: '#ea580c' },
  aguardando_pagamento: { rotulo: 'Aguardando pagamento', cor: '#ca8a04' },
  pago_50: { rotulo: 'Pago 50%', cor: '#0891b2' },
  pagamento_confirmado: { rotulo: 'Pagamento confirmado', cor: '#16a34a' },
  pago: { rotulo: 'Pago', cor: '#16a34a' },
  pagamento_confirmado_final: { rotulo: 'Pagamento confirmado (final)', cor: '#15803d' },
  pedido_em_verificacao: { rotulo: 'Pedido em verificação', cor: '#b45309' },
  arte_em_criacao: { rotulo: 'Arte em processo de criação', cor: '#9333ea' },
  arte_aprovada: { rotulo: 'Arte aprovada', cor: '#15803d' },
  pagamento_pendente_aprovacao: { rotulo: 'Pagamento pendente de aprovação', cor: '#a16207' },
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

/**
 * Idade em anos completos a partir da data de nascimento (aaaa-mm-dd).
 * null = data vazia/inválida. Usada p/ barrar menor de 18 no cadastro
 * e no perfil antes de chamar o servidor (que valida de novo).
 */
export function idadeAnos(
  nascimentoISO: string | null | undefined,
  hoje = new Date(),
): number | null {
  if (!nascimentoISO) return null;
  const [ano, mes, dia] = nascimentoISO.slice(0, 10).split('-').map(Number);
  if (!ano || !mes || !dia) return null;
  let idade = hoje.getFullYear() - ano;
  const aniversarioEsteAno = new Date(hoje.getFullYear(), mes - 1, dia);
  const hojeSemHora = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  if (hojeSemHora < aniversarioEsteAno) idade -= 1;
  return idade;
}

/** true = 18+; false = menor de idade; null = sem data válida. */
export function maiorDeIdade(nascimentoISO: string | null | undefined): boolean | null {
  const idade = idadeAnos(nascimentoISO);
  return idade == null ? null : idade >= 18;
}

export function dataBR(iso: string | null): string {
  if (!iso) return '—';
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Data + hora no fuso da loja (America/Recife), p/ histórico/auditoria. */
export function dataHoraBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return dataBR(iso);
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Recife',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(data);
}

/** "Hoje" (AAAA-MM-DD) no fuso da loja, America/Recife (Passo 9). */
export const hojeRecife = hojeNaLoja;

/**
 * Prazo em dias úteis: sábado, domingo e feriado nacional não contam.
 * A conta é a do servidor (@cardgraf/regras/datas); aqui só volta
 * como Date local, do jeito que as telas já usavam.
 */
export function adicionarDiasUteis(base: Date, diasUteis: number): Date {
  const [ano, mes, dia] = somarDiasUteis(diasUteis, base).split('-').map(Number);
  return new Date(ano, mes - 1, dia);
}

/** Previsão (dd/mm/aaaa) contando o prazo só em dias úteis a partir de hoje. */
export function previsaoDiasUteis(diasUteis: number, base = new Date()): string {
  return adicionarDiasUteis(base, diasUteis).toLocaleDateString('pt-BR');
}

/** "3 dia(s) úteis (sábado, domingo e feriado não contam)" */
export function rotuloPrazoDiasUteis(dias: number | null | undefined): string {
  return `${dias ?? '—'} dia(s) úteis (sábado, domingo e feriado não contam)`;
}

/** Fluxos visuais exatos do pedido (com e sem criação de arte). */
const comRotulos = (chaves: readonly string[]) =>
  chaves.map((status) => ({ status, label: ROTULOS_STATUS[status] ?? status }));
export const FLUXO_SEM_CRIACAO_ARTE = comRotulos(FLUXO_SEM_CRIACAO_ARTE_CHAVES);
export const FLUXO_COM_CRIACAO_ARTE = comRotulos(FLUXO_COM_CRIACAO_ARTE_CHAVES);

export interface DadosFluxoPedido {
  status?: string | null;
  productionStatus?: string | null;
  paymentStatus?: string | null;
  effectiveStatus?: string | null;
  artOption?: string | null;
  artFeeCents?: number | null;
  approvedAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
  deadlineState?: string | null;
  flow?: FluxoPedidoInfo | null;
  clientStatus?: StatusClientePedido;
  totalCents?: number;
  paidCents?: number;
  pendingPaymentCents?: number;
  dueDate?: string | null;
}

/**
 * Fluxo do pedido: usa o que a API mandou (pedido.flow) e, p/ pedidos
 * antigos sem flow, deriva localmente do status + opção de arte.
 * "Pago" no começo (pagou tudo antes da arte) não pula p/ a etapa final:
 * sem arte aprovada ele fica na etapa de verificação/criação.
 */
export function derivarFluxoPedido(dados: DadosFluxoPedido): FluxoPedidoInfo {
  if (dados.flow && Array.isArray(dados.flow.steps) && dados.flow.steps.length > 0) {
    return dados.flow;
  }
  const statusReal = dados.status ?? '';
  const status =
    statusReal && statusReal !== 'atrasado' ? statusReal : (dados.effectiveStatus ?? statusReal);
  const comCriacaoArte =
    dados.artOption === 'contratar' || (dados.artFeeCents ?? 0) > 0 || status === 'arte_em_criacao';
  const steps = (comCriacaoArte ? FLUXO_COM_CRIACAO_ARTE : FLUXO_SEM_CRIACAO_ARTE).map((e) => ({
    ...e,
  }));
  const indice = (chave: string) => {
    const i = steps.findIndex((e) => e.status === chave);
    return i >= 0 ? i : null;
  };
  let currentStep: number | null;
  switch (status) {
    case 'cancelado':
      currentStep = null;
      break;
    case 'orcamento_enviado':
    case 'pagamento_pendente_aprovacao':
    case 'aguardando_pagamento':
      currentStep = indice('aguardando_pagamento');
      break;
    case 'pago_50':
      currentStep = indice('pago_50');
      break;
    case 'pagamento_confirmado':
      // Confirmação do sinal: etapa própria, antes da verificação/arte.
      // Se a arte já foi aprovada, o pedido já passou desta etapa.
      currentStep = dados.approvedAt
        ? indice(comCriacaoArte ? 'arte_aprovada' : 'pedido_em_verificacao')
        : indice('pagamento_confirmado');
      break;
    case 'pago':
      // Pago tudo no início: a arte ainda precisa andar (fica na
      // verificação/criação, mesmo com pagamento confirmado). Só é a
      // etapa "Pago" (perto da entrega) com arte aprovada ou com a
      // confirmação final registrada.
      currentStep =
        dados.approvedAt || dados.paymentFinalConfirmedAt
          ? indice('pago')
          : indice('pedido_em_verificacao');
      break;
    case 'pagamento_confirmado_final':
      // Confirmação do pagamento final: etapa perto da entrega.
      currentStep = indice('pagamento_confirmado_final');
      break;
    case 'pedido_em_verificacao':
      // Etapa 4 nos dois fluxos (com arte, logo após o pagamento
      // confirmado e antes da criação da arte).
      currentStep = indice('pedido_em_verificacao');
      break;
    case 'arte_em_criacao':
      currentStep = indice(comCriacaoArte ? 'arte_em_criacao' : 'pedido_em_verificacao');
      break;
    case 'arte_em_aprovacao':
    case 'arte_aprovada':
      // Sem criação, aprovação da arte enviada fica dentro da verificação.
      currentStep = comCriacaoArte ? indice(status) : indice('pedido_em_verificacao');
      break;
    default:
      currentStep = indice(status);
  }
  return { comCriacaoArte, steps, currentStep };
}

/** A arte já foi aprovada? (metade do que faz o prazo começar) */
export function arteJaAprovada(pedido: {
  approvedAt?: string | null;
  deadlineState?: string | null;
  status?: string | null;
  productionStatus?: string | null;
}): boolean {
  if (pedido.approvedAt) return true;
  if (pedido.deadlineState === 'contando' || pedido.deadlineState === 'entregue') return true;
  return ['arte_aprovada', 'em_producao', 'pronto', 'entregue'].includes(
    pedido.productionStatus ?? pedido.status ?? '',
  );
}

/** O pagamento (sinal) já foi confirmado pela equipe? */
export function pagamentoJaConfirmado(pedido: {
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
  deadlineState?: string | null;
  status?: string | null;
  productionStatus?: string | null;
}): boolean {
  if (pedido.paymentConfirmedAt || pedido.paymentFinalConfirmedAt) return true;
  if (pedido.deadlineState === 'contando' || pedido.deadlineState === 'entregue') return true;
  if (['em_producao', 'pronto', 'entregue'].includes(pedido.productionStatus ?? '')) return true;
  return ['pagamento_confirmado', 'pagamento_confirmado_final'].includes(pedido.status ?? '');
}

/**
 * Texto do prazo de entrega em todo lugar (detalhe, orçamento, prévia):
 * o prazo SÓ conta com arte aprovada E pagamento confirmado — antes
 * disso não mostra data e diz claramente o que está faltando.
 */
export function textoPrazoEntrega(pedido: {
  dueDate?: string | null;
  productionDays?: number | null;
  approvedAt?: string | null;
  paymentConfirmedAt?: string | null;
  paymentFinalConfirmedAt?: string | null;
  deadlineState?: string | null;
  status?: string | null;
  productionStatus?: string | null;
}): string {
  const dias = pedido.productionDays;
  const rotuloDias = dias != null ? `${dias} dias úteis` : 'dias úteis do produto';
  if (
    (pedido.productionStatus ?? pedido.status) === 'cancelado' ||
    pedido.deadlineState === 'cancelado'
  )
    return 'Prazo de entrega: pedido cancelado.';
  const contando =
    pedido.deadlineState === 'contando' ||
    pedido.deadlineState === 'entregue' ||
    (pedido.productionStatus ?? pedido.status) === 'entregue' ||
    (arteJaAprovada(pedido) && pagamentoJaConfirmado(pedido));
  if (contando) {
    if (pedido.dueDate)
      return (pedido.productionStatus ?? pedido.status) === 'entregue'
        ? `Prazo de entrega: ${dataBR(pedido.dueDate)} (${rotuloDias}, contados da aprovação da arte e confirmação de pagamento) • entregue`
        : `Prazo de entrega: ${dataBR(pedido.dueDate)} (${rotuloDias}, contados da aprovação da arte e confirmação de pagamento)`;
    return `Prazo de entrega: ${rotuloDias} contados da aprovação da arte e confirmação de pagamento.`;
  }
  if (
    pedido.deadlineState === 'aguardando_confirmacao_pagamento' ||
    (arteJaAprovada(pedido) && !pagamentoJaConfirmado(pedido))
  )
    return (
      `Prazo de entrega: aguardando confirmação de pagamento para começar a contar ` +
      `(${rotuloDias}). ${FRASE_PRAZO_OFICIAL}`
    );
  return (
    `Prazo de entrega: aguardando aprovação da arte para começar a contar ` +
    `(${rotuloDias}). ${FRASE_PRAZO_OFICIAL}`
  );
}

/**
 * Linha "a pagar na 2ª entrada": o valor devido/restante aparece no
 * bloco da 2ª entrada (não 0,00), deixando claro que ainda NÃO foi
 * pago. Vazia quando a 2ª entrada já tem valor próprio digitado ou
 * quando nada falta.
 */
export function textoAPagarSegundaEntrada(op: {
  totalCents: number;
  entry1AmountCents: number;
  entry2AmountCents: number;
  remainingCents?: number | null;
}): string {
  const falta = faltaPagarCents(op);
  if (falta <= 0 || op.entry2AmountCents > 0) return '';
  return (
    `A pagar na 2ª entrada (restante): ${reais(falta)} ` +
    '(na retirada ou antes da entrega — ainda não pago)'
  );
}

/** Quanto ainda falta pagar: remainingCents do servidor (total − 1ª entrada). */
export function faltaPagarCents(pedido: {
  totalCents: number;
  entry1AmountCents: number;
  remainingCents?: number | null;
}): number {
  return Math.max(0, pedido.remainingCents ?? pedido.totalCents - pedido.entry1AmountCents);
}

/**
 * Texto claro do que falta pagar — nunca afirma que a 2ª entrada já foi
 * paga. Ex.: "Falta pagar: R$ 171,00 — deverá pagar na 2ª entrada:
 * R$ 171,00 (na retirada ou antes da entrega)".
 * Se a 2ª entrada digitada cobre só parte do que falta, mostra os dois
 * valores (o devido na 2ª e o que ainda restará depois dela).
 */
export function textoFaltaPagar(op: {
  totalCents: number;
  entry1AmountCents: number;
  entry2AmountCents: number;
  remainingCents?: number | null;
}): string {
  const falta = faltaPagarCents(op);
  if (falta <= 0) return '';
  if (op.entry2AmountCents <= 0) return `Falta pagar: ${reais(falta)}.`; // devido na 2ª: linha própria
  const devidoNaSegunda = Math.min(op.entry2AmountCents, falta);
  const depoisDaSegunda = falta - devidoNaSegunda;
  const base =
    `Falta pagar: ${reais(falta)} — deverá pagar na 2ª entrada: ${reais(devidoNaSegunda)} ` +
    '(na retirada ou antes da entrega)';
  return depoisDaSegunda > 0
    ? `${base}. Ainda restará ${reais(depoisDaSegunda)} depois da 2ª entrada.`
    : `${base}.`;
}

/**
 * Regra dos 50% em palavras simples (resumo, orçamento e detalhe):
 * sem o mínimo, avisa; com 50% ou tudo pago, confirma que atingiu.
 */
export function textoImpressaoApos50(op: {
  entry1AmountCents: number;
  totalCents: number;
}): string {
  const minimo = Math.round(Math.max(0, op.totalCents) / 2);
  if (op.totalCents > 0 && op.entry1AmountCents >= minimo)
    return 'Pagamento mínimo de 50% atingido: o pedido pode ser colocado para impressão.';
  return (
    'O pedido só é colocado para impressão após o pagamento de no mínimo 50% do valor total' +
    (minimo > 0 ? ` (${reais(minimo)})` : '') +
    '.'
  );
}

export const ehPix = (forma: string) => forma.toLowerCase().includes('pix');

/** Aviso do comprovante Pix (formulário, detalhe do pedido e orçamento). */
export const AVISO_COMPROVANTE_PIX =
  'Pagamento via Pix: envie o comprovante Pix pelo WhatsApp (botão “Fale por WhatsApp” no rodapé) ' +
  'ou anexe a imagem do comprovante no pedido.';

/** Há alguma entrada via Pix com valor? (dispara o aviso do comprovante) */
export function temPixComValor(entradas: { amountCents: number; method: string }[]): boolean {
  return entradas.some((e) => e.amountCents > 0 && ehPix(e.method));
}

/**
 * Status com que o pedido nasce ao concluir (prévia da tela).
 * Passo 12, Rodada 1: ficou local porque NÃO é idêntico ao servidor
 * (@cardgraf/regras/status, statusInicialPedido) — com total zerado a
 * prévia mostra "Pedido em verificação" e o servidor nasce em
 * "Pagamento pendente de aprovação". Unificar muda o texto da tela;
 * aguarda decisão da dona (manual §47).
 * contratar a arte → Pedido em verificação (sempre, independente do
 * valor pago); Pago 50% → Pago 50%; Pago → Pago; valor manual zerado
 * ou parcial abaixo de 50% → Pagamento pendente de aprovação (decisão
 * da dona em 14/12/2026); valor manual de 50% ou mais → Pedido em
 * verificação.
 */
export function statusAoConcluir(op: {
  artOption: string;
  paidOption: string;
  entry1AmountCents: number;
  totalCents: number;
  singlePayment?: boolean;
}): { chave: string; rotulo: string } {
  let chave: string;
  // Criação de arte contratada: nasce em Pedido em verificação,
  // independente do valor pago (etapa 4 do fluxo com arte).
  if (op.artOption === 'contratar') chave = 'pedido_em_verificacao';
  else if (op.singlePayment || op.paidOption === 'pago') chave = 'pago';
  else if (op.paidOption === 'pago_50') chave = 'pago_50';
  else if (op.totalCents > 0 && op.entry1AmountCents >= op.totalCents) chave = 'pago';
  // Manual zerado/parcial abaixo de 50%: pagamento pendente de
  // aprovação (mesma precedência do servidor).
  else if (op.totalCents > 0 && op.entry1AmountCents * 2 < op.totalCents)
    chave = 'pagamento_pendente_aprovacao';
  else chave = 'pedido_em_verificacao';
  return { chave, rotulo: STATUS_ROTULOS[chave]?.rotulo ?? chave };
}

export function precoUnitario(produto: Produto, tamanho: string, cores: number): number {
  return precoUnitarioCentavos(produto, tamanho, cores);
}

/**
 * Banner/adesivo por m² — mesma regra do servidor
 * (@cardgraf/regras/pricing). O recorte soma o adicional do produto
 * POR M² (padrão +R$ 20,00/m²), não por peça. O cálculo oficial é
 * sempre o do servidor; aqui é só a prévia na tela.
 */
export const ehPorM2 = (produto: Produto) => produto.pricingMode === 'm2';

/** Preço do m² aplicado (com o adicional do recorte, quando houver). */
export function precoM2Aplicado(produto: Produto, comRecorte: boolean): number {
  return precoM2AplicadoCentavos(produto.pricePerM2Cents, comRecorte, produto.cutExtraPerM2Cents);
}

/**
 * Área (m²) e valor de UMA peça. Rodada 8A (decisão 5A): a prévia usa
 * a MESMA função do servidor (@cardgraf/regras/pricing), com medidas
 * em milímetros e área mínima de cobrança. Medida zerada continua só
 * prévia vazia na tela; ao finalizar, o servidor recusa como antes.
 */
export function calcularItemPorM2(
  produto: Produto,
  larguraMetros: number,
  alturaMetros: number,
  comRecorte: boolean,
): {
  areaM2: number;
  areaCobradaM2: number;
  areaCobradaMm2: number;
  precoM2Cents: number;
  unitarioCents: number;
} {
  const precoM2Cents = precoM2Aplicado(produto, comRecorte);
  if (!(larguraMetros > 0) || !(alturaMetros > 0)) {
    return { areaM2: 0, areaCobradaM2: 0, areaCobradaMm2: 0, precoM2Cents, unitarioCents: 0 };
  }
  const calculo = calcularPrecoPorM2({
    larguraMetros,
    alturaMetros,
    precoM2Centavos: produto.pricePerM2Cents,
    comRecorte,
    recorteExtraM2Centavos: produto.cutExtraPerM2Cents,
    areaMinimaM2X10000: produto.minAreaM2X10000,
    larguraMinimaMm: produto.minWidthMm,
    alturaMinimaMm: produto.minHeightMm,
  });
  return {
    areaM2: calculo.areaM2,
    areaCobradaM2: calculo.areaCobradaM2,
    areaCobradaMm2: calculo.areaCobradaMm2,
    precoM2Cents: calculo.precoM2AplicadoCentavos,
    unitarioCents: calculo.unitPriceCents,
  };
}

export const formatarPercentualFaixa = (discountPercentX100: number) =>
  `${(discountPercentX100 / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}%`;

/** Faixas vigentes da configuração (variação substitui produto). */
export function faixasDoProduto(produto: Produto, variationId?: string | null) {
  return faixasPrecoAplicaveis(produto.priceTiers ?? [], variationId ?? '');
}

/** Selo curto do catálogo; nunca fala em quantidade mínima de compra. */
export function seloFaixaProduto(produto: Produto): string | null {
  // Só faixa vigente vira selo: futura/inativa/expirada nunca é
  // anunciada, nem quando a administradora recebe a lista completa.
  const vigentes = [
    ...faixasDoProduto(produto, ''),
    ...produto.variations.flatMap((v) => faixasDoProduto(produto, v.id)),
  ].filter((f) => f.discountPercentX100 > 0);
  const menor = [...vigentes].sort((a, b) => a.minQuantity - b.minQuantity)[0];
  return menor ? `preço cai a partir de ${menor.minQuantity} un.` : null;
}

/**
 * Menor unitário realmente alcançável no catálogo: combina tamanho,
 * cores e variação mais baratos com o maior percentual de faixa do
 * escopo correspondente. Em m², é o menor preço por m² alcançável.
 */
export function menorPrecoProdutoCentavos(produto: Produto): number {
  const variacoes = produto.variations.length
    ? produto.variations
    : [{ id: '', label: '', description: '', photoUrl: null, productionDays: null, factor: 1 }];
  const candidatos = variacoes.map((variacao) => {
    const maiorPercentual = Math.max(
      0,
      ...faixasDoProduto(produto, variacao.id).map((f) => f.discountPercentX100),
    );
    if (ehPorM2(produto)) {
      return aplicarFaixaPrecoCentavos(
        Math.round(produto.pricePerM2Cents * (variacao.factor ?? 1)),
        maiorPercentual,
      );
    }
    const tamanhos = produto.sizes.length ? produto.sizes : [{ label: '', factor: 1 }];
    const cores = produto.colorOptions.length ? produto.colorOptions : [{ colors: 1, factor: 1 }];
    return Math.min(
      ...tamanhos.flatMap((tamanho) =>
        cores.map((cor) =>
          aplicarFaixaPrecoCentavos(
            Math.round(
              precoUnitarioCentavos(produto, tamanho.label, cor.colors) * (variacao.factor ?? 1),
            ),
            maiorPercentual,
          ),
        ),
      ),
    );
  });
  return Math.min(...candidatos);
}

/** Número em pt-BR com 2 a 4 casas, sem zeros desnecessários (0,96 / 1,20). */
export function formatarNumero(valor: number): string {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}
export const formatarAreaM2 = (areaM2: number) => `${formatarNumero(areaM2)} m²`;

/** Rótulo de preço do produto (catálogo/tabela): unidade ou por m². */
export function rotuloPrecoProduto(produto: Produto): string {
  if (!ehPorM2(produto)) return `a partir de ${reais(menorPrecoProdutoCentavos(produto))}/un.`;
  const recorte = produto.supportsCut
    ? ` • com recorte ${reais(precoM2Aplicado(produto, true))}/m²`
    : '';
  return `a partir de ${reais(menorPrecoProdutoCentavos(produto))}/m²${recorte}`;
}

/**
 * Descrição completa de um item do pedido (orçamento, lista, WhatsApp).
 * Item por m² mostra medidas, área, preço do m² e o recorte explícito:
 * "Adesivo (com recorte): 1,00 m × 0,50 m = 0,50 m² × R$ 100,00/m²
 *  (R$ 80,00 + R$ 20,00 do recorte) = R$ 50,00 por peça × 2"
 */
/** Retrato de um acabamento do item (nome, cobrança, quantidade, prazo). */
export function descricaoAcabamentoItem(f: AcabamentoItemPedido): string {
  const cobranca =
    f.priceCents <= 0
      ? 'grátis'
      : f.pricingMode === 'm2'
        ? `${reais(f.priceCents)}/m²`
        : f.pricingMode === 'linha'
          ? `${reais(f.priceCents)} por item do carrinho`
          : f.pricingMode === 'pedido'
            ? `${reais(f.priceCents)} uma vez por pedido`
            : `${reais(f.priceCents)} por peça`;
  const quantidade =
    f.quantityPerUnit != null && f.quantityPerUnit > 1
      ? `, ${f.quantityPerUnit} por ${f.pricingMode === 'linha' || f.pricingMode === 'pedido' ? 'item' : 'peça'}${f.totalQuantity != null ? ` (total ${f.totalQuantity})` : ''}`
      : f.totalQuantity != null && f.totalQuantity > 1
        ? `, total ${f.totalQuantity}`
        : '';
  const areaCobradaM2 =
    f.chargedAreaM2 ?? (f.chargedAreaM2X10000 != null ? f.chargedAreaM2X10000 / 10_000 : null);
  const area =
    f.pricingMode === 'm2' && areaCobradaM2 != null
      ? `, área cobrada total ${formatarAreaM2(areaCobradaM2)}`
      : '';
  const prazo = f.additionalDays > 0 ? `, +${f.additionalDays} dia(s) úteis de prazo` : '';
  const umaVez =
    f.pricingMode === 'pedido'
      ? f.totalCents > 0
        ? ', cobrado uma vez neste pedido'
        : ', já cobrado uma vez neste pedido'
      : '';
  return `${f.name} (${cobranca}${quantidade}${area}${prazo}${umaVez})`;
}

/** Sufixo "; acabamentos: ..." da descrição do item (vazio sem retrato). */
function sufixoAcabamentosItem(i: ItemPedido): string {
  if (!i.finishes?.length) return '';
  return (
    `; acabamentos: ${i.finishes.map(descricaoAcabamentoItem).join(' • ')}` +
    ` = ${reais(i.finishesTotalCents ?? i.finishes.reduce((soma, f) => soma + f.totalCents, 0))}`
  );
}

/**
 * Linhas de acabamento do pedido inteiro (retrato por item + total),
 * p/ orçamento, WhatsApp e detalhe. Pedido antigo sem acabamento:
 * nenhuma linha, igual a antes.
 */
export function linhasAcabamentosPedido(pedido: Pedido): string[] {
  const comAcabamento = pedido.items.filter((i) => i.finishes?.length);
  if (comAcabamento.length === 0 && !(pedido.finishesTotalCents ?? 0)) return [];
  const linhas = comAcabamento.flatMap((i) =>
    (i.finishes ?? []).map(
      (f) =>
        `Acabamento — ${i.productName}: ${descricaoAcabamentoItem(f)} = ${reais(f.totalCents)}`,
    ),
  );
  const total =
    pedido.finishesTotalCents ??
    pedido.items.reduce(
      (soma, i) => soma + (i.finishes ?? []).reduce((s, f) => s + f.totalCents, 0),
      0,
    );
  linhas.push(`Acabamentos (total): ${total > 0 ? reais(total) : 'grátis'}`);
  return linhas;
}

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
    const areaCobrada = i.chargedAreaM2 ?? i.areaM2;
    const detalheArea =
      Math.abs(areaCobrada - i.areaM2) > 0.000001
        ? ` (área real ${formatarAreaM2(i.areaM2)}; área cobrada ${formatarAreaM2(areaCobrada)} pelo mínimo do produto)`
        : '';
    return (
      `${i.productName}${variacao}${rotuloRecorte}: ` +
      `${formatarNumero(i.widthMeters)} m × ${formatarNumero(i.heightMeters)} m = ` +
      `${formatarAreaM2(areaCobrada)} cobrados${detalheArea} × ${reais(precoBase + extra)}/m²${detalheRecorte} = ` +
      `${reais(i.unitPriceCents)} por peça${detalheFaixaItem(i)} × ${i.quantity}` +
      sufixoAcabamentosItem(i)
    );
  }
  return (
    `${i.productName}${variacao}` +
    `${i.size ? ` (${i.size} · ${i.colors} cor${i.colors > 1 ? 'es' : ''})` : ''}: ` +
    `${reais(i.unitPriceCents)}${detalheFaixaItem(i)} × ${i.quantity}` +
    sufixoAcabamentosItem(i)
  );
}

function detalheFaixaItem(i: ItemPedido): string {
  return i.priceTierMinQuantity && (i.priceTierDiscountPercentX100 ?? 0) > 0
    ? ` (faixa a partir de ${i.priceTierMinQuantity} un.: -${formatarPercentualFaixa(i.priceTierDiscountPercentX100 ?? 0)}` +
        `${i.baseUnitPriceCents ? `, de ${reais(i.baseUnitPriceCents)}` : ''})`
    : '';
}

/** Arte por item (retrato) + total; pedido antigo sem retrato mantém o total. */
export function linhasCriacaoArte(pedido: Pedido): string[] {
  if (pedido.artOption !== 'contratar' && pedido.artFeeCents <= 0) return [];
  const somaItens = pedido.items.reduce((soma, i) => soma + (i.artFeeCents ?? 0), 0);
  if (somaItens === 0 && pedido.artFeeCents > 0)
    return [`Criação de arte: ${reais(pedido.artFeeCents)}`];
  const linhas = pedido.items.map(
    (i) =>
      `Criação de arte — ${i.productName}: ${(i.artFeeCents ?? 0) > 0 ? reais(i.artFeeCents ?? 0) : 'grátis'}`,
  );
  linhas.push(
    `Criação de arte (total): ${pedido.artFeeCents > 0 ? reais(pedido.artFeeCents) : 'grátis'}`,
  );
  return linhas;
}

/** Rótulo curto da arte de um produto (catálogo/carrinho). */
export function rotuloArteProduto(artFeeCents: number): string {
  return artFeeCents > 0 ? `criação de arte ${reais(artFeeCents)}` : 'arte grátis';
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
  if ((pedido.tierDiscountCents ?? 0) > 0)
    linhas.push(`Desconto das faixas por quantidade: -${reais(pedido.tierDiscountCents ?? 0)}`);
  if ((pedido.globalDiscountCents ?? 0) > 0)
    linhas.push(`Desconto geral por quantidade: -${reais(pedido.globalDiscountCents ?? 0)}`);
  if (
    pedido.discountCents > 0 &&
    !(pedido.tierDiscountCents ?? 0) &&
    !(pedido.globalDiscountCents ?? 0)
  )
    linhas.push(`Desconto por quantidade: -${reais(pedido.discountCents)}`);
  // Acabamentos fora de faixa/desconto geral, antes da arte:
  // total = subtotal − descontos + acabamentos + arte.
  linhas.push(...linhasAcabamentosPedido(pedido));
  linhas.push(...linhasCriacaoArte(pedido));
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
  linhas.push(textoEntrada('1ª entrada (sinal)', e1));
  // 2ª entrada zerada não é "paga": quem diz o valor devido é a linha
  // "Falta pagar" logo abaixo.
  if (e2.amountCents > 0) linhas.push(textoEntrada('2ª entrada (restante)', e2));
  const aPagarSegunda = textoAPagarSegundaEntrada(pedido);
  if (aPagarSegunda) linhas.push(aPagarSegunda);
  const faltaPagar = textoFaltaPagar(pedido);
  if (faltaPagar) linhas.push(faltaPagar);
  linhas.push(
    textoImpressaoApos50({
      entry1AmountCents: pedido.entry1AmountCents,
      totalCents: pedido.totalCents,
    }),
  );
  if (temPixComValor([e1, e2])) linhas.push(AVISO_COMPROVANTE_PIX);
  if (pedido.artOption === 'contratar') {
    linhas.push(
      'Criação de arte contratada: nossa equipe cria a arte e envia para aprovação ' +
        'em até 4 dias úteis (sábado, domingo e feriado não contam).',
    );
    if (pedido.designerContactDueDate)
      linhas.push(
        `O designer entra em contato no WhatsApp em até 1 dia útil (previsão: ${dataBR(pedido.designerContactDueDate)}) para receber os dados da arte.`,
      );
    if (pedido.artApprovalDueDate)
      linhas.push(`Previsão de envio da arte para aprovação: ${dataBR(pedido.artApprovalDueDate)}`);
  }
  if (pedido.interestCents > 0)
    linhas.push(`Total com juros do cartão: ${reais(pedido.amountDueCents)}`);
  linhas.push(textoPrazoEntrega(pedido));
  const cliente = statusClientePedido(pedido);
  linhas.push(`Status: ${cliente.label} — ${cliente.detail}`);
  linhas.push(`Pagamento: ${cliente.paymentLabel}`);
  linhas.push(`Fluxo do pedido: ${cliente.steps.map((e) => e.label).join(' → ')}`);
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

/** Fase 2 — pagamento: taxa, arte e simulação vêm de @cardgraf/regras. */
// Passo 12, Rodada 1: ficou local porque o servidor também aceita
// "credito" sem acento (@cardgraf/regras/pagamento); na tela as formas
// são fixas com acento, então hoje dá o mesmo — unificar é decisão da
// dona (manual §47), junto de montarEntradas abaixo.
export const ehCartaoCredito = (forma: string) => forma.toLowerCase().includes('crédito');

export interface EntradaResumo {
  amountCents: number;
  method: string;
  installments: number;
  interestCents: number;
  totalCents: number;
  installmentValueCents: number;
}

/**
 * Prévia das duas entradas na tela.
 * Passo 12, Rodada 1: ficou local porque NÃO é idêntica ao servidor
 * (@cardgraf/regras/pagamento, montarDuasEntradas): aqui
 * amountDueCents é a soma das entradas digitadas + juros, e no
 * servidor é sempre total + juros (docs/REGRAS.md, Tabela 2); o
 * servidor também arredonda o valor manual p/ centavos. No manual
 * parcial com cartão, o "total com juros" da prévia difere do valor
 * que o pedido grava. Unificar muda o número da tela; aguarda
 * decisão da dona (manual §47).
 */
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
  /** O que ainda falta pagar depois da 1ª entrada (total − 1ª entrada):
   *  ex.: os outros 50% do "pago 50%", devidos na 2ª entrada, na
   *  retirada ou antes da entrega. */
  remainingCents: number;
} {
  const total = Math.max(0, Math.round(op.totalCents));
  let base1: number;
  let base2: number;
  // Regras travadas (mesma precedência do servidor): "pago 50%" fixa a 1ª entrada na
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
    // Valor manual NÃO auto-completa (igual ao servidor): começa
    // 0/0 e só vale o que a pessoa digitar em cada entrada. O que
    // falta pagar é total − 1ª entrada (remainingCents abaixo).
    base1 =
      typeof op.entry1AmountCents === 'number'
        ? Math.min(total, Math.max(0, op.entry1AmountCents))
        : 0;
    base2 =
      typeof op.entry2AmountCents === 'number'
        ? Math.min(total, Math.max(0, op.entry2AmountCents))
        : 0;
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
    remainingCents: Math.max(0, total - entry1.amountCents),
  };
}

export function textoEntrada(rotulo: string, e: EntradaResumo): string {
  if (e.amountCents <= 0) return `${rotulo}: ${reais(0)} (ainda não pago)`;
  const parcelas =
    e.installments > 1
      ? ` em ${e.installments}× de ${reais(e.installmentValueCents)} (juros de ${reais(e.interestCents)})`
      : '';
  return `${rotulo}: ${reais(e.totalCents)} — ${e.method}${parcelas}`;
}

/** Máscara de WhatsApp BR enquanto digita: (81) 99999-9999. */
export function mascaraWhatsappBr(valor: string): string {
  let d = valor.replace(/\D/g, '');
  if (d.startsWith('55') && d.length > 11) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function whatsappBrValido(valor: string): boolean {
  const d = valor.replace(/\D/g, '');
  if (!d) return true;
  const nacional = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
  return nacional.length === 11 && nacional[2] === '9';
}

/** Status simplificado do cliente (4.3), mesma regra do servidor. */
export function statusClientePedido(dados: DadosFluxoPedido): StatusClientePedido {
  if (dados.clientStatus) return dados.clientStatus;
  return statusCliente({
    status: dados.status ?? 'orcamento_enviado',
    productionStatus: dados.productionStatus,
    paymentStatus: dados.paymentStatus,
    totalCents: dados.totalCents,
    confirmedCents: dados.paidCents,
    pendingCents: dados.pendingPaymentCents,
    dueDate: dados.dueDate,
    approvedAt: dados.approvedAt,
    paymentConfirmedAt: dados.paymentConfirmedAt,
    paymentFinalConfirmedAt: dados.paymentFinalConfirmedAt,
  });
}
