import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SqliteD1Adapter } from '../../local/d1-adapters';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Passo 8, Rodadas 2–3 — tabela de pagamentos (payments) e a base da
 * tela "Registrar pagamento": várias parcelas/formas, pendente não
 * conta como pago, equipe confirma ou recusa o informado, estorno sai
 * da conta com histórico preservado, status recalculado da soma
 * confirmada e migration V14 convertendo as entradas atuais.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambiente() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const designer = await amb.criarPerfil(admin.token, 'designer');
  const cliente = await amb.criarPerfil(admin.token, 'cliente');
  const outroCliente = await amb.criarPerfil(admin.token, 'cliente');
  const produtoResposta = await amb.chamar('POST', '/api/products', {
    token: admin.token,
    corpo: { name: 'Produto pagamentos', category: 'Teste', basePriceCents: 10000, productionDays: 4 },
  });
  const produto = dados(produtoResposta).product as Dados;
  return { amb, admin, atendente, designer, cliente, outroCliente, produto };
}

async function criarPedidoManualZero(amb: AmbienteTeste, token: string, produtoId: number) {
  const r = await amb.chamar('POST', '/api/orders', {
    token,
    corpo: {
      clientName: 'Cliente Pagamentos',
      items: [{ productId: produtoId, quantity: 1 }],
      paidOption: 'manual',
      entry1AmountCents: 0,
      entry2AmountCents: 0,
      artOption: 'enviar',
    },
  });
  if (r.status !== 201) throw new Error(`criar pedido falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

describe('pagamentos do pedido (GET/POST /api/orders/:id/payments)', () => {
  it('várias parcelas e formas: pendente não conta, confirmado conta, estorno sai da conta', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente, produto } = await ambiente();
    // Pedido do cliente (dono) registrado pela equipe em nome dele:
    // manual zerado nasce pendente de aprovação, sem pagamento nenhum.
    const criadoCliente = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: {
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    let pedido = dados(criadoCliente).order as Dados;
    expect(pedido).toMatchObject({
      paymentStatus: 'pagamento_pendente_aprovacao',
      paidCents: 0,
      pendingPaymentCents: 5000,
      remainingCents: 10000,
    });
    expect(pedido.payments).toHaveLength(1);
    expect(pedido.payments[0]).toMatchObject({
      amountCents: 5000,
      status: 'pendente',
      origin: 'cliente',
      legacyEntry: 1,
    });
    const pagamentoCliente = pedido.payments[0] as Dados;

    // Sem login 401; outro cliente não vê nem registra; dono vê.
    expect((await amb.chamar('GET', `/api/orders/${pedido.id}/payments`)).status).toBe(401);
    expect(
      (await amb.chamar('GET', `/api/orders/${pedido.id}/payments`, { token: outroCliente.token }))
        .status,
    ).toBe(403);
    const listaDono = await amb.chamar('GET', `/api/orders/${pedido.id}/payments`, {
      token: cliente.token,
    });
    expect(dados(listaDono)).toMatchObject({
      paidCents: 0,
      pendingPaymentCents: 5000,
      remainingCents: 10000,
    });

    // Cliente não confirma nem estorna o próprio pagamento.
    for (const acao of ['confirm', 'reverse']) {
      const r = await amb.chamar(
        'POST',
        `/api/orders/${pedido.id}/payments/${pagamentoCliente.id}/${acao}`,
        { token: cliente.token, corpo: {} },
      );
      expect(r.status).toBe(403);
    }

    // Equipe confirma: agora sim pago 50%, falta a outra metade.
    const confirmado = await amb.chamar(
      'POST',
      `/api/orders/${pedido.id}/payments/${pagamentoCliente.id}/confirm`,
      { token: atendente.token, corpo: {} },
    );
    expect(confirmado.status).toBe(200);
    expect(dados(confirmado).payment).toMatchObject({
      status: 'confirmado',
      confirmedByName: expect.any(String),
    });
    expect(dados(confirmado).payment.confirmedAt).toBeTruthy();
    pedido = dados(confirmado).order as Dados;
    expect(pedido).toMatchObject({
      paymentStatus: 'pago_50',
      paidCents: 5000,
      pendingPaymentCents: 0,
      remainingCents: 5000,
      paymentConfirmed: true,
    });

    // Confirmar de novo é recusado com código próprio.
    const deNovo = await amb.chamar(
      'POST',
      `/api/orders/${pedido.id}/payments/${pagamentoCliente.id}/confirm`,
      { token: atendente.token, corpo: {} },
    );
    expect(deNovo.status).toBe(422);
    expect(deNovo.corpo.codigo).toBe('PAGAMENTO_JA_CONFIRMADO');

    // Cliente informa o restante em dinheiro: pendente, não abate.
    const informado = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: cliente.token,
      corpo: { amountCents: 5000, method: 'Dinheiro' },
    });
    expect(informado.status).toBe(201);
    expect(dados(informado).payment).toMatchObject({ status: 'pendente', method: 'Dinheiro' });
    expect(dados(informado).order).toMatchObject({
      paymentStatus: 'pago_50',
      paidCents: 5000,
      pendingPaymentCents: 5000,
      remainingCents: 5000,
    });
    const pagamentoRestante = dados(informado).payment as Dados;

    // Designer confirma o restante: pago, falta R$ 0,00.
    const confirmadoRestante = await amb.chamar(
      'POST',
      `/api/orders/${pedido.id}/payments/${pagamentoRestante.id}/confirm`,
      { token: designer.token, corpo: {} },
    );
    expect(dados(confirmadoRestante).order).toMatchObject({
      paymentStatus: 'pago',
      paidCents: 10000,
      remainingCents: 0,
    });

    // Estorno sai da conta sem apagar o histórico.
    const estornado = await amb.chamar(
      'POST',
      `/api/orders/${pedido.id}/payments/${pagamentoRestante.id}/reverse`,
      { token: admin.token, corpo: { notes: 'valor devolvido' } },
    );
    expect(estornado.status).toBe(200);
    expect(dados(estornado).payment).toMatchObject({
      status: 'estornado',
      reversedByName: expect.any(String),
    });
    expect(dados(estornado).payment.reversedAt).toBeTruthy();
    expect(dados(estornado).order).toMatchObject({
      paymentStatus: 'pago_50',
      paidCents: 5000,
      remainingCents: 5000,
    });
    const historico = await amb.chamar('GET', `/api/orders/${pedido.id}/payments`, {
      token: atendente.token,
    });
    expect(dados(historico).payments).toHaveLength(2);
    expect(
      (dados(historico).payments as Dados[]).map((p) => p.status).sort(),
    ).toEqual(['confirmado', 'estornado']);

    // Estornar de novo / confirmar estornado: recusados.
    for (const acao of ['reverse', 'confirm']) {
      const r = await amb.chamar(
        'POST',
        `/api/orders/${pedido.id}/payments/${pagamentoRestante.id}/${acao}`,
        { token: admin.token, corpo: {} },
      );
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('PAGAMENTO_JA_ESTORNADO');
    }

    // Equipe registra outra parcela em outra forma: volta a pago.
    const novo = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: atendente.token,
      corpo: { amountCents: 5000, method: 'Pix' },
    });
    expect(novo.status).toBe(201);
    expect(dados(novo).payment).toMatchObject({ status: 'confirmado', origin: 'equipe' });
    expect(dados(novo).order).toMatchObject({
      paymentStatus: 'pago',
      paidCents: 10000,
      remainingCents: 0,
    });
  });

  it('faixas do status pela soma confirmada e validações de valor/permissão', async () => {
    const { amb, admin, atendente, cliente, produto } = await ambiente();
    const pedido = await criarPedidoManualZero(amb, atendente.token, produto.id);
    expect(pedido).toMatchObject({
      paymentStatus: 'pagamento_pendente_aprovacao',
      paidCents: 0,
      remainingCents: 10000,
      payments: [],
    });

    // Valor inválido: zero (validação), acima do falta pagar e
    // pedido/pagamento inexistente têm códigos próprios.
    const zero = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: atendente.token,
      corpo: { amountCents: 0, method: 'Pix' },
    });
    expect(zero.status).toBe(400);
    const acima = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: atendente.token,
      corpo: { amountCents: 10001, method: 'Pix' },
    });
    expect(acima.status).toBe(422);
    expect(acima.corpo.codigo).toBe('PAGAMENTO_VALOR_INVALIDO');
    expect(
      (await amb.chamar('GET', '/api/orders/999999/payments', { token: admin.token })).status,
    ).toBe(404);
    const semPagamento = await amb.chamar(
      'POST',
      `/api/orders/${pedido.id}/payments/999999/confirm`,
      { token: admin.token, corpo: {} },
    );
    expect(semPagamento.status).toBe(404);
    expect(semPagamento.corpo.codigo).toBe('PAGAMENTO_NAO_ENCONTRADO');
    // Cliente de outro pedido não registra aqui.
    const alheio = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: cliente.token,
      corpo: { amountCents: 1000, method: 'Pix' },
    });
    expect(alheio.status).toBe(403);

    // Abaixo de 50% confirmado: pendente de aprovação.
    let r = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: atendente.token,
      corpo: { amountCents: 3000, method: 'Pix' },
    });
    expect(dados(r).order).toMatchObject({
      paymentStatus: 'pagamento_pendente_aprovacao',
      paidCents: 3000,
      remainingCents: 7000,
    });
    // 50% confirmado: pago 50%.
    r = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: atendente.token,
      corpo: { amountCents: 2000, method: 'Dinheiro' },
    });
    expect(dados(r).order).toMatchObject({
      paymentStatus: 'pago_50',
      paidCents: 5000,
      remainingCents: 5000,
      paymentConfirmed: true,
    });
    // Resumo: a receber só do confirmado.
    const resumo = await amb.chamar('GET', '/api/summary', { token: admin.token });
    expect(dados(resumo).receivableCents).toBe(5000);
    expect(dados(resumo).byPaymentStatus).toMatchObject({ pago_50: 1 });
  });
});

describe('cliente informa e equipe recusa (Rodada 3)', () => {
  it('informado avisa a equipe no sininho; recusa não conta como pago e libera informar de novo', async () => {
    const { amb, admin, atendente, cliente, outroCliente, produto } = await ambiente();
    const criado = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: {
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    const pedido = dados(criado).order as Dados;
    const sinal = (pedido.payments as Dados[])[0];
    await amb.chamar('POST', `/api/orders/${pedido.id}/payments/${sinal.id}/confirm`, {
      token: atendente.token,
      corpo: {},
    });

    // Cliente informa o restante: pendente, falta pagar não abate e a
    // equipe (adm/atendente) recebe o aviso no sininho.
    const informado = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: cliente.token,
      corpo: { amountCents: 5000, method: 'Pix', notes: 'Pix do restante' },
    });
    expect(informado.status).toBe(201);
    const pagamento = dados(informado).payment as Dados;
    expect(pagamento).toMatchObject({ status: 'pendente', origin: 'cliente' });
    expect(dados(informado).order).toMatchObject({
      paymentStatus: 'pago_50',
      paidCents: 5000,
      pendingPaymentCents: 5000,
      remainingCents: 5000,
    });
    for (const token of [admin.token, atendente.token]) {
      const sininho = await amb.chamar('GET', '/api/notifications', { token });
      const titulos = (dados(sininho).notifications as Dados[]).map((n) => n.title);
      expect(titulos.some((t: string) => t.includes('Pagamento informado'))).toBe(true);
    }

    // Outro cliente não informa aqui; o dono não confirma nem recusa o
    // próprio pagamento informado.
    expect(
      (
        await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
          token: outroCliente.token,
          corpo: { amountCents: 1000, method: 'Pix' },
        })
      ).status,
    ).toBe(403);
    for (const acao of ['confirm', 'reverse']) {
      expect(
        (
          await amb.chamar('POST', `/api/orders/${pedido.id}/payments/${pagamento.id}/${acao}`, {
            token: cliente.token,
            corpo: {},
          })
        ).status,
      ).toBe(403);
    }

    // Equipe recusa: histórico preservado como recusado (estornado sem
    // confirmação), pago/falta pagar intactos e teto liberado.
    const recusado = await amb.chamar(
      'POST',
      `/api/orders/${pedido.id}/payments/${pagamento.id}/reverse`,
      { token: atendente.token, corpo: { notes: 'Pagamento informado recusado pela equipe.' } },
    );
    expect(recusado.status).toBe(200);
    expect(dados(recusado).payment).toMatchObject({
      status: 'estornado',
      confirmedAt: null,
      reversedByName: expect.any(String),
    });
    expect(dados(recusado).payment.notes).toContain('Recusa:');
    expect(dados(recusado).order).toMatchObject({
      paymentStatus: 'pago_50',
      paidCents: 5000,
      pendingPaymentCents: 0,
      remainingCents: 5000,
    });
    const historico = await amb.chamar('GET', `/api/orders/${pedido.id}/payments`, {
      token: cliente.token,
    });
    expect(dados(historico).payments).toHaveLength(2);

    // Depois da recusa, o cliente pode informar de novo e a equipe confirma.
    const reinformado = await amb.chamar('POST', `/api/orders/${pedido.id}/payments`, {
      token: cliente.token,
      corpo: { amountCents: 5000, method: 'Pix' },
    });
    expect(reinformado.status).toBe(201);
    const confirmado = await amb.chamar(
      'POST',
      `/api/orders/${pedido.id}/payments/${dados(reinformado).payment.id}/confirm`,
      { token: admin.token, corpo: {} },
    );
    expect(dados(confirmado).order).toMatchObject({
      paymentStatus: 'pago',
      paidCents: 10000,
      remainingCents: 0,
    });
  });
});

describe('migration V14 converte as entradas atuais', () => {
  it('cada entrada registrada vira pagamento confirmado; zerada não inventa pagamento', async () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const pasta = path.resolve(aqui, '../../../migrations');
    const arquivos = readdirSync(pasta)
      .filter((f) => f.endsWith('.sql'))
      .sort((a, b) => Number(/^V(\d+)/.exec(a)?.[1] ?? 0) - Number(/^V(\d+)/.exec(b)?.[1] ?? 0));
    const db = new SqliteD1Adapter(':memory:');
    for (const arquivo of arquivos.filter((f) => Number(/^V(\d+)/.exec(f)?.[1]) <= 13)) {
      db.executarScript(readFileSync(path.join(pasta, arquivo), 'utf8'));
    }

    const casos = [
      // total, entrada1, entrada2, payment_status antes, esperado depois, pagamentos
      { total: 20000, e1: 3000, e2: 5000, antes: 'pagamento_pendente_aprovacao', depois: 'pagamento_pendente_aprovacao', qtd: 2, soma: 8000 },
      { total: 10000, e1: 5000, e2: 0, antes: 'pago_50', depois: 'pago_50', qtd: 1, soma: 5000 },
      { total: 10000, e1: 10000, e2: 0, antes: 'pago', depois: 'pago', qtd: 1, soma: 10000 },
      { total: 10000, e1: 0, e2: 0, antes: 'pagamento_pendente_aprovacao', depois: 'pagamento_pendente_aprovacao', qtd: 0, soma: 0 },
      { total: 10000, e1: 0, e2: 0, antes: 'aguardando_pagamento', depois: 'aguardando_pagamento', qtd: 0, soma: 0 },
      { total: 10000, e1: 0, e2: 4000, antes: 'pagamento_pendente_aprovacao', depois: 'pagamento_pendente_aprovacao', qtd: 1, soma: 4000 },
    ];
    for (const [i, caso] of casos.entries()) {
      await db
        .prepare(
          `INSERT INTO orders (code, client_name, status, production_status, payment_status,
             total_cents, entry1_amount_cents, entry1_method, entry2_amount_cents, entry2_method,
             created_at, updated_at)
           VALUES (?, 'Cliente Migração', 'orcamento_enviado', 'orcamento_enviado', ?, ?, ?, 'Pix', ?, 'Dinheiro', '2026-12-09', '2026-12-09')`,
        )
        .bind(`CG-PAG-${i}`, caso.antes, caso.total, caso.e1, caso.e2)
        .run();
    }

    const v14 = arquivos.find((f) => f.startsWith('V14__'));
    expect(v14).toBeTruthy();
    db.executarScript(readFileSync(path.join(pasta, v14 as string), 'utf8'));

    const pedidos = (
      await db
        .prepare(
          `SELECT o.payment_status, o.payment_confirmed_at, o.payment_final_confirmed_at,
                  COUNT(p.id) AS qtd, COALESCE(SUM(p.amount_cents), 0) AS soma
             FROM orders o LEFT JOIN payments p ON p.order_id = o.id AND p.status = 'confirmado'
            GROUP BY o.id ORDER BY o.id`,
        )
        .all()
    ).results as Record<string, unknown>[];
    expect(pedidos).toHaveLength(casos.length);
    casos.forEach((caso, i) => {
      expect(pedidos[i].payment_status).toBe(caso.depois);
      expect(Number(pedidos[i].qtd)).toBe(caso.qtd);
      expect(Number(pedidos[i].soma)).toBe(caso.soma);
    });
    // Carimbos: sinal só com 50%+, final só com total.
    expect(pedidos[0].payment_confirmed_at).toBeNull();
    expect(pedidos[1].payment_confirmed_at).toBeTruthy();
    expect(pedidos[1].payment_final_confirmed_at).toBeNull();
    expect(pedidos[2].payment_final_confirmed_at).toBeTruthy();
    // Formas preservadas na migração.
    const formas = (
      await db.prepare('SELECT method, legacy_entry FROM payments ORDER BY order_id, legacy_entry').all()
    ).results as Record<string, unknown>[];
    expect(formas[0]).toMatchObject({ method: 'Pix', legacy_entry: 1 });
    expect(formas[1]).toMatchObject({ method: 'Dinheiro', legacy_entry: 2 });
  });
});
