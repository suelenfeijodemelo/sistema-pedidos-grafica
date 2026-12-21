import { describe, expect, it } from 'vitest';
// Regra pura do frontend (utils/carrinho): a mesma conta do formulário
// e do ícone do carrinho no topo, em todos os perfis.
import {
  calcularTotaisCarrinho,
  lerCarrinhoSalvo,
  limparCarrinhoSalvo,
  removerSelecionadosDoCarrinho,
  salvarCarrinho,
  totalEstimadoCarrinhoCents,
} from '../../../web/src/utils/carrinho';
import type { Produto } from '../../../web/src/types';

const produtoUnidade: Produto = {
  id: 1,
  name: 'Cartão de visita',
  category: 'Papelaria',
  description: '',
  basePriceCents: 470, // R$ 4,70 por peça
  sizes: [{ label: 'Padrão', factor: 1 }],
  colorOptions: [{ colors: 4, factor: 1 }],
  productionDays: 3,
  variations: [],
  pricingMode: 'unidade',
  pricePerM2Cents: 0,
  supportsCut: false,
  cutExtraPerM2Cents: 0,
  photoUrl: null,
};

const adesivoM2: Produto = {
  ...produtoUnidade,
  id: 2,
  name: 'Adesivo',
  basePriceCents: 0,
  pricingMode: 'm2',
  pricePerM2Cents: 8000, // R$ 80,00/m²
  supportsCut: true,
  cutExtraPerM2Cents: 2000, // +R$ 20,00/m² com recorte
};

describe('Carrinho — valor total do pedido, não soma de unitários', () => {
  it('quantidade maior que 1: total é unitário × quantidade de cada item', () => {
    const totais = calcularTotaisCarrinho([
      { produto: produtoUnidade, quantidade: 100, tamanho: 'Padrão', cores: 4 },
      { produto: produtoUnidade, quantidade: 50, tamanho: 'Padrão', cores: 4 },
    ]);
    // 150 peças × R$ 4,70 = R$ 705,00; desconto de 5% (100+ peças).
    expect(totais.subtotal).toBe(70500);
    expect(totais.desconto).toBe(3525);
    expect(totais.total).toBe(66975);
    // Nunca a soma dos unitários (R$ 4,70 + R$ 4,70).
    expect(totais.total).not.toBe(940);
  });

  it('item por m²: área × preço do m² (com recorte) × peças', () => {
    const totais = calcularTotaisCarrinho([
      {
        produto: adesivoM2,
        quantidade: 2,
        larguraMetros: 1,
        alturaMetros: 0.5,
        comRecorte: true,
      },
    ]);
    // 0,50 m² × (R$ 80 + R$ 20) = R$ 50,00 por peça × 2 = R$ 100,00.
    expect(totais.subtotal).toBe(10000);
    expect(totais.total).toBe(10000);
  });

  it('mistura unidade + m² + criação de arte no total do pedido', () => {
    const totais = calcularTotaisCarrinho(
      [
        { produto: produtoUnidade, quantidade: 10, tamanho: 'Padrão', cores: 4 },
        {
          produto: adesivoM2,
          quantidade: 3,
          larguraMetros: 2,
          alturaMetros: 1,
          comRecorte: false,
        },
      ],
      4000, // criação de arte R$ 40,00
    );
    // R$ 47,00 + 3 × (2 m² × R$ 80,00) + R$ 40,00 = R$ 567,00.
    expect(totais.total).toBe(56700);
  });

  it('estimativa pelos ids usa a configuração padrão (100 peças; 1 m² com recorte)', () => {
    // Unidade: 100 × R$ 4,70 = R$ 470,00, menos 5% = R$ 446,50.
    expect(totalEstimadoCarrinhoCents([1], [produtoUnidade, adesivoM2])).toBe(44650);
    // m²: 1,00 × 1,00 m com recorte = R$ 100,00.
    expect(totalEstimadoCarrinhoCents([2], [produtoUnidade, adesivoM2])).toBe(10000);
    // Id repetido conta de novo (um item por clique); id sumido é ignorado.
    expect(totalEstimadoCarrinhoCents([2, 2, 999], [produtoUnidade, adesivoM2])).toBe(20000);
    expect(totalEstimadoCarrinhoCents([], [produtoUnidade])).toBe(0);
  });

  it('item indisponível fica fora de subtotal, desconto e estimativa', () => {
    const indisponivel: Produto = { ...produtoUnidade, id: 3, active: false };
    const totais = calcularTotaisCarrinho([
      { produto: produtoUnidade, quantidade: 10, tamanho: 'Padrão', cores: 4 },
      { produto: indisponivel, quantidade: 100, tamanho: 'Padrão', cores: 4 },
    ]);
    // Só os 10 disponíveis: R$ 47,00, sem desconto (indisponível não
    // conta nem para atingir a faixa de 100 peças).
    expect(totais).toEqual({ subtotal: 4700, desconto: 0, arte: 0, total: 4700 });
    expect(totalEstimadoCarrinhoCents([3], [indisponivel])).toBe(0);
    expect(totalEstimadoCarrinhoCents([1, 3], [produtoUnidade, indisponivel])).toBe(44650);
  });

  it('remover selecionados tira só os marcados e mantém os demais', () => {
    const itens = [{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }];
    expect(removerSelecionadosDoCarrinho(itens, new Set(['a', 'c']))).toEqual([{ uid: 'b' }]);
    expect(removerSelecionadosDoCarrinho(itens, new Set())).toEqual(itens);
    expect(removerSelecionadosDoCarrinho(itens, new Set(['a', 'b', 'c']))).toEqual([]);
  });

  it('limpar carrinho apaga os ids guardados (contador/total zeram)', () => {
    const memoria = new Map<string, string>();
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => memoria.get(k) ?? null,
        setItem: (k: string, v: string) => void memoria.set(k, v),
        removeItem: (k: string) => void memoria.delete(k),
      },
    });
    try {
      salvarCarrinho([1, 2, 2]);
      expect(lerCarrinhoSalvo()).toEqual([1, 2, 2]);
      limparCarrinhoSalvo();
      expect(lerCarrinhoSalvo()).toEqual([]);
      expect(totalEstimadoCarrinhoCents(lerCarrinhoSalvo(), [produtoUnidade])).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: original,
      });
    }
  });
});
