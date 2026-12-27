import { describe, expect, it, vi } from 'vitest';
import { validarPayloadHeartbeat } from '@cardgraf/regras/heartbeat';
import { CentralHeartbeatService } from '../../services/central-heartbeat.service';
import { criarAmbiente } from './ajuda';

function servico(config: Record<string, string | undefined>, buscar = vi.fn()) {
  const instalacao = {
    identidade: async () => ({
      installationId: 'instalacao123',
      systemVersion: '1.0.0',
    }),
  };
  const licenca = {
    avaliacaoAtual: async () => ({
      payload: { expiresAt: '2027-01-01T00:00:00.000Z' },
      uso: { storageBytesApprox: 456 },
      avaliacao: { planoEfetivo: 'pago' },
    }),
  };
  return {
    buscar,
    servico: new CentralHeartbeatService(
      instalacao as never,
      licenca as never,
      config,
      buscar as never,
    ),
  };
}

describe('Fase 5, Rodada 5D — cliente heartbeat desligado por padrão', () => {
  it('health expõe heartbeat desligado e nenhuma rede é chamada sem ligar', async () => {
    const amb = criarAmbiente();
    const saude = await amb.chamar('GET', '/api/health');
    expect(saude.corpo.data?.centralHeartbeatEnabled).toBe(false);
    const { servico: cliente, buscar } = servico({});
    expect(cliente.enabled).toBe(false);
    expect(await cliente.enviarSeLigado()).toBe(false);
    expect(buscar).not.toHaveBeenCalled();
  });

  it('payload montado é só a lista fechada e assinatura hb1 confere', async () => {
    const par = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const privada = await crypto.subtle.exportKey('jwk', par.privateKey);
    const { servico: cliente } = servico({
      enabled: '1',
      url: 'https://central.exemplo.test',
      privateKeyJwk: JSON.stringify(privada),
      lastBackupAt: '2026-12-27T00:00:00.000Z',
    });
    const payload = await cliente.montarPayload(new Date('2026-12-27T12:00:00.000Z'));
    expect(validarPayloadHeartbeat(payload)).toEqual(payload);
    expect(Object.keys(payload).sort()).toEqual([
      'databaseBytesApprox',
      'filesBytesApprox',
      'health',
      'installationId',
      'lastBackupAt',
      'licenseExpiresAt',
      'nonce',
      'plan',
      'schemaVersion',
      'sentAt',
      'systemVersion',
      'v',
    ]);
    const token = await cliente.assinar(payload);
    const [prefixo, payloadB64, assinaturaB64] = token.split('.');
    expect(prefixo).toBe('hb1');
    const assinatura = Uint8Array.from(
      atob(assinaturaB64.replaceAll('-', '+').replaceAll('_', '/')),
      (c) => c.charCodeAt(0),
    );
    expect(
      await crypto.subtle.verify(
        { name: 'Ed25519' },
        par.publicKey,
        assinatura as BufferSource,
        new TextEncoder().encode(`hb1.${payloadB64}`),
      ),
    ).toBe(true);
  });

  it('ligado sem HTTPS/chave não envia nem derruba', async () => {
    const buscar = vi.fn(async () => new Response('{}', { status: 200 }));
    const { servico: cliente } = servico(
      { enabled: '1', url: 'http://central.exemplo.test' },
      buscar,
    );
    expect(await cliente.enviarSeLigado()).toBe(false);
    expect(buscar).not.toHaveBeenCalled();
  });
});
