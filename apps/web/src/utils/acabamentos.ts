import { calcularAcabamentoCentavos } from '@cardgraf/regras/pricing';
import type {
  Acabamento,
  EscolhaAcabamento,
  ModoCobrancaAcabamento,
  Produto,
  VinculoAcabamentoProduto,
} from '../types';
import { reais } from './format';

/**
 * Acabamentos (Fase 1, Rodada 8B) — regras de tela compartilhadas pelo
 * catálogo, formulário/carrinho e painel.
 *
 * A prévia de preço usa a MESMA função do servidor,
 * `calcularAcabamentoCentavos` de `@cardgraf/regras/pricing`, com o
 * objeto { pricingMode, priceCents, quantity, quantityPerUnit,
 * chargedAreaMm2PerPiece }:
 * - 'linha': preço uma vez por linha do carrinho (× quantidade própria
 *   do acabamento na linha, quando quantityEnabled);
 * - 'unidade': preço × peças do item × quantidade por peça;
 * - 'm2': preço por m² × área cobrada por peça × peças (× quantidade
 *   por peça, quando quantityEnabled);
 * - 'pedido': preço uma vez por pedido; repetido em várias linhas,
 *   cobra uma vez só, pelo maior preço — esse acerto entre linhas
 *   fica em utils/carrinho.
 * Sem quantityEnabled, quantityPerUnit vale 1. O cálculo oficial é
 * sempre o do servidor; aqui é só a prévia mostrar o mesmo número.
 * Acabamento fica fora de faixa e do desconto geral.
 */

export const ROTULOS_COBRANCA_ACABAMENTO: Record<ModoCobrancaAcabamento, string> = {
  linha: 'por item do carrinho',
  unidade: 'por peça',
  m2: 'por m²',
  pedido: 'uma vez por pedido',
};

export const EXPLICACAO_COBRANCA_ACABAMENTO: Record<ModoCobrancaAcabamento, string> = {
  linha: 'Valor fixo uma vez em cada linha do carrinho, sem multiplicar pelas peças.',
  unidade: 'Valor multiplicado pelas peças do item (ex.: ilhós em cada banner).',
  m2: 'Valor por m² sobre a área cobrada de cada peça, multiplicado pelas peças.',
  pedido:
    'Valor uma única vez no pedido inteiro; se aparecer em vários itens, cobra uma vez só, pelo maior valor.',
};

/** Preço público efetivo do vínculo (sobrescrito, grátis ou do painel). */
export function precoVinculoCentavos(vinculo: VinculoAcabamentoProduto): number {
  return vinculo.priceOverrideCents ?? vinculo.priceCents ?? vinculo.finish.priceCents ?? 0;
}

/** "grátis", "+R$ 0,50 cada", "+R$ 12,00 por item do carrinho" etc. */
export function rotuloPrecoAcabamento(
  precoCentavos: number,
  acabamento: Pick<Acabamento, 'pricingMode' | 'quantityEnabled'>,
): string {
  if (precoCentavos <= 0) return 'grátis';
  if (acabamento.pricingMode === 'm2') return `+${reais(precoCentavos)}/m²`;
  if (acabamento.pricingMode === 'unidade' && acabamento.quantityEnabled)
    return `+${reais(precoCentavos)} cada`;
  return `+${reais(precoCentavos)} ${ROTULOS_COBRANCA_ACABAMENTO[acabamento.pricingMode]}`;
}

const ordenarVinculos = (a: VinculoAcabamentoProduto, b: VinculoAcabamentoProduto) =>
  a.sortOrder - b.sortOrder ||
  a.finish.sortOrder - b.finish.sortOrder ||
  a.finish.name.localeCompare(b.finish.name, 'pt-BR');

/**
 * Vínculos que valem para a configuração escolhida: ativos e com o
 * acabamento ativo; vínculo da variação substitui o do produto
 * inteiro para o mesmo acabamento (nunca soma os dois). Produto sem
 * vínculo (ex.: tag) não oferece acabamento nenhum.
 */
export function vinculosAcabamentoAplicaveis(
  produto: Produto,
  variationId?: string | null,
): VinculoAcabamentoProduto[] {
  const ativos = (produto.finishes ?? []).filter((v) => v.active && v.finish.active);
  const porAcabamento = new Map<number, VinculoAcabamentoProduto>();
  for (const vinculo of ativos) {
    if (!vinculo.variationId) porAcabamento.set(vinculo.finishId, vinculo);
  }
  if (variationId) {
    for (const vinculo of ativos) {
      if (vinculo.variationId === variationId) porAcabamento.set(vinculo.finishId, vinculo);
    }
  }
  return [...porAcabamento.values()].sort(ordenarVinculos);
}

/**
 * Vínculos ativos de todos os escopos, p/ o catálogo público mostrar o
 * que existe (produto inteiro e variações), sem repetir o mesmo
 * vínculo. Quem compra escolhe no carrinho, já na variação certa.
 */
export function vinculosAcabamentoCatalogo(produto: Produto): VinculoAcabamentoProduto[] {
  return (produto.finishes ?? [])
    .filter((v) => v.active && v.finish.active)
    .sort(
      (a, b) =>
        ordenarVinculos(a, b) ||
        String(a.variationId ?? '').localeCompare(String(b.variationId ?? '')),
    );
}

/** Quantidade própria efetiva da escolha (1 sem quantityEnabled). */
export function quantidadeEscolhaAcabamento(
  acabamento: Acabamento,
  escolha?: EscolhaAcabamento,
): number {
  if (!acabamento.quantityEnabled) return 1;
  const pedida =
    escolha?.quantityPerUnit ??
    acabamento.defaultQuantityPerUnit ??
    acabamento.minQuantityPerUnit ??
    1;
  const minimo = Math.max(1, acabamento.minQuantityPerUnit ?? 1);
  const maximo = acabamento.maxQuantityPerUnit ?? Number.MAX_SAFE_INTEGER;
  return Math.min(maximo, Math.max(minimo, Math.floor(pedida) || minimo));
}

/** Prévia de UMA escolha nesta linha (antes do acerto 'pedido'). */
export function previaAcabamentoCentavos(op: {
  vinculo: VinculoAcabamentoProduto;
  escolha?: EscolhaAcabamento;
  quantidade: number;
  areaCobradaM2?: number;
  areaCobradaMm2?: number;
}): number {
  return calcularAcabamentoCentavos({
    pricingMode: op.vinculo.finish.pricingMode,
    priceCents: precoVinculoCentavos(op.vinculo),
    quantity: Math.max(0, op.quantidade),
    quantityPerUnit: quantidadeEscolhaAcabamento(op.vinculo.finish, op.escolha),
    chargedAreaMm2PerPiece: op.areaCobradaMm2 ?? Math.round(Math.max(0, op.areaCobradaM2 ?? 0) * 1_000_000),
  });
}

/**
 * Escolhas que já nascem marcadas: obrigatório individual e grupo de
 * escolha única obrigatório com uma opção só. Grupo obrigatório com
 * várias opções nasce sem escolha — a pessoa escolhe 1 e, enquanto
 * não escolher, a finalização fica bloqueada com a mensagem.
 */
export function escolhasPadraoAcabamentos(
  produto: Produto,
  variationId?: string | null,
): EscolhaAcabamento[] {
  const aplicaveis = vinculosAcabamentoAplicaveis(produto, variationId);
  const escolhas: EscolhaAcabamento[] = [];
  const grupos = new Map<string, VinculoAcabamentoProduto[]>();
  for (const vinculo of aplicaveis) {
    if (vinculo.selectionMode === 'unica' && vinculo.groupKey) {
      grupos.set(vinculo.groupKey, [...(grupos.get(vinculo.groupKey) ?? []), vinculo]);
    } else if (vinculo.required) {
      escolhas.push(escolhaDoVinculo(vinculo));
    }
  }
  for (const opcoes of grupos.values()) {
    if (opcoes.length === 1 && opcoes.some((v) => v.required)) {
      escolhas.push(escolhaDoVinculo(opcoes[0]));
    }
  }
  return escolhas;
}

export function escolhaDoVinculo(vinculo: VinculoAcabamentoProduto): EscolhaAcabamento {
  return {
    finishId: vinculo.finishId,
    nome: vinculo.finish.name,
    ...(vinculo.finish.quantityEnabled
      ? { quantityPerUnit: quantidadeEscolhaAcabamento(vinculo.finish) }
      : {}),
  };
}

/**
 * Reconcilia as escolhas ao trocar produto/variação ou restaurar o
 * carrinho salvo: mantém o que a pessoa escolheu (inclusive escolha
 * que saiu do catálogo — ela fica visível marcada e bloqueia até
 * remover/trocar), ajusta a quantidade própria p/ a faixa atual e
 * acrescenta os obrigatórios que faltam.
 */
export function reconciliarEscolhasAcabamentos(
  produto: Produto,
  variationId: string | null | undefined,
  atuais: EscolhaAcabamento[],
): EscolhaAcabamento[] {
  const aplicaveis = vinculosAcabamentoAplicaveis(produto, variationId);
  const porId = new Map(aplicaveis.map((v) => [v.finishId, v]));
  const mantidas: EscolhaAcabamento[] = [];
  const vistos = new Set<number>();
  for (const escolha of atuais) {
    if (vistos.has(escolha.finishId)) continue;
    vistos.add(escolha.finishId);
    const vinculo = porId.get(escolha.finishId);
    mantidas.push(
      vinculo
        ? {
            finishId: escolha.finishId,
            nome: vinculo.finish.name,
            ...(vinculo.finish.quantityEnabled
              ? {
                  quantityPerUnit: quantidadeEscolhaAcabamento(vinculo.finish, escolha),
                }
              : {}),
          }
        : { ...escolha },
    );
  }
  for (const padrao of escolhasPadraoAcabamentos(produto, variationId)) {
    if (!vistos.has(padrao.finishId)) mantidas.push(padrao);
  }
  return mantidas;
}

export interface ProblemaAcabamento {
  tipo: 'indisponivel' | 'obrigatorio' | 'grupo' | 'quantidade';
  mensagem: string;
}

/**
 * O que impede finalizar por causa dos acabamentos desta linha:
 * escolha desativada/removida, obrigatório faltando, grupo de
 * escolha única sem escolha ou com mais de uma, quantidade própria
 * fora da faixa. Lista vazia = pode finalizar (neste item).
 */
export function problemasAcabamentos(
  produto: Produto,
  variationId: string | null | undefined,
  escolhas: EscolhaAcabamento[],
): ProblemaAcabamento[] {
  const aplicaveis = vinculosAcabamentoAplicaveis(produto, variationId);
  const porId = new Map(aplicaveis.map((v) => [v.finishId, v]));
  const problemas: ProblemaAcabamento[] = [];
  const escolhidos = new Set<number>();

  for (const escolha of escolhas) {
    const vinculo = porId.get(escolha.finishId);
    if (!vinculo) {
      problemas.push({
        tipo: 'indisponivel',
        mensagem: `O acabamento "${escolha.nome ?? `nº ${escolha.finishId}`}" de ${produto.name} não está mais disponível. Ele não entra no total: remova essa escolha ou escolha outro acabamento para finalizar.`,
      });
      continue;
    }
    escolhidos.add(escolha.finishId);
    if (vinculo.finish.quantityEnabled && escolha.quantityPerUnit != null) {
      const minimo = Math.max(1, vinculo.finish.minQuantityPerUnit ?? 1);
      const maximo = vinculo.finish.maxQuantityPerUnit;
      if (
        !Number.isInteger(escolha.quantityPerUnit) ||
        escolha.quantityPerUnit < minimo ||
        (maximo != null && escolha.quantityPerUnit > maximo)
      ) {
        problemas.push({
          tipo: 'quantidade',
          mensagem: `Confira a quantidade de "${vinculo.finish.name}" em ${produto.name}: use de ${minimo}${maximo != null ? ` a ${maximo}` : ''} por ${vinculo.finish.pricingMode === 'linha' || vinculo.finish.pricingMode === 'pedido' ? 'item' : 'peça'}.`,
        });
      }
    }
  }

  const grupos = new Map<string, VinculoAcabamentoProduto[]>();
  for (const vinculo of aplicaveis) {
    if (vinculo.selectionMode === 'unica' && vinculo.groupKey) {
      grupos.set(vinculo.groupKey, [...(grupos.get(vinculo.groupKey) ?? []), vinculo]);
    } else if (vinculo.required && !escolhidos.has(vinculo.finishId)) {
      problemas.push({
        tipo: 'obrigatorio',
        mensagem: `Escolha o acabamento obrigatório "${vinculo.finish.name}" em ${produto.name} para finalizar.`,
      });
    }
  }
  for (const [grupo, opcoes] of grupos) {
    const marcadas = opcoes.filter((v) => escolhidos.has(v.finishId));
    if (marcadas.length > 1) {
      problemas.push({
        tipo: 'grupo',
        mensagem: `Em ${produto.name}, o grupo "${grupo}" é de escolha única: deixe só uma opção marcada.`,
      });
    } else if (marcadas.length === 0 && opcoes.some((v) => v.required)) {
      problemas.push({
        tipo: 'obrigatorio',
        mensagem: `Escolha uma opção do grupo "${grupo}" em ${produto.name} (${opcoes.map((v) => v.finish.name).join(' ou ')}) para finalizar.`,
      });
    }
  }
  return problemas;
}

/**
 * Maior prazo adicional entre os acabamentos escolhidos e disponíveis
 * (decisão 8A: maior prazo, nunca soma dos adicionais).
 */
export function maiorPrazoAdicionalAcabamentos(
  produto: Produto,
  variationId: string | null | undefined,
  escolhas: EscolhaAcabamento[],
): number {
  const escolhidos = new Set(escolhas.map((e) => e.finishId));
  return vinculosAcabamentoAplicaveis(produto, variationId)
    .filter((v) => escolhidos.has(v.finishId))
    .reduce((maior, v) => Math.max(maior, v.finish.additionalDays || 0), 0);
}
