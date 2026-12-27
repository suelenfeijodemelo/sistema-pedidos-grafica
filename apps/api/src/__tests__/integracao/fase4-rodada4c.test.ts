import { describe, expect, it } from 'vitest';
import { criarAmbiente, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 4, Rodada 4C (manual §68): webhooks assinados
 * enfileirados nos eventos do pedido (sem rede real: ambiente de
 * teste desliga a entrega e ela fica pendente), permissão sensível
 * só da administradora e chaves de API somente leitura por escopo.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambienteBase() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const cliente = await amb.criarPerfil(admin.token, 'cliente', {
    whatsapp: '(81) 97777-4003',
  });
  const produto = dados(
    await amb.chamar('POST', '/api/products', {
      token: admin.token,
      corpo: { name: 'Cartão 4C', category: 'Papelaria', basePriceCents: 10000, productionDays: 3 },
    }),
  ).product as Dados;
  return { amb, admin, atendente, cliente, produto };
}

describe('webhooks (4C)', () => {
  it('só administradora gerencia; URL interna recusa; segredo só na criação', async () => {
    const { amb, admin, atendente, cliente } = await ambienteBase();
    expect((await amb.chamar('GET', '/api/integrations')).status).toBe(401);
    for (const pessoa of [atendente, cliente]) {
      expect((await amb.chamar('GET', '/api/integrations', { token: pessoa.token })).status).toBe(403);
      expect(
        (
          await amb.chamar('POST', '/api/integrations/webhooks', {
            token: pessoa.token,
            corpo: { name: 'X', url: 'https://exemplo.com/hook', events: ['order.created'] },
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await amb.chamar('POST', '/api/integrations/api-keys', {
            token: pessoa.token,
            corpo: { name: 'X', scopes: ['produtos.ler'] },
          })
        ).status,
      ).toBe(403);
    }
    // Perfil personalizado com a permissão gravada continua sem acesso:
    // integracoes.gerenciar é sensível e só funciona p/ role=admin.
    const perfil = dados(
      await amb.chamar('POST', '/api/access-profiles', {
        token: admin.token,
        corpo: { name: 'Tentando integrações', cloneFromId: 2 },
      }),
    ).profile as Dados;
    await amb.chamar('PATCH', `/api/access-profiles/${perfil.id}`, {
      token: admin.token,
      corpo: { permissions: [...perfil.permissions, 'integracoes.gerenciar'] },
    });
    await amb.chamar('PATCH', `/api/users/${atendente.user.id}`, {
      token: admin.token,
      corpo: { accessProfileId: perfil.id },
    });
    expect((await amb.chamar('GET', '/api/integrations', { token: atendente.token })).status).toBe(403);

    for (const url of [
      'http://exemplo.com/hook',
      'https://127.0.0.1/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://localhost/hook',
    ]) {
      const recusado = await amb.chamar('POST', '/api/integrations/webhooks', {
        token: admin.token,
        corpo: { name: 'Interno', url, events: ['order.created'] },
      });
      expect(recusado.status, url).toBe(422);
      expect(recusado.corpo.codigo).toBe('WEBHOOK_URL_INVALIDA');
    }

    const criado = await amb.chamar('POST', '/api/integrations/webhooks', {
      token: admin.token,
      corpo: {
        name: 'Produção externa',
        url: 'https://exemplo.com/cardgraf',
        events: ['order.created', 'order.ready', 'order.payment_confirmed'],
      },
    });
    expect(criado.status).toBe(201);
    expect(dados(criado).secret).toMatch(/^whsec_/);
    const lista = dados(await amb.chamar('GET', '/api/integrations', { token: admin.token }));
    expect(lista.webhooks).toHaveLength(1);
    expect(JSON.stringify(lista)).not.toContain(dados(criado).secret);
    expect(JSON.stringify(lista)).not.toContain('secretCiphertext');
    // Banco guarda cifrado, nunca o segredo em claro.
    const linha = (await amb.consultar('SELECT secret_ciphertext FROM webhook_endpoints'))[0];
    expect(String(linha.secret_ciphertext)).not.toContain(dados(criado).secret);
  });

  it('pedido criado/pronto enfileira entrega pendente com payload mínimo, sem travar', async () => {
    const { amb, admin, produto } = await ambienteBase();
    await amb.chamar('POST', '/api/integrations/webhooks', {
      token: admin.token,
      corpo: {
        name: 'Eventos',
        url: 'https://exemplo.com/hook',
        events: ['order.created', 'order.ready', 'order.status_changed', 'order.payment_confirmed'],
      },
    });
    const pedidoResposta = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Webhook',
        whatsapp: '(81) 96666-4003',
        document: '123.456.789-00',
        address: 'Rua Secreta, 123',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(pedidoResposta.status).toBe(201);
    const pedido = dados(pedidoResposta).order as Dados;

    let entregas = await amb.consultar(
      'SELECT event_type, status, attempts, payload_json FROM webhook_deliveries ORDER BY id',
    );
    expect(entregas.map((e) => e.event_type)).toEqual(['order.created', 'order.payment_confirmed']);
    // Ambiente de teste não chama rede real: fica pendente, 0 tentativas.
    expect(entregas[0]).toMatchObject({ status: 'pendente', attempts: 0 });
    const payload = String(entregas[0].payload_json);
    expect(payload).toContain(pedido.code);
    for (const proibido of ['123.456', '96666', 'Rua Secreta', 'document', 'whatsapp', 'address']) {
      expect(payload).not.toContain(proibido);
    }

    const pronto = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { productionStatus: 'pronto' },
    });
    expect(pronto.status).toBe(200);
    entregas = await amb.consultar(
      'SELECT event_type FROM webhook_deliveries ORDER BY id',
    );
    expect(entregas.map((e) => e.event_type)).toContain('order.ready');
    expect(entregas.map((e) => e.event_type)).toContain('order.status_changed');

    // Reenvio manual de pendente continua pendente no teste (sem rede).
    const lista = dados(await amb.chamar('GET', '/api/integrations', { token: admin.token }));
    const entrega = (lista.deliveries as Dados[])[0];
    const reenvio = await amb.chamar(
      'POST',
      `/api/integrations/webhook-deliveries/${entrega.id}/resend`,
      { token: admin.token, corpo: {} },
    );
    expect(reenvio.status).toBe(200);
    expect(dados(reenvio).delivery.status).toBe('pendente');
  });
});

describe('chaves de API somente leitura (4C)', () => {
  it('escopo confere, sem chave 401, revogada 401 e escrita não existe', async () => {
    const { amb, admin, produto } = await ambienteBase();
    await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Chave',
        whatsapp: '(81) 95555-4003',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    const criada = await amb.chamar('POST', '/api/integrations/api-keys', {
      token: admin.token,
      corpo: { name: 'Só produtos', scopes: ['produtos.ler'] },
    });
    expect(criada.status).toBe(201);
    const chave = dados(criada).key as string;
    expect(chave).toMatch(/^gk_/); // prefixo neutro (5A); cgk_ legado continua aceito
    const lista = dados(await amb.chamar('GET', '/api/integrations', { token: admin.token }));
    expect(JSON.stringify(lista)).not.toContain(chave);
    expect(JSON.stringify(lista)).not.toContain('keyHash');

    expect((await amb.chamar('GET', '/api/integrations/data/products')).status).toBe(401);
    expect(
      (await amb.chamar('GET', '/api/integrations/data/products', {
        cabecalhos: { 'X-Api-Key': 'cgk_errada.x' },
      })).status,
    ).toBe(401);
    const produtos = await amb.chamar('GET', '/api/integrations/data/products', {
      cabecalhos: { 'X-Api-Key': chave },
    });
    expect(produtos.status).toBe(200);
    expect(JSON.stringify(dados(produtos))).toContain('Cartão 4C');
    expect(JSON.stringify(dados(produtos))).not.toContain('photoKey');

    // Sem escopo de pedidos/clientes: 403 nomeando a falta de escopo.
    for (const caminho of ['/api/integrations/data/orders', '/api/integrations/data/customers']) {
      const semEscopo = await amb.chamar('GET', caminho, { cabecalhos: { 'X-Api-Key': chave } });
      expect(semEscopo.status).toBe(403);
      expect(semEscopo.corpo.codigo).toBe('CHAVE_API_SEM_ESCOPO');
    }
    // Chave não escreve: não há POST de dados e gestão exige login admin.
    expect(
      (await amb.chamar('POST', '/api/integrations/data/products', {
        cabecalhos: { 'X-Api-Key': chave },
        corpo: {},
      })).status,
    ).toBe(401);

    const chaveId = dados(criada).apiKey.id as number;
    expect(
      (await amb.chamar('DELETE', `/api/integrations/api-keys/${chaveId}`, { token: admin.token }))
        .status,
    ).toBe(200);
    expect(
      (await amb.chamar('GET', '/api/integrations/data/products', {
        cabecalhos: { 'X-Api-Key': chave },
      })).status,
    ).toBe(401);
  });

  it('limite de 60/min por chave responde 429', async () => {
    const { amb, admin } = await ambienteBase();
    const criada = await amb.chamar('POST', '/api/integrations/api-keys', {
      token: admin.token,
      corpo: { name: 'Limite', scopes: ['produtos.ler'] },
    });
    const chave = dados(criada).key as string;
    let ultimoStatus = 0;
    for (let i = 0; i < 61; i++) {
      ultimoStatus = (
        await amb.chamar('GET', '/api/integrations/data/products', {
          cabecalhos: { 'X-Api-Key': chave },
        })
      ).status;
    }
    expect(ultimoStatus).toBe(429);
  });
});
