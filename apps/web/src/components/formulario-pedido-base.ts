import type { EscolhaAcabamento, Produto } from '../types';
import { escolhasPadraoAcabamentos } from '../utils/acabamentos';
import { ehPorM2 } from '../utils/format';

/**
 * Base do formulário de pedido (Passo 12, Rodada 3): tipo da linha do
 * carrinho e ajudantes puros compartilhados entre o formulário e os
 * blocos (itens, entrega, arte e pagamento). Movido na íntegra do
 * FormularioPedido.tsx, sem mudar comportamento.
 */
export interface LinhaItem {
  /** Identidade estável da linha (key do React): adicionar/remover
   *  outro item nunca embaralha a configuração deste. */
  uid: string;
  productId: number;
  size: string;
  colors: number;
  quantity: number;
  variationId: string;
  /** Produto por m² (banner/adesivo): medidas em metros, como texto
   *  p/ aceitar vírgula decimal ("1,20"). */
  largura: string;
  altura: string;
  /** Adesivo: com recorte soma o adicional por m² do produto. */
  comRecorte: boolean;
  /** Acabamentos escolhidos nesta linha (Rodada 8B). */
  finishes: EscolhaAcabamento[];
}

/** "1,20" / "1.20" -> 1.2 (metros). NaN se não for número. */
export const paraMetros = (texto: string) => parseFloat(texto.replace(',', '.'));

let contadorUidItem = 0;
const novoUidItem = () =>
  `item-${Date.now().toString(36)}-${(contadorUidItem += 1)}-${Math.random().toString(36).slice(2, 8)}`;

/** Linha nova já com os padrões do produto (m² começa com 1 peça, 1,00 × 1,00 m). */
export function linhaPadrao(produto: Produto | undefined, quantidadeAtual?: number): LinhaItem {
  const porM2 = produto ? ehPorM2(produto) : false;
  return {
    uid: novoUidItem(),
    productId: produto?.id ?? 0,
    size: produto?.sizes[1]?.label ?? produto?.sizes[0]?.label ?? '',
    colors: produto?.colorOptions[0]?.colors ?? 1,
    quantity: porM2 ? 1 : quantidadeAtual && quantidadeAtual > 1 ? quantidadeAtual : 100,
    variationId: produto?.variations[0]?.id ?? '',
    largura: '1,00',
    altura: '1,00',
    comRecorte: produto?.supportsCut ?? false,
    finishes: produto ? escolhasPadraoAcabamentos(produto, produto.variations[0]?.id ?? '') : [],
  };
}

export const paraCentavos = (texto: string) => {
  const valor = parseFloat(texto.replace(/\./g, '').replace(',', '.'));
  return Number.isNaN(valor) ? null : Math.round(valor * 100);
};
export const paraTexto = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

/** Máscara do CEP: 58000-000 (só dígitos, no máximo 8). */
export const mascararCep = (texto: string) => {
  const digitos = texto.replace(/\D/g, '').slice(0, 8);
  return digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;
};
