import { describe, expect, it, vi } from 'vitest';
import {
  RECORTE_EXTRA_PADRAO_CENTAVOS,
  areaM2,
  calcularPedido,
  calcularPrecoPorM2,
  formatarMetros,
} from '@cardgraf/regras/pricing';
import { descontoPorQuantidade } from '../domain/catalogo';
import { OrdersService } from '../services/orders.service';
import { criarPedidoSchema } from '../dto/orders.dto';
import { criarProdutoSchema, produtoDto } from '../dto/products.dto';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';

/**
 * Banner e adesivo por m².
 * Decisão documentada: o recorte soma R$ 20,00 POR M² (não por peça),
 * editável no produto; aqui o padrão é conferido.
 */
describe('área e preço por m² (domínio)', () => {
  it('área = largura × altura em metros', () => {
    expect(areaM2(1.2, 0.8)).toBeCloseTo(0.96);
    expect(areaM2(1, 0.5)).toBe(0.5);
    expect(areaM2(2, 1)).toBe(2);
  });

  it('banner: 1,20 × 0,80 m = 0,96 m² × R$ 60,00/m² = R$ 57,60 por peça', () => {
    const r = calcularPrecoPorM2({ larguraMetros: 1.2, alturaMetros: 0.8, precoM2Centavos: 6000 });
    expect(r.areaM2).toBeCloseTo(0.96);
    expect(r.areaM2X10000).toBe(9600);
    expect(r.larguraMm).toBe(1200);
    expect(r.alturaMm).toBe(800);
    expect(r.precoM2AplicadoCentavos).toBe(6000);
    expect(r.unitPriceCents).toBe(5760);
  });

  it('adesivo sem recorte: 0,50 m² × R$ 80,00/m² = R$ 40,00', () => {
    const r = calcularPrecoPorM2({
      larguraMetros: 1,
      alturaMetros: 0.5,
      precoM2Centavos: 8000,
      comRecorte: false,
    });
    expect(r.precoM2AplicadoCentavos).toBe(8000);
    expect(r.unitPriceCents).toBe(4000);
  });

  it('adesivo com recorte: +R$ 20,00 POR M² (80 + 20 = 100/m²) = R$ 50,00', () => {
    expect(RECORTE_EXTRA_PADRAO_CENTAVOS).toBe(2000);
    const r = calcularPrecoPorM2({
      larguraMetros: 1,
      alturaMetros: 0.5,
      precoM2Centavos: 8000,
      comRecorte: true,
    });
    expect(r.precoM2AplicadoCentavos).toBe(10000);
    expect(r.unitPriceCents).toBe(5000);
    // A diferença cresce com a área: é por m², não valor fixo por peça.
    const maior = calcularPrecoPorM2({
      larguraMetros: 2,
      alturaMetros: 1,
      precoM2Centavos: 8000,
      comRecorte: true,
    });
    expect(maior.unitPriceCents).toBe(20000); // 2 m² × R$ 100,00
  });

  it('adicional do recorte é configurável (não fica preso nos R$ 20)', () => {
    const r = calcularPrecoPorM2({
      larguraMetros: 1,
      alturaMetros: 1,
      precoM2Centavos: 8000,
      comRecorte: true,
      recorteExtraM2Centavos: 3500,
    });
    expect(r.precoM2AplicadoCentavos).toBe(11500);
    expect(r.unitPriceCents).toBe(11500);
  });

  it('arredonda a peça para centavos e guarda medidas em milímetros', () => {
    // 0,333 × 0,333 m = 0,110889 m² × R$ 60,00 = R$ 6,65334 → R$ 6,65.
    const r = calcularPrecoPorM2({
      larguraMetros: 0.333,
      alturaMetros: 0.333,
      precoM2Centavos: 6000,
    });
    expect(r.larguraMm).toBe(333);
    expect(r.areaM2X10000).toBe(1109);
    expect(r.unitPriceCents).toBe(665);
  });

  it('medida zero/negativa é recusada', () => {
    expect(() =>
      calcularPrecoPorM2({ larguraMetros: 0, alturaMetros: 1, precoM2Centavos: 6000 }),
    ).toThrow(RangeError);
    expect(() =>
      calcularPrecoPorM2({ larguraMetros: 1, alturaMetros: -0.5, precoM2Centavos: 6000 }),
    ).toThrow(RangeError);
  });

  it('quantidade multiplica a peça no total do pedido', () => {
    const peca = calcularPrecoPorM2({
      larguraMetros: 1.2,
      alturaMetros: 0.8,
      precoM2Centavos: 6000,
    });
    const total = calcularPedido(
      [
        {
          productId: 1,
          productName: 'Banner',
          size: '1,20 m × 0,80 m',
          colors: 1,
          quantity: 2,
          unitPriceCents: peca.unitPriceCents,
          totalCents: peca.unitPriceCents * 2,
        },
      ],
      descontoPorQuantidade,
    );
    expect(total.subtotalCents).toBe(11520);
    expect(total.totalCents).toBe(11520);
  });

  it('formata metros em pt-BR para o snapshot/orçamento', () => {
    expect(formatarMetros(1.2)).toBe('1,20');
    expect(formatarMetros(0.8)).toBe('0,80');
    expect(formatarMetros(1)).toBe('1,00');
    expect(formatarMetros(2.5)).toBe('2,50');
  });
});

describe('DTOs de produto/pedido por m²', () => {
  it('produto por m² expõe preço do m² e recorte sem vazar campo interno', () => {
    const dto = produtoDto({
      id: 9,
      name: 'Adesivo',
      category: 'Adesivos',
      description: '',
      basePriceCents: 8000,
      sizes: '[]',
      colorOptions: '[]',
      photoKey: null,
      templateKey: null,
      templateName: null,
      active: 1,
      simulated: 0,
      productionDays: 5,
      variations: '[]',
      pricingMode: 'm2',
      pricePerM2Cents: 8000,
      supportsCut: 1,
      artFeeCents: 4000,
      minAreaM2X10000: null,
      minWidthMm: null,
      minHeightMm: null,
      globalDiscountWithPriceTiers: 0,
      cutExtraPerM2Cents: 2000,
      createdAt: '2026-12-13',
    });
    expect(dto).toMatchObject({
      pricingMode: 'm2',
      pricePerM2Cents: 8000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
    });
  });

  it('criar produto por m² aceita preço do m²/recorte; medida inválida é recusada no item', () => {
    expect(
      criarProdutoSchema.safeParse({
        name: 'Banner',
        pricingMode: 'm2',
        pricePerM2Cents: 6000,
        supportsCut: false,
      }).success,
    ).toBe(true);
    expect(
      criarPedidoSchema.safeParse({
        items: [{ productId: 1, quantity: 1, widthMeters: 0, heightMeters: 1 }],
      }).success,
    ).toBe(false);
    expect(
      criarPedidoSchema.safeParse({
        items: [
          { productId: 1, quantity: 1, widthMeters: 1.2, heightMeters: 0.8, cutOption: 'talvez' },
        ],
      }).success,
    ).toBe(false);
  });
});

describe('OrdersService — pedido com banner/adesivo por m²', () => {
  const atendente: TokenPayload = {
    sub: 2,
    name: 'Atendente',
    role: 'atendente',
    canDelete: false,
    exp: 0,
  };

  function produtoRegistro(extra: Record<string, unknown>) {
    return {
      id: 1,
      name: 'Banner',
      category: 'Comunicação visual',
      description: '',
      basePriceCents: 6000,
      sizes: '[]',
      colorOptions: '[{"colors":1,"factor":1}]',
      photoKey: null,
      templateKey: null,
      templateName: null,
      active: 1,
      simulated: 0,
      productionDays: 3,
      variations: '[]',
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: 0,
      artFeeCents: 4000,
      minAreaM2X10000: null,
      minWidthMm: null,
      minHeightMm: null,
      globalDiscountWithPriceTiers: 0,
      cutExtraPerM2Cents: 2000,
      createdAt: 'x',
      ...extra,
    };
  }

  function montar(produtos: Record<string, unknown>[]) {
    const itensSalvos: Record<string, unknown>[] = [];
    const criado: Record<string, unknown> = {};
    const orders = {
      criar: vi.fn(async (d: Record<string, unknown>) => {
        Object.assign(criado, d);
        return { id: 11, ...d };
      }),
      atualizar: vi.fn(async (_id: number, d: object) => ({ id: 11, ...criado, ...d })),
      inserirItens: vi.fn(async (itens: Record<string, unknown>[]) => {
        itensSalvos.push(...itens);
      }),
      itensDosPedidos: vi.fn(async () => itensSalvos.map((i, idx) => ({ id: idx + 1, ...i }))),
      arquivosDosPedidos: vi.fn(async () => []),
    } as unknown as OrdersRepository;
    const products = {
      buscarPorIds: vi.fn(async () => produtos),
    } as unknown as ProductsRepository;
    const service = new OrdersService(orders, products, {} as Storage, async () => undefined);
    return { service, itensSalvos };
  }

  it('calcula banner + adesivo com recorte e guarda snapshot de medidas/preços', async () => {
    const { service, itensSalvos } = montar([
      produtoRegistro({ id: 1, name: 'Banner' }),
      produtoRegistro({
        id: 2,
        name: 'Adesivo',
        category: 'Adesivos',
        basePriceCents: 8000,
        pricePerM2Cents: 8000,
        supportsCut: 1,
      }),
    ]);
    const dto = await service.criar(
      atendente,
      criarPedidoSchema.parse({
        clientName: 'Maria',
        whatsapp: '81999990000',
        artOption: 'enviar',
        items: [
          { productId: 1, quantity: 2, widthMeters: 1.2, heightMeters: 0.8 },
          {
            productId: 2,
            quantity: 1,
            widthMeters: 1,
            heightMeters: 0.5,
            cutOption: 'com_recorte',
          },
        ],
      }),
    );
    // Banner: 0,96 m² × 60 = 57,60 × 2 = 115,20. Adesivo c/ recorte:
    // 0,50 m² × (80 + 20) = 50,00. Subtotal/total = R$ 165,20.
    expect(dto.subtotalCents).toBe(16520);
    expect(dto.totalCents).toBe(16520);
    expect(itensSalvos[0]).toMatchObject({
      size: '1,20 m × 0,80 m',
      widthMm: 1200,
      heightMm: 800,
      areaM2X10000: 9600,
      pricePerM2Cents: 6000,
      cutExtraPerM2Cents: 0,
      cutOption: '',
      unitPriceCents: 5760,
      totalCents: 11520,
    });
    expect(itensSalvos[1]).toMatchObject({
      areaM2X10000: 5000,
      pricePerM2Cents: 8000,
      cutExtraPerM2Cents: 2000,
      cutOption: 'com_recorte',
      unitPriceCents: 5000,
    });
    // DTO de saída devolve medidas/área convertidas.
    expect(dto.items[0]).toMatchObject({ widthMeters: 1.2, heightMeters: 0.8, areaM2: 0.96 });
    expect(dto.items[1]).toMatchObject({ areaM2: 0.5, cutOption: 'com_recorte' });
  });

  it('adesivo sem recorte não soma o adicional', async () => {
    const { service, itensSalvos } = montar([
      produtoRegistro({ id: 2, name: 'Adesivo', pricePerM2Cents: 8000, supportsCut: 1 }),
    ]);
    await service.criar(
      atendente,
      criarPedidoSchema.parse({
        whatsapp: '81999990000',
        clientName: 'Maria',
        items: [
          {
            productId: 2,
            quantity: 1,
            widthMeters: 1,
            heightMeters: 0.5,
            cutOption: 'sem_recorte',
          },
        ],
      }),
    );
    expect(itensSalvos[0]).toMatchObject({
      cutOption: 'sem_recorte',
      cutExtraPerM2Cents: 0,
      unitPriceCents: 4000,
    });
  });

  it('sem largura/altura recusa com MEDIDAS_OBRIGATORIAS', async () => {
    const { service } = montar([produtoRegistro({})]);
    await expect(
      service.criar(
        atendente,
        criarPedidoSchema.parse({
          whatsapp: '81999990000',
          clientName: 'Maria',
          items: [{ productId: 1, quantity: 1 }],
        }),
      ),
    ).rejects.toMatchObject({ codigo: 'MEDIDAS_OBRIGATORIAS' });
  });

  it('recorte em produto sem essa opção e preço do m² zerado são recusados', async () => {
    const semRecorte = montar([produtoRegistro({})]);
    await expect(
      semRecorte.service.criar(
        atendente,
        criarPedidoSchema.parse({
          whatsapp: '81999990000',
          clientName: 'Maria',
          items: [
            {
              productId: 1,
              quantity: 1,
              widthMeters: 1,
              heightMeters: 1,
              cutOption: 'com_recorte',
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ codigo: 'RECORTE_NAO_DISPONIVEL' });

    const semPreco = montar([produtoRegistro({ pricePerM2Cents: 0 })]);
    await expect(
      semPreco.service.criar(
        atendente,
        criarPedidoSchema.parse({
          whatsapp: '81999990000',
          clientName: 'Maria',
          items: [{ productId: 1, quantity: 1, widthMeters: 1, heightMeters: 1 }],
        }),
      ),
    ).rejects.toMatchObject({ codigo: 'PRECO_M2_NAO_CONFIGURADO' });
  });
});
