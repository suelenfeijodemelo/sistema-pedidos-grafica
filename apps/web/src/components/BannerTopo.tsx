import type { Aparencia } from '../types';

/**
 * Banner do topo personalizado pela administradora, com animações
 * pré-definidas aplicadas à imagem/texto (deslizar, pulso, zoom, letreiro,
 * brilho). Fundo = corBanner do tema. Sem banner configurado, não mostra nada.
 */
export function BannerTopo({ aparencia }: { aparencia: Aparencia | null }) {
  if (!aparencia) return null;
  const temBanner = aparencia.bannerTitulo || aparencia.bannerTexto || aparencia.bannerImagemUrl;
  if (!temBanner && !aparencia.aviso) return null;
  const classeAnimacao =
    {
      deslizar: 'animacao-deslizar',
      pulso: 'animacao-pulso',
      zoom: 'animacao-zoom',
      letreiro: 'animacao-letreiro',
      brilho: 'animacao-brilho',
      nenhuma: '',
    }[aparencia.bannerAnimacao] ?? '';
  return (
    <div className="space-y-2">
      {aparencia.aviso && (
        <p
          className="cg-primaria rounded-2xl px-4 py-2.5 text-center text-sm font-bold break-words shadow"
          role="status"
        >
          {aparencia.aviso}
        </p>
      )}
      {temBanner && (
        <section
          className={`cg-banner cg-banner-dimensionado relative overflow-hidden rounded-3xl shadow ${
            aparencia.bannerAlturaPx > 0 ? 'cg-banner-altura' : ''
          }`}
        >
          {aparencia.bannerImagemUrl && (
            <img
              src={aparencia.bannerImagemUrl}
              alt=""
              loading="lazy"
              className={`absolute inset-0 h-full w-full object-cover opacity-50 ${classeAnimacao}`}
            />
          )}
          <div
            className={`relative px-4 py-5 text-center sm:px-6 sm:py-7 lg:px-10 ${aparencia.bannerImagemUrl ? '' : classeAnimacao}`}
          >
            {aparencia.bannerTitulo && (
              <p
                className="font-black break-words"
                style={{
                  fontSize: 'clamp(18px, calc(var(--cg-tamanho-titulo) + 6px), 44px)',
                  lineHeight: 1.15,
                }}
              >
                {aparencia.bannerTitulo}
              </p>
            )}
            {aparencia.bannerTexto && (
              <p
                className="mt-1 break-words opacity-95"
                style={{ fontSize: 'var(--cg-tamanho-descricao)' }}
              >
                {aparencia.bannerTexto}
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
