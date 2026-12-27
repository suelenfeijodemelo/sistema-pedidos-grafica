import { useEffect, useMemo, useRef, useState } from 'react';
import type { Aparencia, BannerVitrine, Produto, SecaoVitrine, SeloVitrine } from '../types';
import { rotuloArteProduto, rotuloPrecoProduto, seloFaixaProduto } from '../utils/format';
import { normalizarAparencia } from '../utils/tema';
import { useIdentidade } from '../contexts/IdentidadeContext';
import { ICONE_INSTALACAO_URL, identidadeAtual } from '../utils/identidade-atual';
import { cidadeUfIdentidade } from '@cardgraf/regras/identidade';
import { produtoDisponivel } from '../utils/carrinho';
import { SeloFaixaPreco, SeloIndisponivel } from './ui';
import { AcabamentosCatalogo } from './Acabamentos';

/**
 * Vitrine da página de início (identidade/tema da instalação):
 * faixa de mensagens no topo, carrossel de banners, selos de confiança,
 * categorias redondas e seções de produtos em rolagem lateral.
 * Tudo vem da aparência personalizada pela administradora
 * (aparencia.vitrine, normalizada em utils/tema.ts).
 * Regras mantidas: contato só no rodapé (nada de WhatsApp aqui, e nunca
 * número exibido); visitante só conclui logado (quem adiciona ao
 * carrinho/finaliza é a VisaoCliente); na prévia as ações bloqueiam.
 */

/** Quem prefere menos movimento não recebe rolagem/animação automática. */
function useMovimentoReduzido() {
  const [reduzido, setReduzido] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const consulta = window.matchMedia('(prefers-reduced-motion: reduce)');
    const aoMudar = () => setReduzido(consulta.matches);
    consulta.addEventListener('change', aoMudar);
    return () => consulta.removeEventListener('change', aoMudar);
  }, []);
  return reduzido;
}

/** Pausa trabalho fora da tela/aba oculta (performance no celular). */
function useNaTela<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [naTela, setNaTela] = useState(true);
  const [abaVisivel, setAbaVisivel] = useState(
    () => typeof document === 'undefined' || !document.hidden,
  );
  useEffect(() => {
    const elemento = ref.current;
    if (!elemento || typeof IntersectionObserver === 'undefined') return;
    const observador = new IntersectionObserver(
      (entradas) => setNaTela(entradas.some((e) => e.isIntersecting)),
      { threshold: 0.05 },
    );
    observador.observe(elemento);
    return () => observador.disconnect();
  }, []);
  useEffect(() => {
    const aoMudar = () => setAbaVisivel(!document.hidden);
    document.addEventListener('visibilitychange', aoMudar);
    return () => document.removeEventListener('visibilitychange', aoMudar);
  }, []);
  return { ref, visivel: naTela && abaVisivel };
}

/**
 * Arrastar com o mouse para rolar de lado (o dedo já rola nativamente
 * pelo overflow-x). Devolve se houve arrasto, para o clique no item
 * não disparar depois de arrastar.
 */
function useArrastarParaRolar() {
  const arrasto = useRef<{ x: number; rolagem: number; moveu: boolean } | null>(null);
  const suprimirClique = useRef(false);
  const [arrastando, setArrastando] = useState(false);
  const manipuladores = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      arrasto.current = { x: e.clientX, rolagem: e.currentTarget.scrollLeft, moveu: false };
      setArrastando(true);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const atual = arrasto.current;
      if (!atual) return;
      const delta = e.clientX - atual.x;
      if (Math.abs(delta) > 6) atual.moveu = true;
      if (atual.moveu) e.currentTarget.scrollLeft = atual.rolagem - delta;
    },
    onPointerUp: () => {
      if (arrasto.current?.moveu) suprimirClique.current = true;
      arrasto.current = null;
      setArrastando(false);
    },
    onPointerCancel: () => {
      arrasto.current = null;
      setArrastando(false);
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (suprimirClique.current) {
        suprimirClique.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
  return { manipuladores, arrastando };
}

const classeAnimacao = (animacao: BannerVitrine['animacao'] | SecaoVitrine['animacao']) =>
  animacao === 'nenhuma' ? '' : `cg-vitrine-anim-${animacao}`;

/**
 * Faixa fina escura no topo, com as mensagens rolando de lado em loop
 * contínuo. NÃO para ao clicar, tocar ou passar o mouse — só quem
 * prefere menos movimento (prefers-reduced-motion) vê a faixa parada.
 */
export function FaixaTopo({ aparencia }: { aparencia: Partial<Aparencia> | null | undefined }) {
  const vitrine = normalizarAparencia(aparencia).vitrine;
  if (!vitrine.faixaAtiva || vitrine.faixaMensagens.length === 0) return null;
  // Repete as mensagens até cada metade encher a tela (loop sem buraco
  // do celular à TV); a trilha anda exatamente -50% (ver index.css).
  const repeticoes = Math.max(2, Math.ceil(8 / vitrine.faixaMensagens.length));
  const metade = Array.from({ length: repeticoes }, () => vitrine.faixaMensagens).flat();
  const duracaoSegundos = Math.max(18, metade.length * 3.5);
  return (
    <div className="cg-faixa-topo" role="note" aria-label={vitrine.faixaMensagens.join('. ')}>
      <div
        className="cg-faixa-trilha"
        style={{ animationDuration: `${duracaoSegundos}s` }}
        aria-hidden="true"
      >
        {[0, 1].map((lado) => (
          <div key={lado} className="flex shrink-0 items-center">
            {metade.map((mensagem, i) => (
              <span key={`${lado}-${i}`} className="cg-faixa-mensagem">
                {mensagem}
                <span className="cg-faixa-separador" aria-hidden="true" />
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Banner legado (título/texto/imagem únicos) vira o banner da vitrine. */
function bannerLegado(aparencia: Aparencia): BannerVitrine {
  const identidade = identidadeAtual();
  const cidadeUf = cidadeUfIdentidade(identidade);
  const animacaoLegada: Record<string, BannerVitrine['animacao']> = {
    deslizar: 'deslizar',
    pulso: 'pulso',
    zoom: 'zoom',
    brilho: 'brilho',
    letreiro: 'rolagem',
    rolagem: 'rolagem',
  };
  return {
    id: 'banner-legado',
    titulo: aparencia.bannerTitulo || `Bem-vindo à ${identidade.shortName}`,
    texto:
      aparencia.bannerTexto ||
      `Gráfica online${cidadeUf ? ` em ${cidadeUf}` : ''}: cartões, sacolas, banners, adesivos e brindes personalizados. ` +
        'Monte seu carrinho aqui e conclua o pedido entrando na sua conta.',
    imagemUrl: aparencia.bannerImagemUrl,
    animacao: animacaoLegada[aparencia.bannerAnimacao] ?? 'nenhuma',
    ativa: true,
  };
}

/**
 * Carrossel de banners ativos da vitrine (setas, indicadores, arrastar
 * com dedo/mouse e avanço automático leve). Sem banners configurados,
 * usa o banner legado como único banner. A logo é clicável (início) e
 * os botões são "Ver catálogo" + Entrar/Entrar no sistema quando o
 * rótulo vem — o visitante já tem o Entrar no topo, sem duplicar.
 */
export function BannersVitrine({
  aparencia,
  logoUrl,
  aoEntrar,
  rotuloEntrar,
  somentePrevia = false,
  aoAcaoBloqueadaPrevia,
  aoVerCatalogo,
  aoIrInicio,
}: {
  aparencia: Partial<Aparencia> | null | undefined;
  logoUrl?: string;
  aoEntrar?: () => void;
  /** Sem rótulo, não mostra botão de entrar (visitante usa o do topo). */
  rotuloEntrar?: string;
  somentePrevia?: boolean;
  aoAcaoBloqueadaPrevia?: () => void;
  aoVerCatalogo?: () => void;
  aoIrInicio?: () => void;
}) {
  const { identidade } = useIdentidade();
  const normalizada = normalizarAparencia(aparencia, identidade);
  const banners = useMemo(() => {
    const configurados = normalizada.vitrine.banners;
    if (configurados.length === 0) return [bannerLegado(normalizada)];
    return configurados.filter((banner) => banner.ativa);
    // normalizada é recriada a cada render; as chaves abaixo bastam.
  }, [
    JSON.stringify(normalizada.vitrine.banners),
    normalizada.bannerTitulo,
    normalizada.bannerTexto,
    normalizada.bannerImagemUrl,
    normalizada.bannerAnimacao,
  ]);
  const [indice, setIndice] = useState(0);
  const [pausado, setPausado] = useState(false);
  const arrasto = useRef<{ x: number } | null>(null);
  const suprimirClique = useRef(false);
  const reduzido = useMovimentoReduzido();
  const { ref, visivel } = useNaTela<HTMLElement>();
  const total = banners.length;
  const atual = total === 0 ? 0 : Math.min(indice, total - 1);

  // Avanço automático calmo; pausa no hover/foco/arrasto, fora da tela,
  // aba oculta e com movimento reduzido.
  useEffect(() => {
    if (total <= 1 || pausado || reduzido || !visivel) return;
    const temporizador = window.setInterval(() => setIndice((i) => (i + 1) % total), 6000);
    return () => window.clearInterval(temporizador);
  }, [total, pausado, reduzido, visivel, atual]);

  if (total === 0) return null;
  const irPara = (novo: number) => setIndice(((novo % total) + total) % total);

  return (
    <section
      ref={ref}
      aria-label={`Destaques da ${identidade.shortName}`}
      aria-roledescription="carrossel"
      className="cg-banner-vitrine cg-banner-dimensionado relative overflow-hidden rounded-3xl shadow"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={() => setPausado(false)}
      onPointerDown={(e) => {
        arrasto.current = { x: e.clientX };
        setPausado(true);
      }}
      onPointerUp={(e) => {
        const inicio = arrasto.current?.x;
        arrasto.current = null;
        setPausado(false);
        if (inicio === undefined) return;
        const delta = e.clientX - inicio;
        if (Math.abs(delta) > 48) {
          // Arrastou: troca o banner e não dispara o clique do botão.
          suprimirClique.current = true;
          irPara(atual + (delta < 0 ? 1 : -1));
        }
      }}
      onPointerCancel={() => {
        arrasto.current = null;
        setPausado(false);
      }}
      onClickCapture={(e) => {
        if (suprimirClique.current) {
          suprimirClique.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div className="cg-banner-trilha" style={{ transform: `translateX(-${atual * 100}%)` }}>
        {banners.map((banner, i) => (
          <article
            key={banner.id}
            aria-hidden={i !== atual || undefined}
            className={`cg-banner cg-banner-slide relative shrink-0 overflow-hidden ${
              normalizada.bannerAlturaPx > 0 ? 'cg-banner-altura' : ''
            }`}
          >
            {banner.imagemUrl && (
              <img
                src={banner.imagemUrl}
                alt=""
                loading={i === 0 ? 'eager' : 'lazy'}
                decoding="async"
                draggable={false}
                className={`absolute inset-0 h-full w-full object-cover opacity-50 ${classeAnimacao(banner.animacao)}`}
              />
            )}
            <div
              className={`relative px-4 py-6 text-center sm:px-6 sm:py-8 lg:px-10 lg:py-10 ${
                banner.imagemUrl ? '' : classeAnimacao(banner.animacao)
              }`}
            >
              <button
                type="button"
                tabIndex={i === atual ? undefined : -1}
                aria-label={`${identidade.shortName} — ir para o início`}
                onClick={() =>
                  aoIrInicio ? aoIrInicio() : window.scrollTo({ top: 0, behavior: 'smooth' })
                }
                className="mx-auto mb-3 block rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              >
                <img
                  src={logoUrl || normalizada.logoUrl || ICONE_INSTALACAO_URL}
                  alt={`Logomarca ${identidade.shortName}`}
                  draggable={false}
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
                {banner.titulo || `Bem-vindo à ${identidade.shortName}`}
              </h1>
              {banner.texto && (
                <p
                  className="mx-auto mt-2 max-w-2xl break-words opacity-95"
                  style={{ fontSize: 'var(--cg-tamanho-descricao)' }}
                >
                  {banner.texto}
                </p>
              )}
              {i === 0 && normalizada.aviso && (
                <p className="cg-primaria mx-auto mt-3 w-fit max-w-full rounded-2xl px-4 py-2 text-sm font-bold break-words shadow">
                  {normalizada.aviso}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <a
                  href="#catalogo"
                  tabIndex={i === atual ? undefined : -1}
                  onClick={(e) => {
                    if (aoVerCatalogo) {
                      e.preventDefault();
                      aoVerCatalogo();
                    }
                  }}
                  className="cg-primaria inline-block min-h-11 rounded-full px-5 py-2.5 font-bold shadow"
                >
                  Ver catálogo
                </a>
                {rotuloEntrar && (
                  <button
                    type="button"
                    tabIndex={i === atual ? undefined : -1}
                    onClick={() => (somentePrevia ? aoAcaoBloqueadaPrevia?.() : aoEntrar?.())}
                    className="inline-block min-h-11 rounded-full bg-white px-5 py-2.5 font-bold text-black shadow"
                  >
                    {rotuloEntrar}
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>

      {total > 1 && (
        <>
          <button
            type="button"
            aria-label="Banner anterior"
            onClick={() => irPara(atual - 1)}
            className="cg-vitrine-seta left-2"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="m14 6-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Próximo banner"
            onClick={() => irPara(atual + 1)}
            className="cg-vitrine-seta right-2"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="m10 6 6 6-6 6" />
            </svg>
          </button>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {banners.map((banner, i) => (
              <button
                key={banner.id}
                type="button"
                aria-label={`Ir para o banner ${i + 1}`}
                aria-current={i === atual || undefined}
                onClick={() => irPara(i)}
                className={`h-2.5 rounded-full transition-all ${
                  i === atual ? 'w-7 bg-white' : 'w-2.5 bg-white/50'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

const ICONES_SELO: Record<SeloVitrine['icone'], React.ReactNode> = {
  entrega: (
    <>
      <path d="M3 7h11v9H3z" />
      <path d="M14 10h4l3 3v3h-7" />
      <circle cx="7" cy="18" r="1.8" />
      <circle cx="17.5" cy="18" r="1.8" />
    </>
  ),
  preco: (
    <>
      <path d="M12 3v18" />
      <path d="M16.5 6.5c-.8-1-2.4-1.5-4.5-1.5-2.8 0-4.5 1.3-4.5 3.2 0 4.4 9.3 2.3 9.3 6.3 0 2-2 3.5-4.8 3.5-2.2 0-4-.8-4.8-2" />
    </>
  ),
  seguranca: (
    <>
      <path d="M12 3l7 3v5c0 4.8-3 8.2-7 10-4-1.8-7-5.2-7-10V6z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  qualidade: (
    <>
      <circle cx="12" cy="10" r="6" />
      <path d="m9.5 10 2 2 3.5-3.5" />
      <path d="m8.5 15-1.5 6 5-2.5 5 2.5-1.5-6" />
    </>
  ),
};

/** Selos de confiança (entrega, preço, segurança, qualidade). */
export function SelosConfianca({
  aparencia,
}: {
  aparencia: Partial<Aparencia> | null | undefined;
}) {
  const { identidade } = useIdentidade();
  const vitrine = normalizarAparencia(aparencia, identidade).vitrine;
  const selos = vitrine.selos.filter((selo) => selo.ativa && (selo.titulo || selo.texto));
  if (!vitrine.selosAtivos || selos.length === 0) return null;
  return (
    <section aria-label={`Por que comprar na ${identidade.shortName}`}>
      <ul className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {selos.map((selo) => (
          <li
            key={selo.id}
            className="cg-card flex min-w-0 items-start gap-2.5 rounded-3xl p-3 shadow sm:p-4"
          >
            <span className="cg-selo-icone" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-6 w-6"
              >
                {ICONES_SELO[selo.icone]}
              </svg>
            </span>
            <span className="min-w-0">
              <strong className="block leading-tight break-words">{selo.titulo}</strong>
              <span className="cg-descricao block break-words">{selo.texto}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Categorias redondas: círculos com a imagem configurada, a foto do
 * primeiro produto da categoria ou a inicial. Setas + arrastar;
 * tocar filtra o catálogo só naquela categoria.
 */
export function CategoriasRedondas({
  produtos,
  aparencia,
  aoEscolherCategoria,
  categoriaSelecionada = '',
}: {
  produtos: Produto[];
  aparencia: Partial<Aparencia> | null | undefined;
  aoEscolherCategoria: (categoria: string) => void;
  categoriaSelecionada?: string;
}) {
  const vitrine = normalizarAparencia(aparencia).vitrine;
  const rolagemRef = useRef<HTMLDivElement>(null);
  const { manipuladores, arrastando } = useArrastarParaRolar();

  const categorias = useMemo(() => {
    const reais = [...new Set(produtos.map((p) => p.category).filter(Boolean))].sort();
    const configuradas = vitrine.categorias.filter((c) => c.ativa && reais.includes(c.categoria));
    // Sem configuração: todas as categorias reais. Com configuração:
    // só as escolhidas pela administradora, na ordem dela.
    const base =
      vitrine.categorias.length === 0
        ? reais.map((categoria) => ({ categoria, imagemUrl: '' }))
        : configuradas;
    return base.map(({ categoria, imagemUrl }) => ({
      categoria,
      imagemUrl:
        imagemUrl || produtos.find((p) => p.category === categoria && p.photoUrl)?.photoUrl || '',
    }));
  }, [produtos, JSON.stringify(vitrine.categorias)]);

  if (!vitrine.categoriasRedondasAtiva || categorias.length === 0) return null;
  const rolar = (sentido: 1 | -1) =>
    rolagemRef.current?.scrollBy({ left: sentido * 320, behavior: 'smooth' });

  return (
    <section aria-label="Categorias" className="relative min-w-0">
      <h2 className="cg-titulo mb-2">Categorias</h2>
      <div
        ref={rolagemRef}
        {...manipuladores}
        className={`cg-vitrine-rolagem flex gap-3 px-1 py-1 select-none sm:gap-4 ${
          arrastando ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {categorias.map(({ categoria, imagemUrl }) => {
          const selecionada = categoriaSelecionada === categoria;
          return (
            <button
              key={categoria}
              type="button"
              aria-pressed={selecionada}
              onClick={() => aoEscolherCategoria(selecionada ? '' : categoria)}
              className="group flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primaria)] sm:w-24"
            >
              <span
                className={`cg-categoria-circulo ${selecionada ? 'cg-categoria-selecionada' : ''}`}
              >
                {imagemUrl ? (
                  <img
                    src={imagemUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="h-full w-full rounded-full object-cover"
                  />
                ) : (
                  <span aria-hidden="true" className="text-2xl font-black">
                    {categoria.trim().charAt(0).toUpperCase()}
                  </span>
                )}
              </span>
              <span
                className={`w-full text-center text-xs leading-tight font-bold break-words sm:text-sm ${
                  selecionada ? 'cg-texto-primaria' : ''
                }`}
              >
                {categoria}
              </span>
            </button>
          );
        })}
      </div>
      {categorias.length > 4 && (
        <>
          <button
            type="button"
            aria-label="Categorias anteriores"
            onClick={() => rolar(-1)}
            className="cg-vitrine-seta cg-vitrine-seta-clara left-0"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="m14 6-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Próximas categorias"
            onClick={() => rolar(1)}
            className="cg-vitrine-seta cg-vitrine-seta-clara right-0"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="m10 6 6 6-6 6" />
            </svg>
          </button>
        </>
      )}
    </section>
  );
}

function CartaoProdutoVitrine({
  produto,
  aoEscolher,
  decorativo,
  animacao,
}: {
  produto: Produto;
  aoEscolher: (produto: Produto) => void;
  decorativo: boolean;
  animacao: SecaoVitrine['animacao'];
}) {
  const disponivel = produtoDisponivel(produto);
  const conteudo = (
    <>
      {produto.photoUrl ? (
        <img
          loading="lazy"
          decoding="async"
          draggable={false}
          src={produto.photoUrl}
          alt=""
          className={`h-28 w-full object-cover sm:h-32 lg:h-36 ${disponivel ? '' : 'opacity-50 grayscale'}`}
        />
      ) : (
        <div
          className={`flex h-28 items-center justify-center cg-painel text-4xl sm:h-32 lg:h-36 ${disponivel ? '' : 'opacity-50 grayscale'}`}
        >
          📦
        </div>
      )}
      <span className="block p-3">
        <span className="cg-descricao block font-bold uppercase">{produto.category}</span>
        <span className="cg-titulo block truncate">{produto.name}</span>
        {!disponivel && (
          <span className="mt-1 block">
            <SeloIndisponivel />
          </span>
        )}
        <strong className={`cg-texto-primaria block ${disponivel ? '' : 'opacity-50'}`}>
          {rotuloPrecoProduto(produto)}
        </strong>
        <SeloFaixaPreco texto={seloFaixaProduto(produto)} />
        <span className="cg-descricao block">{rotuloArteProduto(produto.artFeeCents ?? 4000)}</span>
        <AcabamentosCatalogo produto={produto} />
      </span>
    </>
  );
  const classe = `cg-card block w-[clamp(10rem,42vw,15rem)] overflow-hidden rounded-3xl text-left shadow sm:w-[clamp(11rem,26vw,15rem)] 2xl:w-64 ${classeAnimacao(animacao)} ${disponivel ? 'transition hover:shadow-lg' : 'opacity-75'}`;
  return (
    <div className="shrink-0 pr-3" aria-hidden={decorativo || undefined}>
      {disponivel ? (
        <button
          type="button"
          tabIndex={decorativo ? -1 : undefined}
          onClick={() => aoEscolher(produto)}
          aria-label={`Adicionar ${produto.name} ao carrinho`}
          className={classe}
        >
          {conteudo}
        </button>
      ) : (
        <article aria-label={`${produto.name} indisponível`} className={classe}>
          {conteudo}
        </article>
      )}
    </div>
  );
}

/**
 * Uma seção da vitrine. Com animação "rolagem", anda sozinha na direção
 * escolhida em loop contínuo (requestAnimationFrame + scrollLeft, com o
 * conteúdo duplicado): NÃO para no hover/toque/clique — só acompanha o
 * arrasto e retoma depois; setas rolam e a automática continua.
 * Deslizar/pulso/zoom/brilho são animações leves nos cartões (rolagem
 * manual); "nenhuma" é manual pura. Movimento reduzido: sem automática.
 */
function SecaoRolavel({
  secao,
  produtosDaSecao,
  aoEscolherProduto,
}: {
  secao: SecaoVitrine;
  produtosDaSecao: Produto[];
  aoEscolherProduto: (produto: Produto) => void;
}) {
  const reduzido = useMovimentoReduzido();
  const { ref, visivel } = useNaTela<HTMLDivElement>();
  const { manipuladores, arrastando } = useArrastarParaRolar();
  const automatica = secao.animacao === 'rolagem' && !reduzido && produtosDaSecao.length > 1;
  // Pausa curta só durante arrasto/seta (acompanhar a mão); hover,
  // toque sem arrastar e clique nunca param a rolagem.
  const pausaAteRef = useRef(0);
  const tocandoRef = useRef(false);

  // Repete até cada metade encher a tela: o loop não mostra buraco.
  const repeticoes = Math.max(1, Math.ceil(8 / produtosDaSecao.length));
  const metade = Array.from({ length: repeticoes }, () => produtosDaSecao).flat();

  useEffect(() => {
    const elemento = ref.current;
    if (!elemento || !automatica || !visivel) return;
    let quadro = 0;
    let anterior = performance.now();
    const passo = (agora: number) => {
      const deltaSegundos = Math.min(0.05, (agora - anterior) / 1000);
      anterior = agora;
      if (!tocandoRef.current && agora >= pausaAteRef.current) {
        const metadeLargura = elemento.scrollWidth / 2;
        if (metadeLargura > elemento.clientWidth) {
          const velocidade = 42; // px/s: calma, sem enjoar
          let proxima =
            elemento.scrollLeft +
            (secao.direcao === 'direita' ? -velocidade : velocidade) * deltaSegundos;
          // Loop sem emenda: volta exatamente uma metade.
          if (proxima >= metadeLargura) proxima -= metadeLargura;
          if (proxima < 0) proxima += metadeLargura;
          elemento.scrollLeft = proxima;
        }
      }
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [automatica, visivel, secao.direcao, ref]);

  // Direção "direita" começa no fim da primeira metade p/ ter para onde ir.
  useEffect(() => {
    const elemento = ref.current;
    if (elemento && automatica && secao.direcao === 'direita' && elemento.scrollLeft === 0) {
      elemento.scrollLeft = elemento.scrollWidth / 2;
    }
  }, [automatica, secao.direcao, ref]);

  const rolarComSeta = (sentido: 1 | -1) => {
    const elemento = ref.current;
    if (!elemento) return;
    pausaAteRef.current = performance.now() + 650;
    elemento.scrollBy({
      left: sentido * Math.max(240, elemento.clientWidth * 0.7),
      behavior: 'smooth',
    });
  };

  const lista = automatica ? [...metade, ...metade] : produtosDaSecao;
  return (
    <section aria-label={secao.titulo} className="relative min-w-0">
      <h2 className="cg-titulo mb-2">{secao.titulo}</h2>
      <div
        ref={ref}
        {...manipuladores}
        onPointerDown={(e) => {
          tocandoRef.current = true;
          manipuladores.onPointerDown(e);
        }}
        onPointerUp={() => {
          tocandoRef.current = false;
          pausaAteRef.current = performance.now() + 350;
          manipuladores.onPointerUp();
        }}
        onPointerCancel={() => {
          // O navegador assumiu a rolagem do dedo: espera a mão sair
          // antes de a automática retomar (sem brigar com o arrasto).
          tocandoRef.current = false;
          pausaAteRef.current = performance.now() + 1200;
          manipuladores.onPointerCancel();
        }}
        className={`cg-vitrine-rolagem cg-carrossel-mascara flex py-1 select-none ${
          arrastando ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {lista.map((produto, i) => (
          <CartaoProdutoVitrine
            key={`${i}-${produto.id}`}
            produto={produto}
            aoEscolher={aoEscolherProduto}
            decorativo={automatica && i >= metade.length}
            animacao={secao.animacao === 'rolagem' ? 'nenhuma' : secao.animacao}
          />
        ))}
      </div>
      <button
        type="button"
        aria-label={`Rolar ${secao.titulo} para a esquerda`}
        onClick={() => rolarComSeta(-1)}
        className="cg-vitrine-seta cg-vitrine-seta-clara left-0"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path d="m14 6-6 6 6 6" />
        </svg>
      </button>
      <button
        type="button"
        aria-label={`Rolar ${secao.titulo} para a direita`}
        onClick={() => rolarComSeta(1)}
        className="cg-vitrine-seta cg-vitrine-seta-clara right-0"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path d="m10 6 6 6-6 6" />
        </svg>
      </button>
    </section>
  );
}

/**
 * Seções de produtos ativas, na ordem configurada (produtos pelos ids,
 * na ordem, só os que existem, até a quantidade). Sem nenhuma seção
 * configurada, mostra a padrão "Nossos produtos" com todos.
 * Tocar num produto adiciona ao carrinho (quem chama decide; na prévia
 * a ação bloqueia com pop-up).
 */
export function SecoesVitrine({
  produtos,
  aparencia,
  aoEscolherProduto,
}: {
  produtos: Produto[];
  aparencia: Partial<Aparencia> | null | undefined;
  aoEscolherProduto: (produto: Produto) => void;
}) {
  const vitrine = normalizarAparencia(aparencia).vitrine;
  if (produtos.length === 0) return null;
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const secoes: SecaoVitrine[] =
    vitrine.secoes.length === 0
      ? [
          {
            id: 'secao-padrao',
            titulo: 'Nossos produtos',
            produtoIds: produtos.map((p) => p.id),
            direcao: 'esquerda',
            animacao: 'rolagem',
            quantidade: produtos.length,
            ativa: true,
          },
        ]
      : vitrine.secoes.filter((secao) => secao.ativa);
  const resolvidas = secoes
    .map((secao) => ({
      secao,
      produtosDaSecao: secao.produtoIds
        .map((id) => porId.get(id))
        .filter((p): p is Produto => !!p)
        .slice(0, secao.quantidade),
    }))
    .filter(({ produtosDaSecao }) => produtosDaSecao.length > 0);
  if (resolvidas.length === 0) return null;
  return (
    <div className="space-y-4">
      {resolvidas.map(({ secao, produtosDaSecao }) => (
        <SecaoRolavel
          key={secao.id}
          secao={secao}
          produtosDaSecao={produtosDaSecao}
          aoEscolherProduto={aoEscolherProduto}
        />
      ))}
    </div>
  );
}
