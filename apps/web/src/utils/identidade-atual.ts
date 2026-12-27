import {
  IDENTIDADE_NEUTRA,
  normalizarIdentidade,
  type IdentidadeInstalacao,
  type IdentidadePublica,
} from '@cardgraf/regras/identidade';

/**
 * Identidade vigente nesta instalação (5A). Começa neutra, o provedor
 * busca GET /api/installation e atualiza aqui + no contexto React.
 * Funções puras de formatação leem daqui; componentes usam o hook.
 */
let atual: IdentidadeInstalacao = { ...IDENTIDADE_NEUTRA };
const ouvintes = new Set<() => void>();

export function identidadeAtual(): IdentidadeInstalacao {
  return atual;
}

export function definirIdentidadeAtual(
  identidade: Partial<IdentidadeInstalacao> | IdentidadePublica,
): IdentidadeInstalacao {
  atual = normalizarIdentidade({ ...atual, ...identidade });
  for (const ouvinte of ouvintes) ouvinte();
  return atual;
}

export function assinarIdentidade(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

export const ICONE_INSTALACAO_URL = '/api/installation/icon.svg';
export const MANIFEST_INSTALACAO_URL = '/api/installation/manifest.webmanifest';
