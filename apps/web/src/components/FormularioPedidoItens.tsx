import type { Dispatch, SetStateAction } from 'react';
import type { Produto } from '../types';
import {
  calcularItemPorM2,
  ehPorM2,
  faixasDoProduto,
  formatarAreaM2,
  formatarNumero,
  formatarPercentualFaixa,
  precoM2Aplicado,
  precoUnitario,
  reais,
  rotuloPrazoDiasUteis,
  rotuloPrecoProduto,
} from '../utils/format';
import {
  calcularTotaisCarrinho,
  produtoDisponivel,
  removerSelecionadosDoCarrinho,
} from '../utils/carrinho';
import { Botao, Campo, SeloIndisponivel, classeInput } from './ui';
import { SeletorAcabamentosItem } from './Acabamentos';
import type { useToasts } from './Toasts';
import { linhaPadrao, paraMetros, type LinhaItem } from './formulario-pedido-base';

/**
 * Bloco de itens/carrinho do formulário de pedido (Passo 12, Rodada 3):
 * só apresentação — estado dos itens, cálculo e envio continuam no
 * FormularioPedido, que passa tudo por props. JSX movido na íntegra,
 * sem mudar tela nem comportamento (carrinho item a item, m², seleção
 * e remoção iguais).
 */

/** Escolha em botões grandes (uma coisa por vez), igual ao configurador. */
function GrupoBotoes({ rotulo, opcoes, valor, desativado, aoEscolher }: {
  rotulo: string;
  opcoes: { valor: string; texto: string }[];
  valor: string;
  desativado?: boolean;
  aoEscolher: (valor: string) => void;
}) {
  if (opcoes.length === 0) return null;
  return (
    <fieldset className="min-w-0">
      <legend className="cg-descricao mb-1 text-sm font-medium">{rotulo}</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={rotulo}>
        {opcoes.map((o) => (
          <button key={o.valor} type="button" role="radio" aria-checked={o.valor === valor}
            disabled={desativado} onClick={() => aoEscolher(o.valor)}
            className={`min-h-11 rounded-xl border-2 px-3 py-2 font-bold break-words ${o.valor === valor ? 'cg-primaria cg-borda-primaria' : 'cg-card cg-borda'} disabled:opacity-40`}>
            {o.texto}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function FormularioPedidoItens({
  produtos,
  itens,
  setItens,
  ehCliente,
  itensExpandidos,
  setItensExpandidos,
  itensSelecionados,
  setItensSelecionados,
  alternarSelecionado,
  alternarExpandido,
  trocarProduto,
  alterarItem,
  aoContinuarEscolhendo,
  toasts,
}: {
  produtos: Produto[];
  itens: LinhaItem[];
  setItens: Dispatch<SetStateAction<LinhaItem[]>>;
  ehCliente: boolean;
  itensExpandidos: ReadonlySet<string>;
  setItensExpandidos: Dispatch<SetStateAction<ReadonlySet<string>>>;
  itensSelecionados: ReadonlySet<string>;
  setItensSelecionados: Dispatch<SetStateAction<ReadonlySet<string>>>;
  alternarSelecionado: (uid: string) => void;
  alternarExpandido: (uid: string) => void;
  trocarProduto: (indice: number, productId: number) => void;
  alterarItem: (indice: number, mudanca: Partial<LinhaItem>) => void;
  aoContinuarEscolhendo?: () => void;
  toasts: ReturnType<typeof useToasts>;
}) {
  const itensCalculaveis = itens.flatMap((item) => {
    const produto = produtos.find((p) => p.id === item.productId);
    if (!produto) return [];
    const variacao = produto.variations.find((v) => v.id === item.variationId);
    return [
      {
        uid: item.uid,
        produto,
        quantidade: item.quantity,
        tamanho: item.size,
        cores: item.colors,
        fatorVariacao: variacao?.factor ?? 1,
        variationId: item.variationId,
        larguraMetros: paraMetros(item.largura) || 0,
        alturaMetros: paraMetros(item.altura) || 0,
        comRecorte: item.comRecorte,
        finishes: item.finishes,
      },
    ];
  });
  const linhasCalculadasPorUid = new Map(
    calcularTotaisCarrinho(itensCalculaveis).linhas.map((linha, indice) => [
      itensCalculaveis[indice].uid,
      linha,
    ]),
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="cg-titulo">
          {ehCliente ? 'Seu carrinho' : 'Itens do pedido'} ({itens.length}{' '}
          {itens.length === 1 ? 'item' : 'itens'})
        </h3>
        {itens.length > 0 && (
          <button
            type="button"
            className="min-h-11 rounded-xl border border-red-300 px-3 py-1.5 font-bold text-red-600"
            onClick={() => {
              if (
                !confirm(
                  `Limpar o carrinho? Todos os ${itens.length} ${itens.length === 1 ? 'item será removido' : 'itens serão removidos'} de uma vez. Pedidos já registrados não são afetados.`,
                )
              )
                return;
              // Zera itens/expandidos: os efeitos sincronizam contador,
              // total do topo e o carrinho guardado (ids vazios).
              setItens([]);
              setItensExpandidos(new Set());
              setItensSelecionados(new Set());
              toasts.sucesso('Carrinho limpo.');
            }}
          >
            Limpar carrinho
          </button>
        )}
      </div>
      {!ehCliente && itens.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={itensSelecionados.size === itens.length}
              onChange={(e) =>
                setItensSelecionados(
                  e.target.checked ? new Set(itens.map((i) => i.uid)) : new Set(),
                )
              }
            />
            Selecionar todos
          </label>
          <button
            type="button"
            disabled={itensSelecionados.size === 0}
            className="min-h-11 rounded-xl border border-red-300 px-3 py-1.5 font-bold text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => {
              const n = itensSelecionados.size;
              if (
                !confirm(
                  `Remover ${n} ${n === 1 ? 'item selecionado' : 'itens selecionados'} do carrinho? Os demais itens ficam.`,
                )
              )
                return;
              setItens((atuais) => removerSelecionadosDoCarrinho(atuais, itensSelecionados));
              setItensExpandidos(
                (atuais) => new Set([...atuais].filter((uid) => !itensSelecionados.has(uid))),
              );
              setItensSelecionados(new Set());
              toasts.sucesso(
                n === 1 ? 'Item removido do carrinho.' : `${n} itens removidos do carrinho.`,
              );
            }}
          >
            Remover selecionados ({itensSelecionados.size})
          </button>
        </div>
      )}
      {itens.length === 0 && (
        <p className="cg-painel rounded-2xl px-4 py-3 cg-descricao">
          Carrinho vazio.{' '}
          {ehCliente
            ? 'Volte ao catálogo pelo botão "Continuar escolhendo" abaixo e adicione um produto.'
            : 'Adicione um produto abaixo.'}
        </p>
      )}
      {itens.map((item, indice) => {
        const produto = produtos.find((p) => p.id === item.productId);
        const variacao = produto?.variations.find((v) => v.id === item.variationId);
        const porM2 = produto ? ehPorM2(produto) : false;
        const calculoM2 =
          produto && porM2
            ? calcularItemPorM2(
                produto,
                paraMetros(item.largura) || 0,
                paraMetros(item.altura) || 0,
                item.comRecorte,
              )
            : null;
        const linhaCalculada = linhasCalculadasPorUid.get(item.uid);
        const unitarioBase = produto
          ? Math.round(
              (calculoM2
                ? calculoM2.unitarioCents
                : precoUnitario(produto, item.size, item.colors)) * (variacao?.factor ?? 1),
            )
          : 0;
        const unitario = linhaCalculada?.unitarioCents ?? unitarioBase;
        const totalItem = linhaCalculada?.totalCents ?? unitario * item.quantity;
        const faixas = produto ? faixasDoProduto(produto, item.variationId) : [];
        const foto = variacao?.photoUrl ?? produto?.photoUrl;
        const disponivel = produto ? produtoDisponivel(produto) : false;
        const expandido = itensExpandidos.has(item.uid);
        const resumoItem = [
          `${item.quantity}×`,
          variacao?.label,
          porM2
            ? `${formatarNumero(paraMetros(item.largura) || 0)} m × ${formatarNumero(paraMetros(item.altura) || 0)} m${produto?.supportsCut ? (item.comRecorte ? ' • com recorte' : ' • sem recorte') : ''}`
            : [item.size, `${item.colors} cor${item.colors > 1 ? 'es' : ''}`]
                .filter(Boolean)
                .join(' • '),
        ]
          .filter(Boolean)
          .join(' • ');
        return (
          <div
            key={item.uid}
            className={`min-w-0 rounded-2xl border cg-borda p-3 ${disponivel ? '' : 'opacity-75'}`}
          >
            {/* Card compacto (recolhido): foto pequena, nome, total em
                destaque, 3x sem juros, unitário e resumo. Os seletores
                só aparecem em Detalhes/Editar. */}
            <div className="flex min-w-0 gap-3">
              {!ehCliente && (
              <label
                className="flex shrink-0 cursor-pointer items-start pt-1"
                aria-label={`Selecionar ${produto?.name ?? 'item'} para remover`}
              >
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={itensSelecionados.has(item.uid)}
                  onChange={() => alternarSelecionado(item.uid)}
                />
              </label>
              )}
              {foto ? (
                <img
                  loading="lazy"
                  decoding="async"
                  src={foto}
                  alt={variacao?.label ?? produto?.name ?? ''}
                  className={`h-14 w-14 shrink-0 rounded-xl object-cover sm:h-16 sm:w-16 ${disponivel ? '' : 'opacity-50 grayscale'}`}
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl cg-painel text-2xl sm:h-16 sm:w-16">
                  📦
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-bold break-words">{produto?.name ?? 'Produto'}</p>
                {!disponivel && (
                  <p className="mt-1">
                    <SeloIndisponivel />
                  </p>
                )}
                <p
                  className={`text-lg leading-tight font-black break-words ${disponivel ? '' : 'opacity-50'}`}
                >
                  {reais(totalItem)}
                </p>
                {disponivel ? (
                  <>
                    <p className="text-sm break-words">
                      Em até 3x de {reais(Math.round(totalItem / 3))} sem juros
                    </p>
                    <p className="cg-descricao break-words">
                      Preço unitário: {reais(unitario)}
                      {linhaCalculada?.faixaMinQuantity
                        ? ` (faixa a partir de ${linhaCalculada.faixaMinQuantity} un.: -${formatarPercentualFaixa(linhaCalculada.faixaDiscountPercentX100)}, de ${reais(linhaCalculada.unitarioBaseCents)})`
                        : ''}{' '}
                      • {resumoItem}
                    </p>
                    {(linhaCalculada?.acabamentos.length ?? 0) > 0 && (
                      <p className="cg-descricao break-words">
                        Acabamentos:{' '}
                        {linhaCalculada?.acabamentos
                          .map(
                            (a) =>
                              `${a.nome} ${a.jaCobradoEmOutraLinha ? '(já cobrado uma vez no pedido)' : a.totalCents > 0 ? `+${reais(a.totalCents)}` : 'grátis'}`,
                          )
                          .join(' • ')}{' '}
                        • total do item com acabamentos:{' '}
                        <strong>
                          {reais(totalItem + (linhaCalculada?.acabamentosCents ?? 0))}
                        </strong>
                      </p>
                    )}
                    {(linhaCalculada?.problemasAcabamentos.length ?? 0) > 0 && (
                      <p className="font-semibold break-words text-red-700">
                        {linhaCalculada?.problemasAcabamentos[0].mensagem}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="font-semibold break-words text-red-700">
                    Não entra no total. Remova este item para finalizar.
                  </p>
                )}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-expanded={expandido}
                className="cg-card min-h-11 rounded-xl border cg-borda px-4 py-2 font-bold"
                onClick={() => alternarExpandido(item.uid)}
              >
                {expandido ? 'Recolher' : 'Detalhes / Editar'}
              </button>
              <button
                type="button"
                className="min-h-11 px-2 font-semibold text-red-600"
                onClick={() => {
                  setItens((atuais) => atuais.filter((it) => it.uid !== item.uid));
                  setItensSelecionados(
                    (atuais) => new Set([...atuais].filter((uid) => uid !== item.uid)),
                  );
                }}
              >
                Remover item
              </button>
            </div>

            {disponivel && (
              <div className="mt-2 flex items-center gap-2">
                <span className="font-semibold" id={`qtd-${item.uid}`}>Quantidade</span>
                <button type="button" aria-label={`Diminuir quantidade de ${produto?.name ?? 'item'}`}
                  className="cg-card cg-borda min-h-11 min-w-11 rounded-xl border text-xl font-black"
                  onClick={() => alterarItem(indice, { quantity: Math.max(1, item.quantity - 1) })}>−</button>
                <input className={`${classeInput} max-w-24 text-center`} type="number" min={1}
                  aria-labelledby={`qtd-${item.uid}`} value={item.quantity}
                  onChange={(e) => alterarItem(indice, { quantity: Math.max(1, Number(e.target.value) || 1) })} />
                <button type="button" aria-label={`Aumentar quantidade de ${produto?.name ?? 'item'}`}
                  className="cg-card cg-borda min-h-11 min-w-11 rounded-xl border text-xl font-black"
                  onClick={() => alterarItem(indice, { quantity: item.quantity + 1 })}>+</button>
              </div>
            )}
            {expandido && (
              <div className="mt-3 min-w-0 border-t cg-borda pt-3">
                <Campo rotulo="Produto">
                  <select
                    className={classeInput}
                    value={item.productId}
                    onChange={(e) => trocarProduto(indice, Number(e.target.value))}
                  >
                    {produtos.map((p) => (
                      <option key={p.id} value={p.id} disabled={!produtoDisponivel(p)}>
                        {p.name} — {rotuloPrecoProduto(p)} • prazo{' '}
                        {rotuloPrazoDiasUteis(p.productionDays)}
                        {produtoDisponivel(p) ? '' : ' — Indisponível'}
                      </option>
                    ))}
                  </select>
                </Campo>
                {(variacao?.description || produto?.description) && (
                  <p className="mt-1 cg-descricao break-words">
                    {variacao?.description || produto?.description}
                  </p>
                )}
                <div className="mt-3 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">
                  {produto && produto.variations.length > 0 && (
                    <GrupoBotoes rotulo="Variação (cor/modelo)" valor={item.variationId} desativado={!disponivel}
                      opcoes={produto.variations.map((v) => ({ valor: v.id, texto: v.label }))}
                      aoEscolher={(valor) => alterarItem(indice, { variationId: valor })} />
                  )}
                  {porM2 && produto ? (
                    <>
                      {/* Banner/adesivo por m²: largura × altura em metros. */}
                      <Campo rotulo="Largura (m)">
                        <input
                          className={classeInput}
                          inputMode="decimal"
                          placeholder="1,20"
                          value={item.largura}
                          disabled={!disponivel}
                          onChange={(e) => alterarItem(indice, { largura: e.target.value })}
                        />
                      </Campo>
                      <Campo rotulo="Altura (m)">
                        <input
                          className={classeInput}
                          inputMode="decimal"
                          placeholder="0,80"
                          value={item.altura}
                          disabled={!disponivel}
                          onChange={(e) => alterarItem(indice, { altura: e.target.value })}
                        />
                      </Campo>
                    </>
                  ) : (
                    <>
                      <GrupoBotoes rotulo="Tamanho" valor={item.size} desativado={!disponivel}
                        opcoes={(produto?.sizes ?? []).map((t) => ({ valor: t.label, texto: t.label }))}
                        aoEscolher={(valor) => alterarItem(indice, { size: valor })} />
                      <GrupoBotoes rotulo="Cores" valor={String(item.colors)} desativado={!disponivel}
                        opcoes={(produto?.colorOptions ?? [{ colors: 1, factor: 1 }]).map((c) => ({ valor: String(c.colors), texto: `${c.colors} cor${c.colors > 1 ? 'es' : ''}` }))}
                        aoEscolher={(valor) => alterarItem(indice, { colors: Number(valor) })} />
                    </>
                  )}
                </div>
                {produto && porM2 && produto.supportsCut && (
                  <div className="mt-3 space-y-2">
                    <p className="font-bold">Recorte</p>
                    <Campo rotulo="Recorte do adesivo (por m², separado dos acabamentos)">
                      <select
                        className={classeInput}
                        value={item.comRecorte ? 'com_recorte' : 'sem_recorte'}
                        disabled={!disponivel}
                        onChange={(e) =>
                          alterarItem(indice, { comRecorte: e.target.value === 'com_recorte' })
                        }
                      >
                        <option value="sem_recorte">
                          Sem recorte — {reais(precoM2Aplicado(produto, false))}/m²
                        </option>
                        <option value="com_recorte">
                          Com recorte — {reais(precoM2Aplicado(produto, true))}/m² (+
                          {reais(produto.cutExtraPerM2Cents)}/m²)
                        </option>
                      </select>
                    </Campo>
                  </div>
                )}
                {produto && (
                  <SeletorAcabamentosItem
                    produto={produto}
                    variationId={item.variationId}
                    escolhas={item.finishes}
                    aoMudar={(finishes) => alterarItem(indice, { finishes })}
                    quantidade={item.quantity}
                    areaCobradaM2={calculoM2?.areaCobradaM2 ?? 0}
                    areaCobradaMm2={calculoM2?.areaCobradaMm2 ?? 0}
                    disponivel={disponivel}
                    calculados={linhaCalculada?.acabamentos}
                    idBase={item.uid}
                  />
                )}
                {disponivel &&
                  (linhaCalculada?.problemasAcabamentos.length ?? 0) > 0 && (
                    <div
                      className="mt-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold break-words text-red-900"
                      role="alert"
                    >
                      {linhaCalculada?.problemasAcabamentos.map((problema) => (
                        <p key={problema.mensagem}>{problema.mensagem}</p>
                      ))}
                    </div>
                  )}
                {!disponivel && (
                  <p className="mt-2 font-semibold break-words text-red-700">
                    Produto indisponível: troque por outro produto acima ou remova o item. Ele não
                    entra no total nem no prazo.
                  </p>
                )}
                <p className={`mt-2 text-sm break-words ${disponivel ? '' : 'opacity-50'}`}>
                  {porM2 && produto && calculoM2 ? (
                    <>
                      Cálculo por m²: {formatarNumero(paraMetros(item.largura) || 0)} m ×{' '}
                      {formatarNumero(paraMetros(item.altura) || 0)} m ={' '}
                      <strong>{formatarAreaM2(calculoM2.areaCobradaM2)} cobrados</strong>
                      {Math.abs(calculoM2.areaCobradaM2 - calculoM2.areaM2) > 0.000001
                        ? ` (área real ${formatarAreaM2(calculoM2.areaM2)}; mínimo do produto aplicado na cobrança)`
                        : ''}{' '}
                      ×{' '}
                      <strong>{reais(calculoM2.precoM2Cents)}/m²</strong>
                      {produto.supportsCut &&
                        (item.comRecorte
                          ? ` (com recorte: ${reais(produto.pricePerM2Cents)} + ${reais(produto.cutExtraPerM2Cents)} do recorte, por m²)`
                          : ' (sem recorte)')}{' '}
                      = <strong>{reais(unitario)}</strong> por peça ×{' '}
                      <strong>{item.quantity}</strong> = <strong>{reais(totalItem)}</strong>
                    </>
                  ) : (
                    <>
                      Cálculo: <strong>{reais(unitario)}</strong> (unitário) ×{' '}
                      <strong>{item.quantity}</strong> = <strong>{reais(totalItem)}</strong>
                    </>
                  )}
                  {(linhaCalculada?.acabamentos.length ?? 0) > 0 && (
                    <>
                      {' • '}acabamentos:{' '}
                      <strong>
                        {(linhaCalculada?.acabamentosCents ?? 0) > 0
                          ? `+${reais(linhaCalculada?.acabamentosCents ?? 0)}`
                          : 'grátis / já cobrado uma vez no pedido'}
                      </strong>{' '}
                      • total do item com acabamentos:{' '}
                      <strong>
                        {reais(totalItem + (linhaCalculada?.acabamentosCents ?? 0))}
                      </strong>
                    </>
                  )}
                  {' • '}prazo de produção:{' '}
                  <strong>
                    {rotuloPrazoDiasUteis(
                      (variacao?.productionDays ?? produto?.productionDays ?? 7) +
                        (linhaCalculada?.prazoAdicionalAcabamentos ?? 0),
                    )}
                  </strong>
                  {(linhaCalculada?.prazoAdicionalAcabamentos ?? 0) > 0 &&
                    ` (inclui o maior adicional de acabamento: +${linhaCalculada?.prazoAdicionalAcabamentos} dia(s) úteis)`}
                </p>
                {disponivel && faixas.some((f) => f.discountPercentX100 > 0) && (
                  <div className="cg-painel mt-2 rounded-xl px-3 py-2 text-sm break-words">
                    <p className="font-bold">Faixas de preço deste produto</p>
                    <ul className="mt-1 list-disc pl-5">
                      {faixas
                        .filter((f) => f.discountPercentX100 > 0)
                        .map((f) => (
                          <li key={f.id}>
                            A partir de {f.minQuantity} un.: -
                            {formatarPercentualFaixa(f.discountPercentX100)} no unitário/peça
                          </li>
                        ))}
                    </ul>
                    {linhaCalculada?.proximaFaixa && (
                      <p className="mt-1 font-semibold">
                        Faltam {linhaCalculada.proximaFaixa.faltam} un. para a faixa de{' '}
                        {linhaCalculada.proximaFaixa.minQuantity} un. (-
                        {formatarPercentualFaixa(
                          linhaCalculada.proximaFaixa.discountPercentX100,
                        )}
                        ).
                      </p>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  aria-expanded={expandido}
                  className="cg-card mt-2 min-h-11 rounded-xl border cg-borda px-4 py-2 font-bold"
                  onClick={() => alternarExpandido(item.uid)}
                >
                  Recolher
                </button>
              </div>
            )}
          </div>
        );
      })}
      {!ehCliente && (
        <Botao
          type="button"
          variante="claro"
          disabled={!produtos.some((p) => produtoDisponivel(p))}
          onClick={() => {
            const nova = linhaPadrao(produtos.find((p) => produtoDisponivel(p)));
            setItens((atuais) => [...atuais, nova]);
            setItensExpandidos((atuais) => new Set(atuais).add(nova.uid));
          }}
        >
          + Adicionar outro produto
        </Botao>
      )}
      {ehCliente && aoContinuarEscolhendo && (
        <Botao type="button" variante="claro" onClick={aoContinuarEscolhendo}>
          + Continuar escolhendo (voltar ao catálogo)
        </Botao>
      )}
    </div>
  );
}
