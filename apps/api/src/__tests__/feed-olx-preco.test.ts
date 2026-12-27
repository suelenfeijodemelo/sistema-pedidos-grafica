import { describe, expect, it } from 'vitest';
import {
  aplicarAjustePercentualCentavos,
  menorPrecoProdutoCentavos,
} from '@cardgraf/regras/pricing';

/** Menor preço do catálogo = preço do feed (Fase 4, Rodada 4D). */
describe('preço a partir de compartilhado (4D)', () => {
  it('unidade combina tamanho/cores/variação e só faixa vigente', () => {
    const produto = {
      pricingMode: 'unidade',
      basePriceCents: 10000,
      sizes: [
        { label: 'P', factor: 0.8 },
        { label: 'G', factor: 1 },
      ],
      colorOptions: [
        { colors: 1, factor: 1 },
        { colors: 4, factor: 1.25 },
      ],
      variations: [
        { id: 'kraft', factor: 0.9 },
        { id: 'offset', factor: 1 },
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
    };
    expect(menorPrecoProdutoCentavos(produto, '2026-12-27')).toBe(5760);
  });

  it('m² usa o menor preço por m² alcançável e ajuste arredonda ao centavo', () => {
    expect(
      menorPrecoProdutoCentavos(
        {
          pricingMode: 'm2',
          basePriceCents: 0,
          pricePerM2Cents: 6000,
          variations: [{ id: 'promo', factor: 0.5 }],
          priceTiers: [
            { variationId: '', minQuantity: 10, discountPercentX100: 1000, active: true },
          ],
        },
        '2026-12-27',
      ),
    ).toBe(2700);
    expect(aplicarAjustePercentualCentavos(5760, 1000)).toBe(6336);
    expect(aplicarAjustePercentualCentavos(5760, -500)).toBe(5472);
  });
});
