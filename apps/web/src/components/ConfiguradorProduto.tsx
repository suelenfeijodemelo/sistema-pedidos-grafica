import { useState } from 'react';
import type { Produto } from '../types';
import type { ConfiguracaoItemSalvo } from '../utils/carrinho';
import { produtoDisponivel } from '../utils/carrinho';
import {
  calcularItemPorM2,
  ehPorM2,
  precoUnitario,
  reais,
  rotuloArteProduto,
  rotuloPrazoDiasUteis,
} from '../utils/format';
import { productsService } from '../services/cardgrafService';
import { AcabamentosDetalheProduto } from './Acabamentos';
import { Botao, SeloIndisponivel, classeInput, classeModal, classeModalFundo } from './ui';

/**
 * Configurador do produto (simplificação da compra, 22/12/2026):
 * foto grande, uma escolha por vez em botões grandes, quantidade com
 * −/+ e total/unitário sempre visíveis no rodapé. Detalhes e gabarito
 * ficam recolhidos. O cálculo é o mesmo de antes (prévia existente);
 * as escolhas vão para a linha do carrinho e o servidor confere.
 */
function GrupoOpcoes({
  rotulo,
  opcoes,
  valor,
  aoEscolher,
}: {
  rotulo: string;
  opcoes: { valor: string; texto: string; desativada?: boolean }[];
  valor: string;
  aoEscolher: (valor: string) => void;
}) {
  if (opcoes.length === 0) return null;
  return (
    <fieldset className="mt-3">
      <legend className="font-bold">{rotulo}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label={rotulo}>
        {opcoes.map((opcao) => {
          const escolhida = opcao.valor === valor;
          return (
            <button
              key={opcao.valor}
              type="button"
              role="radio"
              aria-checked={escolhida}
              disabled={opcao.desativada}
              onClick={() => aoEscolher(opcao.valor)}
              className={`min-h-11 rounded-xl border-2 px-4 py-2 font-bold break-words ${
                escolhida ? 'cg-primaria cg-borda-primaria' : 'cg-card cg-borda'
              } disabled:cursor-not-allowed disabled:opacity-40`}
            >
              {opcao.texto}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ConfiguradorProduto({
  produto,
  visitante,
  aoFechar,
  aoAdicionar,
}: {
  produto: Produto;
  visitante: boolean;
  aoFechar: () => void;
  aoAdicionar: (config: ConfiguracaoItemSalvo, finalizar: boolean) => void;
}) {
  const porM2 = ehPorM2(produto);
  const disponivel = produtoDisponivel(produto);
  const [variationId, setVariationId] = useState(produto.variations[0]?.id ?? '');
  const [size, setSize] = useState(produto.sizes[1]?.label ?? produto.sizes[0]?.label ?? '');
  const [colors, setColors] = useState(produto.colorOptions[0]?.colors ?? 1);
  const [quantity, setQuantity] = useState(porM2 ? 1 : 100);
  const [largura, setLargura] = useState('1,00');
  const [altura, setAltura] = useState('1,00');
  const [comRecorte, setComRecorte] = useState(produto.supportsCut);
  const variacao = produto.variations.find((v) => v.id === variationId);
  const foto = variacao?.photoUrl ?? produto.photoUrl;
  const metros = (texto: string) => parseFloat(texto.replace(',', '.')) || 0;
  const unitario = Math.round(
    (porM2
      ? calcularItemPorM2(produto, metros(largura), metros(altura), comRecorte).unitarioCents
      : precoUnitario(produto, size, colors)) * (variacao?.factor ?? 1),
  );
  const total = unitario * quantity;
  const config: ConfiguracaoItemSalvo = {
    size,
    colors,
    quantity,
    variationId,
    largura,
    altura,
    comRecorte,
  };

  return (
    <div
      className={`${classeModalFundo} z-50 items-center bg-black/70`}
      onClick={aoFechar}
      role="dialog"
      aria-modal="true"
      aria-label={`Configurar ${produto.name}`}
    >
      <div
        className={`${classeModal('xl')} cg-modal-coluna cg-card rounded-3xl shadow-xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          {foto ? (
            <img
              src={foto}
              alt={variacao?.label ?? produto.name}
              className={`max-h-[38dvh] w-full object-cover ${disponivel ? '' : 'opacity-50 grayscale'}`}
            />
          ) : (
            <div className="cg-painel flex h-48 items-center justify-center text-7xl">📦</div>
          )}
          <div className="p-4 sm:p-5">
            <p className="cg-descricao font-bold uppercase">{produto.category}</p>
            <h2 className="cg-titulo">{produto.name}</h2>
            {!disponivel && (
              <p className="mt-1">
                <SeloIndisponivel />
              </p>
            )}
            <p className="cg-descricao">
              Prazo de produção:{' '}
              {rotuloPrazoDiasUteis(variacao?.productionDays ?? produto.productionDays)}
              {' • '}
              {rotuloArteProduto(produto.artFeeCents ?? 4000)}
            </p>

            <GrupoOpcoes
              rotulo="Variação (cor/modelo)"
              valor={variationId}
              aoEscolher={setVariationId}
              opcoes={produto.variations.map((v) => ({ valor: v.id, texto: v.label }))}
            />
            {porM2 ? (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="block text-sm">
                    <span className="cg-descricao mb-1 block font-medium">Largura (m)</span>
                    <input
                      className={classeInput}
                      inputMode="decimal"
                      value={largura}
                      onChange={(e) => setLargura(e.target.value)}
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="cg-descricao mb-1 block font-medium">Altura (m)</span>
                    <input
                      className={classeInput}
                      inputMode="decimal"
                      value={altura}
                      onChange={(e) => setAltura(e.target.value)}
                    />
                  </label>
                </div>
                {produto.supportsCut && (
                  <GrupoOpcoes
                    rotulo="Recorte"
                    valor={comRecorte ? 'com' : 'sem'}
                    aoEscolher={(v) => setComRecorte(v === 'com')}
                    opcoes={[
                      { valor: 'sem', texto: 'Sem recorte' },
                      {
                        valor: 'com',
                        texto: `Com recorte (+${reais(produto.cutExtraPerM2Cents)}/m²)`,
                      },
                    ]}
                  />
                )}
              </>
            ) : (
              <>
                <GrupoOpcoes
                  rotulo="Tamanho"
                  valor={size}
                  aoEscolher={setSize}
                  opcoes={produto.sizes.map((s) => ({ valor: s.label, texto: s.label }))}
                />
                <GrupoOpcoes
                  rotulo="Cores de impressão"
                  valor={String(colors)}
                  aoEscolher={(v) => setColors(Number(v))}
                  opcoes={produto.colorOptions.map((c) => ({
                    valor: String(c.colors),
                    texto: `${c.colors} cor${c.colors > 1 ? 'es' : ''}`,
                  }))}
                />
              </>
            )}

            <div className="mt-4">
              <p className="font-bold" id="config-quantidade-rotulo">
                {porM2 ? 'Quantidade (peças)' : 'Quantidade'}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Diminuir quantidade"
                  className="cg-card cg-borda min-h-11 min-w-11 rounded-xl border text-xl font-black"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  −
                </button>
                <input
                  className={`${classeInput} max-w-28 text-center`}
                  type="number"
                  min={1}
                  aria-labelledby="config-quantidade-rotulo"
                  value={quantity}
                  onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                />
                <button
                  type="button"
                  aria-label="Aumentar quantidade"
                  className="cg-card cg-borda min-h-11 min-w-11 rounded-xl border text-xl font-black"
                  onClick={() => setQuantity((q) => q + 1)}
                >
                  +
                </button>
              </div>
            </div>

            <details className="cg-painel mt-4 rounded-xl px-3 py-2">
              <summary className="flex min-h-11 cursor-pointer items-center font-bold">
                Detalhes e gabarito
              </summary>
              <p className="cg-descricao pb-2 break-words">
                {variacao?.description || produto.description || 'Sem descrição adicional.'}
              </p>
              {produto.variations.map((v) => (
                <p key={v.id} className="pb-1 text-sm break-words">
                  <strong>{v.label}:</strong> {v.description || '—'}
                </p>
              ))}
              {produto.hasTemplate ? (
                <button
                  type="button"
                  className="cg-card cg-borda mb-2 min-h-11 rounded-xl border px-4 py-2 font-bold"
                  onClick={() =>
                    productsService.baixarGabarito(produto.id, produto.templateName ?? 'gabarito')
                  }
                >
                  Baixar gabarito
                </button>
              ) : (
                <p className="cg-descricao pb-2">
                  Gabarito disponível após entrar na conta, quando cadastrado para este produto.
                </p>
              )}
            </details>
            <AcabamentosDetalheProduto produto={produto} />
          </div>
        </div>
        <div className="cg-card cg-borda shrink-0 border-t p-4">
          <p aria-live="polite" className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="cg-descricao">
              Unitário: <strong>{reais(unitario)}</strong>
            </span>
            <strong className="text-2xl">Total: {reais(total)}</strong>
          </p>
          {disponivel ? (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Botao
                variante="claro"
                className="min-h-11"
                onClick={() => aoAdicionar(config, false)}
              >
                Adicionar ao carrinho
              </Botao>
              <Botao className="min-h-11" onClick={() => aoAdicionar(config, true)}>
                {visitante ? 'Adicionar e entrar para finalizar' : 'Adicionar e finalizar'}
              </Botao>
            </div>
          ) : (
            <Botao className="mt-2 min-h-11 w-full" disabled>
              Indisponível
            </Botao>
          )}
          <button
            type="button"
            className="mt-1 min-h-11 w-full font-semibold underline"
            onClick={aoFechar}
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
