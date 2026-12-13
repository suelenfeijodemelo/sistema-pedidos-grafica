import { VisaoCliente } from './VisaoCliente';
import type { Aparencia, Produto } from '../types';
import logoCardGraf from '../assets/logo-cardgraf.svg';

/**
 * Tela de boas-vindas do visitante (sem login): apresentação da gráfica
 * com a personalização da administradora (logo, banner, cores/tema),
 * carrossel de produtos deslizando e o catálogo completo logo abaixo.
 * Dá para montar o carrinho sem conta; concluir o pedido pede
 * login/cadastro sem perder os itens (ver VisaoCliente/App).
 * Sem botão "Fale conosco" aqui: o único da tela fica no topo (App).
 */
export function BoasVindas({
  produtos,
  aparencia,
  carrinhoInicial,
  aoMudarCarrinho,
  aoPedirLogin,
}: {
  produtos: Produto[];
  aparencia: Aparencia | null;
  carrinhoInicial: number[];
  aoMudarCarrinho: (ids: number[]) => void;
  aoPedirLogin: () => void;
}) {
  const titulo = aparencia?.bannerTitulo || 'Bem-vindo à CardGraf SG';
  const texto =
    aparencia?.bannerTexto ||
    'Gráfica online em Recife: cartões, sacolas, banners, adesivos e brindes personalizados. ' +
      'Monte seu carrinho aqui e conclua o pedido entrando na sua conta.';
  return (
    <div className="space-y-4">
      <section className="cg-banner relative overflow-hidden rounded-3xl shadow">
        {aparencia?.bannerImagemUrl && (
          <img
            src={aparencia.bannerImagemUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover opacity-50"
          />
        )}
        <div className="relative px-4 py-6 text-center sm:px-6 sm:py-8 lg:px-10 lg:py-10">
          <img
            src={aparencia?.logoUrl || logoCardGraf}
            alt="Logomarca CardGraf SG"
            className="mx-auto mb-3 h-20 w-20 rounded-3xl object-cover sm:h-24 sm:w-24 lg:h-28 lg:w-28"
          />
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
          <a
            href="#catalogo"
            className="cg-primaria mt-4 inline-block rounded-full px-5 py-2.5 font-bold shadow"
          >
            Ver catálogo e montar meu pedido
          </a>
        </div>
      </section>

      <div id="catalogo" className="scroll-mt-24">
        <VisaoCliente
          usuario={null}
          produtos={produtos}
          personalizados={[]}
          abrirOrcamento={() => undefined}
          carrinhoInicial={carrinhoInicial}
          aoMudarCarrinho={aoMudarCarrinho}
          aoPedirLogin={aoPedirLogin}
          mostrarCarrossel
        />
      </div>
    </div>
  );
}
