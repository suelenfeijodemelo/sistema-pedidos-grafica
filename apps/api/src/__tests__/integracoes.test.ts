import { describe, expect, it } from 'vitest';
import {
  assinarWebhook,
  cifrarSegredoWebhook,
  decifrarSegredoWebhook,
  montarPayloadWebhook,
  validarUrlWebhook,
} from '../domain/integracoes';
import { IntegracoesService } from '../services/integracoes.service';
import type {
  IntegracoesRepository,
  WebhookEntregaRegistro,
  WebhookEndpointRegistro,
} from '../repositories/integracoes.repository';

/** Unitário 4C: SSRF, assinatura, payload mínimo e retry com mock. */
describe('URL do webhook (SSRF)', () => {
  it('aceita HTTPS público e recusa interno/local/metadata/porta/credencial', () => {
    expect(validarUrlWebhook('https://exemplo.com/hook').url).toBe('https://exemplo.com/hook');
    for (const url of [
      'http://exemplo.com/hook',
      'https://localhost/hook',
      'https://127.0.0.1/hook',
      'https://10.0.0.5/hook',
      'https://192.168.1.10/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/hook',
      'https://[fe80::1]/hook',
      'https://metadata.google.internal/',
      'https://usuario:senha@exemplo.com/hook',
      'https://exemplo.com:8443/hook',
      'https://intranet/hook',
    ]) {
      expect(() => validarUrlWebhook(url), url).toThrow();
    }
  });
});

describe('assinatura e segredo do webhook', () => {
  it('HMAC confere com cálculo independente e segredo cifra/decifra', async () => {
    const corpo = '{"id":"evt_1"}';
    const assinatura = await assinarWebhook('whsec_teste', 1234567890, corpo);
    const chave = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('whsec_teste'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const esperado = [...new Uint8Array(
      await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(`1234567890.${corpo}`)),
    )]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    expect(assinatura).toBe(`t=1234567890,v1=${esperado}`);

    const cifrado = await cifrarSegredoWebhook('whsec_teste', 'segredo-servidor');
    expect(cifrado).not.toContain('whsec_teste');
    await expect(decifrarSegredoWebhook(cifrado, 'segredo-servidor')).resolves.toBe('whsec_teste');
    await expect(decifrarSegredoWebhook(cifrado, 'outro')).rejects.toThrow();
  });

  it('payload é mínimo: sem documento/contato/endereço/assinatura/segredo', () => {
    const payload = montarPayloadWebhook(
      'order.created',
      'evt_1',
      {
        id: 7,
        code: 'CG-0007',
        clientName: 'Cliente',
        productionStatus: 'orcamento_enviado',
        paymentStatus: 'aguardando_pagamento',
        totalCents: 10000,
        items: [{ productName: 'Cartão', quantity: 100 }],
        // Campos sensíveis fora da interface são ignorados pela lista branca.
        ...({ document: '123', whatsapp: '819999', address: 'Rua', signature: 'x' } as object),
      },
      { paymentId: 3, segredo: 'nao-vai' },
    );
    const texto = JSON.stringify(payload);
    expect(texto).toContain('CG-0007');
    for (const proibido of ['document', 'whatsapp', 'address', 'signature', 'segredo', 'nao-vai']) {
      expect(texto).not.toContain(proibido);
    }
  });
});

function repoFalso() {
  const endpoint: WebhookEndpointRegistro = {
    id: 1,
    name: 'Mock',
    url: 'https://exemplo.com/hook',
    eventsJson: '["order.created"]',
    secretCiphertext: '',
    active: 1,
    createdById: 1,
    createdByName: 'Admin',
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
  };
  const entregas: WebhookEntregaRegistro[] = [];
  const repo = {
    endpointsAtivos: async () => [endpoint],
    buscarEndpoint: async () => endpoint,
    reservarEntrega: async (dados: WebhookEntregaRegistro) => {
      if (entregas.some((e) => e.dedupeKey === dados.dedupeKey)) return null;
      const linha = { ...dados, id: entregas.length + 1 };
      entregas.push(linha);
      return linha;
    },
    reivindicarEntregas: async () =>
      entregas.filter((e) => e.status === 'pendente').map((e) => ({ ...e, status: 'enviando' })),
    atualizarEntrega: async (id: number, dados: Partial<WebhookEntregaRegistro>) => {
      Object.assign(entregas.find((e) => e.id === id)!, dados);
    },
  } as unknown as IntegracoesRepository;
  return { repo, endpoint, entregas };
}

describe('entrega do webhook com mock (sem rede real)', () => {
  it('falha agenda retry, dedupe não duplica e sucesso assina o corpo', async () => {
    const { repo, endpoint, entregas } = repoFalso();
    endpoint.secretCiphertext = await cifrarSegredoWebhook('whsec_mock', 'servidor');
    let chamadas = 0;
    const cabecalhos: Headers[] = [];
    const servico = new IntegracoesService(repo, 'servidor', undefined, async (_url, init) => {
      chamadas += 1;
      cabecalhos.push(new Headers(init.headers));
      return chamadas === 1
        ? new Response('erro', { status: 500 })
        : new Response('ok', { status: 200 });
    });
    const pedido = { id: 7, code: 'CG-0007', clientName: 'Cliente', totalCents: 10000 };
    await servico.emitir('order.created', pedido, 'order.created:7');
    expect(chamadas).toBe(1);
    expect(entregas).toHaveLength(1);
    expect(entregas[0]).toMatchObject({ status: 'pendente', attempts: 1, responseStatus: 500 });
    expect(entregas[0].nextAttemptAt).toBeTruthy();

    // Mesmo evento de novo: dedupe impede segunda entrega/chamada.
    await servico.emitir('order.created', pedido, 'order.created:7');
    expect(entregas).toHaveLength(1);

    await servico.processarPendentes(10);
    expect(chamadas).toBe(2);
    expect(entregas[0]).toMatchObject({ status: 'enviado', attempts: 2, responseStatus: 200 });
    expect(cabecalhos[1].get('x-cardgraf-event')).toBe('order.created');
    expect(cabecalhos[1].get('x-cardgraf-signature')).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
  });

  it('redirect não é seguido e vira falha com retry', async () => {
    const { repo, endpoint, entregas } = repoFalso();
    endpoint.secretCiphertext = await cifrarSegredoWebhook('whsec_mock', 'servidor');
    const servico = new IntegracoesService(repo, 'servidor', undefined, async () =>
      new Response(null, { status: 302, headers: { Location: 'https://127.0.0.1/' } }),
    );
    await servico.emitir('order.created', { id: 8, code: 'CG-0008' }, 'order.created:8');
    expect(entregas[0]).toMatchObject({
      status: 'pendente',
      attempts: 1,
      lastError: 'REDIRECT_NAO_SEGUIDO',
    });
  });
});
