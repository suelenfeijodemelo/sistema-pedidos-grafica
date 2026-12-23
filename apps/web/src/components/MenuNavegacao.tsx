import { useEffect, useId, useRef, useState } from 'react';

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
 * O sino fica fora daqui, no canto do topo; o contato ("Fale por
 * WhatsApp") fica no rodapé, um único por tela.
 */
export function MenuNavegacao({ itens }: { itens: ItemNavegacao[] }) {
  const [aberto, setAberto] = useState(false);
  const idMenu = useId();
  const botaoRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);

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
        // no celular o painel aberto é absoluto (ver index.css).
        className={`cg-nav-principal cg-abas basis-full gap-2 pb-1 ${aberto ? 'cg-nav-aberta' : ''}`}
      >
        {itens.map((item) => (
          <button
            key={item.chave}
            type="button"
            aria-current={item.ativo ? 'page' : undefined}
            onClick={() => {
              setAberto(false);
              item.aoEscolher();
            }}
            className={`flex min-h-11 shrink-0 items-center rounded-full px-4 py-2 text-left text-sm font-bold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:min-h-10 ${item.chave === 'sair' ? 'cg-nav-sair ' : ''}${
              item.ativo ? 'cg-primaria' : 'bg-white/10 text-white'
            }`}
          >
            {item.rotulo}
          </button>
        ))}
      </nav>
    </>
  );
}
