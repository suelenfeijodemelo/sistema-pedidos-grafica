import { useEffect, useState } from 'react';
import { TextoTermos } from './Lgpd';
import { Botao, classeModal, classeModalFundo } from './ui';
import { configService } from '../services/cardgrafService';
import type { Aparencia, PontoRetirada } from '../types';
import { linkFaleConosco } from '../utils/format';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { ICONE_INSTALACAO_URL } from '../utils/identidade-atual';
import { normalizarAparencia } from '../utils/tema';

/**
 * Rodapé do sistema (todos os perfis, visitante, login e prévia):
 * colunas Institucional / Minha conta / Fale com a gente / Pagamento /
 * Entrega + linha final com logo, avisos e direitos.
 *
 * - TUDO vem da configuração editável pela administradora em
 *   Personalizar (aparencia.rodape, defaults em utils/tema.ts):
 *   títulos, links (rótulo + visível), textos, formas de pagamento,
 *   Instagram e cores (fundo/texto/título/link). Sem configuração
 *   salva, valem os padrões + campos legados (endereço/horário/entrega).
 * - O botão verde de WhatsApp (rótulo configurável) é o ÚNICO CTA de
 *   contato da tela; o número nunca é exibido, só vai no wa.me.
 * - Nenhum link morto: cada destino navega de verdade conforme o
 *   perfil (quem decide é o App, via callbacks); políticas e balcões
 *   abrem modal aqui mesmo. Na prévia do Personalizar (`inerte`), os
 *   cliques não navegam — é só a prévia visual do formulário.
 */
export interface AcoesRodape {
  aoIrInicio: () => void;
  aoMeusDados: () => void;
  aoPagamentos: () => void;
  aoMeusPedidos: () => void;
  aoCarrinho: () => void;
}

/** "@usuario" -> link + exibição com @ (aceita colar a URL também). */
function instagramDaConfig(valor: string): { exibicao: string; url: string } | null {
  const usuario = valor
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/\/$/, '')
    .trim();
  if (!usuario) return null;
  return { exibicao: `@${usuario}`, url: `https://www.instagram.com/${usuario}/` };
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
  const { identidade } = useIdentidade();
  const tema = normalizarAparencia(aparencia, identidade);
  const linkWhatsapp = linkFaleConosco(identidade);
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

  const r = tema.rodape;
  const instagram = r.mostrarInstagram ? instagramDaConfig(r.instagram || identidade.instagram) : null;
  const classeLink =
    'flex min-h-11 items-center gap-2 rounded-lg px-1 py-1 text-left font-medium opacity-90 transition hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2';
  const classeTitulo = 'mb-1 font-black tracking-wide uppercase';
  // Títulos acompanham o tamanho de descrição do tema (com piso legível).
  const estiloTitulo = {
    fontSize: 'clamp(13px, var(--cg-tamanho-descricao), 18px)',
    color: r.corTitulo,
  };
  const estiloLink = { color: r.corLink };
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
    <li key={rotulo}>
      <button type="button" className={classeLink} style={estiloLink} onClick={clicar(acao)}>
        {rotulo}
      </button>
    </li>
  );
  const tituloColuna = (titulo: string) =>
    titulo.trim() ? (
      <h2 className={classeTitulo} style={estiloTitulo}>
        {titulo}
      </h2>
    ) : null;
  const acaoInstitucional: Record<string, () => void> = {
    inicio: acoes.aoIrInicio,
    politicas: () => setModal('politicas'),
    balcoes: () => setModal('balcoes'),
  };
  const acaoMinhaConta: Record<string, () => void> = {
    meus_dados: acoes.aoMeusDados,
    pagamentos: acoes.aoPagamentos,
    meus_pedidos: acoes.aoMeusPedidos,
    carrinho: acoes.aoCarrinho,
  };

  return (
    <footer
      className={
        inerte
          ? // Prévia embutida no Personalizar: sem margem negativa do App.
            'cg-rodape rounded-3xl px-4 pt-6 pb-4 text-sm sm:px-5'
          : 'cg-rodape -mx-[clamp(0.75rem,2.5vw,2.5rem)] mt-auto px-[clamp(0.75rem,2.5vw,2.5rem)] pt-8 pb-5 text-sm sm:rounded-t-3xl'
      }
      style={{ backgroundColor: r.corFundo, color: r.corTexto }}
    >
      <nav
        aria-label="Links do rodapé"
        className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.4fr_1.2fr_1fr]"
      >
        <div>
          {tituloColuna(r.tituloInstitucional)}
          <ul>
            {r.linksInstitucional
              .filter((link) => link.visivel && link.rotulo.trim())
              .map((link) =>
                link.destino === 'fale_conosco' && linkWhatsapp ? (
                  <li key={link.destino}>
                    <a
                      href={linkWhatsapp}
                      target="_blank"
                      rel="noreferrer"
                      className={classeLink}
                      style={estiloLink}
                      onClick={impedirSeInerte}
                    >
                      {link.rotulo}
                    </a>
                  </li>
                ) : (
                  itemBotao(link.rotulo, acaoInstitucional[link.destino] ?? acoes.aoIrInicio)
                ),
              )}
          </ul>
        </div>

        <div>
          {tituloColuna(r.tituloMinhaConta)}
          <ul>
            {r.linksMinhaConta
              .filter((link) => link.visivel && link.rotulo.trim())
              .map((link) =>
                itemBotao(link.rotulo, acaoMinhaConta[link.destino] ?? acoes.aoMeusDados),
              )}
          </ul>
        </div>

        <div>
          {tituloColuna(r.tituloFale)}
          {r.textoFale.trim() && (
            <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
              <Icone desenho={iconeLocal} />
              <span>{r.textoFale}</span>
            </p>
          )}
          {r.endereco.trim() && (
            <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
              <Icone desenho={iconeLocal} />
              <span>{r.endereco}</span>
            </p>
          )}
          {r.horario.trim() && (
            <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
              <Icone desenho={iconeRelogio} />
              <span>{r.horario}</span>
            </p>
          )}
          {/* Único CTA de contato da tela; o número nunca é exibido. */}
          {r.rotuloWhatsapp.trim() && linkWhatsapp && (
            <a
              href={linkWhatsapp}
              target="_blank"
              rel="noreferrer"
              onClick={impedirSeInerte}
              aria-label={`${r.rotuloWhatsapp} (abre em nova aba)`}
              className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0e7c3e] px-4 py-2.5 font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <Icone desenho={iconeConversa} />
              {r.rotuloWhatsapp}
            </a>
          )}
          {instagram && (
            <p>
              <a
                href={instagram.url}
                target="_blank"
                rel="noreferrer"
                onClick={impedirSeInerte}
                aria-label={`Instagram: ${instagram.exibicao} (abre em nova aba)`}
                className={classeLink}
                style={estiloLink}
              >
                <Icone desenho={iconeInstagram} />
                {instagram.exibicao}
              </a>
            </p>
          )}
        </div>

        <div>
          {tituloColuna(r.tituloPagamento)}
          <ul className="flex flex-wrap gap-2 px-1 py-1" aria-label="Formas de pagamento aceitas">
            {r.formasPagamento
              .filter((forma) => forma.trim())
              .map((forma) => (
                <li
                  key={forma}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-semibold"
                  style={estiloSelo}
                >
                  <Icone desenho={ICONES_PAGAMENTO[forma] ?? iconeCaixa} rotulo={forma} />
                  {forma}
                </li>
              ))}
          </ul>
        </div>

        <div>
          {tituloColuna(r.tituloEntrega)}
          {r.textoEntrega.trim() && (
            <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
              <Icone desenho={iconeCaminhao} />
              <span>{r.textoEntrega}</span>
            </p>
          )}
          {r.textoPrazoEntrega.trim() && (
            <p className="flex items-start gap-2 px-1 py-1 font-medium opacity-90">
              <Icone desenho={iconeCaixa} />
              <span>{r.textoPrazoEntrega}</span>
            </p>
          )}
          {r.rotuloBalcoes.trim() && (
            <button
              type="button"
              className={classeLink}
              style={estiloLink}
              onClick={clicar(() => setModal('balcoes'))}
            >
              {r.rotuloBalcoes}
            </button>
          )}
        </div>
      </nav>

      <div
        className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 border-t pt-5"
        style={{ borderColor: 'color-mix(in srgb, currentColor 25%, transparent)' }}
      >
        <p className="flex items-center gap-2.5 font-black">
          <img
            src={tema.logoUrl || ICONE_INSTALACAO_URL}
            alt=""
            className="h-10 w-10 rounded-xl object-cover"
          />
          {r.nomeMarca.trim() && <span>{r.nomeMarca}</span>}
        </p>
        {[r.avisoPrazo, r.avisoImpressao].some((aviso) => aviso.trim()) && (
          <p className="min-w-0 flex-1 basis-64 font-medium opacity-90">
            {[r.avisoPrazo, r.avisoImpressao]
              .map((aviso) => aviso.trim())
              .filter(Boolean)
              .join(' ')}
          </p>
        )}
        {r.textoDireitos.trim() && (
          <p className="font-medium opacity-90">
            {r.textoDireitos.replaceAll('{ano}', String(new Date().getFullYear()))}
          </p>
        )}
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
                  Nenhum balcão/ponto de retirada cadastrado ainda.
                  {linkWhatsapp
                    ? ` Os pontos de retirada são a combinar pelo WhatsApp (botão “${r.rotuloWhatsapp || 'Fale por WhatsApp'}” no rodapé).`
                    : ' A retirada é combinada com a equipe no pedido.'}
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
