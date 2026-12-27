import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { criarAmbiente, SENHA_TESTE, TOKEN_SETUP_TESTE, type RespostaTeste } from './ajuda';
import {
  linhasOrcamentoPdf,
  mensagemPedidoRegistrado,
  type PedidoExterno,
} from '../../domain/notificacoes-externas';
import { linhasReciboPdf, type SnapshotRecibo } from '../../domain/recibo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

const identidadeExemplo = {
  businessName: 'Gráfica Exemplo',
  shortName: 'Exemplo',
  publicUrl: 'https://exemplo.test',
  whatsapp: '(11) 98888-7777',
  instagram: '@grafica.exemplo',
  senderName: 'Gráfica Exemplo',
  senderEmail: 'contato@exemplo.test',
  city: 'São Paulo',
  state: 'SP',
  timezone: 'America/Sao_Paulo',
  orderPrefix: 'GE',
  legalName: 'Gráfica Exemplo LTDA',
  document: '00.000.000/0001-00',
  address: 'Rua Exemplo, 100 - São Paulo/SP',
  termsNotes: 'Observação dos termos da Gráfica Exemplo.',
};

function corpoSetup(amb: ReturnType<typeof criarAmbiente>, extras: Dados = {}) {
  return {
    name: 'Dona Exemplo',
    username: `dona${amb.sufixo}`,
    email: `dona${amb.sufixo}@exemplo.test`,
    password: SENHA_TESTE,
    lgpdAccepted: true,
    setupToken: TOKEN_SETUP_TESTE,
    catalogMode: 'vazio',
    identity: identidadeExemplo,
    ...extras,
  };
}

describe('Fase 5 Rodada 5A — identidade, setup e catálogo', () => {
  it('banco novo nasce neutro, sem contato da CardGraf, e setup exige token válido', async () => {
    const amb = criarAmbiente();
    const publica = await amb.chamar('GET', '/api/installation');
    expect(publica.status).toBe(200);
    expect(dados(publica).installation).toMatchObject({
      businessName: 'Minha Gráfica',
      whatsapp: '',
      instagram: '',
      orderPrefix: 'PED',
      timezone: 'America/Sao_Paulo',
    });
    expect(JSON.stringify(dados(publica))).not.toContain('CardGraf');
    expect(JSON.stringify(dados(publica))).not.toContain('senderEmail');
    const status = await amb.chamar('GET', '/api/setup/status');
    expect(dados(status)).toMatchObject({
      needsAdmin: true,
      setupRequired: true,
      setupTokenRequired: true,
    });

    const semToken = await amb.chamar('POST', '/api/setup', {
      corpo: corpoSetup(amb, { setupToken: undefined }),
    });
    expect(semToken.status).toBe(403);
    expect(semToken.corpo.codigo).toBe('SETUP_TOKEN_INVALIDO');
    const errado = await amb.chamar('POST', '/api/setup', {
      corpo: corpoSetup(amb, { setupToken: 'errado' }),
    });
    expect(errado.status).toBe(403);
    expect(errado.corpo.codigo).toBe('SETUP_TOKEN_INVALIDO');
    expect(await amb.consultar('SELECT id FROM users')).toHaveLength(0);
  });

  it('token expirado é recusado sem criar administradora', async () => {
    const amb = criarAmbiente({ setupTokenExpiresAt: '2020-01-01T00:00:00.000Z' });
    const r = await amb.chamar('POST', '/api/setup', { corpo: corpoSetup(amb) });
    expect(r.status).toBe(403);
    expect(r.corpo.codigo).toBe('SETUP_TOKEN_EXPIRADO');
    expect(await amb.consultar('SELECT id FROM users')).toHaveLength(0);
  });

  it('setup válido grava identidade, catálogo vazio continua vazio e repetição é recusada', async () => {
    const amb = criarAmbiente();
    const r = await amb.chamar('POST', '/api/setup', { corpo: corpoSetup(amb) });
    expect(r.status).toBe(201);
    expect(dados(r).installation).toMatchObject({
      businessName: 'Gráfica Exemplo',
      shortName: 'Exemplo',
      orderPrefix: 'GE',
    });
    expect(JSON.stringify(dados(r))).not.toContain('senderEmail');
    const produtos = await amb.chamar('GET', '/api/products', { token: dados(r).token });
    expect(dados(produtos).products).toEqual([]);
    expect(await amb.consultar('SELECT id FROM products')).toHaveLength(0);
    const repetido = await amb.chamar('POST', '/api/setup', {
      corpo: corpoSetup(amb, { username: `outra${amb.sufixo}`, email: `outra${amb.sufixo}@exemplo.test` }),
    });
    expect(repetido.status).toBe(409);
  });

  it('catálogo exemplo nasce inativo, marcado e fora da vitrine', async () => {
    const amb = criarAmbiente();
    const r = await amb.chamar('POST', '/api/setup', {
      corpo: corpoSetup(amb, { catalogMode: 'exemplo' }),
    });
    expect(r.status).toBe(201);
    const linhas = await amb.consultar('SELECT name, active, simulated FROM products');
    expect(linhas.length).toBeGreaterThan(0);
    expect(linhas.every((p) => p.active === 0 && p.simulated === 1)).toBe(true);
    expect(linhas.every((p) => String(p.name).startsWith('Exemplo — '))).toBe(true);
    const vitrine = await amb.chamar('GET', '/api/products');
    // Inativo aparece apagado/indisponível (Rodada 3), nunca comprável:
    expect(dados(vitrine).products.length).toBeGreaterThan(0);
    expect(dados(vitrine).products.every((p: Dados) => p.active === false)).toBe(true);
    expect(dados(vitrine).products[0]).not.toHaveProperty('simulated');
    const compra = await amb.chamar('POST', '/api/orders', {
      token: dados(r).token,
      corpo: {
        clientName: 'Cliente Exemplo',
        whatsapp: '(11) 98888-0000',
        items: [{ productId: dados(vitrine).products[0].id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(compra.status).toBeGreaterThanOrEqual(400);
    const interno = await amb.chamar('GET', '/api/products', { token: dados(r).token });
    expect(dados(interno).products[0]).toMatchObject({ simulated: true, active: false });
  });

  it('catálogo importar não semeia produto', async () => {
    const amb = criarAmbiente();
    const r = await amb.chamar('POST', '/api/setup', {
      corpo: corpoSetup(amb, { catalogMode: 'importar' }),
    });
    expect(r.status).toBe(201);
    expect(dados(r).catalogMode).toBe('importar');
    expect(await amb.consultar('SELECT id FROM products')).toHaveLength(0);
  });

  it('configuração só com site.identidade; valida campos e prefixo só vale p/ pedido novo', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    expect((await amb.chamar('GET', '/api/installation/settings')).status).toBe(401);
    expect(
      (await amb.chamar('GET', '/api/installation/settings', { token: atendente.token })).status,
    ).toBe(403);
    const atual = await amb.chamar('GET', '/api/installation/settings', { token: admin.token });
    expect(atual.status).toBe(200);
    expect(dados(atual).installation).toMatchObject({
      businessName: 'CardGraf SG',
      instagram: '@cardgrafsg',
      timezone: 'America/Recife',
      orderPrefix: 'CG',
    });
    const invalido = await amb.chamar('PUT', '/api/installation', {
      token: admin.token,
      corpo: { timezone: 'Fuso/Invalido' },
    });
    expect(invalido.status).toBe(400);
    expect(invalido.corpo.mensagem).toContain('fuso');

    const produto = dados(
      await amb.chamar('POST', '/api/products', {
        token: admin.token,
        corpo: { name: 'Produto Prefixo', category: 'Teste', basePriceCents: 10000, productionDays: 2 },
      }),
    ).product;
    const pedido1 = dados(
      await amb.chamar('POST', '/api/orders', {
        token: admin.token,
        corpo: {
          clientName: 'Cliente Prefixo',
          whatsapp: '(81) 99999-2222',
          items: [{ productId: produto.id, quantity: 1 }],
          paidOption: 'pago_50',
          artOption: 'enviar',
        },
      }),
    ).order;
    expect(pedido1.code).toMatch(/^CG-\d{4}$/);
    const salvo = await amb.chamar('PUT', '/api/installation', {
      token: admin.token,
      corpo: { orderPrefix: 'GE' },
    });
    expect(salvo.status).toBe(200);
    const pedido2 = dados(
      await amb.chamar('POST', '/api/orders', {
        token: admin.token,
        corpo: {
          clientName: 'Cliente Prefixo Dois',
          whatsapp: '(81) 99999-3333',
          items: [{ productId: produto.id, quantity: 1 }],
          paidOption: 'pago_50',
          artOption: 'enviar',
        },
      }),
    ).order;
    expect(pedido2.code).toMatch(/^GE-\d{4}$/);
    const antigo = await amb.chamar('GET', `/api/orders/${pedido1.id}`, { token: admin.token });
    expect(dados(antigo).order.code).toBe(pedido1.code);
  });

  it('ícone e manifest dinâmicos usam a identidade e content-type certo', async () => {
    const amb = criarAmbiente();
    await amb.chamar('POST', '/api/setup', { corpo: corpoSetup(amb) });
    const icone = await amb.chamar('GET', '/api/installation/icon.svg');
    expect(icone.status).toBe(200);
    expect(icone.cabecalhos.get('content-type')).toContain('image/svg+xml');
    expect(icone.cabecalhos.get('x-content-type-options')).toBe('nosniff');
    expect(icone.texto).toContain('EX'); // iniciais do nome curto
    expect(icone.texto).not.toContain('CardGraf');
    const manifest = await amb.chamar('GET', '/api/installation/manifest.webmanifest');
    expect(manifest.status).toBe(200);
    expect(manifest.cabecalhos.get('content-type')).toContain('application/manifest+json');
    expect(manifest.cabecalhos.get('x-content-type-options')).toBe('nosniff');
    expect(manifest.texto).toContain('Gráfica Exemplo');
    expect(manifest.texto).not.toContain('CardGraf');
  });

  it('Gráfica Exemplo aparece em orçamento/e-mail/recibo sem CardGraf', () => {
    const pedido: PedidoExterno = {
      id: 1,
      code: 'GE-0001',
      clientUserId: null,
      clientName: 'Maria',
      whatsapp: '5511988887777',
      status: 'pago_50',
      productionStatus: 'orcamento_enviado',
      paymentStatus: 'pago_50',
      customStatusId: null,
      artOption: 'enviar',
      subtotalCents: 10000,
      discountCents: 0,
      artFeeCents: 0,
      totalCents: 10000,
      entry1AmountCents: 5000,
      entry1Method: 'Pix',
      entry2AmountCents: 0,
      entry2Method: 'Pix',
      remainingCents: 5000,
      deliveryType: 'retirada',
      pickupPointName: 'Balcão',
      address: '',
      dueDate: null,
      flow: { steps: [], currentStep: null },
      items: [],
      identidade: identidadeExemplo,
    };
    const orcamento = linhasOrcamentoPdf(pedido).join('\n');
    const email = mensagemPedidoRegistrado(pedido);
    expect(orcamento).toContain('Gráfica Exemplo');
    expect(email.assunto).toContain('Exemplo');
    expect(`${orcamento}\n${email.assunto}\n${email.texto}`).not.toContain('CardGraf');
    expect(`${orcamento}\n${email.texto}`).not.toContain('99658');

    const snapshot: SnapshotRecibo = {
      formato: 1,
      loja: {
        nome: 'Gráfica Exemplo',
        nomeCurto: 'Exemplo',
        instagram: '@grafica.exemplo',
        whatsapp: '5511988887777',
        publicUrl: 'https://exemplo.test',
        cidade: 'São Paulo',
        uf: 'SP',
        timezone: 'America/Sao_Paulo',
        legalName: 'Gráfica Exemplo LTDA',
        document: '00.000.000/0001-00',
        address: 'Rua Exemplo, 100',
      },
      pedido: {
        id: 1,
        code: 'GE-0001',
        createdAt: '2026-12-27T12:00:00.000Z',
        dueDate: null,
        productionStatus: 'entregue',
        paymentStatus: 'pago_100',
        artOption: 'enviar',
      },
      cliente: { name: 'Maria', whatsapp: '', email: null, documentMasked: null, address: '' },
      itens: [],
      valores: {
        subtotalCents: 10000,
        tierDiscountCents: 0,
        globalDiscountCents: 0,
        discountCents: 0,
        finishesTotalCents: 0,
        artFeeCents: 0,
        totalCents: 10000,
        interestCents: 0,
        amountDueCents: 10000,
      },
      pagamentos: [],
      resumoPagamento: { confirmedCents: 10000, pendingCents: 0, reversedCents: 0, remainingCents: 0 },
      entrega: {
        deliveryType: 'retirada',
        address: '',
        pickupPointName: 'Balcão',
        pickupPointAddress: null,
        deliveredAt: '2026-12-27T13:00:00.000Z',
        deliveredByName: 'Dona Exemplo',
        receiverName: 'Maria',
        receiverDocumentMasked: null,
        signedAt: '2026-12-27T13:00:00.000Z',
        generatedAt: '2026-12-27T13:00:00.000Z',
        version: 1,
        correctionReason: null,
        retroativo: false,
      },
      assinaturaHash: 'teste',
    };
    const recibo = linhasReciboPdf(snapshot, 'ABCD').join('\n');
    expect(recibo).toContain('GRÁFICA EXEMPLO');
    expect(recibo).not.toContain('CardGraf');
  });

  it('busca de fixos: fluxos não carregam CardGraf/contato fora do permitido estreito', () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const raiz = path.resolve(aqui, '../../../../..');
    const alvos = [
      'apps/api/src',
      'apps/web/src',
      'packages/regras/src',
      'apps/web/index.html',
      'apps/web/public/favicon.svg',
      'apps/web/public/site.webmanifest',
    ];
    const permitidos = new Set([
      // Nome interno do pacote/arquivo e retrato da instalação atual
      // ficam fora destes alvos; aqui só opções de fuso da tela.
      'apps/web/src/pages/TelaLogin.tsx',
      'apps/web/src/pages/IdentidadeInstalacaoForm.tsx',
    ]);
    const proibido = /CardGraf|cardgrafsg|5581996587414|99658-7414|America\/Recife/;
    const achados: string[] = [];
    const visitar = (rel: string) => {
      const abs = path.join(raiz, rel);
      if (statSync(abs).isDirectory()) {
        for (const nome of readdirSync(abs)) visitar(path.join(rel, nome));
        return;
      }
      if (!/\.(ts|tsx|html|svg|webmanifest)$/.test(rel)) return;
      if (rel.includes('/__tests__/')) return;
      const texto = readFileSync(abs, 'utf8');
      texto.split('\n').forEach((linha, i) => {
        if (!proibido.test(linha)) return;
        // Imports do pacote interno @cardgraf/* não são identidade.
        if (linha.includes('@cardgraf/')) return;
        if (permitidos.has(rel) && linha.includes('America/Recife')) return;
        achados.push(`${rel}:${i + 1}: ${linha.trim()}`);
      });
    };
    alvos.forEach(visitar);
    expect(achados).toEqual([]);
  });
});
