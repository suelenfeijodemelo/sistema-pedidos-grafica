import { useEffect, useState } from 'react';
import { TextoTermos } from './Lgpd';
import { Botao, classeModal, classeModalFundo } from './ui';
import { configService } from '../services/cardgrafService';
import type { Aparencia, PontoRetirada } from '../types';
import { FORMAS_PAGAMENTO, LINK_FALE_CONOSCO } from '../utils/format';
import { normalizarAparencia } from '../utils/tema';
import logoCardGraf from '../assets/logo-cardgraf.svg';

/**
 * Rodapé do sistema (todos os perfis, visitante, login e prévia):
 * colunas Institucional / Minha conta / Fale com a gente / Pagamento /
 * Entrega + linha final com logo, aviso de prazo/pagamento e ©.
 *
 * - Cores pelo tema modular: fundo = corRodape da adm; o texto vira
 *   branco ou preto conforme o contraste com essa cor (rodapé claro
 *   escolhido pela adm não fica ilegível).
 * - O botão verde "Fale por WhatsApp" é o ÚNICO CTA de contato da tela
 *   (número nunca exibido, só no wa.me). O link de texto "Fale conosco"
 *   da coluna Institucional é o item de menu pedido no rodapé.
 * - Nenhum link morto: cada item navega de verdade conforme o perfil
 *   (quem decide o destino é o App, via callbacks); políticas e balcões
 *   abrem modal aqui mesmo. Na prévia do Personalizar (`inerte`), os
 *   cliques não navegam — é só a prévia visual do formulário.
 * - Formas de pagamento = as que o sistema aceita de verdade
 *   (FORMAS_PAGAMENTO do formulário de pedido, sem "A combinar", que
 *   não é forma de pagamento), com ícones vetoriais genéricos próprios.
 */
export interface AcoesRodape {
  aoIrInicio: () => void;
  aoMeusDados: () => void;
  aoPagamentos: () => void;
  aoMeusPedidos: () => void;
  aoCarrinho: () => void;
}

const LINK_INSTAGRAM = 'https://www.instagram.com/cardgrafsg/';

/** Preto ou branco, o que contrastar melhor com a cor do rodapé. */
function corTextoContraste(hex: string): string {
  const valor = hex.replace('#', '');
  const canal = (i: number) => {
    const c = parseInt(valor.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminancia = 0.2126 * canal(0) + 0.7152 * canal(2) + 0.0722 * canal(4);
  return luminancia > 0.35 ? '#111111' : '#ffffff';
}

/** Ícones SVG genéricos próprios (sem copiar marca de ninguém). */
function Icone({ desenho, rotulo }: { desenho: React.ReactNode; rotulo?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={rotulo ? undefined : true}
      role={rotulo ? 'img' : undefined}
      aria-label={rotulo}
    >
      {desenho}
    </svg>
  );
}

const ICONES_PAGAMENTO: Record<string, React.ReactNode> = {
  // Pix: losango genérico (não é o logo oficial).
  Pix: (
    <>
      <path d="M12 3l6 9-6 9-6-9z" />
      <path d="M12 8.5L15 12l-3 3.5L9 12z" />
    </>
  ),
  Dinheiro: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  'Cartão de crédito': (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <path d="M2.5 10h19" />
    </>
  ),
  'Cartão de débito': (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <path d="M2.5 10h19M6 15h4" />
    </>
  ),
  // Transferência: setas de ida e volta.
  Transferência: (
    <>
      <path d="M4 8h13M13 4l4 4-4 4" />
      <path d="M20 16H7M11 12l-4 4 4 4" />
    </>
  ),
  // Boleto: código de barras genérico.
  Boleto: <path d="M4 5v14M8 5v14M11 5v14M14.5 5v14M17 5v14M20 5v14" />,
};

const iconeInstagram = (
  <>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" stroke="none" />
  </>
);
const iconeConversa = (
  <>
    <path d="M21 12a8 8 0 0 1-8 8H4l2.3-2.9A8 8 0 1 1 21 12z" />
    <path d="M8.5 11h.01M12 11h.01M15.5 11h.01" strokeWidth="2.6" />
  </>
);
const iconeLocal = (
  <>
    <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.6" />
  </>
);
const iconeRelogio = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </>
);
const iconeCaminhao = (
  <>
    <path d="M2.5 6h12v11h-12zM14.5 10h4l3 3.5V17h-7" />
    <circle cx="6.5" cy="17.5" r="1.8" />
    <circle cx="17.5" cy="17.5" r="1.8" />
  </>
);
const iconeCaixa = (
  <>
    <path d="M3 8l9-4.5L21 8v8l-9 4.5L3 16z" />
    <path d="M3 8l9 4.5L21 8M12 12.5V20" />
  </>
);

type ModalRodape = 'politicas' | 'balcoes' | null;

export function Rodape({
  aparencia,
  acoes,
  inerte = false,
}: {
  aparencia: Aparencia | null;
  acoes: AcoesRodape;
  /** Prévia do Personalizar: mostra igual, mas clique não navega. */
  inerte?: boolean;
}) {
  const tema = normalizarAparencia(aparencia);
  const [modal, setModal] = useState<ModalRodape>(null);
  const [pontos, setPontos] = useState<PontoRetirada[] | null>(null);
  const [erroPontos, setErroPontos] = useState('');

  // Balcões: busca só ao abrir o modal (pontos ativos são públicos).
  useEffect(() => {
    if (modal !== 'balcoes' || pontos !== null) return;
    let ativo = true;
    configService
      .pontosRetirada()
      .then((r) => {
        if (ativo) setPontos(r.pickupPoints.filter((p) => p.active));
      })
      .catch(() => {
        if (ativo) setErroPontos('Não foi possível carregar os pontos de retirada agora.');
      });
    return () => {
      ativo = false;
    };
  }, [modal, pontos]);

  useEffect(() => {
    if (!modal) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal(null);
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [modal]);

  const texto = corTextoContraste(tema.corRodape);
  const classeLink =
    'flex min-h-11 items-center gap-2 rounded-lg px-1 py-1 text-left font-medium opacity-90 transition hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2';
  const classeTitulo = 'mb-1 font-black tracking-wide uppercase';
  // Títulos acompanham o tamanho de descrição do tema (com piso legível).
  const estiloTitulo = { fontSize: 'clamp(13px, var(--cg-tamanho-descricao), 18px)' };
  const estiloSelo = {
    borderColor: 'color-mix(in srgb, currentColor 35%, transparent)',
    background: 'color-mix(in srgb, currentColor 10%, transparent)',
  };
  const clicar = (acao: () => void) => () => {
    if (!inerte) acao();
  };
  const impedirSeInerte = (e: React.MouseEvent) => {
    if (inerte) e.preventDefault();
  };

  const itemBotao = (rotulo: string, acao: () => void) => (
    <li>
      <button type="button" className={classeLink} onClick={clicar(acao)}>
        {rotulo}
      </button>
    </li>
  );

  return (
    <footer
      className={
        inerte
          ? // Prévia embutida no Personalizar: sem margem negativa do App.
            'cg-rodape rounded-3xl px-4 pt-6 pb-4 text-sm sm:px-5'
          : 'cg-rodape -mx-[clamp(0.75rem,2.5vw,2.5rem)] mt-auto px-[clamp(0.75rem,2.5vw,2.5rem)] pt-8 pb-5 text-sm sm:rounded-t-3xl'
      }
      style={{ color: texto }}
    >
      <nav
        aria-label="Links do rodapé"
        className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_1.2fr_1fr]"
      >
        <div>
          <h2 className={classeTitulo} style={estiloTitulo}>
            Institucional
          </h2>
          <ul>
            {itemBotao('Início', acoes.aoIrInicio)}
            <li>
              <a
                href={LINK_FALE_CONOSCO}
                target="_blank"
                rel="noreferrer"
                className={classeLink}
                onClick={impedirSeInerte}
              >
                Fale conosco
              </a>
            </li>
            {itemBotao('Políticas de uso e privacidade', () => setModal('politicas'))}
            {itemBotao('Balcões / pontos de retirada', () => setModal('balcoes'))}
          </ul>
        </div>

        <div>
          <h2 className={classeTitulo} style={estiloTitulo}>
            Minha conta
          </h2>
          <ul>
            {itemBotao('Meus dados', acoes.aoMeusDados)}
            {itemBotao('Pagamentos', acoes.aoPagamentos)}
            {itemBotao('Meus pedidos', acoes.aoMeusPedidos)}
            {itemBotao('Carrinho', acoes.aoCarrinho)}
          </ul>
        </div>

        <div>
          <h2 className={classeTitulo} style={estiloTitulo}>
            Fale com a gente
          </h2>
          <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
            <Icone desenho={iconeLocal} />
            <span>{tema.rodapeEndereco || 'Gráfica online • Recife/PE'}</span>
          </p>
          {tema.rodapeHorario && (
            <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
              <Icone desenho={iconeRelogio} />
              <span>{tema.rodapeHorario}</span>
            </p>
          )}
          {/* Único CTA de contato da tela; o número nunca é exibido. */}
          <a
            href={LINK_FALE_CONOSCO}
            target="_blank"
            rel="noreferrer"
            onClick={impedirSeInerte}
            aria-label="Fale por WhatsApp (abre em nova aba)"
            className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0e7c3e] px-4 py-2.5 font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <Icone desenho={iconeConversa} />
            Fale por WhatsApp
          </a>
          <p>
            <a
              href={LINK_INSTAGRAM}
              target="_blank"
              rel="noreferrer"
              onClick={impedirSeInerte}
              aria-label="Instagram da CardGraf SG: @cardgrafsg (abre em nova aba)"
              className={classeLink}
            >
              <Icone desenho={iconeInstagram} />
              @cardgrafsg
            </a>
          </p>
        </div>

        <div>
          <h2 className={classeTitulo} style={estiloTitulo}>
            Pagamento
          </h2>
          <ul className="flex flex-wrap gap-2 px-1 py-1" aria-label="Formas de pagamento aceitas">
            {FORMAS_PAGAMENTO.filter((forma) => forma !== 'A combinar').map((forma) => (
              <li
                key={forma}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-semibold"
                style={estiloSelo}
              >
                <Icone desenho={ICONES_PAGAMENTO[forma]} rotulo={forma} />
                {forma}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className={classeTitulo} style={estiloTitulo}>
            Entrega
          </h2>
          <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
            <Icone desenho={iconeCaminhao} />
            <span>
              {tema.rodapeTextoEntrega ||
                'Entrega no endereço informado no pedido ou retirada em um balcão/ponto de retirada.'}
            </span>
          </p>
          <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
            <Icone desenho={iconeCaixa} />
            <span>O prazo de produção conta após a aprovação da arte.</span>
          </p>
          <button type="button" className={classeLink} onClick={clicar(() => setModal('balcoes'))}>
            Ver balcões / pontos de retirada
          </button>
        </div>
      </nav>

      <div
        className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 border-t pt-5"
        style={{ borderColor: 'color-mix(in srgb, currentColor 25%, transparent)' }}
      >
        <p className="flex items-center gap-2.5 font-black">
          <img
            src={tema.logoUrl || logoCardGraf}
            alt=""
            className="h-10 w-10 rounded-xl object-cover"
          />
          <span>
            CARD <span className="cg-texto-primaria">GRAF</span>{' '}
            <span style={{ color: 'var(--cg-secundaria)' }}>SG</span>
          </span>
        </p>
        <p className="min-w-0 flex-1 basis-64 font-medium opacity-90">
          O prazo de produção conta após a aprovação da arte. O pedido só é colocado para impressão
          após o pagamento de no mínimo 50% do valor total.
        </p>
        <p className="font-medium opacity-90">© {new Date().getFullYear()} CardGraf SG</p>
      </div>

      {modal === 'politicas' && (
        <div
          className={`${classeModalFundo} z-[70] items-center bg-black/60`}
          role="dialog"
          aria-modal="true"
          aria-label="Políticas de uso e privacidade"
        >
          <div
            className={`${classeModal('lg')} cg-modal-coluna cg-card rounded-3xl p-5 shadow-xl sm:p-6`}
          >
            <h2 className="cg-titulo mb-3 shrink-0">Políticas de uso e privacidade</h2>
            <TextoTermos />
            <Botao
              type="button"
              className="mt-4 w-full shrink-0 py-3"
              onClick={() => setModal(null)}
              autoFocus
            >
              Fechar
            </Botao>
          </div>
        </div>
      )}

      {modal === 'balcoes' && (
        <div
          className={`${classeModalFundo} z-[70] items-center bg-black/60`}
          role="dialog"
          aria-modal="true"
          aria-label="Balcões e pontos de retirada"
        >
          <div
            className={`${classeModal('md')} cg-modal-coluna cg-card rounded-3xl p-5 shadow-xl sm:p-6`}
          >
            <h2 className="cg-titulo mb-3 shrink-0">Balcões / pontos de retirada</h2>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
              {erroPontos && <p className="cg-descricao">{erroPontos}</p>}
              {!erroPontos && pontos === null && (
                <p className="cg-descricao">Carregando pontos de retirada...</p>
              )}
              {pontos !== null && pontos.length === 0 && (
                <p className="cg-descricao">
                  Nenhum balcão/ponto de retirada cadastrado ainda: os pontos de retirada são a
                  combinar pelo WhatsApp (botão “Fale por WhatsApp” no rodapé).
                </p>
              )}
              {pontos?.map((ponto) => (
                <article key={ponto.id} className="cg-painel rounded-2xl p-4">
                  <h3 className="font-bold">{ponto.name}</h3>
                  {ponto.address && <p className="cg-descricao">{ponto.address}</p>}
                  {ponto.notes && <p className="cg-descricao">{ponto.notes}</p>}
                </article>
              ))}
            </div>
            <Botao
              type="button"
              className="mt-4 w-full shrink-0 py-3"
              onClick={() => setModal(null)}
              autoFocus
            >
              Fechar
            </Botao>
          </div>
        </div>
      )}
    </footer>
  );
}
