import { useMemo, useState } from 'react';
import { FormularioPedido } from '../components/FormularioPedido';
import { Botao, classeInput } from '../components/ui';
import { useToasts } from '../components/Toasts';
import type { Pedido, Produto, StatusPersonalizado, Usuario } from '../types';
import { LINK_FALE_CONOSCO, rotuloPrecoProduto } from '../utils/format';
import { ListaPedidos } from './Pedidos';

/**
 * Visão do cliente: catálogo com busca e menu lateral expansível de
 * categorias, carrinho (um item por clique, sem sair do catálogo),
 * registrar pedido e acompanhar os seus (filtros reduzidos).
 * O formulário fica montado (oculto no catálogo) para "continuar
 * escolhendo" não perder os itens já configurados.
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
  const toasts = useToasts();
  // Carrinho: ids adicionados (um por clique) + contador sincronizado
  // com o formulário (remover item lá atualiza o selo aqui).
  const [carrinho, setCarrinho] = useState<number[]>([]);
  const [quantidadeCarrinho, setQuantidadeCarrinho] = useState(0);
  const [adicaoCarrinho, setAdicaoCarrinho] = useState<{ produtoId: number; nonce: number } | null>(
    null,
  );
  const [formularioMontado, setFormularioMontado] = useState(false);

  function adicionarAoCarrinho(produto: Produto, finalizar = false) {
    setCarrinho((atuais) => [...atuais, produto.id]);
    setQuantidadeCarrinho((n) => n + 1);
    setAdicaoCarrinho({ produtoId: produto.id, nonce: Date.now() + Math.random() });
    setFormularioMontado(true);
    if (finalizar) {
      setAba('pedir');
    } else {
      toasts.sucesso(`"${produto.name}" adicionado ao carrinho. Continue escolhendo!`);
    }
  }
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
          {
            chave: 'pedir',
            rotulo:
              quantidadeCarrinho > 0
                ? `Ver carrinho / finalizar (${quantidadeCarrinho})`
                : 'Registrar pedido',
          },
          { chave: 'meus', rotulo: 'Meus pedidos' },
        ].map((item) => (
          <button
            key={item.chave}
            onClick={() => {
              if (item.chave === 'pedir') setFormularioMontado(true);
              setAba(item.chave as typeof aba);
            }}
            className={`rounded-full px-4 py-2 font-bold ${
              aba === item.chave ? 'cg-primaria' : 'cg-card border cg-borda'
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
        <div className="flex min-w-0 flex-col gap-3 md:flex-row">
          <aside className="cg-card shrink-0 rounded-3xl p-3 shadow md:w-56 lg:w-64">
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
                    !categoria ? 'cg-primaria' : 'hover:cg-painel'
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
                            categoria === cat ? 'cg-primaria' : 'hover:cg-painel'
                          }`}
                          onClick={() => setCategoria(categoria === cat ? '' : cat)}
                        >
                          {cat} ({daCategoria.length})
                        </button>
                        <button
                          className="px-2 py-2 cg-descricao"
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
                        <ul className="ml-3 border-l cg-borda pl-2">
                          {daCategoria.map((p) => (
                            <li key={p.id}>
                              <button
                                className="block w-full rounded-lg px-2 py-1 text-left cg-descricao hover:cg-painel"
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
              <p className="cg-card rounded-2xl p-5 cg-descricao shadow">
                Nenhum produto encontrado para essa busca/categoria.
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {filtrados.map((produto) => (
                <article
                  key={produto.id}
                  className="cg-card min-w-0 overflow-hidden rounded-3xl shadow transition hover:shadow-lg"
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
                        className="imagem-expansivel h-40 w-full object-cover hover:scale-105 lg:h-48"
                      />
                    ) : (
                      <div className="imagem-expansivel flex h-40 items-center justify-center cg-painel text-5xl hover:scale-105">
                        📦
                      </div>
                    )}
                  </button>
                  <div className="p-4">
                    <p className="cg-descricao font-bold uppercase">{produto.category}</p>
                    <p className="cg-titulo">{produto.name}</p>
                    <p className="cg-descricao">{produto.description}</p>
                    {produto.variations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {produto.variations.map((v) => (
                          <span
                            key={v.id}
                            className="inline-flex items-center gap-1 rounded-full cg-painel px-2 py-0.5 text-xs font-semibold"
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
                      <strong className="cg-texto-primaria">{rotuloPrecoProduto(produto)}</strong>
                      <span className="cg-descricao"> • prazo {produto.productionDays} dia(s)</span>
                    </p>
                    <Botao className="mt-2 w-full" onClick={() => adicionarAoCarrinho(produto)}>
                      Adicionar ao carrinho
                    </Botao>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {aba === 'catalogo' && quantidadeCarrinho > 0 && (
        <div className="sticky bottom-3 z-30 flex justify-center">
          <Botao
            className="shadow-xl"
            onClick={() => {
              setFormularioMontado(true);
              setAba('pedir');
            }}
          >
            Ver carrinho / finalizar ({quantidadeCarrinho}{' '}
            {quantidadeCarrinho === 1 ? 'item' : 'itens'})
          </Botao>
        </div>
      )}

      {/* Formulário montado uma vez e oculto no catálogo: voltar para
          escolher mais produtos não perde o carrinho configurado. */}
      {formularioMontado && (
        <div className={aba === 'pedir' ? '' : 'hidden'}>
          <FormularioPedido
            produtos={produtos}
            usuario={usuario}
            produtosIniciais={carrinho}
            adicaoCarrinho={adicaoCarrinho}
            aoContinuarEscolhendo={() => setAba('catalogo')}
            aoMudarItens={setQuantidadeCarrinho}
            aoSalvar={(pedido) => {
              abrirOrcamento(pedido);
              setCarrinho([]);
              setQuantidadeCarrinho(0);
              setAdicaoCarrinho(null);
              setFormularioMontado(false);
              setAba('meus');
            }}
          />
        </div>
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
            className="imagem-expandida w-full max-w-lg overflow-hidden cg-card rounded-3xl shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {imagemExpandida.photoUrl ? (
              <img
                src={imagemExpandida.photoUrl}
                alt={imagemExpandida.name}
                className="max-h-[60vh] w-full object-cover"
              />
            ) : (
              <div className="flex h-64 items-center justify-center cg-painel text-7xl">📦</div>
            )}
            <figcaption className="p-4">
              <p className="cg-titulo">{imagemExpandida.name}</p>
              <p className="cg-descricao">{imagemExpandida.description}</p>
              {imagemExpandida.variations.map((v) => (
                <p key={v.id} className="mt-1 text-sm">
                  <strong>{v.label}:</strong> {v.description || '—'}
                  {v.productionDays !== null ? ` • prazo ${v.productionDays} dia(s)` : ''}
                </p>
              ))}
              <p className="mt-2">
                <strong className="cg-texto-primaria">{rotuloPrecoProduto(imagemExpandida)}</strong>{' '}
                • prazo de produção {imagemExpandida.productionDays} dia(s)
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Botao
                  variante="claro"
                  onClick={() => {
                    adicionarAoCarrinho(imagemExpandida);
                    setImagemExpandida(null);
                  }}
                >
                  Adicionar ao carrinho
                </Botao>
                <Botao
                  onClick={() => {
                    adicionarAoCarrinho(imagemExpandida, true);
                    setImagemExpandida(null);
                  }}
                >
                  Adicionar e finalizar
                </Botao>
              </div>
            </figcaption>
          </figure>
        </div>
      )}
    </div>
  );
}
