import type { Aparencia } from '../types';

/**
 * Banner do topo personalizado pela administradora, com animações
 * pré-definidas aplicadas à imagem/texto (deslizar, pulso, zoom, letreiro,
 * brilho). Sem banner configurado, não mostra nada.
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
          className="rounded-2xl px-4 py-2.5 text-center text-sm font-bold text-white shadow"
          style={{ background: aparencia.corPrimaria }}
          role="status"
        >
          {aparencia.aviso}
        </p>
      )}
      {temBanner && (
        <section
          className="relative overflow-hidden rounded-3xl text-white shadow"
          style={{
            background: `linear-gradient(120deg, ${aparencia.corTopo}, ${aparencia.corPrimaria})`,
          }}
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
            className={`relative px-5 py-6 text-center ${aparencia.bannerImagemUrl ? '' : classeAnimacao}`}
          >
            {aparencia.bannerTitulo && (
              <p className="text-xl font-black sm:text-2xl">{aparencia.bannerTitulo}</p>
            )}
            {aparencia.bannerTexto && (
              <p className="mt-1 text-sm opacity-95">{aparencia.bannerTexto}</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
