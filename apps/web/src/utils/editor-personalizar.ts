/**
 * Geometria do editor visual do Personalizar (Fase 4, Rodada 4A).
 *
 * Desktop: prévia central + painel lateral lado a lado, sem passar da
 * largura disponível. Celular: prévia em cima e painel abaixo, largura
 * total — nada de painel fora da tela nem rolagem horizontal. A função
 * é pura para o teste medir a geometria de verdade (lição do menu
 * mobile: procurar palavra no CSS não prova que cabe na tela).
 */
export interface LayoutEditorPersonalizar {
  modo: 'lado' | 'abaixo';
  larguraPreviaPx: number;
  larguraPainelPx: number;
  /** Altura máxima do painel com rolagem própria (desktop). */
  alturaMaximaPainelPx: number | null;
}

const LARGURA_MINIMA_LADO = 1024;
const LARGURA_PAINEL = 420;
const ESPACO = 16;

export function calcularLayoutEditorPersonalizar(
  larguraDisponivelPx: number,
  alturaViewportPx: number,
): LayoutEditorPersonalizar {
  const largura = Math.max(0, Math.floor(larguraDisponivelPx));
  if (largura < LARGURA_MINIMA_LADO) {
    return {
      modo: 'abaixo',
      larguraPreviaPx: largura,
      larguraPainelPx: largura,
      alturaMaximaPainelPx: null,
    };
  }
  const larguraPainelPx = Math.min(LARGURA_PAINEL, largura - ESPACO - 320);
  return {
    modo: 'lado',
    larguraPreviaPx: largura - ESPACO - larguraPainelPx,
    larguraPainelPx,
    // Painel rola por dentro e nunca passa da viewport.
    alturaMaximaPainelPx: Math.max(320, Math.floor(alturaViewportPx) - 32),
  };
}

/** Áreas clicáveis da prévia + painéis de operação/histórico. */
export const AREAS_PAINEL_EDITOR = [
  { area: 'topo', rotulo: 'Topo e aviso' },
  { area: 'logo', rotulo: 'Logomarca' },
  { area: 'banner', rotulo: 'Banner' },
  { area: 'vitrine', rotulo: 'Vitrine' },
  { area: 'tema', rotulo: 'Tema e cores' },
  { area: 'rodape', rotulo: 'Rodapé' },
  { area: 'pontos', rotulo: 'Pontos de retirada' },
  { area: 'avisos', rotulo: 'Avisos ao cliente' },
  { area: 'recuperacao', rotulo: 'Recuperação' },
  { area: 'historico', rotulo: 'Histórico' },
] as const;

export type AreaPainelEditor = (typeof AREAS_PAINEL_EDITOR)[number]['area'];
