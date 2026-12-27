/**
 * datas.ts — datas e prazos no fuso da loja (Passo 9).
 *
 * A virada do dia, o "hoje" do prazo e a contagem de dias úteis
 * seguem o fuso da instalação (identidade, Rodada 5A), nunca o fuso
 * do servidor (o Worker roda em UTC — às 21h30 locais o UTC já virou
 * o dia seguinte e o pedido pareceria atrasado antes da hora).
 *
 * Dia útil = segunda a sexta, fora feriado nacional. A lista é a dos
 * feriados federais oficiais (Lei nº 10.607/2002 e Lei
 * nº 14.759/2023, que incluiu 20/11): 01/01, Sexta-feira Santa
 * (móvel, calculada pela Páscoa), 21/04, 01/05, 07/09, 12/10, 02/11,
 * 15/11, 20/11 e 25/12. Carnaval e Corpus Christi são ponto
 * facultativo federal, não feriado nacional — não entram até a dona
 * decidir. Feriados municipais/estaduais da cidade da instalação
 * também NÃO entram ainda: ponto para a Suelen confirmar quais dias
 * a gráfica fecha (registrado em docs/REGRAS.md).
 *
 * Sem biblioteca e sem serviço pago: Intl com timeZone resolve o
 * fuso e a Páscoa sai pelo algoritmo de computus (Meeus/Jones/Butcher).
 * Fonte única (Passo 12, Rodada 1): tela e servidor importam daqui
 * (@cardgraf/regras/datas); antes a tela espelhava esta regra.
 */

import { FUSO_PADRAO_INSTALACAO, fusoValido } from './identidade';

/** Padrão neutro; quem chama passa o fuso da identidade da instalação. */
export const FUSO_LOJA = FUSO_PADRAO_INSTALACAO;
export const fusoOuPadrao = (fuso?: string | null): string =>
  fusoValido(fuso) ? fuso.trim() : FUSO_PADRAO_INSTALACAO;

/** Data (AAAA-MM-DD) de um instante no fuso da loja. */
export function dataNoFusoDaLoja(instante: Date = new Date(), fuso?: string | null): string {
  // en-CA formata como AAAA-MM-DD; timeZone faz a virada certa.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fusoOuPadrao(fuso),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instante);
}

/** "Hoje" na loja (AAAA-MM-DD), para prazo/atrasado. */
export function hojeNaLoja(agora: Date = new Date(), fuso?: string | null): string {
  return dataNoFusoDaLoja(agora, fuso);
}

/** Domingo de Páscoa do ano (computus gregoriano), em AAAA-MM-DD. */
export function domingoDePascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function somarDias(dataISO: string, dias: number): string {
  const [ano, mes, dia] = dataISO.split('-').map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return data.toISOString().slice(0, 10);
}

/** Feriados nacionais do ano (AAAA-MM-DD), fixos + Sexta-feira Santa. */
export function feriadosNacionais(ano: number): Set<string> {
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
  const feriados = new Set(fixos.map((mesDia) => `${ano}-${mesDia}`));
  // Sexta-feira Santa = 2 dias antes do domingo de Páscoa.
  feriados.add(somarDias(domingoDePascoa(ano), -2));
  return feriados;
}

const cacheFeriados = new Map<number, Set<string>>();

/** A data (AAAA-MM-DD) é feriado nacional? */
export function ehFeriadoNacional(dataISO: string): boolean {
  const ano = Number(dataISO.slice(0, 4));
  if (!cacheFeriados.has(ano)) cacheFeriados.set(ano, feriadosNacionais(ano));
  return cacheFeriados.get(ano)!.has(dataISO);
}

/** Dia útil na loja: segunda–sexta e não feriado nacional. */
export function ehDiaUtil(dataISO: string): boolean {
  const [ano, mes, dia] = dataISO.split('-').map(Number);
  const diaSemana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
  return diaSemana !== 0 && diaSemana !== 6 && !ehFeriadoNacional(dataISO);
}

/**
 * Data prevista somando dias ÚTEIS a partir de um instante, no fuso
 * da loja: a base é o dia no fuso da instalação e cada passo só conta dia útil
 * (pula sábado, domingo e feriado nacional). dias = 0 devolve o dia
 * da base nesse fuso, mesmo caindo em fim de semana/feriado.
 * Ex.: quarta 24/12/2026 + 1 = segunda 28/12 (25 é feriado, 26–27
 * fim de semana); 21h30 locais de sexta ainda é sexta.
 */
export function somarDiasUteis(
  dias: number,
  base: Date = new Date(),
  fuso?: string | null,
): string {
  let data = dataNoFusoDaLoja(base, fuso);
  let restantes = Math.max(0, Math.floor(dias) || 0);
  while (restantes > 0) {
    data = somarDias(data, 1);
    if (ehDiaUtil(data)) restantes -= 1;
  }
  return data;
}
