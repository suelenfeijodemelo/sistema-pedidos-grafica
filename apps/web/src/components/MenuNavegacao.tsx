import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { calcularPainelMenuMobile, type PainelMenuMobile } from '../utils/menu-mobile';

export interface ItemNavegacao {
  chave: string;
  rotulo: string;
  ativo?: boolean;
  aoEscolher: () => void;
}

/**
 * Navegação principal do topo — UM único conjunto de itens no DOM:
 * - celular: botão hambúrguer (3 listras SVG, alvo de 44px); os itens
 *   só aparecem ao tocar, num painel suspenso em coluna;
 * - tablet/notebook/PC/TV: os mesmos itens visíveis em linha.
 * A apresentação muda só por CSS (.cg-nav-principal em index.css).
 * Acessível: aria-label/expanded/controls no botão, fecha ao escolher
 * item, ao tocar fora e com Esc (devolvendo o foco ao botão); ao abrir,
 * o foco vai para o primeiro item.
 * No celular o painel é medido contra a viewport real
 * (utils/menu-mobile.ts) e o Sair fica no rodapé do painel, FORA da
 * área que rola: lista mais alta que a tela rola só nos itens, e o
 * Sair aparece sem rolar em todos os perfis logados. (A tentativa
 * anterior, Sair sticky no fim da lista, nasceu fora da tela porque
 * o painel passava do fim da viewport — reteste de 22/12/2026.)
 * O sino fica fora daqui, no canto do topo; o contato ("Fale por
 * WhatsApp") fica no rodapé, um único por tela.
 */
export function MenuNavegacao({ itens }: { itens: ItemNavegacao[] }) {
  const [aberto, setAberto] = useState(false);
  const [painel, setPainel] = useState<PainelMenuMobile | null>(null);
  const idMenu = useId();
  const botaoRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);

  // Mede o fim real do topo e limita o painel ao que cabe na
  // viewport; em telas >=768px a linha volta ao fluxo (sem medida).
  const medirPainel = useCallback(() => {
    if (window.innerWidth >= 768) {
      setPainel(null);
      return;
    }
    const topo = botaoRef.current?.closest('header');
    const fimDoTopo = topo ? topo.getBoundingClientRect().bottom : 0;
    setPainel(calcularPainelMenuMobile(fimDoTopo, window.innerHeight));
  }, []);

  useEffect(() => {
    if (!aberto) return;
    medirPainel();
    window.addEventListener('resize', medirPainel);
    window.addEventListener('orientationchange', medirPainel);
    return () => {
      window.removeEventListener('resize', medirPainel);
      window.removeEventListener('orientationchange', medirPainel);
    };
  }, [aberto, medirPainel]);

  // Fecha com Esc (foco volta ao botão) e ao tocar/clicar fora.
  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
        botaoRef.current?.focus();
      }
    };
    const aoApontar = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (!navRef.current?.contains(alvo) && !botaoRef.current?.contains(alvo)) {
        setAberto(false);
      }
    };
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('pointerdown', aoApontar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('pointerdown', aoApontar);
    };
  }, [aberto]);

  const alternar = () => {
    const proximo = !aberto;
    setAberto(proximo);
    if (proximo) {
      // Foco no primeiro item assim que o painel aparece (teclado/leitor).
      requestAnimationFrame(() => {
        navRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
      });
    }
  };

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        aria-label={aberto ? 'Fechar menu de navegação' : 'Abrir menu de navegação'}
        aria-expanded={aberto}
        aria-controls={idMenu}
        onClick={alternar}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:hidden"
      >
        {/* Hambúrguer: 3 listras em SVG (sem emoji/ícone de fonte). */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          className="h-6 w-6"
          aria-hidden="true"
        >
          <path d="M4 6h16" />
          <path d="M4 12h16" />
          <path d="M4 18h16" />
        </svg>
      </button>
      <nav
        ref={navRef}
        id={idMenu}
        aria-label="Navegação principal"
        // basis-full: no desktop os itens ocupam a linha de baixo do topo;
        // no celular o painel aberto é fixo e medido (ver index.css e
        // utils/menu-mobile.ts) para caber inteiro na viewport.
        style={
          aberto && painel ? { top: painel.topo, maxHeight: painel.alturaMaxima } : undefined
        }
        className={`cg-nav-principal cg-abas basis-full gap-2 pb-1 ${aberto ? 'cg-nav-aberta' : ''}`}
      >
        {/* Itens que rolam (só eles): lista mais alta que a tela não
            empurra o Sair para fora da vista. */}
        <div className="cg-nav-itens">
          {itens
            .filter((item) => item.chave !== 'sair')
            .map((item) => (
              <button
                key={item.chave}
                type="button"
                aria-current={item.ativo ? 'page' : undefined}
                onClick={() => {
                  setAberto(false);
                  item.aoEscolher();
                }}
                className={`flex min-h-11 shrink-0 items-center rounded-full px-4 py-2 text-left text-sm font-bold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:min-h-10 ${
                  item.ativo ? 'cg-primaria' : 'bg-white/10 text-white'
                }`}
              >
                {item.rotulo}
              </button>
            ))}
        </div>
        {/* Sair no rodapé do painel, fora da área que rola: visível
            sem rolar ao abrir o menu, em todos os perfis logados. */}
        {itens
          .filter((item) => item.chave === 'sair')
          .map((item) => (
            <button
              key={item.chave}
              type="button"
              onClick={() => {
                setAberto(false);
                item.aoEscolher();
              }}
              className="cg-nav-sair flex min-h-11 shrink-0 items-center rounded-full bg-white/10 px-4 py-2 text-left text-sm font-bold whitespace-nowrap text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:min-h-10"
            >
              {item.rotulo}
            </button>
          ))}
      </nav>
    </>
  );
}
