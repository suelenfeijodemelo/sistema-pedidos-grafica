/**
 * Carrinho guardado no navegador (localStorage): só os ids dos produtos,
 * um por clique em "Adicionar ao carrinho". É o que permite ao visitante
 * montar o carrinho sem login e, ao entrar/criar conta para concluir,
 * encontrar os mesmos itens no formulário — sem perder nada.
 * Nenhum dado pessoal fica aqui (preço/configuração são recalculados e
 * conferidos pelo servidor ao salvar o pedido).
 */
const CHAVE_CARRINHO = 'cardgraf_carrinho';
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

export function salvarCarrinho(ids: number[]) {
  try {
    if (ids.length === 0) localStorage.removeItem(CHAVE_CARRINHO);
    else localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(ids.slice(0, MAX_ITENS)));
  } catch {
    // Navegador sem localStorage (modo privado antigo): o carrinho segue
    // valendo na tela, só não sobrevive ao login/recarregar.
  }
}
