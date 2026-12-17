/**
 * login-tentativas.ts — regras puras do limite de tentativas de login
 * (Passo 10, Rodada D; manual §45).
 *
 * Desenho aprovado pela Suelen:
 * - conta SÓ falhas: login certo nunca entra no contador e, ao entrar,
 *   limpa o contador da conta (sucesso não grava nada quando não há
 *   contador — não queima escritas do D1);
 * - usuário e e-mail da mesma conta caem no MESMO balde (a chave é o id
 *   da conta; identificador inexistente usa balde próprio com hash, para
 *   a resposta não revelar se a conta existe);
 * - atraso progressivo após 5 falhas, com teto — NUNCA bloqueio duro
 *   permanente (bloquear a conta viraria negação de serviço contra a
 *   própria dona/clientes: bastaria um estranho errar a senha dela).
 *   Passado o atraso, a senha certa entra normalmente;
 * - teto agregado por IP contando só falhas, alto de propósito: rede
 *   compartilhada (loja/escola, muita gente no mesmo IP) não pode ser
 *   bloqueada por uso legítimo (regra 18 do AGENTS.md — nunca só por IP).
 *   O teto do IP também é só atraso curto com teto, nunca bloqueio;
 * - tentativa recusada pelo atraso NÃO conta como falha nova nem estende
 *   o atraso — senão bastaria martelar para manter a dona esperando;
 * - contador persistente (banco, fora do isolate) gravando só falhas,
 *   com expiração e limpeza pelo Cron de 30 min: a tabela não cresce
 *   sem limite.
 *
 * Parâmetros e porquê:
 * - 5 falhas livres: erro de digitação/esquecimento comum não pune
 *   ninguém; a partir daí o custo de adivinhar sobe rápido.
 * - atraso da conta: 5s dobrando a cada falha nova (5, 10, 20, 40, 80,
 *   160) com teto de 300s (5 min). No teto, adivinhar rende no máximo
 *   12 tentativas/hora/conta; a dona, no pior caso, espera 5 min.
 * - janela da conta: 1 h sem falha nova zera a contagem (falha velha
 *   não persegue a pessoa para sempre).
 * - IP: 100 falhas em 1 h ligam um atraso de 5s dobrando com teto de
 *   60s. Cem falhas/hora do mesmo IP já é varredura de senhas, não uso
 *   normal de loja/escola; e mesmo aí o atraso máximo é 1 min e sucesso
 *   de outras pessoas do mesmo IP nunca conta.
 * - expiração da linha: 24 h após a última falha (limpeza no Cron).
 */

export const FALHAS_LIVRES_CONTA = 5;
export const ATRASO_BASE_CONTA_SEGUNDOS = 5;
export const ATRASO_MAXIMO_CONTA_SEGUNDOS = 300;
export const JANELA_CONTA_MS = 60 * 60_000;

export const FALHAS_LIVRES_IP = 100;
export const ATRASO_BASE_IP_SEGUNDOS = 5;
export const ATRASO_MAXIMO_IP_SEGUNDOS = 60;
export const JANELA_IP_MS = 60 * 60_000;

export const EXPIRACAO_CONTADOR_MS = 24 * 60 * 60_000;

export type TipoBaldeLogin = 'conta' | 'ip';

/** Linha do contador persistente (só existe depois de alguma falha). */
export interface ContadorLogin {
  failureCount: number;
  windowStartedAt: string;
  lastFailureAt: string;
  nextAllowedAt: string | null;
  expiresAt: string;
}

/** Atraso (segundos) que a PRÓXIMA tentativa espera após `falhas` falhas. */
export function atrasoAposFalhas(tipo: TipoBaldeLogin, falhas: number): number {
  const livres = tipo === 'conta' ? FALHAS_LIVRES_CONTA : FALHAS_LIVRES_IP;
  if (falhas < livres) return 0;
  const base = tipo === 'conta' ? ATRASO_BASE_CONTA_SEGUNDOS : ATRASO_BASE_IP_SEGUNDOS;
  const teto = tipo === 'conta' ? ATRASO_MAXIMO_CONTA_SEGUNDOS : ATRASO_MAXIMO_IP_SEGUNDOS;
  // Expoente limitado para a conta não estourar com contagem absurda.
  const expoente = Math.min(falhas - livres, 20);
  return Math.min(base * 2 ** expoente, teto);
}

/**
 * Falhas que ainda valem agora: janela vencida = contagem zerada.
 * Conta usa inatividade (1 h sem falha nova); IP usa janela fixa de 1 h
 * a partir da primeira falha do período.
 */
export function falhasEfetivas(
  tipo: TipoBaldeLogin,
  contador: ContadorLogin | undefined,
  agoraMs: number,
): number {
  if (!contador) return 0;
  const referencia =
    tipo === 'conta'
      ? new Date(contador.lastFailureAt).getTime()
      : new Date(contador.windowStartedAt).getTime();
  const janela = tipo === 'conta' ? JANELA_CONTA_MS : JANELA_IP_MS;
  if (Number.isNaN(referencia) || agoraMs - referencia > janela) return 0;
  return contador.failureCount;
}

/**
 * Segundos que a tentativa de agora precisa aguardar (0 = pode tentar).
 * Só vale se a contagem ainda está na janela; atraso vencido não segura.
 */
export function aguardarSegundos(
  tipo: TipoBaldeLogin,
  contador: ContadorLogin | undefined,
  agoraMs: number,
): number {
  if (!contador?.nextAllowedAt) return 0;
  if (falhasEfetivas(tipo, contador, agoraMs) === 0) return 0;
  const liberarEm = new Date(contador.nextAllowedAt).getTime();
  if (Number.isNaN(liberarEm) || liberarEm <= agoraMs) return 0;
  return Math.max(1, Math.ceil((liberarEm - agoraMs) / 1000));
}

/** Novo estado do contador depois de registrar mais uma falha agora. */
export function contadorAposFalha(
  tipo: TipoBaldeLogin,
  atual: ContadorLogin | undefined,
  agoraMs: number,
): ContadorLogin {
  const efetivas = falhasEfetivas(tipo, atual, agoraMs);
  const falhas = efetivas + 1;
  const agoraIso = new Date(agoraMs).toISOString();
  const atraso = atrasoAposFalhas(tipo, falhas);
  return {
    failureCount: falhas,
    // Janela nova quando a contagem recomeça; senão preserva o início.
    windowStartedAt: efetivas === 0 ? agoraIso : (atual?.windowStartedAt ?? agoraIso),
    lastFailureAt: agoraIso,
    nextAllowedAt: atraso > 0 ? new Date(agoraMs + atraso * 1000).toISOString() : null,
    expiresAt: new Date(agoraMs + EXPIRACAO_CONTADOR_MS).toISOString(),
  };
}
