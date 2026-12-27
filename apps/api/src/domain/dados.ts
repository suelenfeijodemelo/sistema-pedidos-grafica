/**
 * CSV de exportação/importação (Fase 4, Rodada 4B).
 *
 * Exportação pensada para o Excel brasileiro: UTF-8 com BOM (acentos
 * não quebram), separador ponto e vírgula e quebra CRLF. Célula de
 * texto que poderia virar fórmula na planilha (=, +, -, @, tab/CR no
 * começo) é neutralizada com apóstrofo — injeção de CSV nunca executa
 * na máquina de quem abre o arquivo.
 *
 * A leitura aceita BOM, ponto e vírgula ou vírgula (detecta pelo
 * cabeçalho), aspas com separador/quebra dentro e aspas dobradas.
 */

export type CelulaCsv = string | number | boolean | null | undefined;

const PERIGO_FORMULA = /^[\t\r ]*[=+\-@|%]/;

export function celulaCsvSegura(valor: CelulaCsv): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'number') return Number.isFinite(valor) ? String(valor) : '';
  if (typeof valor === 'boolean') return valor ? 'sim' : 'não';
  const texto = String(valor);
  return PERIGO_FORMULA.test(texto) ? `'${texto}` : texto;
}

function citar(texto: string): string {
  return /[";\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/** Monta o CSV completo (BOM + ; + CRLF) a partir de linhas de objetos. */
export function montarCsv(
  colunas: string[],
  linhas: Record<string, CelulaCsv>[],
): string {
  const corpo = [
    colunas.join(';'),
    ...linhas.map((linha) => colunas.map((c) => citar(celulaCsvSegura(linha[c]))).join(';')),
  ].join('\r\n');
  return `\uFEFF${corpo}\r\n`;
}

export interface CsvLido {
  cabecalho: string[];
  linhas: { numero: number; valores: Record<string, string> }[];
}

/**
 * Lê CSV com limites: devolve erro nomeando o problema em vez de
 * aceitar arquivo gigante ou quebrado em silêncio.
 */
export function lerCsv(
  conteudo: string,
  limites: { maxLinhas: number; maxColunas: number; maxCelula: number },
): CsvLido {
  const texto = conteudo.replace(/^\uFEFF/, '');
  const primeiraQuebra = texto.search(/\r?\n/);
  const primeiraLinha = primeiraQuebra === -1 ? texto : texto.slice(0, primeiraQuebra);
  const separador = primeiraLinha.includes(';') ? ';' : ',';

  const registros: string[][] = [];
  let campo = '';
  let registro: string[] = [];
  let emAspas = false;
  const fecharCampo = () => {
    if (campo.length > limites.maxCelula) {
      throw new Error(`Uma célula do arquivo passa de ${limites.maxCelula} caracteres.`);
    }
    registro.push(campo);
    campo = '';
  };
  const fecharRegistro = () => {
    fecharCampo();
    registros.push(registro);
    registro = [];
    if (registros.length > limites.maxLinhas + 1) {
      throw new Error(`O arquivo passa de ${limites.maxLinhas} linhas de dados.`);
    }
  };
  for (let i = 0; i < texto.length; i += 1) {
    const ch = texto[i];
    if (emAspas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i += 1;
        } else emAspas = false;
      } else campo += ch;
    } else if (ch === '"' && campo === '') {
      emAspas = true;
    } else if (ch === separador) {
      fecharCampo();
    } else if (ch === '\n') {
      fecharRegistro();
    } else if (ch !== '\r') {
      campo += ch;
    }
    if (campo.length > limites.maxCelula) {
      throw new Error(`Uma célula do arquivo passa de ${limites.maxCelula} caracteres.`);
    }
  }
  if (emAspas) throw new Error('O arquivo tem aspas abertas sem fechar. Confira o CSV.');
  if (campo !== '' || registro.length) fecharRegistro();

  const uteis = registros.filter((r) => r.some((c) => c.trim() !== ''));
  if (!uteis.length) throw new Error('O arquivo está vazio.');
  const cabecalho = uteis[0].map((c) => c.trim());
  if (cabecalho.length > limites.maxColunas) {
    throw new Error(`O arquivo passa de ${limites.maxColunas} colunas.`);
  }
  if (cabecalho.some((c) => !c)) throw new Error('O cabeçalho do CSV tem coluna sem nome.');
  if (new Set(cabecalho).size !== cabecalho.length) {
    throw new Error('O cabeçalho do CSV repete o nome de uma coluna.');
  }
  const linhas = uteis.slice(1).map((valores, indice) => {
    if (valores.length > cabecalho.length) {
      throw new Error(
        `A linha ${indice + 2} tem mais colunas que o cabeçalho. Confira os separadores.`,
      );
    }
    const objeto: Record<string, string> = {};
    cabecalho.forEach((coluna, i) => {
      objeto[coluna] = valores[i] ?? '';
    });
    return { numero: indice + 2, valores: objeto };
  });
  return { cabecalho, linhas };
}

/** Nome comparável p/ duplicidade: sem acento/caixa/espaço repetido. */
export function normalizarNomeDados(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
