import {
  PREFIXO_TOKEN_HEARTBEAT,
  jsonCanonicoHeartbeat,
  validarPayloadHeartbeat,
  type PayloadHeartbeat,
} from '@cardgraf/regras/heartbeat';
import { SCHEMA_SISTEMA } from '@cardgraf/regras/identidade';
import type { InstallationService } from './installation.service';
import type { LicenseService } from './license.service';

export interface CentralHeartbeatConfig {
  enabled?: string;
  url?: string;
  privateKeyJwk?: string;
  lastBackupAt?: string;
  databaseBytesApprox?: string;
}

const b64url = (bytes: Uint8Array) => {
  let binario = '';
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};

/**
 * Cliente do heartbeat (5D): DESLIGADO por padrão. Só envia se o
 * ambiente tiver CENTRAL_HEARTBEAT_ENABLED=1, URL HTTPS do central e
 * chave privada Ed25519 própria da instalação como segredo. Payload
 * é a lista fechada de metadados de @cardgraf/regras/heartbeat —
 * nunca cliente/pedido/produto/valor/arquivo. Falha aqui nunca
 * derruba login/pedido/Cron principal.
 */
export class CentralHeartbeatService {
  constructor(
    private instalacao: InstallationService,
    private licenca: LicenseService,
    private config: CentralHeartbeatConfig,
    private buscar: typeof fetch = fetch,
  ) {}

  get enabled(): boolean {
    return this.config.enabled === '1';
  }

  async montarPayload(agora = new Date()): Promise<PayloadHeartbeat> {
    const identidade = await this.instalacao.identidade();
    const { payload, uso, avaliacao } = await this.licenca.avaliacaoAtual();
    const databaseBytes = Number(this.config.databaseBytesApprox);
    const bruto = {
      v: 1,
      installationId: identidade.installationId,
      sentAt: agora.toISOString(),
      nonce: crypto.randomUUID().replaceAll('-', ''),
      systemVersion: identidade.systemVersion,
      schemaVersion: SCHEMA_SISTEMA,
      health: 'ok',
      plan: avaliacao.planoEfetivo,
      licenseExpiresAt: payload?.expiresAt ?? null,
      databaseBytesApprox:
        Number.isInteger(databaseBytes) && databaseBytes >= 0 ? databaseBytes : null,
      filesBytesApprox: uso.storageBytesApprox,
      lastBackupAt:
        this.config.lastBackupAt && Number.isFinite(Date.parse(this.config.lastBackupAt))
          ? new Date(this.config.lastBackupAt).toISOString()
          : null,
    };
    const validado = validarPayloadHeartbeat(bruto);
    if (!validado) throw new Error('Payload de heartbeat fora da lista fechada.');
    return validado;
  }

  async assinar(payload: PayloadHeartbeat): Promise<string> {
    if (!this.config.privateKeyJwk) throw new Error('Chave de heartbeat ausente.');
    const jwk = JSON.parse(this.config.privateKeyJwk) as JsonWebKey;
    if (jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519' || !jwk.d) {
      throw new Error('Chave de heartbeat inválida.');
    }
    const chave = await crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['sign']);
    const payloadB64 = b64url(new TextEncoder().encode(jsonCanonicoHeartbeat(payload)));
    const assinatura = await crypto.subtle.sign(
      { name: 'Ed25519' },
      chave,
      new TextEncoder().encode(`${PREFIXO_TOKEN_HEARTBEAT}.${payloadB64}`),
    );
    return `${PREFIXO_TOKEN_HEARTBEAT}.${payloadB64}.${b64url(new Uint8Array(assinatura))}`;
  }

  /** Retorna true só se enviou e o central aceitou. Desligado = false sem rede. */
  async enviarSeLigado(): Promise<boolean> {
    if (!this.enabled) return false;
    try {
      const url = new URL(this.config.url ?? '');
      if (url.protocol !== 'https:' || url.username || url.password) return false;
      const token = await this.assinar(await this.montarPayload());
      const resposta = await this.buscar(new URL('/api/heartbeat', url), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      return resposta.status >= 200 && resposta.status < 300;
    } catch (erro) {
      console.error('Heartbeat do central não enviado', erro);
      return false;
    }
  }
}
