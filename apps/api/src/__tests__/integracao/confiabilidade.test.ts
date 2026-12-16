import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';
import { criarDb } from '../../db/client';
import { DrizzleOrdersRepository } from '../../repositories/orders.repository';

/**
 * Integração — Passo 9 (confiabilidade):
 * 1. pedido + itens + pagamento inicial atômicos e sem duplicar
 *    (chave de idempotência);
 * 2. e-mail/WhatsApp fora do caminho da resposta (waitUntil) e
 *    reenvio dos pendentes pelo Cron, sem duplicar aviso enviado;
 * 3. datas/prazos em America/Recife, pulando feriados nacionais.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambienteComProduto() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  const cliente = await amb.criarPerfil(admin.token, 'cliente');
  const outroCliente = await amb.criarPerfil(admin.token, 'cliente');
  const r = await amb.chamar('POST', '/api/products', {
    token: admin.token,
    corpo: {
      name: 'Cartão confiabilidade',
      category: 'Teste',
      basePriceCents: 10000,
      productionDays: 5,
      sizes: [{ label: 'Padrão', factor: 1 }],
      colorOptions: [{ colors: 1, factor: 1 }],
      variations: [],
    },
  });
  if (r.status !== 201) throw new Error(`criar produto falhou: ${r.status} ${r.texto}`);
  return { amb, admin, cliente, outroCliente, produto: dados(r).product as Dados };
}

function corpoPedido(produtoId: number, extras: Dados = {}): Dados {
  return {
    items: [{ productId: produtoId, size: 'Padrão', colors: 1, quantity: 2 }],
    paidOption: 'pago_50',
    artOption: 'enviar',
    ...extras,
  };
}

describe('Passo 9.1 — pedido sem duplicar (idempotência)', () => {
  it('reenvio com a mesma chave devolve o mesmo pedido, sem duplicar pagamento nem aviso', async () => {
    const { amb, cliente, produto } = await ambienteComProduto();
    const chave = 'tentativa-abc-123';
    const primeira = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: corpoPedido(produto.id, { idempotencyKey: chave }),
    });
    expect(primeira.status).toBe(201);
    const pedido = dados(primeira).order as Dados;
    expect(pedido.code).toMatch(/^CG-\d{4}$/);
    expect(pedido.totalCents).toBe(20000);

    // Toque duplo / retry após queda de rede: mesma chave, mesmo corpo.
    const reenvio = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: corpoPedido(produto.id, { idempotencyKey: chave }),
    });
    expect(reenvio.status).toBe(201);
    expect((dados(reenvio).order as Dados).id).toBe(pedido.id);
    expect((dados(reenvio).order as Dados).code).toBe(pedido.code);

    const pedidos = await amb.consultar('SELECT id FROM orders');
    expect(pedidos).toHaveLength(1);
    const pagamentos = await amb.consultar(
      'SELECT id, status FROM payments WHERE order_id = ?',
      pedido.id,
    );
    expect(pagamentos).toHaveLength(1);
    expect(pagamentos[0].status).toBe('pendente');
    const avisos = await amb.consultar(
      "SELECT id FROM external_notifications WHERE event_type = 'pedido_registrado'",
    );
    expect(avisos).toHaveLength(2); // e-mail + WhatsApp, uma vez só
  });

  it('chave no cabeçalho Idempotency-Key também protege; chave nova cria pedido novo', async () => {
    const { amb, admin, produto } = await ambienteComProduto();
    const corpo = {
      clientName: 'Cliente Balcão',
      whatsapp: '(81) 99999-0000',
      items: [{ productId: produto.id, size: 'Padrão', colors: 1, quantity: 1 }],
      paidOption: 'pago_50',
    };
    const primeira = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo,
      cabecalhos: { 'Idempotency-Key': 'cabecalho-xyz-9' },
    });
    const reenvio = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo,
      cabecalhos: { 'Idempotency-Key': 'cabecalho-xyz-9' },
    });
    expect((dados(reenvio).order as Dados).id).toBe((dados(primeira).order as Dados).id);

    const outraTentativa = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: { ...corpo, idempotencyKey: 'outra-tentativa-1' },
    });
    expect((dados(outraTentativa).order as Dados).id).not.toBe((dados(primeira).order as Dados).id);
    expect(await amb.consultar('SELECT id FROM orders')).toHaveLength(2);
  });

  it('a mesma chave em outra conta não alcança o pedido alheio', async () => {
    const { amb, cliente, outroCliente, produto } = await ambienteComProduto();
    const chave = 'chave-igual-123';
    const primeira = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: corpoPedido(produto.id, { idempotencyKey: chave }),
    });
    const deOutra = await amb.chamar('POST', '/api/orders', {
      token: outroCliente.token,
      corpo: corpoPedido(produto.id, { idempotencyKey: chave }),
    });
    expect(deOutra.status).toBe(201);
    expect((dados(deOutra).order as Dados).id).not.toBe((dados(primeira).order as Dados).id);
    expect(await amb.consultar('SELECT id FROM orders')).toHaveLength(2);
  });

  it('falha no meio da gravação não deixa pedido parcial (batch atômico)', async () => {
    const { amb } = await ambienteComProduto();
    const repo = new DrizzleOrdersRepository(criarDb(amb.db as never));
    const agora = new Date().toISOString();
    // Item com productName nulo viola NOT NULL no meio do batch:
    // pedido e pagamento inicial precisam desfazer junto.
    await expect(
      repo.criarPedidoCompleto(
        {
          code: 'TMP-falha-atomica',
          clientName: 'Cliente Falha',
          totalCents: 10000,
          createdAt: agora,
          updatedAt: agora,
        },
        [
          {
            productId: 1,
            productName: null as never,
            quantity: 1,
            unitPriceCents: 10000,
            totalCents: 10000,
          },
        ],
        [
          {
            amountCents: 5000,
            method: 'Pix',
            status: 'confirmado',
            createdAt: agora,
            updatedAt: agora,
          },
        ],
      ),
    ).rejects.toThrow();
    expect(await amb.consultar('SELECT id FROM orders')).toHaveLength(0);
    expect(await amb.consultar('SELECT id FROM order_items')).toHaveLength(0);
    expect(await amb.consultar('SELECT id FROM payments')).toHaveLength(0);
  });
});
