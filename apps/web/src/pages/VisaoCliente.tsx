import { useEffect, useMemo, useRef, useState } from 'react';
import { FormularioPedido } from '../components/FormularioPedido';
import {
  Botao,
  SeloFaixaPreco,
  SeloIndisponivel,
  classeInput,
  classeModal,
  classeModalFundo,
} from '../components/ui';
import { produtoDisponivel } from '../utils/carrinho';
import { useToasts } from '../components/Toasts';
import type { Pedido, Produto, StatusPersonalizado, Usuario } from '../types';
import { rotuloArteProduto, rotuloPrazoDiasUteis, rotuloPrecoProduto, seloFaixaProduto } from '../utils/format';
import { ListaPedidos } from './Pedidos';
import { MeuPerfil } from './MeuPerfil';

/**
 * Visão do cliente e vitrine do visitante (mesmo catálogo):
 * - visitante (usuario null): boas-vindas (vitrine em BoasVindas) + catálogo com
 *   busca/categorias e carrinho guardado no navegador; ao finalizar, vai
 *   para login/cadastro SEM perder o carrinho (concluir exige login).
 * - cliente logado: catálogo, carrinho (um item por clique, sem sair do
 *   catálogo), registrar pedido — com o carrinho restaurado no
 *   formulário — e acompanhar os seus (filtros reduzidos).
 * O formulário fica montado (oculto no catálogo) para "continuar
 * escolhendo" não perder os itens já configurados.
 * Sem botão de contato aqui: o único da tela fica no rodapé (App).
 */
export function VisaoCliente({
  usuario,
  produtos,
  personalizados,
  abrirOrcamento,
  carrinhoInicial = [],
  aoMudarCarrinho,
  aoPedirLogin,
  buscaControlada,
  aoMudarBuscaControlada,
  categoriaControlada,
  aoMudarCategoriaControlada,
  adicaoExterna,
  somentePrevia = false,
  aoAcaoBloqueadaPrevia,
  abaControlada,
  aoMudarAbaControlada,
  aoMudarQuantidadeCarrinho,
  aoMudarTotalCarrinho,
  abrirCarrinhoNonce = 0,
  abrirPedidoId,
  abrirPedidoNonce = 0,
  aoAtualizarUsuario,
}: {
  /** null = visitante sem login (só vitrine; finalizar pede login). */
  usuario: Usuario | null;
  produtos: Produto[];
  personalizados: StatusPersonalizado[];
  abrirOrcamento: (p: Pedido) => void;
  /** Itens guardados no navegador (carrinho do visitante/cliente). */
  carrinhoInicial?: number[];
  aoMudarCarrinho?: (ids: number[]) => void;
  /** Visitante clicou em finalizar: App mostra login/cadastro. */
  aoPedirLogin?: () => void;
  /** Busca controlada pelo topo (App → BoasVindas → aqui); sem ela, interna. */
  buscaControlada?: string;
  aoMudarBuscaControlada?: (busca: string) => void;
  /** Categoria controlada pelo topo/categorias redondas; sem ela, interna. */
  categoriaControlada?: string;
  aoMudarCategoriaControlada?: (categoria: string) => void;
  /** Produto tocado numa seção da vitrine: adiciona ao carrinho daqui. */
  adicaoExterna?: { produto: Produto; nonce: number } | null;
  /**
   * Pré-visualização da administradora ("ver como cliente"): mostra a
   * experiência real, mas nenhuma ação de cliente acontece de verdade
   * (sem carrinho/pedido/dados internos) — tudo avisa em pop-up.
   */
  somentePrevia?: boolean;
  aoAcaoBloqueadaPrevia?: () => void;
  /** Aba controlada pela navegação do topo (App): some a fileira interna. */
  abaControlada?: 'catalogo' | 'pedir' | 'meus' | 'perfil';
  aoMudarAbaControlada?: (aba: 'catalogo' | 'pedir' | 'meus' | 'perfil') => void;
  /** Contador do carrinho p/ o rótulo na navegação do topo. */
  aoMudarQuantidadeCarrinho?: (quantidade: number) => void;
  /** Valor total do pedido em montagem p/ o ícone do carrinho no topo. */
  aoMudarTotalCarrinho?: (totalCents: number) => void;
  /**
   * Clique no carrinho do topo (todos os perfis logados, incl.
   * adm/atendente): abre o carrinho/pedido em montagem, nunca o
   * catálogo. O nonce muda a cada clique, mesmo já estando no início.
   */
  abrirCarrinhoNonce?: number;
  /** Pedido p/ abrir direto em "Meus pedidos" (notificação). */
  abrirPedidoId?: number | null;
  abrirPedidoNonce?: number;
  aoAtualizarUsuario?: (u: Usuario, token?: string) => void;
}) {
  const visitante = !usuario;
  // Equipe na página de início: mesmo catálogo/carrinho multi-itens,
  // finalizando no formulário como equipe (sem persistir no carrinho
  // do cliente — quem chama não passa aoMudarCarrinho).
  const equipe = !!usuario && usuario.role !== 'cliente';
  const [abaInterna, setAbaInterna] = useState<'catalogo' | 'pedir' | 'meus' | 'perfil'>(
    !visitante && carrinhoInicial.length > 0 ? 'pedir' : 'catalogo',
  );
  const aba = abaControlada ?? abaInterna;
  const setAba = (nova: 'catalogo' | 'pedir' | 'meus' | 'perfil') => {
    setAbaInterna(nova);
    aoMudarAbaControlada?.(nova);
  };
  const toasts = useToasts();
  // Carrinho: ids adicionados (um por clique), guardados no navegador
  // via aoMudarCarrinho + contador sincronizado com o formulário
  // (remover item lá atualiza o selo e o carrinho guardado aqui).
  const [carrinho, setCarrinho] = useState<number[]>(carrinhoInicial);
  const carrinhoRef = useRef<number[]>(carrinhoInicial);
  // Só persiste o que veio do carrinho: o item padrão do formulário
  // ("Registrar pedido" sem passar pelo catálogo) não vira carrinho.
  const carrinhoAtivoRef = useRef(carrinhoInicial.length > 0);
  const [quantidadeCarrinho, setQuantidadeCarrinho] = useState(carrinhoInicial.length);
  const [adicaoCarrinho, setAdicaoCarrinho] = useState<{ produtoId: number; nonce: number } | null>(
    null,
  );
  const [formularioMontado, setFormularioMontado] = useState(
    !visitante && carrinhoInicial.length > 0,
  );
  // Aba "pedir" vinda da navegação do topo também monta o formulário.
  useEffect(() => {
    if (aba === 'pedir' && !visitante && !somentePrevia) setFormularioMontado(true);
  }, [aba, visitante, somentePrevia]);
  useEffect(() => {
    aoMudarQuantidadeCarrinho?.(quantidadeCarrinho);
  }, [quantidadeCarrinho, aoMudarQuantidadeCarrinho]);
  // Carrinho do topo clicado: abre o finalizar/carrinho (equipe inclusa).
  useEffect(() => {
    if (abrirCarrinhoNonce > 0 && !visitante && !somentePrevia) {
      setFormularioMontado(true);
      setAba('pedir');
    }
    // setAba é recriada a cada render; o nonce é o gatilho.
  }, [abrirCarrinhoNonce, visitante, somentePrevia]);

  function atualizarCarrinho(ids: number[]) {
    carrinhoRef.current = ids;
    setCarrinho(ids);
    aoMudarCarrinho?.(ids);
  }

  function adicionarAoCarrinho(produto: Produto, finalizar = false) {
    if (!produtoDisponivel(produto)) {
      toasts.erro(
        new Error(
          `"${produto.name}" está indisponível no momento e não pode ser adicionado ao carrinho.`,
        ),
        'Produto indisponível',
      );
      return;
    }
    if (somentePrevia) {
      aoAcaoBloqueadaPrevia?.();
      return;
    }
    carrinhoAtivoRef.current = true;
    const novos = [...carrinhoRef.current, produto.id];
    atualizarCarrinho(novos);
    setQuantidadeCarrinho(visitante ? novos.length : (n) => n + 1);
    setAdicaoCarrinho({ produtoId: produto.id, nonce: Date.now() + Math.random() });
    if (!visitante) setFormularioMontado(true);
    if (finalizar) {
      // Visitante conclui só logado: carrinho já está guardado e volta
      // restaurado no formulário depois do login/cadastro.
      if (visitante) aoPedirLogin?.();
      else setAba('pedir');
    } else {
      toasts.sucesso(`"${produto.name}" adicionado ao carrinho. Continue escolhendo!`);
    }
  }
  const [buscaInterna, setBuscaInterna] = useState('');
  const [categoriaInterna, setCategoriaInterna] = useState('');
  const busca = buscaControlada ?? buscaInterna;
  const categoria = categoriaControlada ?? categoriaInterna;
  const setBusca = (nova: string) => {
    setBuscaInterna(nova);
    aoMudarBuscaControlada?.(nova);
  };
  const setCategoria = (nova: string) => {
    setCategoriaInterna(nova);
    aoMudarCategoriaControlada?.(nova);
  };
  // Toque numa seção da vitrine (acima do catálogo) adiciona aqui, com
  // as mesmas regras: prévia bloqueia e visitante só conclui logado.
  const ultimaAdicaoExterna = useRef(0);
  useEffect(() => {
    if (adicaoExterna && adicaoExterna.nonce !== ultimaAdicaoExterna.current) {
      ultimaAdicaoExterna.current = adicaoExterna.nonce;
      adicionarAoCarrinho(adicaoExterna.produto);
    }
    // adicionarAoCarrinho é recriada a cada render; o nonce é a trava.
  }, [adicaoExterna]);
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
      {!abaControlada && (
        <div className="flex flex-wrap gap-2">
          {visitante ? (
            <>
              <button
                onClick={() => aoPedirLogin?.()}
                className="cg-card border cg-borda min-h-11 rounded-full px-4 py-2 font-bold"
              >
                {quantidadeCarrinho > 0
                  ? `Ver carrinho / finalizar (${quantidadeCarrinho})`
                  : 'Entrar para finalizar'}
              </button>
              {quantidadeCarrinho > 0 && !somentePrevia && (
                <button
                  type="button"
                  className="min-h-11 rounded-full border border-red-300 px-4 py-2 font-bold text-red-600"
                  onClick={() => {
                    if (
                      !confirm(
                        `Limpar o carrinho? Todos os ${quantidadeCarrinho} ${quantidadeCarrinho === 1 ? 'item será removido' : 'itens serão removidos'} de uma vez.`,
                      )
                    )
                      return;
                    carrinhoAtivoRef.current = false;
                    atualizarCarrinho([]);
                    setQuantidadeCarrinho(0);
                    aoMudarTotalCarrinho?.(0);
                    toasts.sucesso('Carrinho limpo.');
                  }}
                >
                  Limpar carrinho
                </button>
              )}
            </>
          ) : (
            [
              { chave: 'catalogo', rotulo: 'Catálogo' },
              {
                chave: 'pedir',
                rotulo:
                  quantidadeCarrinho > 0
                    ? `Ver carrinho / finalizar (${quantidadeCarrinho})`
                    : 'Registrar pedido',
              },
              // Equipe acompanha em "Pedidos"/"Meu perfil" no menu principal.
              ...(equipe
                ? []
                : [
                    { chave: 'meus', rotulo: 'Meus pedidos' },
                    { chave: 'perfil', rotulo: 'Meu perfil' },
                  ]),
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
            ))
          )}
        </div>
      )}

      {somentePrevia && aba !== 'catalogo' && (
        <p className="cg-card rounded-2xl p-5 cg-descricao shadow" role="status">
          Pré-visualização: aqui o cliente{' '}
          {aba === 'pedir'
            ? 'registraria o pedido'
            : aba === 'perfil'
              ? 'veria os dados do perfil dele'
              : 'veria os pedidos dele'}
          . Na prévia nada é criado nem mostrado de verdade — volte à visão adm para trabalhar.
        </p>
      )}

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
                                {produtoDisponivel(p) ? '' : ' — Indisponível'}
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
                  className={`cg-card min-w-0 overflow-hidden rounded-3xl shadow ${produtoDisponivel(produto) ? 'transition hover:shadow-lg' : 'opacity-75'}`}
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
                        className={`imagem-expansivel h-40 w-full object-cover lg:h-48 ${produtoDisponivel(produto) ? 'hover:scale-105' : 'opacity-50 grayscale'}`}
                      />
                    ) : (
                      <div
                        className={`imagem-expansivel flex h-40 items-center justify-center cg-painel text-5xl ${produtoDisponivel(produto) ? 'hover:scale-105' : 'opacity-50 grayscale'}`}
                      >
                        📦
                      </div>
                    )}
                  </button>
                  <div className="p-4">
                    <p className="cg-descricao font-bold uppercase">{produto.category}</p>
                    <p className="cg-titulo">{produto.name}</p>
                    {!produtoDisponivel(produto) && (
                      <p className="mt-1">
                        <SeloIndisponivel />
                      </p>
                    )}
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
                      <strong
                        className={`cg-texto-primaria ${produtoDisponivel(produto) ? '' : 'opacity-50'}`}
                      >
                        {rotuloPrecoProduto(produto)}
                      </strong>{' '}
                      <SeloFaixaPreco texto={seloFaixaProduto(produto)} />
                      <span className="cg-descricao">
                        {' '}
                        • prazo {rotuloPrazoDiasUteis(produto.productionDays)}
                      </span>
                      <span className="cg-descricao block">
                        {rotuloArteProduto(produto.artFeeCents ?? 4000)}
                      </span>
                    </p>
                    {produtoDisponivel(produto) ? (
                      <Botao className="mt-2 w-full" onClick={() => adicionarAoCarrinho(produto)}>
                        Adicionar ao carrinho
                      </Botao>
                    ) : (
                      <Botao className="mt-2 w-full" disabled>
                        Indisponível
                      </Botao>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Formulário montado uma vez e oculto no catálogo: voltar para
          escolher mais produtos não perde o carrinho configurado. */}
      {!visitante && !somentePrevia && aba === 'pedir' && produtos.length === 0 && (
        <p className="cg-card rounded-2xl p-5 cg-descricao shadow">Carregando catálogo...</p>
      )}
      {usuario && !somentePrevia && formularioMontado && produtos.length > 0 && (
        <div className={aba === 'pedir' ? '' : 'hidden'}>
          <FormularioPedido
            produtos={produtos}
            usuario={usuario}
            produtosIniciais={carrinho}
            adicaoCarrinho={adicaoCarrinho}
            aoContinuarEscolhendo={() => setAba('catalogo')}
            aoMudarItens={setQuantidadeCarrinho}
            aoMudarTotalCarrinho={aoMudarTotalCarrinho}
            aoMudarItensIds={(ids) => {
              if (carrinhoAtivoRef.current) atualizarCarrinho(ids);
            }}
            aoSalvar={(pedido) => {
              abrirOrcamento(pedido);
              carrinhoAtivoRef.current = false;
              atualizarCarrinho([]);
              setQuantidadeCarrinho(0);
              aoMudarTotalCarrinho?.(0);
              setAdicaoCarrinho(null);
              setFormularioMontado(false);
              // Equipe volta ao catálogo do início (orçamento já aberto);
              // cliente vai para "Meus pedidos".
              setAba(equipe ? 'catalogo' : 'meus');
            }}
          />
        </div>
      )}

      {usuario && !equipe && !somentePrevia && aba === 'meus' && (
        <ListaPedidos
          usuario={usuario}
          personalizados={personalizados}
          abrirOrcamento={abrirOrcamento}
          abrirPedidoId={abrirPedidoId}
          abrirPedidoNonce={abrirPedidoNonce}
        />
      )}

      {usuario && !equipe && !somentePrevia && aba === 'perfil' && (
        <MeuPerfil usuario={usuario} aoAtualizarUsuario={aoAtualizarUsuario ?? (() => undefined)} />
      )}

      {imagemExpandida && (
        <div
          className={`${classeModalFundo} z-50 items-center bg-black/70`}
          onClick={() => setImagemExpandida(null)}
          role="dialog"
          aria-label={imagemExpandida.name}
        >
          <figure
            className={`imagem-expandida ${classeModal('lg')} cg-modal-coluna cg-card rounded-3xl shadow-xl`}
            onClick={(e) => e.stopPropagation()}
          >
            {imagemExpandida.photoUrl ? (
              <img
                src={imagemExpandida.photoUrl}
                alt={imagemExpandida.name}
                className={`max-h-[42dvh] w-full shrink-0 object-cover sm:max-h-[52dvh] ${produtoDisponivel(imagemExpandida) ? '' : 'opacity-50 grayscale'}`}
              />
            ) : (
              <div className="flex h-48 shrink-0 items-center justify-center cg-painel text-7xl sm:h-64">
                📦
              </div>
            )}
            <figcaption className="min-h-0 overflow-y-auto p-4">
              <p className="cg-titulo">{imagemExpandida.name}</p>
              {!produtoDisponivel(imagemExpandida) && (
                <p className="mt-1">
                  <SeloIndisponivel />
                </p>
              )}
              <p className="cg-descricao">{imagemExpandida.description}</p>
              {imagemExpandida.variations.map((v) => (
                <p key={v.id} className="mt-1 text-sm">
                  <strong>{v.label}:</strong> {v.description || '—'}
                  {v.productionDays !== null
                    ? ` • prazo ${rotuloPrazoDiasUteis(v.productionDays)}`
                    : ''}
                </p>
              ))}
              <p className="mt-2">
                <strong
                  className={`cg-texto-primaria ${produtoDisponivel(imagemExpandida) ? '' : 'opacity-50'}`}
                >
                  {rotuloPrecoProduto(imagemExpandida)}
                </strong>{' '}
                <SeloFaixaPreco texto={seloFaixaProduto(imagemExpandida)} />
                • prazo de produção {rotuloPrazoDiasUteis(imagemExpandida.productionDays)}
                <span className="cg-descricao block">
                  {rotuloArteProduto(imagemExpandida.artFeeCents ?? 4000)}
                </span>
              </p>
              {produtoDisponivel(imagemExpandida) ? (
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
                    {visitante ? 'Adicionar e entrar para finalizar' : 'Adicionar e finalizar'}
                  </Botao>
                </div>
              ) : (
                <Botao className="mt-3 w-full" disabled>
                  Indisponível
                </Botao>
              )}
            </figcaption>
          </figure>
        </div>
      )}
    </div>
  );
}
