import type { Produto } from '../types';
import { calcularItemPorM2, descontoPorQuantidade, ehPorM2, precoUnitario } from './format';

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
  larguraMetros?: number;
  alturaMetros?: number;
  comRecorte?: boolean;
}

/**
 * Totais do carrinho/pedido em montagem — a MESMA conta do formulário e
 * do ícone do topo, para nunca divergirem: soma o TOTAL de cada item
 * (unitário × quantidade; por m², área × preço do m² × peças), nunca a
 * soma dos preços unitários. Desconto por quantidade e criação de arte
 * entram igual ao resumo do pedido.
 */
export function calcularTotaisCarrinho(
  itens: ItemCarrinhoConfigurado[],
  contratarArte = false,
): { subtotal: number; desconto: number; arte: number; total: number } {
  let subtotal = 0;
  let quantidadeTotal = 0;
  let arte = 0;
  for (const item of itens) {
    // Item que ficou indisponível não é cobrado nem conta p/ desconto:
    // ele fica visível no carrinho até a pessoa remover (Rodada 3).
    if (!produtoDisponivel(item.produto)) continue;
    const fator = item.fatorVariacao ?? 1;
    const unitario = ehPorM2(item.produto)
      ? Math.round(
          calcularItemPorM2(
            item.produto,
            item.larguraMetros ?? 0,
            item.alturaMetros ?? 0,
            item.comRecorte ?? false,
          ).unitarioCents * fator,
        )
      : Math.round(precoUnitario(item.produto, item.tamanho ?? '', item.cores ?? 1) * fator);
    subtotal += unitario * item.quantidade;
    quantidadeTotal += item.quantidade;
    // Arte por linha do carrinho (Rodada 5): uma vez por item, sem
    // multiplicar a quantidade; indisponível já saiu do laço acima.
    if (contratarArte) arte += Math.max(0, item.produto.artFeeCents ?? 4000);
  }
  const desconto = Math.round(subtotal * descontoPorQuantidade(quantidadeTotal));
  return { subtotal, desconto, arte, total: subtotal - desconto + arte };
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
      larguraMetros: 1,
      alturaMetros: 1,
      comRecorte: produto.supportsCut,
    });
  }
  return calcularTotaisCarrinho(itens).total;
}
