/**
 * Estudo (Rodada 6B): fonte única do preço, compartilhada entre tela
 * e servidor para a prévia nunca divergir da cobrança. Dinheiro é
 * sempre centavos inteiros — float em dinheiro acumula erro de
 * arredondamento. Quem decide o valor final é o servidor; a tela só
 * mostra a mesma conta. Pedido guarda retrato destes valores para o
 * painel mudar depois sem alterar pedido antigo.
 */
import { hojeNaLoja } from './datas';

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
 * Faixa de preço por quantidade de um produto ou de uma variação
 * (Fase 1, Rodada 8A; decisão 1A da Suelen): percentual de desconto
 * sobre o unitário/peça já configurado. O percentual viaja como
 * inteiro de centésimos de ponto percentual: 750 = 7,50%. Assim a
 * tela, o servidor e o banco nunca dependem de float para dinheiro.
 */
export interface FaixaPrecoQuantidade {
  id?: number;
  productId?: number;
  /** Vazio/nulo = faixa do produto inteiro; preenchido = só da variação. */
  variationId?: string | null;
  minQuantity: number;
  discountPercentX100: number;
  active?: boolean;
  /** Vigência opcional em AAAA-MM-DD, no fuso da instalação. */
  startsOn?: string | null;
  endsOn?: string | null;
}

/** A faixa está ativa e dentro da vigência no dia da loja? */
export function faixaPrecoVigente(
  faixa: FaixaPrecoQuantidade,
  hoje: string = hojeNaLoja(),
): boolean {
  if (faixa.active === false) return false;
  if (faixa.startsOn && hoje < faixa.startsOn) return false;
  if (faixa.endsOn && hoje > faixa.endsOn) return false;
  return true;
}

/**
 * Faixas que valem para a configuração escolhida, ordenadas pela
 * quantidade. Faixa vigente da variação substitui a do produto
 * inteiro (nunca soma); faixa inativa/fora da vigência não bloqueia
 * a faixa do produto. Abaixo da primeira faixa vale o preço atual.
 */
export function faixasPrecoAplicaveis<T extends FaixaPrecoQuantidade>(
  faixas: readonly T[] | null | undefined,
  variationId?: string | null,
  hoje: string = hojeNaLoja(),
): T[] {
  const vigentes = (faixas ?? []).filter((faixa) => faixaPrecoVigente(faixa, hoje));
  const daVariacao = variationId
    ? vigentes.filter((faixa) => faixa.variationId === variationId)
    : [];
  const escolhidas = daVariacao.length
    ? daVariacao
    : vigentes.filter((faixa) => !faixa.variationId);
  return [...escolhidas].sort(
    (a, b) => a.minQuantity - b.minQuantity || b.discountPercentX100 - a.discountPercentX100,
  );
}

/** Maior faixa alcançada pela quantidade que conta para a faixa. */
export function selecionarFaixaPreco<T extends FaixaPrecoQuantidade>(
  faixas: readonly T[] | null | undefined,
  variationId: string | null | undefined,
  quantidadeContada: number,
  hoje: string = hojeNaLoja(),
): T | null {
  const aplicaveis = faixasPrecoAplicaveis(faixas, variationId, hoje).filter(
    (faixa) => quantidadeContada >= faixa.minQuantity,
  );
  return aplicaveis.at(-1) ?? null;
}

/** Próxima faixa ainda não alcançada, para o incentivo no carrinho. */
export function proximaFaixaPreco<T extends FaixaPrecoQuantidade>(
  faixas: readonly T[] | null | undefined,
  variationId: string | null | undefined,
  quantidadeContada: number,
  hoje: string = hojeNaLoja(),
): T | null {
  return (
    faixasPrecoAplicaveis(faixas, variationId, hoje).find(
      (faixa) => quantidadeContada < faixa.minQuantity && faixa.discountPercentX100 > 0,
    ) ?? null
  );
}

/** Unitário final depois do percentual da faixa, arredondado ao centavo. */
export function aplicarFaixaPrecoCentavos(
  unitarioBaseCentavos: number,
  discountPercentX100: number,
): number {
  const percentual = Math.min(9000, Math.max(0, Math.round(discountPercentX100)));
  return Math.round((unitarioBaseCentavos * (10_000 - percentual)) / 10_000);
}

export interface ItemTotaisComFaixas {
  baseUnitPriceCents: number;
  quantity: number;
  tierDiscountPercentX100?: number;
  /** Item com faixa aplicada só entra no desconto geral se a adm ligar. */
  globalDiscountEligible: boolean;
}

export interface TotaisComFaixas {
  /** Soma dos itens antes de qualquer desconto (base do orçamento). */
  subtotalCents: number;
  tierDiscountCents: number;
  globalDiscountCents: number;
  /** Desconto total compatível: faixas + desconto geral. */
  discountCents: number;
  totalCents: number;
  linhas: {
    baseUnitPriceCents: number;
    unitPriceCents: number;
    baseTotalCents: number;
    totalCents: number;
    tierDiscountCents: number;
  }[];
}

/**
 * Totais da Rodada 8A, fonte única da prévia e do servidor:
 * preço-base da configuração -> faixa do produto/variação ->
 * desconto geral só nos itens elegíveis. A arte entra depois, fora
 * daqui, e continua sem desconto. Sem faixa, o resultado é o mesmo
 * desconto geral de antes.
 */
export function calcularTotaisComFaixas(itens: ItemTotaisComFaixas[]): TotaisComFaixas {
  const linhas = itens.map((item) => {
    const unitPriceCents = aplicarFaixaPrecoCentavos(
      item.baseUnitPriceCents,
      item.tierDiscountPercentX100 ?? 0,
    );
    const baseTotalCents = item.baseUnitPriceCents * item.quantity;
    const totalCents = unitPriceCents * item.quantity;
    return {
      baseUnitPriceCents: item.baseUnitPriceCents,
      unitPriceCents,
      baseTotalCents,
      totalCents,
      tierDiscountCents: baseTotalCents - totalCents,
    };
  });
  const subtotalCents = linhas.reduce((soma, linha) => soma + linha.baseTotalCents, 0);
  const tierDiscountCents = linhas.reduce((soma, linha) => soma + linha.tierDiscountCents, 0);
  const elegiveis = itens
    .map((item, indice) => ({ item, linha: linhas[indice] }))
    .filter(({ item }) => item.globalDiscountEligible);
  const quantidadeElegivel = elegiveis.reduce((soma, { item }) => soma + item.quantity, 0);
  const subtotalElegivel = elegiveis.reduce((soma, { linha }) => soma + linha.totalCents, 0);
  const globalDiscountCents = Math.round(
    subtotalElegivel * descontoPorQuantidade(quantidadeElegivel),
  );
  const discountCents = tierDiscountCents + globalDiscountCents;
  return {
    subtotalCents,
    tierDiscountCents,
    globalDiscountCents,
    discountCents,
    totalCents: subtotalCents - discountCents,
    linhas,
  };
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
  /** Área real exata em mm² (larguraMm × alturaMm), sem arredondar. */
  areaMm2: number;
  /** Área cobrada exata em mm² por peça, já com os mínimos do produto. */
  areaCobradaMm2: number;
  /** Área real × 10.000 (inteiro p/ banco): 0,96 m² = 9600. */
  areaM2X10000: number;
  /** Área efetivamente cobrada (mínimo do produto pode aumentar). */
  areaCobradaM2: number;
  /** Área cobrada × 10.000, arredondada só para o retrato no banco. */
  areaCobradaM2X10000: number;
  /** Mínimos configurados no produto no momento do cálculo. */
  areaMinimaM2X10000: number | null;
  larguraMinimaMm: number | null;
  alturaMinimaMm: number | null;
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
  /** Cobrança mínima por peça (Rodada 8A); vazio/0 = sem mínimo. */
  areaMinimaM2X10000?: number | null;
  larguraMinimaMm?: number | null;
  alturaMinimaMm?: number | null;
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
  // Cobrança mínima (decisão 4A): produz a medida pedida, sem recusar,
  // mas cobra pelo menos a área mínima e respeita largura/altura
  // mínimas na área cobrada. O recorte usa a mesma área cobrada,
  // porque ele já está dentro do preço do m² aplicado.
  const areaMinimaM2X10000 =
    op.areaMinimaM2X10000 && op.areaMinimaM2X10000 > 0 ? Math.round(op.areaMinimaM2X10000) : null;
  const larguraMinimaMm =
    op.larguraMinimaMm && op.larguraMinimaMm > 0 ? Math.round(op.larguraMinimaMm) : null;
  const alturaMinimaMm =
    op.alturaMinimaMm && op.alturaMinimaMm > 0 ? Math.round(op.alturaMinimaMm) : null;
  const areaCobradaMm2 = Math.max(
    larguraMm * alturaMm,
    areaMinimaM2X10000 ? areaMinimaM2X10000 * 100 : 0,
    (larguraMinimaMm ?? 0) * alturaMm,
    larguraMm * (alturaMinimaMm ?? 0),
    (larguraMinimaMm ?? 0) * (alturaMinimaMm ?? 0),
  );
  const areaCobrada = areaCobradaMm2 / 1_000_000;
  const precoM2Aplicado = precoM2AplicadoCentavos(
    op.precoM2Centavos,
    op.comRecorte,
    op.recorteExtraM2Centavos,
  );
  return {
    larguraMm,
    alturaMm,
    areaM2: area,
    areaMm2: larguraMm * alturaMm,
    areaCobradaMm2,
    areaM2X10000: Math.round(area * 10_000),
    areaCobradaM2: areaCobrada,
    areaCobradaM2X10000: Math.round(areaCobrada * 10_000),
    areaMinimaM2X10000,
    larguraMinimaMm,
    alturaMinimaMm,
    precoM2AplicadoCentavos: precoM2Aplicado,
    unitPriceCents: Math.round(areaCobrada * precoM2Aplicado),
  };
}

/**
 * Acabamentos (Fase 1, Rodada 8B; decisões 6A/7A/8A da Suelen):
 * estrutura nasce vazia, preço só existe se a administradora cadastrar
 * no painel (zero só quando ela cadastrar zero) e o prazo do item soma
 * o MAIOR prazo adicional entre os acabamentos selecionados — nunca a
 * soma de todos. Esta é a fonte única da prévia da tela e do servidor;
 * o preço oficial continua sendo recalculado no servidor, nunca o que
 * a tela mandar.
 */
export type ModoCobrancaAcabamento = 'linha' | 'unidade' | 'm2' | 'pedido';
export type ModoSelecaoAcabamento = 'unica' | 'multipla';

export interface CalculoAcabamentoCentavos {
  pricingMode: ModoCobrancaAcabamento;
  /** Preço efetivo em centavos (o do acabamento ou o deste produto/variação). */
  priceCents: number;
  /** Quantidade do acabamento por peça/linha (1 quando não há quantidade). */
  quantityPerUnit?: number | null;
  /** Quantidade de peças da linha do pedido. */
  quantity?: number;
  /**
   * Área cobrada EXATA por peça em mm² (produto por m², já com área
   * mínima e recorte na área cobrada). Preferir este campo: o cálculo
   * sai racional exato, sem depender do retrato arredondado ×10.000.
   */
  chargedAreaMm2PerPiece?: number | null;
  /** Reserva p/ prévia que só tem a área em m² (float) por peça. */
  chargedAreaM2PerPiece?: number | null;
}

/**
 * Valor de um acabamento numa linha, em centavos:
 * - `linha`: preço × quantidade própria da linha;
 * - `unidade`: preço × peças × quantidade por peça;
 * - `m2`: preço × área cobrada total das peças × quantidade por peça,
 *   arredondado ao centavo sobre a área exata em mm²;
 * - `pedido`: preço uma única vez no pedido (a repetição do mesmo
 *   acabamento em várias linhas é resolvida em
 *   `alocarCobrancaUnicaAcabamentos`, que cobra só o maior preço).
 */
export function calcularAcabamentoCentavos(op: CalculoAcabamentoCentavos): number {
  const preco = Math.max(0, Math.round(op.priceCents));
  const porPeca = Math.max(1, Math.round(op.quantityPerUnit ?? 1));
  const pecas = Math.max(0, Math.round(op.quantity ?? 1));
  switch (op.pricingMode) {
    case 'linha':
      return preco * porPeca;
    case 'unidade':
      return preco * pecas * porPeca;
    case 'pedido':
      return preco;
    case 'm2': {
      if (op.chargedAreaMm2PerPiece != null && op.chargedAreaMm2PerPiece > 0) {
        // Racional exato: centavos = preço × mm² total / 1.000.000,
        // arredondando meio centavo para cima. BigInt evita perder
        // precisão quando área × peças × quantidade fica grande.
        const numerador =
          BigInt(preco) *
          BigInt(Math.round(op.chargedAreaMm2PerPiece)) *
          BigInt(pecas) *
          BigInt(porPeca);
        return Number((numerador + 500_000n) / 1_000_000n);
      }
      const areaM2 = Math.max(0, op.chargedAreaM2PerPiece ?? 0);
      return Math.round(preco * areaM2 * pecas * porPeca);
    }
  }
}

/** Ocorrência de acabamento já calculada numa linha do pedido. */
export interface OcorrenciaAcabamento {
  finishId: number;
  pricingMode: ModoCobrancaAcabamento;
  /** Preço efetivo desta ocorrência (pode variar por produto/variação). */
  priceCents: number;
  totalCents: number;
}

/**
 * Cobrança "uma vez no pedido": o mesmo acabamento repetido em várias
 * linhas cobra uma vez só, pelo MAIOR preço efetivo entre as
 * ocorrências, alocado na primeira ocorrência desse maior preço; as
 * demais ficam com total zero. `chargedOnce` marca só a ocorrência
 * que carrega a cobrança (nos outros modos é sempre falso, porque a
 * cobrança é da própria linha). A ordem das ocorrências é a ordem das
 * linhas/seleções do pedido e não muda.
 */
export function alocarCobrancaUnicaAcabamentos<T extends OcorrenciaAcabamento>(
  ocorrencias: readonly T[],
): (T & { chargedOnce: boolean })[] {
  const maiorPrecoPorAcabamento = new Map<number, number>();
  for (const ocorrencia of ocorrencias) {
    if (ocorrencia.pricingMode !== 'pedido') continue;
    maiorPrecoPorAcabamento.set(
      ocorrencia.finishId,
      Math.max(maiorPrecoPorAcabamento.get(ocorrencia.finishId) ?? 0, ocorrencia.priceCents),
    );
  }
  const jaCobrado = new Set<number>();
  return ocorrencias.map((ocorrencia) => {
    if (ocorrencia.pricingMode !== 'pedido') return { ...ocorrencia, chargedOnce: false };
    const maiorPreco = maiorPrecoPorAcabamento.get(ocorrencia.finishId) ?? ocorrencia.priceCents;
    if (ocorrencia.priceCents === maiorPreco && !jaCobrado.has(ocorrencia.finishId)) {
      jaCobrado.add(ocorrencia.finishId);
      return { ...ocorrencia, totalCents: maiorPreco, chargedOnce: true };
    }
    return { ...ocorrencia, totalCents: 0, chargedOnce: false };
  });
}

/** Maior prazo adicional (dias) entre os acabamentos selecionados. */
export function maiorAdicionalPrazoAcabamentosDias(
  acabamentos: readonly { additionalDays?: number | null }[] | null | undefined,
): number {
  return (acabamentos ?? []).reduce(
    (maior, acabamento) => Math.max(maior, Math.max(0, Math.round(acabamento.additionalDays ?? 0))),
    0,
  );
}

/**
 * Prazo do item com acabamentos (decisão 8A): prazo base do
 * produto/variação + o maior adicional selecionado. O prazo do pedido
 * continua sendo o maior prazo entre os itens.
 */
export function prazoItemComAcabamentosDias(
  prazoBaseDias: number,
  acabamentos: readonly { additionalDays?: number | null }[] | null | undefined,
): number {
  return prazoBaseDias + maiorAdicionalPrazoAcabamentosDias(acabamentos);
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


/** Produto mínimo p/ o "a partir de" do catálogo e do feed OLX. */
export interface ProdutoMenorPreco {
  pricingMode?: string | null;
  basePriceCents: number;
  pricePerM2Cents?: number | null;
  sizes?: readonly OpcaoTamanhoPreco[] | null;
  colorOptions?: readonly OpcaoCoresPreco[] | null;
  variations?: readonly { id: string; factor?: number | null }[] | null;
  priceTiers?: readonly FaixaPrecoQuantidade[] | null;
}

/**
 * Menor preço realmente alcançável no catálogo: combina tamanho,
 * cores e variação mais baratos com o maior percentual de faixa
 * vigente do escopo correspondente. Em m², é o menor preço por m²
 * alcançável (sem recorte, como no card do catálogo). Fonte única
 * da tela, do servidor e do feed para marketplace (Rodada 4D):
 * o arquivo nunca anuncia preço diferente do "a partir de" do site.
 */
export function menorPrecoProdutoCentavos(
  produto: ProdutoMenorPreco,
  hoje: string = hojeNaLoja(),
): number {
  const variacoes = produto.variations?.length ? produto.variations : [{ id: '', factor: 1 }];
  const candidatos = variacoes.map((variacao) => {
    const maiorPercentual = Math.max(
      0,
      ...faixasPrecoAplicaveis(produto.priceTiers ?? [], variacao.id, hoje).map(
        (f) => f.discountPercentX100,
      ),
    );
    if (produto.pricingMode === 'm2') {
      return aplicarFaixaPrecoCentavos(
        Math.round((produto.pricePerM2Cents ?? 0) * (variacao.factor ?? 1)),
        maiorPercentual,
      );
    }
    const tamanhos = produto.sizes?.length ? produto.sizes : [{ label: '', factor: 1 }];
    const cores = produto.colorOptions?.length ? produto.colorOptions : [{ colors: 1, factor: 1 }];
    return Math.min(
      ...tamanhos.flatMap((tamanho) =>
        cores.map((cor) =>
          aplicarFaixaPrecoCentavos(
            Math.round(
              precoUnitarioCentavos(
                {
                  basePriceCents: produto.basePriceCents,
                  sizes: [...tamanhos],
                  colorOptions: [...cores],
                },
                tamanho.label,
                cor.colors,
              ) * (variacao.factor ?? 1),
            ),
            maiorPercentual,
          ),
        ),
      ),
    );
  });
  return Math.min(...candidatos);
}

/** Ajuste percentual do feed (centésimos; pode ser negativo) sobre o catálogo. */
export function aplicarAjustePercentualCentavos(
  precoCentavos: number,
  ajustePercentX100: number,
): number {
  const ajuste = Math.round(ajustePercentX100);
  return Math.round((precoCentavos * (10_000 + ajuste)) / 10_000);
}
