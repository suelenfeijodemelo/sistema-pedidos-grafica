import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';
import { linhasOrcamentoPdf, mensagemPedidoRegistrado, type PedidoExterno } from '../../domain/notificacoes-externas';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function criarProduto(amb: AmbienteTeste, token: string, nome: string, extras: Dados = {}) {
  const r = await amb.chamar('POST', '/api/products', {
    token,
    corpo: { name: nome, category: 'Papelaria', basePriceCents: 10000, productionDays: 4, ...extras },
  });
  if (r.status !== 201) throw new Error(`criar produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

async function pedido(amb: AmbienteTeste, token: string, items: Dados[]) {
  const r = await amb.chamar('POST', '/api/orders', {
    token,
    corpo: { items, paidOption: 'pago_50', artOption: 'enviar' },
  });
  if (r.status !== 201) throw new Error(`criar pedido falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

describe('Fase 1 Rodada 8A — faixas por quantidade e área mínima', () => {
  it('só administradora edita; visitante/cliente veem vigente e adm vê futura/inativa', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token, 'Produto faixas', {
      priceTiers: [
        { minQuantity: 100, discountPercentX100: 1000, active: true },
        { minQuantity: 300, discountPercentX100: 1500, active: true, startsOn: '2999-01-01' },
        { minQuantity: 500, discountPercentX100: 2000, active: false },
      ],
    });
    expect(produto.priceTiers).toHaveLength(3);

    const publico = dados(await amb.chamar('GET', '/api/products')).products.find(
      (p: Dados) => p.id === produto.id,
    );
    expect(publico.priceTiers.map((f: Dados) => f.minQuantity)).toEqual([100]);
    const logadoCliente = dados(
      await amb.chamar('GET', '/api/products', { token: cliente.token }),
    ).products.find((p: Dados) => p.id === produto.id);
    expect(logadoCliente.priceTiers).toHaveLength(1);
    const logadoAdmin = dados(
      await amb.chamar('GET', '/api/products', { token: admin.token }),
    ).products.find((p: Dados) => p.id === produto.id);
    expect(logadoAdmin.priceTiers).toHaveLength(3);

    for (const token of [atendente.token, cliente.token]) {
      const r = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
        token,
        corpo: { priceTiers: [] },
      });
      expect(r.status).toBe(403);
    }
    expect(
      (await amb.chamar('PATCH', `/api/products/${produto.id}`, { corpo: { priceTiers: [] } }))
        .status,
    ).toBe(401);
  });

  it('validações nomeiam o problema: quantidade, percentual, variação, datas, sobreposição e queda de %', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const produto = await criarProduto(amb, admin.token, 'Produto validações');
    const tentar = (priceTiers: Dados[], extras: Dados = {}) =>
      amb.chamar('PATCH', `/api/products/${produto.id}`, {
        token: admin.token,
        corpo: { priceTiers, ...extras },
      });

    expect((await tentar([{ minQuantity: 0, discountPercentX100: 1000 }])).corpo.mensagem).toContain('quantidade');
    expect((await tentar([{ minQuantity: 100, discountPercentX100: 9001 }])).corpo.mensagem).toContain('percentual');
    expect(
      (await tentar([{ minQuantity: 100, discountPercentX100: 1000, variationId: 'nao-existe' }]))
        .corpo.mensagem,
    ).toContain('variação');
    expect(
      (await tentar([{ minQuantity: 100, discountPercentX100: 1000, startsOn: '2026-02-30' }]))
        .corpo.mensagem,
    ).toContain('vigência');
    expect(
      (
        await tentar([
          { minQuantity: 100, discountPercentX100: 1000, startsOn: '2026-12-10', endsOn: '2026-12-01' },
        ])
      ).corpo.mensagem,
    ).toContain('vigência');
    const duplicada = await tentar([
      { minQuantity: 100, discountPercentX100: 1000 },
      { minQuantity: 100, discountPercentX100: 1200 },
    ]);
    expect(duplicada.status).toBe(422);
    expect(duplicada.corpo.codigo).toBe('FAIXA_PRECO_INVALIDA');

    const queda = await tentar([
      { minQuantity: 100, discountPercentX100: 1500 },
      { minQuantity: 300, discountPercentX100: 1000 },
    ]);
    expect(queda.status).toBe(422);
    expect(queda.corpo.codigo).toBe('FAIXA_PRECO_CONFIRMAR_AVISO');
    const confirmada = await tentar(
      [
        { minQuantity: 100, discountPercentX100: 1500 },
        { minQuantity: 300, discountPercentX100: 1000 },
      ],
      { confirmPriceTierWarning: true },
    );
    expect(confirmada.status).toBe(200);
  });

  it('pedido grava retrato, soma linhas iguais, sai do geral e painel depois não muda o antigo', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token, 'Produto retrato', {
      priceTiers: [{ minQuantity: 100, discountPercentX100: 1000 }],
    });
    const ordem = await pedido(amb, cliente.token, [
      { productId: produto.id, quantity: 60 },
      { productId: produto.id, quantity: 40 },
    ]);
    expect(ordem).toMatchObject({
      subtotalCents: 1000000,
      tierDiscountCents: 100000,
      globalDiscountCents: 0,
      discountCents: 100000,
      totalCents: 900000,
    });
    expect(ordem.items.map((i: Dados) => i.priceTierCountedQuantity)).toEqual([100, 100]);
    expect(ordem.items.map((i: Dados) => i.baseUnitPriceCents)).toEqual([10000, 10000]);
    expect(ordem.items.map((i: Dados) => i.unitPriceCents)).toEqual([9000, 9000]);

    await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { priceTiers: [{ minQuantity: 100, discountPercentX100: 5000 }] },
    });
    const relido = dados(await amb.chamar('GET', `/api/orders/${ordem.id}`, { token: admin.token })).order;
    expect(relido.totalCents).toBe(900000);
    expect(relido.items[0].priceTierDiscountPercentX100).toBe(1000);
  });

  it('configurações diferentes não somam; interruptor religa desconto geral sobre a faixa', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token, 'Produto configurações', {
      colorOptions: [
        { colors: 1, factor: 1 },
        { colors: 2, factor: 1 },
      ],
      priceTiers: [{ minQuantity: 100, discountPercentX100: 1000 }],
    });
    const diferentes = await pedido(amb, cliente.token, [
      { productId: produto.id, quantity: 60, colors: 1 },
      { productId: produto.id, quantity: 40, colors: 2 },
    ]);
    expect(diferentes.tierDiscountCents).toBe(0);
    expect(diferentes.globalDiscountCents).toBe(50000);

    const comInterruptor = await criarProduto(amb, admin.token, 'Produto interruptor', {
      globalDiscountWithPriceTiers: true,
      priceTiers: [{ minQuantity: 100, discountPercentX100: 1000 }],
    });
    const ordem = await pedido(amb, cliente.token, [{ productId: comInterruptor.id, quantity: 100 }]);
    expect(ordem).toMatchObject({ tierDiscountCents: 100000, globalDiscountCents: 45000, totalCents: 855000 });
  });

  it('m² grava área real/cobrada/mínimos e recorte sobre a cobrada; orçamento separa descontos', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const banner = await criarProduto(amb, admin.token, 'Banner área mínima', {
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
      minAreaM2X10000: 5000,
      minWidthMm: 500,
      priceTiers: [{ minQuantity: 2, discountPercentX100: 1000 }],
    });
    const ordem = await pedido(amb, cliente.token, [
      {
        productId: banner.id,
        quantity: 2,
        widthMeters: 0.1,
        heightMeters: 0.1,
        cutOption: 'com_recorte',
      },
    ]);
    expect(ordem.items[0]).toMatchObject({
      areaM2: 0.01,
      chargedAreaM2: 0.5,
      minAreaM2X10000: 5000,
      minWidthMm: 500,
      baseUnitPriceCents: 4000,
      unitPriceCents: 3600,
      totalCents: 7200,
    });
    expect(ordem).toMatchObject({ subtotalCents: 8000, tierDiscountCents: 800, globalDiscountCents: 0, totalCents: 7200 });

    const externo = ordem as PedidoExterno;
    expect(mensagemPedidoRegistrado(externo).texto).toContain('Desconto das faixas por quantidade');
    expect(linhasOrcamentoPdf(externo).join('\n')).toContain('área real 0,01 m²; área cobrada 0,50 m² pelo mínimo do produto');
  });

  it('pedido antigo sem retrato de faixa mantém desconto geral e total', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token, 'Produto antigo');
    const ordem = await pedido(amb, cliente.token, [{ productId: produto.id, quantity: 100 }]);
    expect(ordem.globalDiscountCents).toBe(50000);
    await amb.consultar(
      'UPDATE order_items SET base_unit_price_cents = NULL, price_tier_min_quantity = NULL, price_tier_discount_percent_x100 = 0, price_tier_counted_quantity = NULL, price_tier_discount_cents = 0, charged_area_m2_x10000 = NULL WHERE order_id = ?',
      ordem.id,
    );
    const relido = dados(await amb.chamar('GET', `/api/orders/${ordem.id}`, { token: admin.token })).order;
    expect(relido).toMatchObject({ tierDiscountCents: 0, globalDiscountCents: 50000, discountCents: 50000, totalCents: 950000 });
    expect(relido.items[0].baseUnitPriceCents).toBeNull();
  });
});
