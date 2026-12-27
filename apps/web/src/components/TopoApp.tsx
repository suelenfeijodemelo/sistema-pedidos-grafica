import type { Dispatch, SetStateAction } from 'react';
import { MenuNavegacao, type ItemNavegacao } from './MenuNavegacao';
import { SinoNotificacoes } from './Notificacoes';
import { FaixaTopo } from './Vitrine';
import type { Aparencia, Produto, Usuario } from '../types';
import type { AbaCliente, PreviaCliente } from './app-base';
import { reais, rotuloPrecoProduto, seloFaixaProduto } from '../utils/format';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { ICONE_INSTALACAO_URL } from '../utils/identidade-atual';
import { cidadeUfIdentidade } from '@cardgraf/regras/identidade';
import { produtoDisponivel } from '../utils/carrinho';
import { SeloFaixaPreco, SeloIndisponivel } from './ui';
import { AcabamentosCatalogo } from './Acabamentos';

interface Props {
  aparenciaEfetiva: Aparencia | null;
  previa: PreviaCliente | null;
  usuario: Usuario | null;
  equipe: boolean;
  produtos: Produto[];
  categoriasTopo: string[];
  buscaCatalogo: string;
  categoriaCatalogo: string;
  categoriaDropdown: string | null;
  quantidadeCarrinhoTopo: number;
  totalCarrinhoTopo: number;
  itensNavegacao: ItemNavegacao[];
  irParaInicio: () => void;
  irParaCatalogoTopo: (rolar?: boolean) => void;
  aoMudarBuscaTopo: (texto: string) => void;
  escolherCategoriaTopo: (categoria: string) => void;
  escolherProdutoTopo: (produto: Produto) => void;
  abrirDropdownHover: (categoria: string) => void;
  bloquearAcaoPrevia: () => void;
  pedirLogin: () => void;
  aoClicarPerfilTopo: () => void;
  aoClicarCarrinhoTopo: () => void;
  abrirPedidoPorId: (id: number, origem?: 'clientes' | null) => void;
  sairPrevia: () => void;
  setAba: Dispatch<SetStateAction<string>>;
  setAbaCliente: Dispatch<SetStateAction<AbaCliente>>;
  setAbaPreviaCliente: Dispatch<SetStateAction<AbaCliente>>;
  setCategoriaDropdown: Dispatch<SetStateAction<string | null>>;
  setPrevia: Dispatch<SetStateAction<PreviaCliente | null>>;
}

/**
 * Casca do topo (Passo 12, Rodada 4): faixa, logomarca clicável, busca,
 * entrar/perfil, carrinho no topo, sininho, menu hambúrguer, linha de
 * categorias com dropdown e barra da prévia "ver como cliente". Sem
 * botão de contato aqui: o único CTA fica no rodapé. JSX movido na
 * íntegra do App.tsx; estado e navegação continuam lá, via props.
 */
export function TopoApp({
  aparenciaEfetiva,
  previa,
  usuario,
  equipe,
  produtos,
  categoriasTopo,
  buscaCatalogo,
  categoriaCatalogo,
  categoriaDropdown,
  quantidadeCarrinhoTopo,
  totalCarrinhoTopo,
  itensNavegacao,
  irParaInicio,
  irParaCatalogoTopo,
  aoMudarBuscaTopo,
  escolherCategoriaTopo,
  escolherProdutoTopo,
  abrirDropdownHover,
  bloquearAcaoPrevia,
  pedirLogin,
  aoClicarPerfilTopo,
  aoClicarCarrinhoTopo,
  abrirPedidoPorId,
  sairPrevia,
  setAba,
  setAbaCliente,
  setAbaPreviaCliente,
  setCategoriaDropdown,
  setPrevia,
}: Props) {
  const { identidade } = useIdentidade();
  const cidadeUf = cidadeUfIdentidade(identidade);
  return (
    <>
      <div className="-mx-[clamp(0.75rem,2.5vw,2.5rem)]">
        <FaixaTopo aparencia={aparenciaEfetiva} />
      </div>
      <header className="cg-menu relative sticky top-0 z-40 -mx-[clamp(0.75rem,2.5vw,2.5rem)] px-[clamp(0.75rem,2.5vw,2.5rem)] py-2.5 shadow sm:rounded-b-3xl">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Logomarca clicável: volta à página inicial do perfil. */}
          <button
            type="button"
            onClick={irParaInicio}
            aria-label={`${identidade.shortName} — ir para a página inicial`}
            className="shrink-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <img
              src={aparenciaEfetiva?.logoUrl || ICONE_INSTALACAO_URL}
              alt={`Logomarca ${identidade.shortName}`}
              className="h-11 w-11 rounded-2xl object-cover sm:h-14 sm:w-14"
            />
          </button>
          <div className="hidden min-w-0 shrink-0 min-[480px]:block">
            <p className="truncate text-base font-black sm:text-lg lg:text-xl">
{identidade.shortName}
            </p>
            <p className="hidden text-xs opacity-70 lg:block">
              {previa
                ? 'Pré-visualização como cliente'
                : usuario
                  ? 'Pedidos e orçamentos'
                  : cidadeUf ? `Gráfica Online • ${cidadeUf}` : 'Gráfica Online'}
            </p>
          </div>

          {/* Busca do catálogo: controla a busca da VisaoCliente. */}
          <form
            role="search"
            className="order-10 min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto"
            onSubmit={(e) => {
              e.preventDefault();
              irParaCatalogoTopo();
            }}
          >
            <label className="sr-only" htmlFor="busca-topo">
              O que você procura?
            </label>
            <div className="relative">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-gray-500"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                id="busca-topo"
                type="search"
                value={buscaCatalogo}
                onChange={(e) => aoMudarBuscaTopo(e.target.value)}
                placeholder="O que você procura?"
                className="cg-busca-topo min-h-11 w-full rounded-full pr-4 pl-11 font-semibold"
              />
            </div>
          </form>

          {/* Entrar/cadastre-se do visitante (único, sem duplicar no
              banner/menu) ou nome/perfil clicável de quem está logado. */}
          {!usuario || previa?.modo === 'visitante' ? (
            <button
              type="button"
              onClick={() => (previa ? bloquearAcaoPrevia() : pedirLogin())}
              className="min-h-11 shrink-0 rounded-full bg-white px-3.5 py-2 text-sm font-bold whitespace-nowrap text-black shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-4"
            >
              Entrar<span className="hidden md:inline"> / cadastre-se</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={aoClicarPerfilTopo}
              aria-label={`Meu perfil: ${previa ? 'Cliente (pré-visualização)' : usuario.name}`}
              className="min-h-11 max-w-[7.5rem] shrink-0 rounded-full bg-white/10 px-3.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:max-w-[12rem]"
            >
              <span className="block truncate text-sm leading-tight font-bold">
                {previa ? 'Cliente' : usuario.name}
              </span>
              <span className="block text-[0.68rem] leading-tight opacity-75">
                {previa
                  ? 'Pré-visualização'
                  : usuario.role === 'admin'
                    ? 'Administrador'
                    : usuario.role === 'atendente'
                      ? 'Atendente'
                      : usuario.role === 'designer'
                        ? 'Designer gráfico'
                        : 'Cliente'}{' '}
                • meu perfil
              </span>
            </button>
          )}

          {/* Carrinho: itens e valor total do pedido, em todos os perfis. */}
          <button
            type="button"
            onClick={aoClicarCarrinhoTopo}
            aria-label={
              quantidadeCarrinhoTopo > 0
                ? `Carrinho com ${quantidadeCarrinhoTopo} ${quantidadeCarrinhoTopo === 1 ? 'item' : 'itens'}${totalCarrinhoTopo > 0 ? `, total estimado de ${reais(totalCarrinhoTopo)}` : ''}`
                : usuario
                  ? 'Abrir carrinho de compras'
                  : 'Carrinho vazio — ver catálogo'
            }
            className="relative flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-2 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path d="M3 4h2l2.4 12.2a1.5 1.5 0 0 0 1.5 1.2h8.9a1.5 1.5 0 0 0 1.5-1.2L21 8H6" />
              <circle cx="10" cy="21" r="1.2" />
              <circle cx="18" cy="21" r="1.2" />
            </svg>
            {quantidadeCarrinhoTopo > 0 && (
              <span className="cg-primaria absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[0.68rem] font-black">
                {quantidadeCarrinhoTopo}
              </span>
            )}
            {totalCarrinhoTopo > 0 && (
              <span className="hidden text-sm whitespace-nowrap md:inline">
                {quantidadeCarrinhoTopo} {quantidadeCarrinhoTopo === 1 ? 'item' : 'itens'} •{' '}
                {reais(totalCarrinhoTopo)}
              </span>
            )}
          </button>

          {/* Sem botão de contato no topo: o único CTA de WhatsApp da
              tela fica no rodapé (components/Rodape), sem duplicar. */}
          {/* Sino no canto direito do topo (só logado; fora da prévia,
              pois as notificações da adm são dados internos). */}
          {usuario && !previa && (
            <SinoNotificacoes
              ehEquipe={equipe}
              aoAbrirPedidos={() => {
                if (equipe) setAba('pedidos');
                else setAbaCliente('meus');
              }}
              aoAbrirPedido={(pedidoId) => abrirPedidoPorId(pedidoId)}
            />
          )}
          <MenuNavegacao itens={itensNavegacao} />

          {/* Linha de categorias sob a barra: clique filtra o catálogo;
              hover (desktop) ou seta (celular) abre os produtos dela.
              Sem "Fale conosco" aqui p/ não duplicar o do rodapé. */}
          <div
            className="order-20 min-w-0 basis-full"
            onMouseLeave={() => setCategoriaDropdown(null)}
          >
            <nav aria-label="Categorias do catálogo" className="cg-linha-categorias">
              <button
                type="button"
                aria-pressed={!categoriaCatalogo}
                onClick={() => escolherCategoriaTopo('')}
                className={`min-h-10 shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  !categoriaCatalogo ? 'cg-primaria' : 'bg-white/10 text-white'
                }`}
              >
                Todas as categorias
              </button>
              {categoriasTopo.map((categoria) => (
                <span
                  key={categoria}
                  className="flex shrink-0 items-center"
                  onMouseEnter={() => abrirDropdownHover(categoria)}
                >
                  <button
                    type="button"
                    aria-pressed={categoriaCatalogo === categoria}
                    onClick={() => escolherCategoriaTopo(categoria)}
                    className={`min-h-10 rounded-l-full py-1.5 pr-1 pl-3.5 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      categoriaCatalogo === categoria ? 'cg-primaria' : 'bg-white/10 text-white'
                    }`}
                  >
                    {categoria}
                  </button>
                  <button
                    type="button"
                    aria-label={`Ver produtos de ${categoria}`}
                    aria-expanded={categoriaDropdown === categoria}
                    onClick={() =>
                      setCategoriaDropdown(categoriaDropdown === categoria ? null : categoria)
                    }
                    className={`grid min-h-10 w-8 place-items-center rounded-r-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      categoriaCatalogo === categoria ? 'cg-primaria' : 'bg-white/10 text-white'
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`h-4 w-4 transition-transform ${categoriaDropdown === categoria ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                </span>
              ))}
            </nav>
            {categoriaDropdown && (
              <div className="cg-dropdown-categoria mt-1.5 rounded-3xl p-3 shadow-xl">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <strong className="min-w-0 flex-1 truncate">{categoriaDropdown}</strong>
                  <button
                    type="button"
                    onClick={() => escolherCategoriaTopo(categoriaDropdown)}
                    className="cg-texto-primaria min-h-10 shrink-0 rounded-full px-3 py-1.5 text-sm font-bold underline underline-offset-2"
                  >
                    Ver todos da categoria
                  </button>
                  <button
                    type="button"
                    aria-label="Fechar produtos da categoria"
                    onClick={() => setCategoriaDropdown(null)}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full cg-painel font-black"
                  >
                    ✕
                  </button>
                </div>
                <ul className="grid max-h-[55dvh] grid-cols-1 gap-1.5 overflow-y-auto min-[480px]:grid-cols-2 lg:grid-cols-3">
                  {produtos
                    .filter((prod) => prod.category === categoriaDropdown)
                    .slice(0, 9)
                    .map((produto) => (
                      <li key={produto.id} className="min-w-0">
                        <button
                          type="button"
                          onClick={() => escolherProdutoTopo(produto)}
                          className={`flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-2xl p-1.5 text-left cg-hover ${produtoDisponivel(produto) ? '' : 'opacity-75'}`}
                        >
                          {produto.photoUrl ? (
                            <img
                              src={produto.photoUrl}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className={`h-11 w-11 shrink-0 rounded-xl object-cover ${produtoDisponivel(produto) ? '' : 'opacity-50 grayscale'}`}
                            />
                          ) : (
                            <span
                              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl cg-painel"
                              aria-hidden="true"
                            >
                              📦
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block truncate font-bold">{produto.name}</span>
                            {!produtoDisponivel(produto) && <SeloIndisponivel />}
                            <span
                              className={`cg-texto-primaria block text-sm font-bold ${produtoDisponivel(produto) ? '' : 'opacity-50'}`}
                            >
                              {rotuloPrecoProduto(produto)}
                            </span>
                            <SeloFaixaPreco texto={seloFaixaProduto(produto)} />
                            <AcabamentosCatalogo produto={produto} />
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>

          {previa && (
            <div
              role="status"
              className="order-40 flex basis-full flex-wrap items-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold text-black"
              style={{ background: 'var(--cg-secundaria)' }}
            >
              <span className="min-w-0 flex-1">
                Pré-visualização: você está vendo como o cliente vê
                {previa.naoSalva ? ' (com alterações ainda não salvas)' : ''}. Sua conta adm
                continua logada e nada aqui cria pedido de verdade.
              </span>
              <span
                className="flex shrink-0 flex-wrap gap-1"
                role="group"
                aria-label="Modo da prévia"
              >
                {(
                  [
                    { modo: 'visitante', rotulo: 'Visitante' },
                    { modo: 'cliente', rotulo: 'Cliente logado' },
                  ] as const
                ).map((opcao) => (
                  <button
                    key={opcao.modo}
                    type="button"
                    aria-pressed={previa.modo === opcao.modo}
                    onClick={() => {
                      setPrevia({ ...previa, modo: opcao.modo });
                      setAbaPreviaCliente('catalogo');
                      window.scrollTo({ top: 0 });
                    }}
                    className={`min-h-11 rounded-full px-3 py-1.5 font-bold ${
                      previa.modo === opcao.modo ? 'bg-black text-white' : 'bg-black/10'
                    }`}
                  >
                    {opcao.rotulo}
                  </button>
                ))}
              </span>
              <button
                type="button"
                onClick={sairPrevia}
                className="min-h-11 shrink-0 rounded-full bg-black px-4 py-1.5 font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
              >
                Voltar à visão adm
              </button>
            </div>
          )}
        </div>
      </header>
    </>
  );
}
