import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';
import {
  linhasCriacaoArteExterna,
  linhasOrcamentoPdf,
  mensagemPedidoRegistrado,
  type PedidoExterno,
} from '../../domain/notificacoes-externas';

/**
 * Integração — Fase 1, Rodada 5 (decisão da Suelen em 21/12/2026):
 * valor da criação de arte por produto, editável pela administradora
 * no painel/cadastro (0 = grátis; padrão R$ 40,00), cobrado uma vez
 * por linha/item do carrinho — quantidade não multiplica e o mesmo
 * produto em duas linhas cobra duas vezes. Retrato por item no
 * pedido; mudar o painel depois não altera pedido antigo.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function criarProduto(
  amb: AmbienteTeste,
  tokenAdmin: string,
  nome: string,
  extras: Record<string, unknown> = {},
) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: {
      name: nome,
      category: 'Papelaria',
      basePriceCents: 10000,
      productionDays: 4,
      ...extras,
    },
  });
  if (r.status !== 201) throw new Error(`criar produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

async function pedidoCliente(
  amb: AmbienteTeste,
  token: string,
  items: { productId: number; quantity: number }[],
  artOption: 'enviar' | 'contratar',
) {
  const r = await amb.chamar('POST', '/api/orders', {
    token,
    corpo: { items, paidOption: 'pago_50', artOption },
  });
  if (r.status !== 201) throw new Error(`criar pedido falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

describe('Fase 1 Rodada 5 — arte por produto editável', () => {
  it('padrão R$ 40 no novo e no catálogo; adm edita/grátis, não-adm recusado, negativo nomeia o campo', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');

    const produto = await criarProduto(amb, admin.token, 'Cartão Rodada 5');
    expect(produto.artFeeCents).toBe(4000);

    // Catálogo público expõe a arte (sem gabarito) e os semeados nascem no padrão.
    const publico = await amb.chamar('GET', '/api/products');
    expect(publico.status).toBe(200);
    const lista = dados(publico).products as Dados[];
    expect(lista.length).toBeGreaterThan(1);
    expect(lista.every((p) => typeof p.artFeeCents === 'number')).toBe(true);
    expect(lista.every((p) => !('templateKey' in p))).toBe(true);

    for (const pessoa of [atendente, designer, cliente]) {
      const r = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
        token: pessoa.token,
        corpo: { artFeeCents: 100 },
      });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }
    expect(
      (await amb.chamar('PATCH', `/api/products/${produto.id}`, { corpo: { artFeeCents: 100 } }))
        .status,
    ).toBe(401);

    const negativo = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { artFeeCents: -500 },
    });
    expect(negativo.status).toBe(400);
    expect(negativo.corpo.mensagem).toContain('Valor da criação de arte');

    const editado = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { artFeeCents: 2500 },
    });
    expect(dados(editado).product.artFeeCents).toBe(2500);

    const gratis = await criarProduto(amb, admin.token, 'Tag arte grátis', {
      basePriceCents: 5000,
      artFeeCents: 0,
    });
    expect(gratis.artFeeCents).toBe(0);
  });

  it('pedido soma a arte de cada linha: vários itens, mesmo produto 2x, grátis e quantidade alta', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const cartao = await criarProduto(amb, admin.token, 'Cartão arte 25', { artFeeCents: 2500 });
    const tag = await criarProduto(amb, admin.token, 'Tag arte grátis', {
      basePriceCents: 5000,
      artFeeCents: 0,
    });

    const pedido = await pedidoCliente(
      amb,
      cliente.token,
      [
        { productId: cartao.id, quantity: 1 },
        { productId: tag.id, quantity: 1 },
        { productId: cartao.id, quantity: 1 },
      ],
      'contratar',
    );
    expect(pedido.subtotalCents).toBe(25000);
    expect(pedido.artFeeCents).toBe(5000);
    expect(pedido.totalCents).toBe(30000);
    expect(pedido.items.map((i: Dados) => i.artFeeCents)).toEqual([2500, 0, 2500]);
    expect(pedido.productionStatus).toBe('pedido_em_verificacao');

    // Quantidade alta não multiplica a arte da linha.
    const muitas = await pedidoCliente(
      amb,
      cliente.token,
      [{ productId: cartao.id, quantity: 100 }],
      'contratar',
    );
    expect(muitas.artFeeCents).toBe(2500);
    expect(muitas.items[0].artFeeCents).toBe(2500);

    // Enviar arte própria cobra zero e não grava retrato cobrado.
    const enviado = await pedidoCliente(
      amb,
      cliente.token,
      [{ productId: cartao.id, quantity: 1 }],
      'enviar',
    );
    expect(enviado.artFeeCents).toBe(0);
    expect(enviado.items[0].artFeeCents).toBe(0);
    expect(enviado.totalCents).toBe(10000);
  });

  it('contratar depois usa valores atuais por item, sem duplicar nem marcar pago; painel depois não muda o pedido', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const cartao = await criarProduto(amb, admin.token, 'Cartão contratar depois', {
      artFeeCents: 2500,
    });
    const tag = await criarProduto(amb, admin.token, 'Tag grátis depois', {
      basePriceCents: 5000,
      artFeeCents: 0,
    });
    const pedido = await pedidoCliente(
      amb,
      cliente.token,
      [
        { productId: cartao.id, quantity: 1 },
        { productId: tag.id, quantity: 1 },
      ],
      'enviar',
    );
    expect(pedido.totalCents).toBe(15000);

    // Valor atual na contratação (adm subiu para R$ 30 antes de contratar).
    await amb.chamar('PATCH', `/api/products/${cartao.id}`, {
      token: admin.token,
      corpo: { artFeeCents: 3000 },
    });
    const contratado = await amb.chamar('POST', `/api/orders/${pedido.id}/art-service`, {
      token: cliente.token,
    });
    expect(contratado.status).toBe(200);
    const ordem = dados(contratado).order as Dados;
    expect(ordem).toMatchObject({
      artOption: 'contratar',
      artFeeCents: 3000,
      totalCents: 18000,
      paidCents: 0,
      remainingCents: 18000,
      productionStatus: 'pedido_em_verificacao',
    });
    expect(ordem.items.map((i: Dados) => i.artFeeCents)).toEqual([3000, 0]);

    const deNovo = await amb.chamar('POST', `/api/orders/${pedido.id}/art-service`, {
      token: cliente.token,
    });
    expect(dados(deNovo).order.totalCents).toBe(18000);
    expect(dados(deNovo).order.artFeeCents).toBe(3000);

    // Mudar o painel depois não altera o pedido antigo (retrato).
    await amb.chamar('PATCH', `/api/products/${cartao.id}`, {
      token: admin.token,
      corpo: { artFeeCents: 9999 },
    });
    const relido = await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: admin.token });
    expect(dados(relido).order.totalCents).toBe(18000);
    expect(dados(relido).order.artFeeCents).toBe(3000);
    expect(dados(relido).order.items.map((i: Dados) => i.artFeeCents)).toEqual([3000, 0]);
  });

  it('arte grátis contratada não cobra depois, mesmo se o painel passar a cobrar', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const tag = await criarProduto(amb, admin.token, 'Tag só grátis', {
      basePriceCents: 5000,
      artFeeCents: 0,
    });
    const pedido = await pedidoCliente(
      amb,
      cliente.token,
      [{ productId: tag.id, quantity: 1 }],
      'contratar',
    );
    expect(pedido).toMatchObject({
      artOption: 'contratar',
      artFeeCents: 0,
      totalCents: 5000,
      productionStatus: 'pedido_em_verificacao',
    });

    await amb.chamar('PATCH', `/api/products/${tag.id}`, {
      token: admin.token,
      corpo: { artFeeCents: 7000 },
    });
    const deNovo = await amb.chamar('POST', `/api/orders/${pedido.id}/art-service`, {
      token: cliente.token,
    });
    expect(dados(deNovo).order.totalCents).toBe(5000);
    expect(dados(deNovo).order.artFeeCents).toBe(0);
  });

  it('orçamento/e-mail/PDF mostram arte por item e total; antigo sem retrato mantém o total', () => {
    const base: PedidoExterno = {
      id: 1,
      code: 'CG-0001',
      clientUserId: 2,
      clientName: 'Cliente Teste',
      whatsapp: '',
      status: 'pedido_em_verificacao',
      customStatusId: null,
      artOption: 'contratar',
      subtotalCents: 15000,
      discountCents: 0,
      artFeeCents: 2500,
      totalCents: 17500,
      entry1AmountCents: 8750,
      entry1Method: 'Pix',
      entry2AmountCents: 0,
      entry2Method: 'Pix',
      remainingCents: 17500,
      deliveryType: 'retirada',
      pickupPointName: 'Loja',
      address: '',
      dueDate: null,
      flow: {
        steps: [{ status: 'pedido_em_verificacao', label: 'Pedido em verificação' }],
        currentStep: 0,
      },
      items: [
        {
          productName: 'Cartão',
          variationLabel: '',
          size: '',
          colors: 1,
          quantity: 1,
          unitPriceCents: 10000,
          totalCents: 10000,
          widthMeters: null,
          heightMeters: null,
          areaM2: null,
          pricePerM2Cents: null,
          cutExtraPerM2Cents: null,
          cutOption: '',
          artFeeCents: 2500,
        },
        {
          productName: 'Tag',
          variationLabel: '',
          size: '',
          colors: 1,
          quantity: 1,
          unitPriceCents: 5000,
          totalCents: 5000,
          widthMeters: null,
          heightMeters: null,
          areaM2: null,
          pricePerM2Cents: null,
          cutExtraPerM2Cents: null,
          cutOption: '',
          artFeeCents: 0,
        },
      ],
    };
    expect(linhasCriacaoArteExterna(base)).toEqual([
      'Criação de arte — Cartão: R$ 25,00',
      'Criação de arte — Tag: grátis',
      'Criação de arte (total): R$ 25,00',
    ]);
    expect(mensagemPedidoRegistrado(base).texto).toContain('Criação de arte — Tag: grátis');
    expect(linhasOrcamentoPdf(base).join('\n')).toContain('Criação de arte (total): R$ 25,00');

    const antigo: PedidoExterno = {
      ...base,
      artFeeCents: 4000,
      items: base.items.map((i) => ({ ...i, artFeeCents: 0 })),
    };
    expect(linhasCriacaoArteExterna(antigo)).toEqual(['Criação de arte: R$ 40,00']);
  });
});
