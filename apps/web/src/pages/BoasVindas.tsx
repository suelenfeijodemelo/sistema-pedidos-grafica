import { VisaoCliente } from './VisaoCliente';
import type { Aparencia, Pedido, Produto, StatusPersonalizado, Usuario } from '../types';
import logoCardGraf from '../assets/logo-cardgraf.svg';

/**
 * Boas-vindas / página de início (visitante, cliente, equipe e prévia):
 * apresentação da gráfica com a personalização da administradora
 * (logo, banner, cores/tema), carrossel e catálogo logo abaixo.
 * - visitante: monta o carrinho sem conta; concluir pede login sem
 *   perder os itens. O botão "Entrar" fica aqui no hero (não no menu).
 * - logado (adm/atendente/cliente): hero mostra "Entrar no sistema"
 *   levando à área do perfil; a equipe monta carrinho com vários itens
 *   e finaliza como equipe, sem gravar no carrinho do cliente.
 * - prévia da adm: ações bloqueadas com pop-up.
 * Sem botão de contato aqui: o único da tela fica no rodapé (App).
 */
export function BoasVindas({
  produtos,
  aparencia,
  usuario = null,
  personalizados = [],
  abrirOrcamento,
  carrinhoInicial = [],
  aoMudarCarrinho,
  aoPedirLogin,
  aoEntrarSistema,
  somentePrevia = false,
  aoAcaoBloqueadaPrevia,
  abaControlada,
  aoMudarAbaControlada,
  aoMudarQuantidadeCarrinho,
  abrirPedidoId,
  abrirPedidoNonce = 0,
  aoAtualizarUsuario,
}: {
  produtos: Produto[];
  aparencia: Aparencia | null;
  /** Usuário logado (cliente/equipe/prévia); null = visitante. */
  usuario?: Usuario | null;
  personalizados?: StatusPersonalizado[];
  abrirOrcamento?: (p: Pedido) => void;
  carrinhoInicial?: number[];
  /** Só visitante/cliente persistem o carrinho; equipe não passa isto. */
  aoMudarCarrinho?: (ids: number[]) => void;
  aoPedirLogin?: () => void;
  /** Logado: "Entrar no sistema" (adm → Pedidos, cliente → Meus pedidos). */
  aoEntrarSistema?: () => void;
  somentePrevia?: boolean;
  aoAcaoBloqueadaPrevia?: () => void;
  abaControlada?: 'catalogo' | 'pedir' | 'meus' | 'perfil';
  aoMudarAbaControlada?: (aba: 'catalogo' | 'pedir' | 'meus' | 'perfil') => void;
  aoMudarQuantidadeCarrinho?: (quantidade: number) => void;
  abrirPedidoId?: number | null;
  abrirPedidoNonce?: number;
  aoAtualizarUsuario?: (u: Usuario, token?: string) => void;
}) {
  const titulo = aparencia?.bannerTitulo || 'Bem-vindo à CardGraf SG';
  const texto =
    aparencia?.bannerTexto ||
    'Gráfica online em Recife: cartões, sacolas, banners, adesivos e brindes personalizados. ' +
      'Monte seu carrinho aqui e conclua o pedido entrando na sua conta.';
  // Hero só na vitrine/catálogo: no finalizar/meus pedidos ele sai da
  // frente do formulário e da lista.
  const mostrarHero = !abaControlada || abaControlada === 'catalogo';
  return (
    <div className="space-y-4">
      {mostrarHero && (
        <section
          className={`cg-banner cg-banner-dimensionado relative overflow-hidden rounded-3xl shadow ${
            aparencia && aparencia.bannerAlturaPx > 0 ? 'cg-banner-altura' : ''
          }`}
        >
          {aparencia?.bannerImagemUrl && (
            <img
              src={aparencia.bannerImagemUrl}
              alt=""
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover opacity-50"
            />
          )}
          <div className="relative px-4 py-6 text-center sm:px-6 sm:py-8 lg:px-10 lg:py-10">
            <button
              type="button"
              aria-label="Ir para o início"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="mx-auto mb-3 block rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              <img
                src={aparencia?.logoUrl || logoCardGraf}
                alt="Logomarca CardGraf SG"
                className="h-20 w-20 rounded-3xl object-cover sm:h-24 sm:w-24 lg:h-28 lg:w-28"
              />
            </button>
            <h1
              className="font-black break-words"
              style={{
                fontSize: 'clamp(22px, calc(var(--cg-tamanho-titulo) + 10px), 48px)',
                lineHeight: 1.15,
              }}
            >
              {titulo}
            </h1>
            <p
              className="mx-auto mt-2 max-w-2xl break-words opacity-95"
              style={{ fontSize: 'var(--cg-tamanho-descricao)' }}
            >
              {texto}
            </p>
            {aparencia?.aviso && (
              <p className="cg-primaria mx-auto mt-3 w-fit max-w-full rounded-2xl px-4 py-2 text-sm font-bold break-words shadow">
                {aparencia.aviso}
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <a
                href="#catalogo"
                className="cg-primaria inline-block min-h-11 rounded-full px-5 py-2.5 font-bold shadow"
              >
                Ver catálogo e montar meu pedido
              </a>
              {/* Entrar visível no hero para todos, sem duplicar no menu:
                  visitante vai ao login; logado entra na área do perfil;
                  na prévia, bloqueia com pop-up. */}
              {!usuario && !somentePrevia ? (
                <button
                  type="button"
                  onClick={() => aoPedirLogin?.()}
                  className="inline-block min-h-11 rounded-full bg-white px-5 py-2.5 font-bold text-black shadow"
                >
                  Entrar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => (somentePrevia ? aoAcaoBloqueadaPrevia?.() : aoEntrarSistema?.())}
                  className="inline-block min-h-11 rounded-full bg-white px-5 py-2.5 font-bold text-black shadow"
                >
                  Entrar no sistema
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      <div id="catalogo" className="scroll-mt-24">
        <VisaoCliente
          usuario={usuario}
          produtos={produtos}
          personalizados={personalizados}
          abrirOrcamento={abrirOrcamento ?? (() => undefined)}
          carrinhoInicial={carrinhoInicial}
          aoMudarCarrinho={aoMudarCarrinho}
          aoPedirLogin={aoPedirLogin}
          mostrarCarrossel
          somentePrevia={somentePrevia}
          aoAcaoBloqueadaPrevia={aoAcaoBloqueadaPrevia}
          abaControlada={abaControlada}
          aoMudarAbaControlada={aoMudarAbaControlada}
          aoMudarQuantidadeCarrinho={aoMudarQuantidadeCarrinho}
          abrirPedidoId={abrirPedidoId}
          abrirPedidoNonce={abrirPedidoNonce}
          aoAtualizarUsuario={aoAtualizarUsuario}
        />
      </div>
    </div>
  );
}
