import { useMemo, useState } from 'react';
import { FormularioPedido } from '../components/FormularioPedido';
import { Botao, classeInput } from '../components/ui';
import type { Pedido, Produto, StatusPersonalizado, Usuario } from '../types';
import { LINK_FALE_CONOSCO, reais } from '../utils/format';
import { ListaPedidos } from './Pedidos';

/**
 * Visão do cliente: catálogo com busca e menu lateral expansível de
 * categorias, registrar pedido e acompanhar os seus (filtros reduzidos).
 */
export function VisaoCliente({
  usuario,
  produtos,
  personalizados,
  abrirOrcamento,
}: {
  usuario: Usuario;
  produtos: Produto[];
  personalizados: StatusPersonalizado[];
  abrirOrcamento: (p: Pedido) => void;
}) {
  const [aba, setAba] = useState<'catalogo' | 'pedir' | 'meus'>('catalogo');
  const [produtoEscolhido, setProdutoEscolhido] = useState<number | undefined>(undefined);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [menuAberto, setMenuAberto] = useState(true);
  const [categoriasAbertas, setCategoriasAbertas] = useState<Record<string, boolean>>({});
  const [imagemExpandida, setImagemExpandida] = useState<Produto | null>(null);

  const categorias = useMemo(
    () => [...new Set(produtos.map((p) => p.category))].sort(),
    [produtos],
  );
  const filtrados = produtos.filter((p) => {
    const termo = busca.trim().toLowerCase();
    const bateBusca =
      !termo ||
      p.name.toLowerCase().includes(termo) ||
      p.category.toLowerCase().includes(termo) ||
      p.description.toLowerCase().includes(termo) ||
      p.variations.some((v) => v.label.toLowerCase().includes(termo));
    return bateBusca && (!categoria || p.category === categoria);
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {[
          { chave: 'catalogo', rotulo: 'Catálogo' },
          { chave: 'pedir', rotulo: 'Registrar pedido' },
          { chave: 'meus', rotulo: 'Meus pedidos' },
        ].map((item) => (
          <button
            key={item.chave}
            onClick={() => setAba(item.chave as typeof aba)}
            className={`rounded-full px-4 py-2 font-bold ${
              aba === item.chave
                ? 'bg-[#ff2e88] text-white'
                : 'border border-neutral-300 bg-white text-neutral-700'
            }`}
          >
            {item.rotulo}
          </button>
        ))}
        <a
          href={LINK_FALE_CONOSCO}
          target="_blank"
          rel="noreferrer"
          className="ml-auto rounded-full bg-[#1faa55] px-4 py-2 font-bold text-white"
        >
          Fale conosco no WhatsApp
        </a>
      </div>

      {aba === 'catalogo' && (
        <div className="flex flex-col gap-3 sm:flex-row">
          <aside className="shrink-0 rounded-3xl bg-white p-3 shadow sm:w-56">
            <button
              className="flex w-full items-center justify-between font-black"
              onClick={() => setMenuAberto(!menuAberto)}
              aria-expanded={menuAberto}
            >
              Categorias <span>{menuAberto ? '▲' : '▼'}</span>
            </button>
            {menuAberto && (
              <nav className="mt-2 space-y-1">
                <button
                  className={`block w-full rounded-xl px-3 py-2 text-left font-semibold ${
                    !categoria ? 'bg-[#ff2e88] text-white' : 'hover:bg-neutral-100'
                  }`}
                  onClick={() => setCategoria('')}
                >
                  Todas ({produtos.length})
                </button>
                {categorias.map((cat) => {
                  const daCategoria = produtos.filter((p) => p.category === cat);
                  const aberta = categoriasAbertas[cat] ?? categoria === cat;
                  return (
                    <div key={cat}>
                      <div className="flex items-center">
                        <button
                          className={`flex-1 rounded-xl px-3 py-2 text-left font-semibold ${
                            categoria === cat ? 'bg-[#ff2e88] text-white' : 'hover:bg-neutral-100'
                          }`}
                          onClick={() => setCategoria(categoria === cat ? '' : cat)}
                        >
                          {cat} ({daCategoria.length})
                        </button>
                        <button
                          className="px-2 py-2 text-neutral-500"
                          aria-label={`Expandir ${cat}`}
                          aria-expanded={aberta}
                          onClick={() =>
                            setCategoriasAbertas({ ...categoriasAbertas, [cat]: !aberta })
                          }
                        >
                          {aberta ? '▲' : '▼'}
                        </button>
                      </div>
                      {aberta && (
                        <ul className="ml-3 border-l border-neutral-200 pl-2">
                          {daCategoria.map((p) => (
                            <li key={p.id}>
                              <button
                                className="block w-full rounded-lg px-2 py-1 text-left text-sm text-neutral-700 hover:bg-neutral-100"
                                onClick={() => {
                                  setCategoria(cat);
                                  setBusca(p.name);
                                }}
                              >
                                {p.name}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </nav>
            )}
          </aside>

          <div className="min-w-0 flex-1 space-y-3">
            <input
              className={classeInput}
              placeholder="Buscar produto por nome ou categoria..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              aria-label="Buscar no catálogo"
            />
            {filtrados.length === 0 && (
              <p className="rounded-2xl bg-white p-5 text-neutral-500 shadow">
                Nenhum produto encontrado para essa busca/categoria.
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filtrados.map((produto) => (
                <article
                  key={produto.id}
                  className="overflow-hidden rounded-3xl bg-white shadow transition hover:shadow-lg"
                >
                  <button
                    type="button"
                    className="block w-full"
                    onClick={() => setImagemExpandida(produto)}
                    aria-label={`Ampliar imagem de ${produto.name}`}
                  >
                    {produto.photoUrl ? (
                      <img
                        loading="lazy"
                        decoding="async"
                        src={produto.photoUrl}
                        alt={produto.name}
                        className="imagem-expansivel h-40 w-full object-cover hover:scale-105"
                      />
                    ) : (
                      <div className="imagem-expansivel flex h-40 items-center justify-center bg-neutral-100 text-5xl hover:scale-105">
                        📦
                      </div>
                    )}
                  </button>
                  <div className="p-4">
                    <p className="text-xs font-bold uppercase text-neutral-400">
                      {produto.category}
                    </p>
                    <p className="font-bold">{produto.name}</p>
                    <p className="text-sm text-neutral-600">{produto.description}</p>
                    {produto.variations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {produto.variations.map((v) => (
                          <span
                            key={v.id}
                            className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-semibold"
                            title={v.description}
                          >
                            {v.photoUrl && (
                              <img
                                src={v.photoUrl}
                                alt=""
                                loading="lazy"
                                className="h-4 w-4 rounded-full object-cover"
                              />
                            )}
                            {v.label}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="mt-1">
                      a partir de{' '}
                      <strong className="text-[#ff2e88]">{reais(produto.basePriceCents)}</strong>
                      <span className="text-sm text-neutral-500">
                        {' '}
                        • prazo {produto.productionDays} dia(s)
                      </span>
                    </p>
                    <Botao
                      className="mt-2 w-full"
                      onClick={() => {
                        setProdutoEscolhido(produto.id);
                        setAba('pedir');
                      }}
                    >
                      Pedir este produto
                    </Botao>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {aba === 'pedir' && (
        <FormularioPedido
          produtos={produtos}
          usuario={usuario}
          produtoInicial={produtoEscolhido}
          aoSalvar={(pedido) => {
            abrirOrcamento(pedido);
            setAba('meus');
          }}
        />
      )}

      {aba === 'meus' && (
        <ListaPedidos
          usuario={usuario}
          personalizados={personalizados}
          abrirOrcamento={abrirOrcamento}
        />
      )}

      {imagemExpandida && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setImagemExpandida(null)}
          role="dialog"
          aria-label={imagemExpandida.name}
        >
          <figure
            className="imagem-expandida w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {imagemExpandida.photoUrl ? (
              <img
                src={imagemExpandida.photoUrl}
                alt={imagemExpandida.name}
                className="max-h-[60vh] w-full object-cover"
              />
            ) : (
              <div className="flex h-64 items-center justify-center bg-neutral-100 text-7xl">
                📦
              </div>
            )}
            <figcaption className="p-4">
              <p className="font-black">{imagemExpandida.name}</p>
              <p className="text-sm text-neutral-600">{imagemExpandida.description}</p>
              {imagemExpandida.variations.map((v) => (
                <p key={v.id} className="mt-1 text-sm">
                  <strong>{v.label}:</strong> {v.description || '—'}
                  {v.productionDays !== null ? ` • prazo ${v.productionDays} dia(s)` : ''}
                </p>
              ))}
              <p className="mt-2">
                a partir de{' '}
                <strong className="text-[#ff2e88]">{reais(imagemExpandida.basePriceCents)}</strong>{' '}
                • prazo de produção {imagemExpandida.productionDays} dia(s)
              </p>
              <Botao
                className="mt-3 w-full"
                onClick={() => {
                  setProdutoEscolhido(imagemExpandida.id);
                  setImagemExpandida(null);
                  setAba('pedir');
                }}
              >
                Pedir este produto
              </Botao>
            </figcaption>
          </figure>
        </div>
      )}
    </div>
  );
}
