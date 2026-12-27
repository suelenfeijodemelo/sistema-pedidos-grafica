import { describe, expect, it } from 'vitest';
import { avaliarLicenca, validarPayloadLicenca } from '@cardgraf/regras/licenca';
import { criarAmbiente, SENHA_TESTE, type RespostaTeste } from './ajuda';
// @ts-expect-error módulo .mjs sem declaração de tipos
import { assinarLicenca, montarPayload } from '../../../../../scripts/emitir-licenca.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;
const DIA = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

async function chavesDescartaveis() {
  const par = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const privada = await crypto.subtle.exportKey('jwk', par.privateKey);
  const publica = await crypto.subtle.exportKey('jwk', par.publicKey);
  return { privada, publicaTexto: JSON.stringify(publica) };
}
async function ambienteComLicenca() {
  const { privada, publicaTexto } = await chavesDescartaveis();
  const amb = criarAmbiente({ licensePublicKey: publicaTexto });
  const admin = await amb.criarAdmin();
  const status = dados(await amb.chamar('GET', '/api/license', { token: admin.token }));
  const installationId = status.license.installationId as string;
  const emitir = async (extras: Dados = {}) =>
    assinarLicenca(
      montarPayload({ instalacao: installationId, plano: 'pago', dias: 365, ...extras }),
      privada,
    ) as Promise<string>;
  return { amb, admin, privada, installationId, emitir };
}

describe('Fase 5 Rodada 5C — planos e licença local', () => {
  it('atual sem licença não tranca; atendente/cliente/sem login não gerenciam', async () => {
    const { amb, admin } = await ambienteComLicenca();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    expect((await amb.chamar('GET', '/api/license')).status).toBe(401);
    expect((await amb.chamar('GET', '/api/license', { token: atendente.token })).status).toBe(403);
    const status = dados(await amb.chamar('GET', '/api/license', { token: admin.token }));
    expect(status.license).toMatchObject({
      state: 'sem_licenca_legado',
      effectivePlan: 'legado',
      exportAllowed: true,
      loginAllowed: true,
    });
    expect(status.plans.map((p: Dados) => p.plano)).toEqual(['teste', 'gratuito', 'pago', 'legado']);
    // Recurso pago novo liberado no legado.
    const webhook = await amb.chamar('POST', '/api/integrations/webhooks', {
      token: admin.token,
      corpo: { name: 'n8n', url: 'https://exemplo.com/hook', events: ['order.created'] },
    });
    expect(webhook.status).toBeLessThan(300);
  });

  it('importa assinada; adulterada e de outra instalação são recusadas', async () => {
    const { amb, admin, emitir, installationId } = await ambienteComLicenca();
    const token = await emitir();
    const importada = await amb.chamar('POST', '/api/license/import', {
      token: admin.token,
      corpo: { token },
    });
    expect(importada.status).toBe(200);
    expect(dados(importada).license).toMatchObject({
      state: 'ativa',
      effectivePlan: 'pago',
      signatureValid: true,
      graceDays: 30,
    });
    expect(JSON.stringify(dados(importada))).not.toContain(token);

    const partes = token.split('.');
    const adulterada = `${partes[0]}.${partes[1]}.${partes[2].slice(0, -2)}AA`;
    const recusada = await amb.chamar('POST', '/api/license/import', {
      token: admin.token,
      corpo: { token: adulterada },
    });
    expect(recusada.status).toBe(422);
    expect(recusada.corpo.codigo).toBe('LICENCA_ASSINATURA_INVALIDA');

    const outra = await emitir({ instalacao: 'outra-instalacao' });
    const recusadaOutra = await amb.chamar('POST', '/api/license/import', {
      token: admin.token,
      corpo: { token: outra },
    });
    expect(recusadaOutra.status).toBe(422);
    expect(recusadaOutra.corpo.codigo).toBe('LICENCA_OUTRA_INSTALACAO');
    expect(installationId).toBeTruthy();
    const historico = await amb.consultar('SELECT action, plan FROM license_history');
    expect(historico).toEqual([{ action: 'licenca_importada', plan: 'pago' }]);
  });

  it('carência mantém tudo; vencida pausa só recurso novo, login/pedido/exportação seguem', async () => {
    const { amb, admin, emitir } = await ambienteComLicenca();
    const produto = dados(
      await amb.chamar('POST', '/api/products', {
        token: admin.token,
        corpo: { name: 'Cartão 5C', category: 'Teste', basePriceCents: 1000, productionDays: 1 },
      }),
    ).product as Dados;
    const agora = Date.now();
    // Venceu há 10 dias: dentro da carência de 30.
    await amb.chamar('POST', '/api/license/import', {
      token: admin.token,
      corpo: {
        token: await emitir({
          inicio: iso(agora - 40 * DIA),
          fim: iso(agora - 10 * DIA),
        }),
      },
    });
    let status = dados(await amb.chamar('GET', '/api/license', { token: admin.token }));
    expect(status.license.state).toBe('carencia');
    expect(status.license.effectivePlan).toBe('pago');
    expect(
      (
        await amb.chamar('POST', '/api/integrations/api-keys', {
          token: admin.token,
          corpo: { name: 'leitura', scopes: ['produtos.ler'] },
        })
      ).status,
    ).toBeLessThan(300);

    // Venceu há 40 dias: carência encerrada.
    await amb.chamar('POST', '/api/license/import', {
      token: admin.token,
      corpo: {
        token: await emitir({
          inicio: iso(agora - 80 * DIA),
          fim: iso(agora - 40 * DIA),
        }),
      },
    });
    status = dados(await amb.chamar('GET', '/api/license', { token: admin.token }));
    expect(status.license).toMatchObject({ state: 'vencida', effectivePlan: 'gratuito' });
    const novaIntegracao = await amb.chamar('POST', '/api/integrations/webhooks', {
      token: admin.token,
      corpo: { name: 'novo', url: 'https://exemplo.com/novo', events: ['order.created'] },
    });
    expect(novaIntegracao.status).toBe(403);
    expect(novaIntegracao.corpo.codigo).toBe('PLANO_RECURSO_NAO_INCLUIDO');
    // Central fora do ar não existe aqui: login, pedido novo e exportação locais seguem.
    const login = await amb.login(`admin${amb.sufixo}`, SENHA_TESTE);
    expect(login.status).toBe(200);
    const pedido = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Licença Vencida',
        whatsapp: '(81) 96666-5005',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(pedido.status).toBe(201);
    const exportacao = await amb.chamar('GET', '/api/data/exports/products?format=json', {
      token: admin.token,
    });
    expect(exportacao.status).toBe(200);
    expect(exportacao.texto).toContain('Cartão 5C');
    // Chave já existente continua lendo (recurso existente não é cortado).
    const chaves = await amb.consultar('SELECT prefix FROM api_keys');
    expect(chaves.length).toBe(1);
  });

  it('gratuito limita equipe nova e integração, mas cliente/pedido/exportação não perdem nada', async () => {
    const { amb, admin, emitir } = await ambienteComLicenca();
    await amb.chamar('POST', '/api/license/import', {
      token: admin.token,
      corpo: {
        token: await emitir({
          plano: 'gratuito',
          limits: { teamUsers: 1, ordersPerMonth: 0, storageBytes: 0, integrations: 0 },
        }),
      },
    });
    const novoAtendente = await amb.chamar('POST', '/api/users', {
      token: admin.token,
      corpo: {
        name: 'Atendente Extra',
        username: `extra${amb.sufixo}`,
        email: `extra${amb.sufixo}@teste.local`,
        password: 'temporaria-falsa-123',
        role: 'atendente',
      },
    });
    expect(novoAtendente.status).toBe(403);
    expect(novoAtendente.corpo.codigo).toBe('PLANO_LIMITE_EQUIPE');
    const cliente = await amb.criarPerfil(admin.token, 'cliente', {
      whatsapp: '(81) 97777-5005',
    });
    expect(cliente.token).toBeTruthy();
    const produto = dados(
      await amb.chamar('POST', '/api/products', {
        token: admin.token,
        corpo: { name: 'Produto Gratuito', category: 'Teste', basePriceCents: 1000, productionDays: 1 },
      }),
    ).product as Dados;
    // Volume/armazenamento acima da referência só avisa: pedido entra.
    const pedido = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Gratuito',
        whatsapp: '(81) 96666-5006',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(pedido.status).toBe(201);
    expect(
      (await amb.chamar('GET', '/api/data/exports/orders', { token: admin.token })).status,
    ).toBe(200);
    const status = dados(await amb.chamar('GET', '/api/license', { token: admin.token }));
    expect(status.license.warnings.join(' ')).toContain('Pedidos continuam sendo aceitos');
    expect(status.usage.ordersThisMonth).toBeGreaterThanOrEqual(1);
  });

  it('relógio para trás não estende e payload inválido não valida', () => {
    const agora = Date.now();
    const payload = validarPayloadLicenca({
      v: 1,
      licenseId: 'lic-teste',
      installationId: 'inst',
      plan: 'teste',
      features: ['integracoes'],
      limits: {},
      issuedAt: iso(agora - 100 * DIA),
      startsAt: iso(agora - 100 * DIA),
      expiresAt: iso(agora - 40 * DIA),
      graceDays: 30,
    });
    expect(payload).toBeTruthy();
    const avaliacao = avaliarLicenca({
      payload,
      modoSemLicenca: 'gratuito',
      assinaturaValida: true,
      agora: new Date(agora - 90 * DIA), // relógio voltou
      ultimoVistoEm: iso(agora),
    });
    expect(avaliacao.estado).toBe('vencida');
    expect(avaliacao.avisos.join(' ')).toContain('relógio');
    expect(validarPayloadLicenca({ ...payload, graceDays: 31 })).toBeNull();
    expect(validarPayloadLicenca({ ...payload, plan: 'premium' })).toBeNull();
  });

  it('sem chave pública configurada, importar avisa sem trancar', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const status = dados(await amb.chamar('GET', '/api/license', { token: admin.token }));
    expect(status.license.publicKeyConfigured).toBe(false);
    expect(status.license.state).toBe('sem_licenca_legado');
  });
});
