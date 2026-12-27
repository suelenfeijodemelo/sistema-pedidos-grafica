import { describe, expect, it } from 'vitest';
import { criarAmbiente, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 4, Rodada 4D (manual §69): feed OLX com o mesmo
 * "a partir de" do catálogo (unidade/m², faixa vigente), seleção e
 * ajuste da dona, conferência entra/fora com motivo e download só do
 * arquivo conferido (hash), protegido por dados.exportar e registrado.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambienteBase() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const criar = async (corpo: Dados) =>
    dados(await amb.chamar('POST', '/api/products', { token: admin.token, corpo }))
      .product as Dados;
  const tag = await criar({
    name: 'Tag 5x9',
    category: 'Tags',
    description: 'Tag sem cordinha e sem ilhós, cantos arredondados.',
    basePriceCents: 10000,
    artFeeCents: 0,
    productionDays: 4,
    sizes: [
      { label: '5x9', factor: 0.8 },
      { label: '7x11', factor: 1 },
    ],
    colorOptions: [
      { colors: 1, factor: 1 },
      { colors: 4, factor: 1.25 },
    ],
    variations: [
      { id: 'kraft', label: 'Kraft', factor: 0.9, productionDays: 5 },
      { id: 'offset', label: 'Offset', factor: 1 },
    ],
    priceTiers: [
      { variationId: '', minQuantity: 100, discountPercentX100: 1000, active: true },
      { variationId: 'kraft', minQuantity: 100, discountPercentX100: 2000, active: true },
      {
        variationId: 'kraft',
        minQuantity: 500,
        discountPercentX100: 9000,
        active: true,
        startsOn: '2999-01-01',
      },
    ],
  });
  const banner = await criar({
    name: 'Banner lona',
    category: 'Banners',
    description: 'Banner em lona com impressão colorida.',
    basePriceCents: 0,
    pricingMode: 'm2',
    pricePerM2Cents: 6000,
    supportsCut: true,
    cutExtraPerM2Cents: 2000,
    artFeeCents: 4000,
    productionDays: 3,
    variations: [{ id: 'promo', label: 'Promocional', factor: 0.5 }],
    priceTiers: [
      { variationId: '', minQuantity: 10, discountPercentX100: 1000, active: true },
    ],
  });
  const inativo = await criar({
    name: 'Produto inativo feed',
    category: 'Teste',
    basePriceCents: 5000,
  });
  await amb.chamar('PATCH', `/api/products/${inativo.id}`, {
    token: admin.token,
    corpo: { active: false },
  });
  const semFoto = await criar({
    name: 'Produto sem foto feed',
    category: 'Teste',
    basePriceCents: 5000,
  });
  const semPreco = await criar({
    name: 'Produto sem preço feed',
    category: 'Teste',
    basePriceCents: 0,
  });
  for (const produto of [tag, banner, inativo, semPreco]) {
    await amb.consultar('UPDATE products SET photo_key = ? WHERE id = ?', `produtos/${produto.id}/foto.png`, produto.id);
  }
  return { amb, admin, atendente, tag, banner, inativo, semFoto, semPreco };
}

describe('feed OLX (4D)', () => {
  it('prévia usa o preço do catálogo, faixa vigente e motivos de exclusão', async () => {
    const { amb, admin, atendente, tag, banner, inativo, semFoto, semPreco } =
      await ambienteBase();

    expect((await amb.chamar('GET', '/api/data/marketplace/olx/preview')).status).toBe(401);
    expect(
      (await amb.chamar('GET', '/api/data/marketplace/olx/preview', { token: atendente.token }))
        .status,
    ).toBe(403);
    expect(
      (
        await amb.chamar('PUT', '/api/data/marketplace/olx/config', {
          token: atendente.token,
          corpo: { adjustmentPercentX100: 0, includedProductIds: [] },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await amb.chamar('POST', '/api/data/marketplace/olx/export', {
          token: atendente.token,
          corpo: { format: 'csv', previewHash: '1234567890123456' },
        })
      ).status,
    ).toBe(403);

    const previa = dados(
      await amb.chamar('GET', '/api/data/marketplace/olx/preview', { token: admin.token }),
    ).preview as Dados;
    const item = (id: number) =>
      (previa.items as Dados[]).find((i) => i.productId === id) as Dados;

    // Tag: 10000 × 0,8 (tamanho) × 0,9 (kraft) = 7200; faixa vigente
    // da variação 20% = 5760. Faixa futura de 90% não anuncia.
    expect(item(tag.id)).toMatchObject({
      included: true,
      catalogPriceFromCents: 5760,
      feedPriceFromCents: 5760,
      priceUnit: 'unidade',
      photoUrl: `http://teste.local/api/products/${tag.id}/photo`,
    });
    expect(item(tag.id).description).toContain('sem cordinha e sem ilhós');
    expect(item(tag.id).description).toContain('cantos arredondados');
    expect(item(tag.id).description).not.toContain('quantidade mínima');
    expect(item(tag.id).description).not.toContain('Acabamentos disponíveis');

    // Banner: 6000/m² × 0,5 (variação) = 3000; faixa vigente 10% = 2700/m².
    expect(item(banner.id)).toMatchObject({
      included: true,
      catalogPriceFromCents: 2700,
      feedPriceFromCents: 2700,
      priceUnit: 'm²',
    });
    expect(item(banner.id).description).toContain('recorte');

    expect(item(inativo.id).included).toBe(false);
    expect(item(inativo.id).reasons.join(' ')).toContain('inativo');
    expect(item(semFoto.id).reasons.join(' ')).toContain('Sem foto');
    expect(item(semPreco.id).reasons.join(' ')).toContain('Sem preço');
    expect(previa.totals.included).toBe(2);
    expect(previa.totals.excluded).toBeGreaterThanOrEqual(3);
    expect(previa.note).toContain('não informa estoque');
  });

  it('seleção e ajuste persistem; download exige a conferência atual e registra', async () => {
    const { amb, admin, tag, banner } = await ambienteBase();

    const salva = dados(
      await amb.chamar('PUT', '/api/data/marketplace/olx/config', {
        token: admin.token,
        corpo: { adjustmentPercentX100: 1000, includedProductIds: [tag.id] },
      }),
    ).preview as Dados;
    expect(salva.config).toMatchObject({
      adjustmentPercentX100: 1000,
      includedProductIds: [tag.id],
      configured: true,
    });
    const tagPrevia = (salva.items as Dados[]).find((i) => i.productId === tag.id) as Dados;
    const bannerPrevia = (salva.items as Dados[]).find(
      (i) => i.productId === banner.id,
    ) as Dados;
    // +10% sobre 5760 = 6336; banner fora por não selecionado.
    expect(tagPrevia.feedPriceFromCents).toBe(6336);
    expect(bannerPrevia.included).toBe(false);
    expect(bannerPrevia.reasons.join(' ')).toContain('Não selecionado');

    const invalida = await amb.chamar('PUT', '/api/data/marketplace/olx/config', {
      token: admin.token,
      corpo: { adjustmentPercentX100: 0, includedProductIds: [999999] },
    });
    expect(invalida.status).toBe(400);
    expect(invalida.corpo.mensagem).toContain('999999');

    const csv = await amb.chamar('POST', '/api/data/marketplace/olx/export', {
      token: admin.token,
      corpo: { format: 'csv', previewHash: salva.previewHash },
    });
    expect(csv.status).toBe(200);
    expect(csv.cabecalhos.get('content-disposition')).toContain('cardgraf-sg-feed-olx') // slug da identidade;
    expect(csv.cabecalhos.get('cache-control')).toContain('no-store');
    expect(csv.texto).toContain('id_externo;titulo;categoria');
    expect(csv.texto).toContain('Tag 5x9');
    expect(csv.texto).toContain('6336');
    expect(csv.texto).toContain('63,36');
    expect(csv.texto).not.toContain('Banner lona');
    expect(csv.texto).not.toContain('estoque');
    expect(csv.texto).not.toContain('quantidade mínima');

    const jsonResposta = await amb.chamar('POST', '/api/data/marketplace/olx/export', {
      token: admin.token,
      corpo: { format: 'json', previewHash: salva.previewHash },
    });
    const feed = JSON.parse(jsonResposta.texto) as Dados;
    expect(feed).toMatchObject({ marketplace: 'OLX', adjustmentPercentX100: 1000 });
    expect(feed.generatedAt).toBeTruthy();
    expect(feed.products).toHaveLength(1);
    expect(feed.products[0]).toMatchObject({
      externalId: `cardgraf-sg-${tag.id}`, // slug da identidade
      priceFromCents: 6336,
      catalogPriceFromCents: 5760,
      availability: 'sob_encomenda',
      productionDays: 4,
    });
    expect(JSON.stringify(feed)).not.toContain('"stock"');
    expect(JSON.stringify(feed)).not.toContain('photoKey');

    // Mudou o catálogo depois da conferência: hash antigo não baixa.
    await amb.chamar('PATCH', `/api/products/${tag.id}`, {
      token: admin.token,
      corpo: { basePriceCents: 11000 },
    });
    const velho = await amb.chamar('POST', '/api/data/marketplace/olx/export', {
      token: admin.token,
      corpo: { format: 'csv', previewHash: salva.previewHash },
    });
    expect(velho.status).toBe(409);
    expect(velho.corpo.mensagem).toContain('conferência de novo');

    const historico = dados(
      await amb.chamar('GET', '/api/data/history', { token: admin.token }),
    ).history as Dados[];
    const registrosFeed = historico.filter(
      (h) => (h.filters as Dados)?.feed === 'olx',
    );
    expect(registrosFeed).toHaveLength(2);
    expect(registrosFeed[0]).toMatchObject({
      direction: 'exportacao',
      entity: 'produtos',
      rowCount: 1,
    });
    const registro = (await amb.consultar('SELECT * FROM data_transfer_log'))[0];
    expect(JSON.stringify(registro)).not.toContain('Tag 5x9');
  });
});
