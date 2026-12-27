/**
 * Heartbeat instalação -> painel central (Fase 5, Rodada 5D).
 * Lista FECHADA de metadados: qualquer campo fora dela invalida o
 * payload. Nunca cliente, pedido, produto, valor, arquivo, contato,
 * endereço, documento ou segredo. Assinatura Ed25519 `hb1...`, com
 * nonce de uso único e janela curta contra replay.
 */
export const PREFIXO_TOKEN_HEARTBEAT = 'hb1';
export const CAMPOS_HEARTBEAT = [
  'v','installationId','sentAt','nonce','systemVersion','schemaVersion','health','plan',
  'licenseExpiresAt','databaseBytesApprox','filesBytesApprox','lastBackupAt',
] as const;
export type SaudeHeartbeat = 'ok' | 'degraded';
export type PlanoHeartbeat = 'teste' | 'gratuito' | 'pago' | 'legado';
export interface PayloadHeartbeat {
  v: 1;
  installationId: string;
  sentAt: string;
  nonce: string;
  systemVersion: string;
  schemaVersion: number;
  health: SaudeHeartbeat;
  plan: PlanoHeartbeat;
  licenseExpiresAt: string | null;
  databaseBytesApprox: number | null;
  filesBytesApprox: number | null;
  lastBackupAt: string | null;
}
const dataOuNula = (v: unknown): v is string | null =>
  v === null || (typeof v === 'string' && Number.isFinite(Date.parse(v)));
const bytesOuNulo = (v: unknown): v is number | null =>
  v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10 * 1024 ** 4);
export function validarPayloadHeartbeat(bruto: unknown): PayloadHeartbeat | null {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const p = bruto as Record<string, unknown>;
  const chaves = Object.keys(p).sort();
  const esperadas = [...CAMPOS_HEARTBEAT].sort();
  if (chaves.length !== esperadas.length || chaves.some((c, i) => c !== esperadas[i])) return null;
  if (p.v !== 1) return null;
  if (typeof p.installationId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(p.installationId)) return null;
  if (typeof p.sentAt !== 'string' || !Number.isFinite(Date.parse(p.sentAt))) return null;
  if (typeof p.nonce !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(p.nonce)) return null;
  if (typeof p.systemVersion !== 'string' || !/^[0-9A-Za-z._-]{1,40}$/.test(p.systemVersion)) return null;
  if (typeof p.schemaVersion !== 'number' || !Number.isInteger(p.schemaVersion) || p.schemaVersion < 0 || p.schemaVersion > 10000) return null;
  if (p.health !== 'ok' && p.health !== 'degraded') return null;
  if (!['teste','gratuito','pago','legado'].includes(String(p.plan))) return null;
  if (!dataOuNula(p.licenseExpiresAt) || !dataOuNula(p.lastBackupAt)) return null;
  if (!bytesOuNulo(p.databaseBytesApprox) || !bytesOuNulo(p.filesBytesApprox)) return null;
  return {
    v: 1,
    installationId: p.installationId,
    sentAt: new Date(p.sentAt).toISOString(),
    nonce: p.nonce,
    systemVersion: p.systemVersion,
    schemaVersion: p.schemaVersion,
    health: p.health,
    plan: p.plan as PlanoHeartbeat,
    licenseExpiresAt: p.licenseExpiresAt ? new Date(p.licenseExpiresAt).toISOString() : null,
    databaseBytesApprox: p.databaseBytesApprox,
    filesBytesApprox: p.filesBytesApprox,
    lastBackupAt: p.lastBackupAt ? new Date(p.lastBackupAt).toISOString() : null,
  };
}
export function jsonCanonicoHeartbeat(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonicoHeartbeat).join(',')}]`;
  if (valor && typeof valor === 'object') {
    return `{${Object.keys(valor as object).sort().map((k) =>
      `${JSON.stringify(k)}:${jsonCanonicoHeartbeat((valor as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(valor);
}
