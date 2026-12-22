import { describe, expect, it } from 'vitest';
import {
  alocarCobrancaUnicaAcabamentos,
  calcularAcabamentoCentavos,
  calcularPrecoPorM2,
  maiorAdicionalPrazoAcabamentosDias,
  prazoItemComAcabamentosDias,
  type ModoCobrancaAcabamento,
} from '../../../../packages/regras/src/pricing';
import {
  criarAcabamentoSchema,
  finishDto,
  orderItemFinishDto,
  productFinishOptionDto,
} from '../dto/finishes.dto';
import { itemPedidoSchema } from '../dto/orders.dto';
import {
  gerarPdfOrcamento,
  linhasAcabamentosExternas,
  linhasOrcamentoPdf,
  linhasTotalAcabamentosExternas,
  mensagemPedidoRegistrado,
  type PedidoExterno,
} from '../domain/notificacoes-externas';
import { calcularTotaisCarrinho } from '../../../web/src/utils/carrinho';
import {
  escolhasPadraoAcabamentos,
  problemasAcabamentos,
  vinculosAcabamentoAplicaveis,
} from '../../../web/src/utils/acabamentos';
import { linhasAcabamentosPedido, textoOrcamento } from '../../../web/src/utils/format';
import type { Acabamento, Pedido, Produto, VinculoAcabamentoProduto } from '../../../web/src/types';

/**
 * Fase 1, Rodada 8B — acabamentos (decisões 6A/7A/8A): regras puras
 * compartilhadas tela × servidor, prévia do carrinho, DTOs e linhas do
 * orçamento externo/PDF/WhatsApp. Esperado vem das decisões, não do
 * código: estrutura vazia, preço só cadastrado pela administradora
 * (zero só explícito), prazo = maior adicional (nunca soma) e
 * acabamento fora da faixa por quantidade e do desconto geral.
 */

// Moeda pt-BR usa espaço não-quebrável (U+00A0); normaliza p/ comparar.
const normalizar = (texto: string) => texto.replace(/\u00a0/g, ' ');

const acabamento = (extras: Partial<Acabamento> = {}): Acabamento => ({
  id: 1,
  name: 'Ilhós',
  description: '',
  photoUrl: null,
  active: true,
  sortOrder: 0,
  pricingMode: 'unidade',
  priceCents: 50,
  additionalDays: 0,
  quantityEnabled: false,
  minQuantityPerUnit: null,
  maxQuantityPerUnit: null,
  defaultQuantityPerUnit: null,
  ...extras,
});

let proximoVinculo = 0;
const vinculo = (
  finish: Acabamento,
  extras: Partial<VinculoAcabamentoProduto> = {},
): VinculoAcabamentoProduto => ({
  id: ++proximoVinculo,
  productId: 1,
  finishId: finish.id,
  variationId: '',
  priceOverrideCents: null,
  priceCents: finish.priceCents,
  required: false,
  selectionMode: 'multipla',
  groupKey: '',
  active: true,
  sortOrder: 0,
  finish,
  ...extras,
});

const produto = (extras: Partial<Produto> = {}): Produto =>
  ({
    id: 1,
    name: 'Sacola',
    category: 'Sacolas',
    description: '',
    basePriceCents: 10000,
    artFeeCents: 0,
    pricingMode: 'unidade',
    pricePerM2Cents: 0,
    supportsCut: false,
    cutExtraPerM2Cents: 0,
    productionDays: 4,
    sizes: [{ id: 'm', label: 'M', factor: 1, description: '' }],
    colorOptions: [{ colors: 1, factor: 1 }],
    variations: [],
    priceTiers: [],
    finishes: [],
    photoUrl: null,
    active: true,
    ...extras,
  }) as Produto;

describe('Fase 1 Rodada 8B — regras puras de cobrança', () => {
  it('quatro cobranças: linha, unidade, m² e pedido, com quantidade própria', () => {
    // Linha: uma vez por linha, peças não multiplicam; quantidade
    // própria da linha multiplica.
    expect(
      calcularAcabamentoCentavos({ pricingMode: 'linha', priceCents: 1500, quantity: 100 }),
    ).toBe(1500);
    expect(
      calcularAcabamentoCentavos({
        pricingMode: 'linha',
        priceCents: 1500,
        quantity: 100,
        quantityPerUnit: 3,
      }),
    ).toBe(4500);
    // Unidade: preço × peças × quantidade por peça (padrão 1).
    expect(
      calcularAcabamentoCentavos({ pricingMode: 'unidade', priceCents: 50, quantity: 100 }),
    ).toBe(5000);
    expect(
      calcularAcabamentoCentavos({
        pricingMode: 'unidade',
        priceCents: 50,
        quantity: 100,
        quantityPerUnit: 4,
      }),
    ).toBe(20000);
    // Pedido: uma vez, peças não multiplicam (repetição entre linhas é
    // resolvida na alocação, testada abaixo).
    expect(
      calcularAcabamentoCentavos({ pricingMode: 'pedido', priceCents: 2500, quantity: 100 }),
    ).toBe(2500);
    // Zero explícito continua zero em qualquer modo.
    for (const pricingMode of ['linha', 'unidade', 'm2', 'pedido'] as ModoCobrancaAcabamento[]) {
      expect(
        calcularAcabamentoCentavos({
          pricingMode,
          priceCents: 0,
          quantity: 10,
          quantityPerUnit: 2,
          chargedAreaMm2PerPiece: 500_000,
        }),
      ).toBe(0);
    }
  });

  it('m² cobra a área cobrada exata em mm² (não o retrato arredondado ×10.000)', () => {
    // 0,101 m × 0,154 m = 15.554 mm² por peça; o retrato ×10.000
    // arredonda p/ 156 (0,0156 m²). Com R$ 77,77/m² × 7 peças, a área
    // exata dá 847 centavos e a arredondada daria 849.
    const peca = calcularPrecoPorM2({
      larguraMetros: 0.101,
      alturaMetros: 0.154,
      precoM2Centavos: 6000,
    });
    expect(peca.areaMm2).toBe(15_554);
    expect(peca.areaCobradaMm2).toBe(15_554);
    expect(peca.areaCobradaM2X10000).toBe(156);
    expect(
      calcularAcabamentoCentavos({
        pricingMode: 'm2',
        priceCents: 7777,
        quantity: 7,
        chargedAreaMm2PerPiece: peca.areaCobradaMm2,
      }),
    ).toBe(847);
    // Quantidade própria multiplica também no m².
    expect(
      calcularAcabamentoCentavos({
        pricingMode: 'm2',
        priceCents: 7777,
        quantity: 7,
        quantityPerUnit: 2,
        chargedAreaMm2PerPiece: peca.areaCobradaMm2,
      }),
    ).toBe(1693);
    // Meio centavo arredonda para cima: 1 centavo/m² × 0,5 m² = 0,5 → 1.
    expect(
      calcularAcabamentoCentavos({
        pricingMode: 'm2',
        priceCents: 1,
        quantity: 1,
        chargedAreaMm2PerPiece: 500_000,
      }),
    ).toBe(1);
  });

  it('m² com área mínima e recorte junto: acabamento usa a mesma área cobrada', () => {
    // Peça 0,10 × 0,10 com mínimo de 0,50 m² e recorte: base cobra
    // (6000 + 2000) × 0,50 = 4000/peça; o acabamento por m² cobra
    // sobre os mesmos 0,50 m² cobrados, sem somar o recorte de novo.
    const peca = calcularPrecoPorM2({
      larguraMetros: 0.1,
      alturaMetros: 0.1,
      precoM2Centavos: 6000,
      recorteExtraM2Centavos: 2000,
      comRecorte: true,
      areaMinimaM2X10000: 5000,
    });
    expect(peca.areaCobradaMm2).toBe(500_000);
    expect(peca.unitPriceCents).toBe(4000);
    expect(
      calcularAcabamentoCentavos({
        pricingMode: 'm2',
        priceCents: 3000,
        quantity: 2,
        chargedAreaMm2PerPiece: peca.areaCobradaMm2,
      }),
    ).toBe(3000);
  });

  it('pedido repetido cobra uma vez só, pelo maior preço, na 1ª ocorrência dele', () => {
    const ocorrencias = [
      { finishId: 9, pricingMode: 'pedido' as const, priceCents: 1000, totalCents: 1000 },
      { finishId: 9, pricingMode: 'pedido' as const, priceCents: 2500, totalCents: 2500 },
      { finishId: 9, pricingMode: 'pedido' as const, priceCents: 2500, totalCents: 2500 },
      { finishId: 7, pricingMode: 'pedido' as const, priceCents: 800, totalCents: 800 },
      { finishId: 9, pricingMode: 'linha' as const, priceCents: 300, totalCents: 300 },
    ];
    const alocadas = alocarCobrancaUnicaAcabamentos(ocorrencias);
    expect(alocadas.map((o) => o.totalCents)).toEqual([0, 2500, 0, 800, 300]);
    expect(alocadas.map((o) => o.chargedOnce)).toEqual([false, true, false, true, false]);
    // A ordem e os preços das ocorrências não mudam (retrato fiel).
    expect(alocadas.map((o) => o.priceCents)).toEqual([1000, 2500, 2500, 800, 300]);
    // Grátis explícito repetido: a 1ª ocorrência carrega a cobrança (0).
    const gratis = alocarCobrancaUnicaAcabamentos([
      { finishId: 3, pricingMode: 'pedido' as const, priceCents: 0, totalCents: 0 },
      { finishId: 3, pricingMode: 'pedido' as const, priceCents: 0, totalCents: 0 },
    ]);
    expect(gratis.map((o) => o.chargedOnce)).toEqual([true, false]);
    expect(gratis.reduce((soma, o) => soma + o.totalCents, 0)).toBe(0);
  });

  it('prazo soma só o maior adicional entre os selecionados (decisão 8A)', () => {
    expect(
      maiorAdicionalPrazoAcabamentosDias([
        { additionalDays: 2 },
        { additionalDays: 5 },
        { additionalDays: 3 },
      ]),
    ).toBe(5);
    expect(prazoItemComAcabamentosDias(4, [{ additionalDays: 2 }, { additionalDays: 5 }])).toBe(9);
    expect(prazoItemComAcabamentosDias(4, [])).toBe(4);
    expect(prazoItemComAcabamentosDias(4, null)).toBe(4);
    expect(prazoItemComAcabamentosDias(4, [{ additionalDays: null }])).toBe(4);
  });
});

describe('Fase 1 Rodada 8B — prévia do carrinho igual ao servidor', () => {
  it('faixa e desconto geral não abatem o acabamento', () => {
    const lamina = acabamento({
      id: 5,
      name: 'Laminação',
      pricingMode: 'linha',
      priceCents: 10000,
    });
    const comFaixa = produto({
      finishes: [vinculo(lamina)],
      priceTiers: [
        {
          id: 1,
          productId: 1,
          variationId: '',
          minQuantity: 100,
          discountPercentX100: 1000,
          active: true,
          startsOn: null,
          endsOn: null,
        },
      ],
    });
    const faixa = calcularTotaisCarrinho([
      { produto: comFaixa, quantidade: 100, finishes: [{ finishId: 5 }] },
    ]);
    // Subtotal 1.000.000 − faixa 100.000 + acabamento 10.000 inteiro.
    expect(faixa).toMatchObject({
      subtotal: 1000000,
      descontoFaixas: 100000,
      descontoGeral: 0,
      acabamentos: 10000,
      total: 910000,
    });
    expect(faixa.linhas[0].acabamentosCents).toBe(10000);
    expect(faixa.linhas[0].totalCents).toBe(900000); // item sem o acabamento

    // Sem faixa, o geral de 5% vale só sobre a base: 1.000.000 −
    // 50.000 + 10.000 (se abatesse o acabamento, seria 955.000).
    const semFaixa = produto({ finishes: [vinculo(lamina)] });
    const geral = calcularTotaisCarrinho([
      { produto: semFaixa, quantidade: 100, finishes: [{ finishId: 5 }] },
    ]);
    expect(geral).toMatchObject({ descontoGeral: 50000, acabamentos: 10000, total: 960000 });
  });

  it('pedido repetido no carrinho cobra o maior preço uma vez; prazo é o maior', () => {
    const arte = acabamento({
      id: 8,
      name: 'Prova física',
      pricingMode: 'pedido',
      priceCents: 1000,
      additionalDays: 2,
    });
    const outro = acabamento({
      id: 9,
      name: 'Verniz',
      pricingMode: 'linha',
      priceCents: 700,
      additionalDays: 5,
    });
    const a = produto({ id: 1, finishes: [vinculo(arte), vinculo(outro)] });
    const b = produto({
      id: 2,
      name: 'Cartão',
      finishes: [vinculo(arte, { productId: 2, priceOverrideCents: 2500, priceCents: 2500 })],
    });
    const totais = calcularTotaisCarrinho([
      { produto: a, quantidade: 10, finishes: [{ finishId: 8 }, { finishId: 9 }] },
      { produto: b, quantidade: 10, finishes: [{ finishId: 8 }] },
    ]);
    expect(totais.acabamentos).toBe(2500 + 700);
    expect(totais.linhas[0].acabamentos.map((d) => d.totalCents)).toEqual([0, 700]);
    expect(totais.linhas[0].acabamentos[0].jaCobradoEmOutraLinha).toBe(true);
    expect(totais.linhas[1].acabamentos.map((d) => d.totalCents)).toEqual([2500]);
    expect(totais.linhas[1].acabamentos[0].jaCobradoEmOutraLinha).toBe(false);
    // Prazo adicional da linha = maior (5), nunca 2 + 5.
    expect(totais.linhas[0].prazoAdicionalAcabamentos).toBe(5);
    expect(totais.linhas[1].prazoAdicionalAcabamentos).toBe(2);
  });

  it('banner com recorte + acabamento por m² na área cobrada mínima', () => {
    const protecao = acabamento({
      id: 11,
      name: 'Proteção UV',
      pricingMode: 'm2',
      priceCents: 3000,
      additionalDays: 3,
    });
    const banner = produto({
      id: 3,
      name: 'Adesivo',
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
      minAreaM2X10000: 5000,
      finishes: [vinculo(protecao, { productId: 3 })],
    });
    const totais = calcularTotaisCarrinho([
      {
        produto: banner,
        quantidade: 2,
        larguraMetros: 0.1,
        alturaMetros: 0.1,
        comRecorte: true,
        finishes: [{ finishId: 11 }],
      },
    ]);
    // Base: 2 × 4000 (recorte na área cobrada). Acabamento: 3000/m² ×
    // 0,50 m² cobrados × 2 peças = 3000, fora de qualquer desconto.
    expect(totais).toMatchObject({ subtotal: 8000, acabamentos: 3000, total: 11000 });
    expect(totais.linhas[0].prazoAdicionalAcabamentos).toBe(3);
    expect(totais.linhas[0].problemasAcabamentos).toEqual([]);
  });

  it('vínculo da variação substitui o do produto; inativos não são oferecidos', () => {
    const ilhos = acabamento({ id: 1 });
    const verniz = acabamento({ id: 2, name: 'Verniz', pricingMode: 'linha', priceCents: 900 });
    const p = produto({
      finishes: [
        vinculo(ilhos, { priceOverrideCents: 50, priceCents: 50 }),
        vinculo(ilhos, { variationId: 'kraft', priceOverrideCents: 0, priceCents: 0 }),
        vinculo(verniz, { active: false }),
        vinculo(acabamento({ id: 3, name: 'Inativo', active: false })),
        vinculo(verniz, { variationId: 'outra' }),
      ],
    });
    const inteiro = vinculosAcabamentoAplicaveis(p, '');
    expect(inteiro.map((v) => [v.finishId, v.priceCents])).toEqual([[1, 50]]);
    const kraft = vinculosAcabamentoAplicaveis(p, 'kraft');
    // Substitui (não soma): só o vínculo da variação, grátis explícito.
    expect(kraft).toHaveLength(1);
    expect(kraft[0]).toMatchObject({ finishId: 1, variationId: 'kraft', priceOverrideCents: 0 });
  });

  it('obrigatório múltipla, grupo única e quantidade própria na tela', () => {
    const obrigatorio = acabamento({ id: 1, name: 'Furo', pricingMode: 'linha', priceCents: 300 });
    const fosco = acabamento({ id: 2, name: 'Fosco', pricingMode: 'linha', priceCents: 500 });
    const brilho = acabamento({ id: 3, name: 'Brilho', pricingMode: 'linha', priceCents: 600 });
    const ilhos = acabamento({
      id: 4,
      quantityEnabled: true,
      minQuantityPerUnit: 2,
      maxQuantityPerUnit: 6,
      defaultQuantityPerUnit: 4,
    });
    const p = produto({
      finishes: [
        vinculo(obrigatorio, { required: true }),
        vinculo(fosco, { required: true, selectionMode: 'unica', groupKey: 'laminacao' }),
        vinculo(brilho, { required: true, selectionMode: 'unica', groupKey: 'laminacao' }),
        vinculo(ilhos),
      ],
    });
    // Padrão: obrigatório individual nasce marcado; grupo com 2 opções, não.
    expect(escolhasPadraoAcabamentos(p, '').map((e) => e.finishId)).toEqual([1]);
    const tipos = (escolhas: { finishId: number; quantityPerUnit?: number }[]) =>
      problemasAcabamentos(p, '', escolhas).map((problema) => problema.tipo);
    expect(tipos([])).toEqual(['obrigatorio', 'obrigatorio']);
    expect(tipos([{ finishId: 1 }])).toEqual(['obrigatorio']); // falta o grupo
    expect(tipos([{ finishId: 1 }, { finishId: 2 }, { finishId: 3 }])).toEqual(['grupo']);
    expect(tipos([{ finishId: 1 }, { finishId: 2 }])).toEqual([]);
    expect(tipos([{ finishId: 1 }, { finishId: 2 }, { finishId: 4, quantityPerUnit: 1 }])).toEqual([
      'quantidade',
    ]);
    expect(tipos([{ finishId: 1 }, { finishId: 2 }, { finishId: 4, quantityPerUnit: 7 }])).toEqual([
      'quantidade',
    ]);
    expect(tipos([{ finishId: 1 }, { finishId: 2 }, { finishId: 99 }])).toEqual(['indisponivel']);
  });
});

describe('Fase 1 Rodada 8B — DTOs e preço obrigatório', () => {
  it('criar sem preço recusa nomeando o campo; zero explícito é aceito', () => {
    const semPreco = criarAcabamentoSchema.safeParse({ name: 'Ilhós' });
    expect(semPreco.success).toBe(false);
    if (!semPreco.success) {
      expect(semPreco.error.issues.map((i) => i.message).join(' ')).toContain('priceCents');
    }
    expect(criarAcabamentoSchema.parse({ name: 'Corte', priceCents: 0 }).priceCents).toBe(0);
    expect(criarAcabamentoSchema.safeParse({ name: 'X', priceCents: -1 }).success).toBe(false);
    expect(criarAcabamentoSchema.safeParse({ name: 'X', priceCents: 10.5 }).success).toBe(false);
    expect(
      criarAcabamentoSchema.safeParse({ name: 'X', priceCents: 100, pricingMode: 'caixa' }).success,
    ).toBe(false);
  });

  it('item do pedido só manda finishId/quantidade — preço da tela é descartado', () => {
    const item = itemPedidoSchema.parse({
      productId: 1,
      quantity: 10,
      finishes: [{ finishId: 5, quantityPerUnit: 2, priceCents: 1, totalCents: 1 }],
    });
    expect(item.finishes).toEqual([{ finishId: 5, quantityPerUnit: 2 }]);
    expect(
      itemPedidoSchema.safeParse({ productId: 1, quantity: 1, finishes: [{ finishId: 0 }] })
        .success,
    ).toBe(false);
    expect(
      itemPedidoSchema.safeParse({
        productId: 1,
        quantity: 1,
        finishes: [{ finishId: 5, quantityPerUnit: 0 }],
      }).success,
    ).toBe(false);
  });

  it('saídas não vazam photoKey e o override zero vence o preço do cadastro', () => {
    const registro = {
      id: 5,
      name: 'Ilhós',
      description: 'Metal',
      photoKey: 'acabamentos/5/photo-segredo.png',
      photoUrl: null,
      active: 1,
      sortOrder: 2,
      pricingMode: 'unidade',
      priceCents: 50,
      additionalDays: 1,
      quantityEnabled: 1,
      minQuantityPerUnit: 2,
      maxQuantityPerUnit: 6,
      defaultQuantityPerUnit: 4,
      createdById: 1,
      createdByName: 'Adm',
      createdAt: '2026-12-22T00:00:00Z',
      updatedAt: '2026-12-22T00:00:00Z',
    };
    const dto = finishDto(registro);
    expect(dto).not.toHaveProperty('photoKey');
    expect(dto.photoUrl).toBe('/api/finishes/5/photo');
    expect(dto).toMatchObject({ priceCents: 50, quantityEnabled: true, active: true });

    const opcao = productFinishOptionDto(
      {
        id: 9,
        productId: 1,
        finishId: 5,
        variationId: 'kraft',
        priceOverrideCents: 0,
        required: 1,
        selectionMode: 'unica',
        groupKey: 'fixacao',
        active: 1,
        sortOrder: 0,
        createdAt: registro.createdAt,
        updatedAt: registro.updatedAt,
      },
      registro,
    );
    expect(opcao).toMatchObject({
      priceOverrideCents: 0,
      priceCents: 0,
      required: true,
      selectionMode: 'unica',
      groupKey: 'fixacao',
    });
    expect(JSON.stringify(opcao)).not.toContain('photoKey');

    const retrato = orderItemFinishDto({
      id: 3,
      orderId: 7,
      orderItemId: 8,
      finishId: 5,
      productFinishId: 9,
      name: 'Ilhós',
      pricingMode: 'pedido',
      priceCents: 2500,
      quantityPerUnit: 1,
      totalQuantity: 1,
      chargedAreaM2X10000: null,
      totalCents: 0,
      additionalDays: 2,
      chargedOnce: 0,
      createdAt: registro.createdAt,
    });
    expect(retrato).toMatchObject({ name: 'Ilhós', chargedOnce: false, totalCents: 0 });
  });
});

describe('Fase 1 Rodada 8B — orçamento externo, PDF e WhatsApp', () => {
  const pedidoExterno = (extras: Partial<PedidoExterno> = {}): PedidoExterno => ({
    id: 7,
    code: 'CG-0007',
    clientUserId: 9,
    clientName: 'Maria Silva',
    whatsapp: '5581999998888',
    status: 'pago_50',
    productionStatus: 'orcamento_enviado',
    paymentStatus: 'pago_50',
    productionStatusLabel: 'Orçamento enviado',
    paymentStatusLabel: 'Pago 50%',
    customStatusId: null,
    artOption: 'enviar',
    subtotalCents: 8000,
    discountCents: 0,
    finishesTotalCents: 5500,
    artFeeCents: 0,
    totalCents: 13500,
    entry1AmountCents: 6750,
    entry1Method: 'Pix',
    entry2AmountCents: 0,
    entry2Method: 'Pix',
    remainingCents: 6750,
    deliveryType: 'retirada',
    pickupPointName: 'Balcão Recife',
    address: '',
    dueDate: null,
    flow: {
      steps: [{ status: 'pago_50', label: 'Pago 50%' }],
      currentStep: 0,
    },
    items: [
      {
        productName: 'Adesivo',
        variationLabel: '',
        size: '',
        colors: 4,
        quantity: 2,
        unitPriceCents: 4000,
        totalCents: 8000,
        widthMeters: 0.1,
        heightMeters: 0.1,
        areaM2: 0.01,
        chargedAreaM2: 0.5,
        pricePerM2Cents: 6000,
        cutExtraPerM2Cents: 2000,
        cutOption: 'com_recorte',
        finishesTotalCents: 5500,
        finishes: [
          {
            name: 'Proteção UV',
            pricingMode: 'm2',
            priceCents: 3000,
            quantityPerUnit: 1,
            totalQuantity: 2,
            chargedAreaM2X10000: 10000,
            totalCents: 3000,
            additionalDays: 3,
            chargedOnce: false,
          },
          {
            name: 'Prova física',
            pricingMode: 'pedido',
            priceCents: 2500,
            quantityPerUnit: 1,
            totalQuantity: 1,
            chargedAreaM2X10000: null,
            totalCents: 2500,
            additionalDays: 2,
            chargedOnce: true,
          },
        ],
      },
      {
        productName: 'Cartão',
        variationLabel: '',
        size: '9x5',
        colors: 4,
        quantity: 100,
        unitPriceCents: 0,
        totalCents: 0,
        widthMeters: null,
        heightMeters: null,
        areaM2: null,
        pricePerM2Cents: null,
        cutExtraPerM2Cents: null,
        cutOption: '',
        finishesTotalCents: 0,
        finishes: [
          {
            name: 'Prova física',
            pricingMode: 'pedido',
            priceCents: 1000,
            quantityPerUnit: 1,
            totalQuantity: 1,
            chargedAreaM2X10000: null,
            totalCents: 0,
            additionalDays: 2,
            chargedOnce: false,
          },
        ],
      },
    ],
    ...extras,
  });

  it('linhas por item (recorte junto), total, e-mail, PDF e WhatsApp', () => {
    const pedido = pedidoExterno();
    expect(linhasAcabamentosExternas(pedido.items[0]).map(normalizar)).toEqual([
      '  • Acabamento: Proteção UV — R$ 30,00/m² x 1,00 m² cobrados = R$ 30,00 (+3 dias no prazo)',
      '  • Acabamento: Prova física — R$ 25,00 (uma vez no pedido) (+2 dias no prazo)',
    ]);
    expect(linhasAcabamentosExternas(pedido.items[1]).map(normalizar)).toEqual([
      '  • Acabamento: Prova física — já cobrado uma vez neste pedido: R$ 0,00 (+2 dias no prazo)',
    ]);
    expect(linhasTotalAcabamentosExternas(pedido).map(normalizar)).toEqual([
      'Acabamentos (total): R$ 55,00',
    ]);

    const mensagem = mensagemPedidoRegistrado(pedido);
    // Recorte continua na descrição do item, junto dos acabamentos.
    expect(mensagem.texto).toContain('Adesivo (com recorte)');
    expect(mensagem.texto).toContain('do recorte');
    expect(mensagem.texto).toContain('Acabamento: Proteção UV');
    expect(normalizar(mensagem.texto)).toContain('Acabamentos (total): R$ 55,00');
    expect(mensagem.whatsapp).toContain('Acabamento: Proteção UV');
    expect(mensagem.whatsapp).toContain('já cobrado uma vez neste pedido');
    expect(normalizar(mensagem.whatsapp)).toContain('Acabamentos (total): R$ 55,00');

    const pdfLinhas = linhasOrcamentoPdf(pedido).join('\n');
    expect(pdfLinhas).toContain('Acabamento: Proteção UV');
    expect(normalizar(pdfLinhas)).toContain('Acabamentos (total): R$ 55,00');
    const pdf = Buffer.from(gerarPdfOrcamento(pedido)).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('Prote');
    // No PDF os parênteses vão escapados: "Acabamentos \(total\)".
    expect(pdf).toContain('Acabamentos \\(total\\)');
  });

  it('pedido antigo sem retrato não ganha linha de acabamento', () => {
    const antigo = pedidoExterno({
      finishesTotalCents: 0,
      items: pedidoExterno().items.map((item) => ({
        ...item,
        finishes: [],
        finishesTotalCents: 0,
      })),
    });
    expect(linhasTotalAcabamentosExternas(antigo)).toEqual([]);
    expect(mensagemPedidoRegistrado(antigo).texto).not.toContain('Acabamento');
    expect(mensagemPedidoRegistrado(antigo).whatsapp).not.toContain('Acabamento');
    expect(linhasOrcamentoPdf(antigo).join('\n')).not.toContain('Acabamento');
    // Sem o campo (fixture antiga), também nenhuma linha.
    const semCampo = pedidoExterno({ finishesTotalCents: undefined });
    semCampo.items = semCampo.items.map((item) => ({ ...item, finishes: undefined }));
    expect(linhasTotalAcabamentosExternas(semCampo)).toEqual([]);
  });

  it('orçamento da tela (WhatsApp) traz retrato por item e total; antigo, nada', () => {
    const pedido = {
      code: 'CG-0007',
      clientName: 'Maria Silva',
      subtotalCents: 8000,
      discountCents: 0,
      finishesTotalCents: 3000,
      artFeeCents: 0,
      totalCents: 11000,
      entry1AmountCents: 5500,
      entry1Method: 'Pix',
      entry1Installments: 1,
      entry2AmountCents: 0,
      entry2Method: 'Pix',
      entry2Installments: 1,
      remainingCents: 5500,
      paidOption: 'pago_50',
      deliveryType: 'retirada',
      pickupPointName: 'Balcão Recife',
      address: '',
      notes: '',
      items: [
        {
          id: 1,
          productId: 3,
          productName: 'Adesivo',
          size: '',
          colors: 4,
          quantity: 2,
          unitPriceCents: 4000,
          totalCents: 8000,
          variationLabel: '',
          widthMeters: 0.1,
          heightMeters: 0.1,
          areaM2: 0.01,
          chargedAreaM2: 0.5,
          pricePerM2Cents: 6000,
          cutExtraPerM2Cents: 2000,
          cutOption: 'com_recorte',
          finishesTotalCents: 3000,
          finishes: [
            {
              id: 1,
              finishId: 11,
              productFinishId: 1,
              name: 'Proteção UV',
              pricingMode: 'm2',
              priceCents: 3000,
              quantityPerUnit: 1,
              totalQuantity: 2,
              chargedAreaM2X10000: 10000,
              totalCents: 3000,
              additionalDays: 3,
              chargedOnce: false,
            },
          ],
        },
      ],
    } as unknown as Pedido;
    const linhas = linhasAcabamentosPedido(pedido);
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toContain('Acabamento — Adesivo: Proteção UV');
    expect(linhas[0]).toContain('área cobrada total');
    expect(normalizar(linhas[1])).toBe('Acabamentos (total): R$ 30,00');
    const texto = textoOrcamento(pedido);
    expect(texto).toContain('com recorte');
    expect(texto).toContain('acabamentos: Proteção UV');
    expect(normalizar(texto)).toContain('Acabamentos (total): R$ 30,00');

    const antigo = {
      ...pedido,
      finishesTotalCents: 0,
      items: pedido.items.map((item) => ({ ...item, finishes: [], finishesTotalCents: 0 })),
    } as Pedido;
    expect(linhasAcabamentosPedido(antigo)).toEqual([]);
    expect(textoOrcamento(antigo)).not.toContain('Acabamento');
  });
});
