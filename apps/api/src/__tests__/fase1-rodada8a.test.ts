import { describe, expect, it } from 'vitest';
import {
  calcularPrecoPorM2,
  calcularTotaisComFaixas,
  faixasPrecoAplicaveis,
  selecionarFaixaPreco,
  type FaixaPrecoQuantidade,
} from '../../../../packages/regras/src/pricing';
import { calcularItemPorM2 } from '../../../web/src/utils/format';
import { calcularTotaisCarrinho } from '../../../web/src/utils/carrinho';
import type { Produto } from '../../../web/src/types';

const faixa = (extras: Partial<FaixaPrecoQuantidade>): FaixaPrecoQuantidade => ({
  minQuantity: 100,
  discountPercentX100: 1000,
  active: true,
  ...extras,
});

describe('Fase 1 Rodada 8A — regras puras de faixas e área mínima', () => {
  it('fronteiras 99/100/101 e percentual decimal', () => {
    const faixas = [faixa({}), faixa({ minQuantity: 300, discountPercentX100: 1250 })];
    expect(selecionarFaixaPreco(faixas, '', 99, '2026-12-22')).toBeNull();
    expect(selecionarFaixaPreco(faixas, '', 100, '2026-12-22')?.discountPercentX100).toBe(1000);
    expect(selecionarFaixaPreco(faixas, '', 101, '2026-12-22')?.discountPercentX100).toBe(1000);
    expect(selecionarFaixaPreco(faixas, '', 300, '2026-12-22')?.discountPercentX100).toBe(1250);
  });

  it('variação vigente substitui produto; inativa/futura/expirada não vale', () => {
    const faixas = [
      faixa({ discountPercentX100: 500 }),
      faixa({ variationId: 'kraft', discountPercentX100: 1500 }),
      faixa({ minQuantity: 500, discountPercentX100: 2000, active: false }),
      faixa({ minQuantity: 600, discountPercentX100: 2000, startsOn: '2027-01-01' }),
      faixa({ minQuantity: 700, discountPercentX100: 2000, endsOn: '2026-12-21' }),
    ];
    expect(faixasPrecoAplicaveis(faixas, 'kraft', '2026-12-22')).toHaveLength(1);
    expect(selecionarFaixaPreco(faixas, 'kraft', 100, '2026-12-22')?.discountPercentX100).toBe(1500);
    expect(selecionarFaixaPreco(faixas, '', 1000, '2026-12-22')?.discountPercentX100).toBe(500);
  });

  it('item com faixa sai do desconto geral; interruptor religa; sem faixa mantém o geral', () => {
    const base = { baseUnitPriceCents: 10000, quantity: 100 };
    expect(
      calcularTotaisComFaixas([
        { ...base, tierDiscountPercentX100: 1000, globalDiscountEligible: false },
      ]),
    ).toMatchObject({ subtotalCents: 1000000, tierDiscountCents: 100000, globalDiscountCents: 0, totalCents: 900000 });
    expect(
      calcularTotaisComFaixas([
        { ...base, tierDiscountPercentX100: 1000, globalDiscountEligible: true },
      ]),
    ).toMatchObject({ tierDiscountCents: 100000, globalDiscountCents: 45000, totalCents: 855000 });
    expect(calcularTotaisComFaixas([{ ...base, globalDiscountEligible: true }])).toMatchObject({
      tierDiscountCents: 0,
      globalDiscountCents: 50000,
      totalCents: 950000,
    });
  });

  it('área mínima, largura/altura mínimas e recorte usam a área cobrada', () => {
    const r = calcularPrecoPorM2({
      larguraMetros: 0.1,
      alturaMetros: 0.1,
      precoM2Centavos: 6000,
      recorteExtraM2Centavos: 2000,
      comRecorte: true,
      areaMinimaM2X10000: 5000,
      larguraMinimaMm: 500,
      alturaMinimaMm: 200,
    });
    expect(r.areaM2).toBe(0.01);
    expect(r.areaCobradaM2).toBe(0.5);
    expect(r.precoM2AplicadoCentavos).toBe(8000);
    expect(r.unitPriceCents).toBe(4000);

    const soLargura = calcularPrecoPorM2({
      larguraMetros: 0.2,
      alturaMetros: 1,
      precoM2Centavos: 6000,
      larguraMinimaMm: 500,
    });
    expect(soLargura.areaCobradaM2).toBe(0.5);
    expect(soLargura.unitPriceCents).toBe(3000);
  });

  it('prévia m² da tela é igual ao servidor, inclusive medida com mais de 3 casas', () => {
    const produto = {
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
      minAreaM2X10000: 5000,
      minWidthMm: 500,
      minHeightMm: null,
    } as Produto;
    const tela = calcularItemPorM2(produto, 0.12345, 0.98765, true);
    const servidor = calcularPrecoPorM2({
      larguraMetros: 0.12345,
      alturaMetros: 0.98765,
      precoM2Centavos: 6000,
      recorteExtraM2Centavos: 2000,
      comRecorte: true,
      areaMinimaM2X10000: 5000,
      larguraMinimaMm: 500,
    });
    expect(tela.areaM2).toBe(servidor.areaM2);
    expect(tela.areaCobradaM2).toBe(servidor.areaCobradaM2);
    expect(tela.unitarioCents).toBe(servidor.unitPriceCents);
  });

  it('carrinho soma linhas iguais, não soma configuração diferente e ignora indisponível', () => {
    const produto = {
      id: 1,
      name: 'Sacola',
      category: 'Sacolas',
      description: '',
      basePriceCents: 10000,
      artFeeCents: 0,
      pricingMode: 'unidade',
      pricePerM2Cents: null,
      supportsCut: false,
      cutExtraPerM2Cents: 0,
      productionDays: 4,
      sizes: [{ id: 'm', label: 'M', factor: 1, description: '' }],
      colorOptions: [{ colors: 1, factor: 1 }, { colors: 2, factor: 1 }],
      variations: [],
      priceTiers: [faixa({})],
      active: true,
    } as unknown as Produto;
    const item = (_uid: string, quantidade: number, cores = 1) => ({
      produto,
      quantidade,
      tamanho: 'M',
      cores,
    });
    const iguais = calcularTotaisCarrinho([item('a', 60), item('b', 40)], false);
    expect(iguais.linhas.map((l) => l.quantidadeContadaFaixa)).toEqual([100, 100]);
    expect(iguais).toMatchObject({ descontoFaixas: 100000, descontoGeral: 0, total: 900000 });

    const diferentes = calcularTotaisCarrinho([item('a', 60, 1), item('b', 40, 2)], false);
    expect(diferentes.linhas.map((l) => l.quantidadeContadaFaixa)).toEqual([60, 40]);
    expect(diferentes.descontoFaixas).toBe(0);
    expect(diferentes.descontoGeral).toBe(50000);

    const indisponivel = { ...produto, id: 2, active: false };
    const comIndisponivel = calcularTotaisCarrinho(
      [item('a', 99), { produto: indisponivel, quantidade: 100, tamanho: 'M', cores: 1 }],
      false,
    );
    expect(comIndisponivel.linhas[0].quantidadeContadaFaixa).toBe(99);
    expect(comIndisponivel.linhas[0].proximaFaixa).toMatchObject({ faltam: 1, minQuantity: 100 });
    expect(comIndisponivel.desconto).toBe(0);
  });
});
