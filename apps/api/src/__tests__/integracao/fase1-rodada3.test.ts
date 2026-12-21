import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 1, Rodada 3 (plano de evolução aprovado em
 * 21/12/2026): produto indisponível aparece marcado no catálogo
 * (público e logado), sem botão de compra na tela; servidor recusa
 * pedido novo sem gravar nada; adm reativa e volta a comprar;
 * pedido antigo é preservado ao desativar depois.
 */

// Resposta JSON dinâmica da API, conferida campo a campo nos expects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function criarProduto(amb: AmbienteTeste, tokenAdmin: string, nome = 'Cartão Rodada 3') {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: { name: nome, category: 'Papelaria', basePriceCents: 10000, productionDays: 4 },
  });
  if (r.status !== 201) throw new Error(`criar produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

describe('Fase 1 Rodada 3 — produto indisponível', () => {
  it('pedido novo com indisponível é recusado sem gravar pedido, ficha ou pagamento', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token);
    await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { active: false },
    });

    // Cliente e equipe: ninguém compra indisponível, nem pela API direta.
    for (const pessoa of [cliente, atendente, admin]) {
      const r = await amb.chamar('POST', '/api/orders', {
        token: pessoa.token,
        corpo: {
          clientName: 'Cliente Balcão Novo',
          whatsapp: '(81) 97777-1001',
          items: [{ productId: produto.id, quantity: 1 }],
          paidOption: 'pago_50',
          artOption: 'enviar',
        },
      });
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('PRODUTO_INATIVO');
    }
    expect(await amb.consultar('SELECT id FROM orders')).toHaveLength(0);
    expect(await amb.consultar('SELECT id FROM payments')).toHaveLength(0);
    // Nenhuma ficha nova nasceu das tentativas recusadas (só a do cliente).
    const fichas = await amb.consultar('SELECT name FROM customers');
    expect(fichas.some((f) => f.name === 'Cliente Balcão Novo')).toBe(false);
  });

  it('reativar volta a comprar; não-adm não desativa nem reativa', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token);
    await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { active: false },
    });

    for (const pessoa of [atendente, designer, cliente]) {
      const r = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
        token: pessoa.token,
        corpo: { active: true },
      });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }
    const visitante = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      corpo: { active: true },
    });
    expect(visitante.status).toBe(401);

    const reativado = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { active: true },
    });
    expect(reativado.status).toBe(200);
    expect(dados(reativado).product.active).toBe(true);

    const pedido = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: {
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(pedido.status).toBe(201);
    expect(dados(pedido).order.totalCents).toBe(10000);
  });

  it('desativar depois preserva pedido antigo e edição legítima segue', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token);

    const criado = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: {
        items: [{ productId: produto.id, quantity: 2 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(criado.status).toBe(201);
    const pedido = dados(criado).order as Dados;
    expect(pedido.totalCents).toBe(20000);

    await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { active: false },
    });

    // Pedido antigo intacto: item, valor e histórico iguais.
    const relido = await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: admin.token });
    expect(relido.status).toBe(200);
    const depois = dados(relido).order as Dados;
    expect(depois.totalCents).toBe(20000);
    expect(depois.items).toHaveLength(1);
    expect(depois.items[0]).toMatchObject({
      productId: produto.id,
      productName: 'Cartão Rodada 3',
      quantity: 2,
      totalCents: 20000,
    });

    // Edição legítima do pedido antigo (observação) não é barrada:
    // a edição de pedido não troca itens, então nada novo indisponível entra.
    const editado = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { notes: 'Cliente ligou depois da desativação' },
    });
    expect(editado.status).toBe(200);
    expect(dados(editado).order.totalCents).toBe(20000);
  });
});
