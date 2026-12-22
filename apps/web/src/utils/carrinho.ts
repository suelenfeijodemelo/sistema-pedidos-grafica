import type { Produto } from '../types';
import {
  calcularTotaisComFaixas,
  proximaFaixaPreco,
  selecionarFaixaPreco,
} from '@cardgraf/regras/pricing';
import { calcularItemPorM2, ehPorM2, precoUnitario } from './format';

/**
 * Carrinho guardado no navegador (localStorage): só os ids dos produtos,
 * um por clique em "Adicionar ao carrinho". É o que permite ao visitante
 * montar o carrinho sem login e, ao entrar/criar conta para concluir,
 * encontrar os mesmos itens no formulário — sem perder nada.
 * Nenhum dado pessoal fica aqui (preço/configuração são recalculados e
 * conferidos pelo servidor ao salvar o pedido).
 */
const CHAVE_CARRINHO = 'cardgraf_carrinho';

/** Produto comprável agora? Indisponível (active=false) aparece no
 * catálogo marcado, mas nunca entra no total nem finaliza (Rodada 3). */
export const produtoDisponivel = (produto: Produto) => produto.active !== false;
const MAX_ITENS = 50;

export function lerCarrinhoSalvo(): number[] {
  try {
    const bruto = localStorage.getItem(CHAVE_CARRINHO);
    if (!bruto) return [];
    const lista = JSON.parse(bruto) as unknown;
    if (!Array.isArray(lista)) return [];
    return lista
      .filter((id): id is number => Number.isInteger(id) && (id as number) > 0)
      .slice(0, MAX_ITENS);
  } catch {
    return [];
  }
}

/** Remove só os itens selecionados (caixinhas), mantendo os demais. */
export function removerSelecionadosDoCarrinho<T extends { uid: string }>(
  itens: T[],
  selecionados: ReadonlySet<string>,
): T[] {
  return itens.filter((item) => !selecionados.has(item.uid));
}

/** Limpar carrinho: apaga os ids guardados (contador/total zeram na tela). */
export function limparCarrinhoSalvo() {
  salvarCarrinho([]);
}

export function salvarCarrinho(ids: number[]) {
  try {
    if (ids.length === 0) localStorage.removeItem(CHAVE_CARRINHO);
    else localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(ids.slice(0, MAX_ITENS)));
  } catch {
    // Navegador sem localStorage (modo privado antigo): o carrinho segue
    // valendo na tela, só não sobrevive ao login/recarregar.
  }
}

/** Item do carrinho já configurado no formulário (quantidade, m² etc.). */
export interface ItemCarrinhoConfigurado {
  produto: Produto;
  quantidade: number;
  tamanho?: string;
  cores?: number;
  /** Fator da variação escolhida (1 = sem variação). */
  fatorVariacao?: number;
  variationId?: string;
  larguraMetros?: number;
  alturaMetros?: number;
  comRecorte?: boolean;
}

export interface LinhaCarrinhoCalculada {
  disponivel: boolean;
  unitarioBaseCents: number;
  unitarioCents: number;
  totalBaseCents: number;
  totalCents: number;
  descontoFaixaCents: number;
  faixaMinQuantity: number | null;
  faixaDiscountPercentX100: number;
  quantidadeContadaFaixa: number;
  proximaFaixa: { minQuantity: number; discountPercentX100: number; faltam: number } | null;
}

/**
 * Totais do carrinho/pedido em montagem — a MESMA conta do formulário,
 * do ícone do topo e do servidor: linhas iguais somam para a faixa,
 * item com faixa sai do desconto geral (salvo interruptor do produto)
 * e a arte continua uma vez por linha. Indisponível fica fora de tudo.
 */
export function calcularTotaisCarrinho(
  itens: ItemCarrinhoConfigurado[],
  contratarArte = false,
): {
  subtotal: number;
  desconto: number;
  descontoFaixas: number;
  descontoGeral: number;
  arte: number;
  total: number;
  linhas: LinhaCarrinhoCalculada[];
} {
  const bases = itens.map((item) => {
    const disponivel = produtoDisponivel(item.produto);
    const fator = item.fatorVariacao ?? 1;
    const unitarioBaseCents = !disponivel
      ? 0
      : ehPorM2(item.produto)
        ? Math.round(
            calcularItemPorM2(
              item.produto,
              item.larguraMetros ?? 0,
              item.alturaMetros ?? 0,
              item.comRecorte ?? false,
            ).unitarioCents * fator,
          )
        : Math.round(precoUnitario(item.produto, item.tamanho ?? '', item.cores ?? 1) * fator);
    const chave = ehPorM2(item.produto)
      ? [
          item.produto.id,
          item.variationId ?? '',
          Math.round((item.larguraMetros ?? 0) * 1000),
          Math.round((item.alturaMetros ?? 0) * 1000),
          item.comRecorte ? 'com_recorte' : 'sem_recorte',
        ].join('|')
      : [item.produto.id, item.variationId ?? '', item.tamanho ?? '', item.cores ?? 1].join('|');
    return { item, disponivel, unitarioBaseCents, chave };
  });
  const quantidadePorChave = new Map<string, number>();
  for (const base of bases) {
    if (!base.disponivel) continue;
    quantidadePorChave.set(
      base.chave,
      (quantidadePorChave.get(base.chave) ?? 0) + base.item.quantidade,
    );
  }
  const selecionadas = bases.map((base) => {
    const quantidadeContada = base.disponivel
      ? (quantidadePorChave.get(base.chave) ?? base.item.quantidade)
      : 0;
    const faixa = base.disponivel
      ? selecionarFaixaPreco(
          base.item.produto.priceTiers ?? [],
          base.item.variationId ?? '',
          quantidadeContada,
        )
      : null;
    const proxima = base.disponivel
      ? proximaFaixaPreco(
          base.item.produto.priceTiers ?? [],
          base.item.variationId ?? '',
          quantidadeContada,
        )
      : null;
    return { faixa, proxima, quantidadeContada };
  });
  const calculado = calcularTotaisComFaixas(
    bases.map((base, indice) => {
      const percentual = selecionadas[indice].faixa?.discountPercentX100 ?? 0;
      return {
        baseUnitPriceCents: base.unitarioBaseCents,
        quantity: base.disponivel ? base.item.quantidade : 0,
        tierDiscountPercentX100: percentual,
        globalDiscountEligible:
          base.disponivel &&
          (percentual <= 0 || Boolean(base.item.produto.globalDiscountWithPriceTiers)),
      };
    }),
  );
  const arte = contratarArte
    ? bases.reduce(
        (soma, base) =>
          soma + (base.disponivel ? Math.max(0, base.item.produto.artFeeCents ?? 4000) : 0),
        0,
      )
    : 0;
  return {
    subtotal: calculado.subtotalCents,
    desconto: calculado.discountCents,
    descontoFaixas: calculado.tierDiscountCents,
    descontoGeral: calculado.globalDiscountCents,
    arte,
    total: calculado.totalCents + arte,
    linhas: bases.map((base, indice) => {
      const linha = calculado.linhas[indice];
      const { faixa, proxima, quantidadeContada } = selecionadas[indice];
      return {
        disponivel: base.disponivel,
        unitarioBaseCents: base.unitarioBaseCents,
        unitarioCents: linha.unitPriceCents,
        totalBaseCents: linha.baseTotalCents,
        totalCents: linha.totalCents,
        descontoFaixaCents: linha.tierDiscountCents,
        faixaMinQuantity:
          faixa && faixa.discountPercentX100 > 0 ? faixa.minQuantity : null,
        faixaDiscountPercentX100: faixa?.discountPercentX100 ?? 0,
        quantidadeContadaFaixa: quantidadeContada,
        proximaFaixa: proxima
          ? {
              minQuantity: proxima.minQuantity,
              discountPercentX100: proxima.discountPercentX100,
              faltam: Math.max(0, proxima.minQuantity - quantidadeContada),
            }
          : null,
      };
    }),
  };
}

/**
 * Total estimado a partir só dos ids guardados (visitante, ou antes de o
 * formulário montar): usa a configuração padrão de cada item novo —
 * a mesma de `linhaPadrao` no FormularioPedido (100 peças no item por
 * unidade; 1 peça de 1,00 × 1,00 m no item por m², com recorte quando o
 * produto oferece; 1ª variação/tamanho/cor padrão). Assim o topo mostra
 * a soma dos totais dos itens, não dos unitários. Ao abrir o carrinho,
 * o total configurado no formulário assume o lugar desta estimativa.
 */
export function totalEstimadoCarrinhoCents(ids: number[], produtos: Produto[]): number {
  const itens: ItemCarrinhoConfigurado[] = [];
  for (const id of ids) {
    const produto = produtos.find((p) => p.id === id);
    if (!produto) continue;
    const porM2 = ehPorM2(produto);
    itens.push({
      produto,
      quantidade: porM2 ? 1 : 100,
      tamanho: produto.sizes[1]?.label ?? produto.sizes[0]?.label ?? '',
      cores: produto.colorOptions[0]?.colors ?? 1,
      fatorVariacao: produto.variations[0]?.factor ?? 1,
      variationId: produto.variations[0]?.id ?? '',
      larguraMetros: 1,
      alturaMetros: 1,
      comRecorte: produto.supportsCut,
    });
  }
  return calcularTotaisCarrinho(itens).total;
}
