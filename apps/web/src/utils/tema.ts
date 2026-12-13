import type { CSSProperties } from 'react';
import type { Aparencia } from '../types';

/**
 * Tema modular do sistema: a administradora personaliza cores e tamanhos
 * de fonte em "Personalizar" e tudo vira variável CSS (--cg-*) aplicada
 * no sistema inteiro (menu, banner, cards, rodapé, títulos, descrições).
 * Os padrões abaixo são o visual CardGraf (preto, rosa/magenta e amarelo).
 */
export const TEMA_PADRAO: Pick<
  Aparencia,
  | 'corPrimaria'
  | 'corSecundaria'
  | 'corFundo'
  | 'corTopo'
  | 'corFonteTitulo'
  | 'corFonteGeral'
  | 'corFonteDescricao'
  | 'tamanhoTitulo'
  | 'tamanhoDescricao'
  | 'corCard'
  | 'corBanner'
  | 'corRodape'
  | 'corMenu'
  | 'bannerAlturaPx'
  | 'bannerLarguraPercentual'
> = {
  corPrimaria: '#ff2e88',
  corSecundaria: '#ffc400',
  corFundo: '#f6f3ef',
  corTopo: '#111111',
  corFonteTitulo: '#111111',
  corFonteGeral: '#1c1c1c',
  corFonteDescricao: '#525252',
  tamanhoTitulo: 20,
  tamanhoDescricao: 14,
  corCard: '#ffffff',
  corBanner: '#111111',
  corRodape: '#111111',
  corMenu: '#111111',
  bannerAlturaPx: 0,
  bannerLarguraPercentual: 100,
};

const hexValido = (valor: unknown, padrao: string) =>
  typeof valor === 'string' && /^#[0-9a-fA-F]{6}$/.test(valor) ? valor : padrao;

const tamanhoValido = (valor: unknown, padrao: number, min: number, max: number) => {
  const numero = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(numero) && numero > 0
    ? Math.min(max, Math.max(min, Math.round(numero)))
    : padrao;
};

/**
 * Completa a aparência com os padrões: protege a tela se a API (ou uma
 * aparência salva antes desta versão) não trouxer algum campo do tema.
 */
export function normalizarAparencia(aparencia: Partial<Aparencia> | null | undefined): Aparencia {
  const a = aparencia ?? {};
  return {
    corPrimaria: hexValido(a.corPrimaria, TEMA_PADRAO.corPrimaria),
    corSecundaria: hexValido(a.corSecundaria, TEMA_PADRAO.corSecundaria),
    corFundo: hexValido(a.corFundo, TEMA_PADRAO.corFundo),
    corTopo: hexValido(a.corTopo, TEMA_PADRAO.corTopo),
    corFonteTitulo: hexValido(a.corFonteTitulo, TEMA_PADRAO.corFonteTitulo),
    corFonteGeral: hexValido(a.corFonteGeral, TEMA_PADRAO.corFonteGeral),
    corFonteDescricao: hexValido(a.corFonteDescricao, TEMA_PADRAO.corFonteDescricao),
    tamanhoTitulo: tamanhoValido(a.tamanhoTitulo, TEMA_PADRAO.tamanhoTitulo, 14, 40),
    tamanhoDescricao: tamanhoValido(a.tamanhoDescricao, TEMA_PADRAO.tamanhoDescricao, 11, 24),
    corCard: hexValido(a.corCard, TEMA_PADRAO.corCard),
    corBanner: hexValido(a.corBanner, TEMA_PADRAO.corBanner),
    corRodape: hexValido(a.corRodape, TEMA_PADRAO.corRodape),
    corMenu: hexValido(a.corMenu, TEMA_PADRAO.corMenu),
    aviso: a.aviso ?? '',
    bannerTitulo: a.bannerTitulo ?? '',
    bannerTexto: a.bannerTexto ?? '',
    bannerImagemUrl: a.bannerImagemUrl ?? '',
    bannerAnimacao: a.bannerAnimacao ?? 'nenhuma',
    logoUrl: a.logoUrl ?? '',
    // Tema antigo sem estes campos: altura automática + largura total
    // (exatamente o visual de antes).
    bannerAlturaPx:
      typeof a.bannerAlturaPx === 'number' && a.bannerAlturaPx >= 120
        ? Math.min(560, Math.round(a.bannerAlturaPx))
        : 0,
    bannerLarguraPercentual: tamanhoValido(a.bannerLarguraPercentual, 100, 60, 100),
    rodapeEndereco: typeof a.rodapeEndereco === 'string' ? a.rodapeEndereco : '',
    rodapeHorario: typeof a.rodapeHorario === 'string' ? a.rodapeHorario : '',
    rodapeTextoEntrega: typeof a.rodapeTextoEntrega === 'string' ? a.rodapeTextoEntrega : '',
  };
}

/** Variáveis CSS do tema, para aplicar num elemento (App ou prévia). */
export function variaveisTema(aparencia: Partial<Aparencia> | null | undefined): CSSProperties {
  const a = normalizarAparencia(aparencia);
  return {
    '--cg-fonte-titulo': a.corFonteTitulo,
    '--cg-fonte-geral': a.corFonteGeral,
    '--cg-fonte-descricao': a.corFonteDescricao,
    '--cg-tamanho-titulo': `${a.tamanhoTitulo}px`,
    '--cg-tamanho-descricao': `${a.tamanhoDescricao}px`,
    '--cg-card': a.corCard,
    '--cg-banner': a.corBanner,
    '--cg-rodape': a.corRodape,
    '--cg-menu': a.corMenu,
    '--cg-fundo': a.corFundo,
    '--cg-primaria': a.corPrimaria,
    '--cg-secundaria': a.corSecundaria,
    '--cg-topo': a.corTopo,
    '--cg-banner-altura': a.bannerAlturaPx > 0 ? `${a.bannerAlturaPx}px` : 'auto',
    '--cg-banner-largura': `${a.bannerLarguraPercentual}%`,
  } as CSSProperties;
}

/** Aplica o tema na página inteira (variáveis no <html> + fundo do body). */
export function aplicarTema(aparencia: Partial<Aparencia> | null | undefined) {
  const variaveis = variaveisTema(aparencia) as Record<string, string>;
  for (const [nome, valor] of Object.entries(variaveis)) {
    document.documentElement.style.setProperty(nome, valor);
  }
  document.body.style.background = variaveis['--cg-fundo'];
}
