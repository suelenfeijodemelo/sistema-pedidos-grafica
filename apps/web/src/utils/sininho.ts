/**
 * Ritmo do polling do sininho (Passo 10, Rodada A — manual §45).
 *
 * Medido no dev: contagem a cada 30 s = 120 requisições/hora por
 * usuário; 100 abas abertas por 8 h ≈ 96 mil das 100 mil
 * requisições/dia gratuitas da conta toda. Espaçando para 60 s
 * (equipe, que precisa ver pedido novo logo) e 120 s (cliente),
 * cai para 60/30 por hora — e o aviso continua chegando, com busca
 * imediata ao voltar para a aba ou abrir o sininho.
 *
 * A variação aleatória (jitter) de ±20% espalha as buscas: sem ela,
 * todo mundo que abriu a tela junto buscaria no mesmo segundo,
 * formando rajada no servidor.
 */
export const INTERVALO_SININHO_EQUIPE_MS = 60_000;
export const INTERVALO_SININHO_CLIENTE_MS = 120_000;
/** Teto do recuo após falhas seguidas (8 min), para não desistir de vez. */
export const ESPERA_MAXIMA_SININHO_MS = 480_000;

function comJitter(baseMs: number, aleatorio: () => number): number {
  const sorteio = Math.min(1, Math.max(0, aleatorio()));
  return Math.round(baseMs * (0.8 + 0.4 * sorteio));
}

/** Espera até o próximo poll em situação normal (com jitter ±20%). */
export function intervaloPollingSininho(
  ehEquipe: boolean,
  aleatorio: () => number = Math.random,
): number {
  return comJitter(
    ehEquipe ? INTERVALO_SININHO_EQUIPE_MS : INTERVALO_SININHO_CLIENTE_MS,
    aleatorio,
  );
}

/**
 * Espera após um poll que falhou: recuo dobrando a cada falha seguida
 * (equipe 120 s → 240 s → 480 s; cliente 240 s → 480 s), nunca menor
 * que o `Retry-After` que o servidor pediu — insistir antes disso só
 * queima cota e prolonga o limite. O poll em si não repete na hora
 * (sem retry da tela): quem agenda a próxima tentativa é este recuo.
 */
export function esperaAposFalhaSininho({
  ehEquipe,
  falhasSeguidas,
  retryAfterMs,
  aleatorio = Math.random,
}: {
  ehEquipe: boolean;
  falhasSeguidas: number;
  retryAfterMs?: number;
  aleatorio?: () => number;
}): number {
  const base = ehEquipe ? INTERVALO_SININHO_EQUIPE_MS : INTERVALO_SININHO_CLIENTE_MS;
  const recuo = Math.min(base * 2 ** Math.max(1, falhasSeguidas), ESPERA_MAXIMA_SININHO_MS);
  const espera = Math.max(recuo, retryAfterMs ?? 0);
  // Jitter só para cima quando o servidor mandou esperar: nunca voltar
  // antes do Retry-After.
  return retryAfterMs && retryAfterMs >= recuo
    ? Math.round(espera * (1 + 0.2 * Math.min(1, Math.max(0, aleatorio()))))
    : comJitter(espera, aleatorio);
}

/**
 * Lê o cabeçalho `Retry-After` (segundos ou data HTTP) em
 * milissegundos. Sem cabeçalho válido, devolve undefined.
 */
export function retryAfterMsDe(
  cabecalho: string | null | undefined,
  agoraMs: number = Date.now(),
): number | undefined {
  if (!cabecalho) return undefined;
  const segundos = Number(cabecalho);
  if (Number.isFinite(segundos) && segundos >= 0) return Math.round(segundos * 1000);
  const data = Date.parse(cabecalho);
  if (Number.isFinite(data)) return Math.max(0, data - agoraMs);
  return undefined;
}

/**
 * Toast de "notificação nova": só quando o contador SOBE depois da
 * primeira leitura (na abertura da tela o contador pode já vir alto,
 * e isso não é novidade). Inclusive subindo de 0 para 1.
 */
export function deveAvisarNovaNotificacao(
  antes: number,
  depois: number,
  jaCarregouUmaVez: boolean,
): boolean {
  return jaCarregouUmaVez && depois > antes;
}
