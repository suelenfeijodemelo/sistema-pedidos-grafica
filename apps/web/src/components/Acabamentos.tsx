import type { EscolhaAcabamento, Produto, VinculoAcabamentoProduto } from '../types';
import {
  escolhaDoVinculo,
  precoVinculoCentavos,
  previaAcabamentoCentavos,
  quantidadeEscolhaAcabamento,
  rotuloPrecoAcabamento,
  vinculosAcabamentoAplicaveis,
  vinculosAcabamentoCatalogo,
} from '../utils/acabamentos';
import type { AcabamentoLinhaCalculado } from '../utils/carrinho';
import { reais } from '../utils/format';
import { Botao, Campo, classeInput } from './ui';

/**
 * Acabamentos na tela (Fase 1, Rodada 8B): selo compacto do catálogo,
 * lista detalhada do produto e seletor por item do carrinho. Sem
 * vínculo cadastrado, nada aparece — produto sem acabamento (ex.:
 * tag) continua exatamente como antes.
 */

function rotuloEscopo(produto: Produto, vinculo: VinculoAcabamentoProduto): string {
  if (!vinculo.variationId) return '';
  const variacao = produto.variations.find((v) => v.id === vinculo.variationId);
  return variacao ? ` (só na variação ${variacao.label})` : '';
}

function rotuloPrazoAdicional(dias: number): string {
  return dias > 0 ? ` • +${dias} dia(s) úteis de prazo` : '';
}

/** Selo curto p/ cards do catálogo/vitrine: nome + preço público. */
export function AcabamentosCatalogo({ produto }: { produto: Produto }) {
  const vinculos = vinculosAcabamentoCatalogo(produto);
  if (vinculos.length === 0) return null;
  const mostrados = vinculos.slice(0, 2);
  const resto = vinculos.length - mostrados.length;
  return (
    <span className="cg-descricao block break-words">
      Acabamentos:{' '}
      {mostrados
        .map(
          (v) =>
            `${v.finish.name} ${rotuloPrecoAcabamento(precoVinculoCentavos(v), v.finish)}${v.required ? ' (obrigatório)' : ''}`,
        )
        .join(' • ')}
      {resto > 0 ? ` • +${resto} opção(ões) no carrinho` : ''}
    </span>
  );
}

/** Lista completa p/ a ficha/modal do produto no catálogo. */
export function AcabamentosDetalheProduto({ produto }: { produto: Produto }) {
  const vinculos = vinculosAcabamentoCatalogo(produto);
  if (vinculos.length === 0) return null;
  return (
    <div className="mt-3 space-y-2">
      <p className="font-bold">Acabamentos disponíveis</p>
      {vinculos.map((vinculo) => (
        <div
          key={vinculo.id}
          className="cg-painel flex min-w-0 items-start gap-3 rounded-xl px-3 py-2 text-sm"
        >
          {vinculo.finish.photoUrl ? (
            <img
              src={vinculo.finish.photoUrl}
              alt=""
              loading="lazy"
              className="h-11 w-11 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <span className="cg-card flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-lg">
              ✨
            </span>
          )}
          <span className="min-w-0 break-words">
            <strong>{vinculo.finish.name}</strong>
            {rotuloEscopo(produto, vinculo)} —{' '}
            {rotuloPrecoAcabamento(precoVinculoCentavos(vinculo), vinculo.finish)}
            {vinculo.required ? ' • obrigatório' : ''}
            {vinculo.selectionMode === 'unica' && vinculo.groupKey
              ? ` • escolha única do grupo "${vinculo.groupKey}"`
              : ''}
            {rotuloPrazoAdicional(vinculo.finish.additionalDays)}
            {vinculo.finish.description ? (
              <span className="cg-descricao block">{vinculo.finish.description}</span>
            ) : null}
          </span>
        </div>
      ))}
      <p className="cg-descricao">
        Você escolhe os acabamentos no carrinho, já com o preço desta configuração.
      </p>
    </div>
  );
}

/**
 * Seletor de acabamentos de UMA linha do carrinho: foto, descrição,
 * preço público e prévia nesta configuração, prazo adicional,
 * obrigatório/grupo de escolha única e quantidade própria por peça
 * ou por item. Escolha que saiu do catálogo continua visível marcada,
 * fora do total, até remover ou trocar.
 */
export function SeletorAcabamentosItem({
  produto,
  variationId,
  escolhas,
  aoMudar,
  quantidade,
  areaCobradaM2,
  areaCobradaMm2,
  disponivel,
  calculados,
  idBase,
}: {
  produto: Produto;
  variationId: string;
  escolhas: EscolhaAcabamento[];
  aoMudar: (escolhas: EscolhaAcabamento[]) => void;
  quantidade: number;
  areaCobradaM2: number;
  areaCobradaMm2?: number;
  disponivel: boolean;
  /** Prévia já acertada entre linhas ('pedido' uma vez) p/ o aviso. */
  calculados?: AcabamentoLinhaCalculado[];
  /** Identidade da linha p/ o grupo de escolha única não misturar itens. */
  idBase?: string;
}) {
  const aplicaveis = vinculosAcabamentoAplicaveis(produto, variationId);
  const idsAplicaveis = new Set(aplicaveis.map((v) => v.finishId));
  const indisponiveis = escolhas.filter((e) => !idsAplicaveis.has(e.finishId));
  if (aplicaveis.length === 0 && indisponiveis.length === 0) return null;

  const escolhaDe = (finishId: number) => escolhas.find((e) => e.finishId === finishId);

  function alternar(vinculo: VinculoAcabamentoProduto, marcar: boolean) {
    if (!marcar) {
      aoMudar(escolhas.filter((e) => e.finishId !== vinculo.finishId));
      return;
    }
    let proximas = escolhas.filter((e) => e.finishId !== vinculo.finishId);
    // Grupo de escolha única: marcar uma opção desmarca as outras.
    if (vinculo.selectionMode === 'unica' && vinculo.groupKey) {
      const doGrupo = new Set(
        aplicaveis
          .filter((v) => v.selectionMode === 'unica' && v.groupKey === vinculo.groupKey)
          .map((v) => v.finishId),
      );
      proximas = proximas.filter((e) => !doGrupo.has(e.finishId));
    }
    aoMudar([...proximas, escolhaDoVinculo(vinculo)]);
  }

  function mudarQuantidade(vinculo: VinculoAcabamentoProduto, valor: number) {
    aoMudar(
      escolhas.map((e) =>
        e.finishId === vinculo.finishId
          ? { ...e, nome: vinculo.finish.name, quantityPerUnit: valor }
          : e,
      ),
    );
  }

  const gruposVistos = new Set<string>();

  return (
    <div className="mt-3 space-y-2">
      <p className="font-bold">Acabamentos deste item</p>
      {indisponiveis.map((escolha) => (
        <div
          key={`indisponivel-${escolha.finishId}`}
          className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm break-words text-red-900"
          role="alert"
        >
          <p>
            <strong>{escolha.nome ?? `Acabamento nº ${escolha.finishId}`}</strong> — indisponível
            agora. Não entra no total. Remova essa escolha ou escolha outro acabamento abaixo para
            finalizar.
          </p>
          <Botao
            type="button"
            variante="claro"
            className="mt-2 !text-red-700"
            onClick={() => aoMudar(escolhas.filter((e) => e.finishId !== escolha.finishId))}
          >
            Remover esta escolha
          </Botao>
        </div>
      ))}
      {aplicaveis.map((vinculo) => {
        const acabamento = vinculo.finish;
        const escolha = escolhaDe(vinculo.finishId);
        const marcada = Boolean(escolha);
        const obrigatorioIndividual = vinculo.required && vinculo.selectionMode !== 'unica';
        const grupo = vinculo.selectionMode === 'unica' ? vinculo.groupKey : null;
        const mostrarTituloGrupo = grupo != null && !gruposVistos.has(grupo);
        if (grupo) gruposVistos.add(grupo);
        const grupoObrigatorio =
          grupo != null &&
          aplicaveis.some((v) => v.selectionMode === 'unica' && v.groupKey === grupo && v.required);
        const previa = previaAcabamentoCentavos({
          vinculo,
          escolha,
          quantidade,
          areaCobradaM2,
          areaCobradaMm2,
        });
        const calculado = calculados?.find((c) => c.finishId === vinculo.finishId);
        const quantidadePropria = quantidadeEscolhaAcabamento(acabamento, escolha);
        const rotuloQuantidade =
          acabamento.pricingMode === 'linha' || acabamento.pricingMode === 'pedido'
            ? 'Quantidade neste item'
            : 'Quantidade por peça';
        return (
          <div key={vinculo.id} className="space-y-2">
            {mostrarTituloGrupo && (
              <p className="text-sm font-semibold break-words">
                Grupo “{grupo}” — escolha uma opção
                {grupoObrigatorio ? ' (obrigatório escolher 1)' : ' (opcional)'}:
              </p>
            )}
            <div className="cg-painel rounded-xl px-3 py-2">
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type={grupo ? 'radio' : 'checkbox'}
                  name={grupo ? `acabamento-${idBase ?? produto.id}-${grupo}` : undefined}
                  className="mt-1 h-5 w-5 shrink-0"
                  checked={marcada}
                  disabled={!disponivel || obrigatorioIndividual}
                  onChange={(e) => alternar(vinculo, e.target.checked)}
                />
                {acabamento.photoUrl ? (
                  <img
                    src={acabamento.photoUrl}
                    alt=""
                    loading="lazy"
                    className="h-11 w-11 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="cg-card flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-lg">
                    ✨
                  </span>
                )}
                <span className="min-w-0 flex-1 text-sm break-words">
                  <strong>{acabamento.name}</strong>
                  {obrigatorioIndividual ? ' • obrigatório' : ''}
                  {rotuloPrazoAdicional(acabamento.additionalDays)}
                  <span className="block">
                    {rotuloPrecoAcabamento(precoVinculoCentavos(vinculo), acabamento)}
                    {marcada && disponivel
                      ? calculado?.jaCobradoEmOutraLinha
                        ? ' • já cobrado uma vez neste pedido (neste item: R$ 0,00)'
                        : ` • neste item: ${previa > 0 ? `+${reais(previa)}` : 'grátis'}`
                      : ''}
                  </span>
                  {acabamento.description ? (
                    <span className="cg-descricao block">{acabamento.description}</span>
                  ) : null}
                </span>
              </label>
              {marcada && acabamento.quantityEnabled && (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Campo rotulo={rotuloQuantidade}>
                    <input
                      className={classeInput}
                      type="number"
                      min={Math.max(1, acabamento.minQuantityPerUnit ?? 1)}
                      max={acabamento.maxQuantityPerUnit ?? undefined}
                      step={1}
                      value={escolha?.quantityPerUnit ?? quantidadePropria}
                      disabled={!disponivel}
                      onChange={(e) => mudarQuantidade(vinculo, Number(e.target.value))}
                      aria-label={`${rotuloQuantidade} de ${acabamento.name}`}
                    />
                  </Campo>
                  <p className="cg-descricao self-end pb-2 break-words">
                    De {Math.max(1, acabamento.minQuantityPerUnit ?? 1)}
                    {acabamento.maxQuantityPerUnit != null
                      ? ` a ${acabamento.maxQuantityPerUnit}`
                      : ''}{' '}
                    {rotuloQuantidade === 'Quantidade por peça' ? 'por peça' : 'neste item'}
                    {acabamento.pricingMode === 'unidade'
                      ? ` • total: ${quantidadePropria * quantidade} no item`
                      : ''}
                  </p>
                </div>
              )}
              {grupo && marcada && !grupoObrigatorio && (
                <button
                  type="button"
                  className="mt-1 min-h-11 px-2 text-sm font-semibold underline underline-offset-2"
                  disabled={!disponivel}
                  onClick={() => alternar(vinculo, false)}
                >
                  Não quero nenhuma opção deste grupo
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
