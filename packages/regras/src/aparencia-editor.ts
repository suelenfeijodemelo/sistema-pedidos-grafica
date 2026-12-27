/**
 * Áreas do editor visual do Personalizar (Fase 4, Rodada 4A).
 *
 * A mesma definição é usada pela tela (prévia clicável/painéis) e pelo
 * servidor (resumo das alterações do rascunho antes de publicar), para
 * os dois lados nunca discordarem sobre o que mudou em cada área.
 * Avisos, recuperação e pontos de retirada são operação: têm painel no
 * editor, mas salvam pelas rotas próprias e NÃO entram no rascunho.
 */
export const AREAS_EDITOR_APARENCIA = [
  { area: 'topo', rotulo: 'Topo e aviso' },
  { area: 'logo', rotulo: 'Logomarca' },
  { area: 'banner', rotulo: 'Banner' },
  { area: 'vitrine', rotulo: 'Vitrine' },
  { area: 'tema', rotulo: 'Tema e cores' },
  { area: 'rodape', rotulo: 'Rodapé' },
] as const;

export type AreaEditorAparencia = (typeof AREAS_EDITOR_APARENCIA)[number]['area'];

export interface AlteracaoAreaAparencia {
  area: AreaEditorAparencia;
  rotulo: string;
  alterada: boolean;
}

const CAMPOS_POR_AREA: Record<AreaEditorAparencia, string[]> = {
  topo: ['aviso', 'corMenu', 'corTopo'],
  logo: ['logoUrl'],
  banner: [
    'bannerTitulo',
    'bannerTexto',
    'bannerImagemUrl',
    'bannerAnimacao',
    'bannerAlturaPx',
    'bannerLarguraPercentual',
    'corBanner',
  ],
  vitrine: ['vitrine'],
  tema: [
    'corPrimaria',
    'corSecundaria',
    'corFundo',
    'corFonteTitulo',
    'corFonteGeral',
    'corFonteDescricao',
    'tamanhoTitulo',
    'tamanhoDescricao',
    'corCard',
  ],
  rodape: ['rodape', 'corRodape', 'rodapeEndereco', 'rodapeHorario', 'rodapeTextoEntrega'],
};

/** JSON estável (chaves ordenadas) para comparar objetos aninhados. */
function estavel(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(estavel).join(',')}]`;
  if (valor && typeof valor === 'object') {
    return `{${Object.keys(valor as Record<string, unknown>)
      .sort()
      .map((chave) => `${JSON.stringify(chave)}:${estavel((valor as Record<string, unknown>)[chave])}`)
      .join(',')}}`;
  }
  return JSON.stringify(valor) ?? 'null';
}

/**
 * Compara publicado × rascunho área a área. URL de imagem do rascunho
 * (`/api/appearance/draft/images/...`) e a pública equivalente contam
 * como a mesma imagem quando a versão (`v=`) é igual: publicar não pode
 * parecer alteração nova só porque o endereço muda de forma.
 */
function normalizarUrlImagem(valor: unknown): unknown {
  if (typeof valor !== 'string') return valor;
  const rascunho = /^\/api\/appearance\/draft\/images\/(logo|banner|vitrine-[a-z0-9-]{1,40})\?v=([A-Za-z0-9]+)/.exec(
    valor,
  );
  if (rascunho) return `/api/appearance/images/${rascunho[1]}?v=${rascunho[2]}`;
  return valor;
}

function normalizarValor(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(normalizarValor);
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>).map(([chave, item]) => [
        chave,
        normalizarValor(item),
      ]),
    );
  }
  return normalizarUrlImagem(valor);
}

export function alteracoesPorAreaAparencia(
  publicada: Record<string, unknown>,
  rascunho: Record<string, unknown>,
): AlteracaoAreaAparencia[] {
  return AREAS_EDITOR_APARENCIA.map(({ area, rotulo }) => ({
    area,
    rotulo,
    alterada: CAMPOS_POR_AREA[area].some(
      (campo) => estavel(normalizarValor(publicada[campo])) !== estavel(normalizarValor(rascunho[campo])),
    ),
  }));
}

export function areasAlteradasAparencia(
  publicada: Record<string, unknown>,
  rascunho: Record<string, unknown>,
): AlteracaoAreaAparencia[] {
  return alteracoesPorAreaAparencia(publicada, rascunho).filter((item) => item.alterada);
}
