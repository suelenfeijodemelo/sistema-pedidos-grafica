import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { migrarStatusLegado } from '@cardgraf/regras/status';
import { SqliteD1Adapter } from '../../local/d1-adapters';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Passo 8, Rodada 1 — status de produção e status de pagamento
 * independentes: combinações dos dois eixos, tradução do status
 * legado, filtros por eixo e a migration V13 convertendo cada status
 * antigo (SQL real sobre banco pré-V13, espelho de migrarStatusLegado).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function criarProduto(amb: AmbienteTeste, tokenAdmin: string) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: { name: 'Cartão eixos teste', category: 'Papelaria', basePriceCents: 10000, productionDays: 4 },
  });
  if (r.status !== 201) throw new Error(`criar produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

async function patchPedido(amb: AmbienteTeste, token: string, id: number, corpo: Dados) {
  const r = await amb.chamar('PATCH', `/api/orders/${id}`, { token, corpo });
  if (r.status !== 200) throw new Error(`PATCH pedido falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

async function entregarPedido(amb: AmbienteTeste, token: string, id: number) {
  const r = await amb.chamar('POST', `/api/orders/${id}/deliver`, {
    token,
    corpo: {
      receiverName: 'Cliente Eixos',
      signature: {
        strokes: [
          [
            { x: 0.08, y: 0.72 },
            { x: 0.3, y: 0.28 },
            { x: 0.52, y: 0.66 },
            { x: 0.74, y: 0.34 },
            { x: 0.92, y: 0.58 },
          ],
        ],
      },
      idempotencyKey: `eixos-entrega-${id}`,
    },
  });
  if (r.status !== 200) throw new Error(`entrega falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

describe('eixos independentes no fluxo do pedido', () => {
  it('em produção + pago 50% ao mesmo tempo; pagar o restante não volta a produção', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token);

    const criado = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: { items: [{ productId: produto.id, quantity: 1 }], paidOption: 'pago_50', artOption: 'enviar' },
    });
    expect(criado.status).toBe(201);
    let pedido = dados(criado).order as Dados;
    expect(pedido).toMatchObject({
      status: 'pagamento_pendente_aprovacao',
      productionStatus: 'orcamento_enviado',
      paymentStatus: 'pagamento_pendente_aprovacao',
      productionStatusLabel: 'Orçamento enviado',
      paymentStatusLabel: 'Pagamento pendente de aprovação',
      paidCents: 0,
      pendingPaymentCents: 5000,
      remainingCents: 10000,
    });
    expect(pedido.flow.currentStep).toBe(0);

    // Confirmar o sinal não move a produção sozinha.
    pedido = await patchPedido(amb, atendente.token, pedido.id, { status: 'pagamento_confirmado' });
    expect(pedido).toMatchObject({
      status: 'pagamento_confirmado',
      productionStatus: 'orcamento_enviado',
      paymentStatus: 'pago_50',
      paymentConfirmed: true,
    });
    expect(pedido.flow.currentStep).toBe(2);

    // Verificação move só a produção; pagamento continua pago 50%.
    pedido = await patchPedido(amb, atendente.token, pedido.id, {
      productionStatus: 'pedido_em_verificacao',
    });
    expect(pedido).toMatchObject({
      productionStatus: 'pedido_em_verificacao',
      paymentStatus: 'pago_50',
    });
    expect(pedido.flow.currentStep).toBe(3);

    await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: cliente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: { nome: 'layout.pdf', tipo: 'application/pdf', conteudo: 'layout' },
    });
    const aprovada = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: atendente.token,
    });
    pedido = dados(aprovada).order as Dados;
    expect(pedido).toMatchObject({ productionStatus: 'arte_aprovada', paymentStatus: 'pago_50' });

    // A combinação central do Passo 8: em produção E pago 50%.
    pedido = await patchPedido(amb, atendente.token, pedido.id, { productionStatus: 'em_producao' });
    expect(pedido).toMatchObject({
      status: 'em_producao',
      effectiveStatus: 'em_producao',
      productionStatus: 'em_producao',
      paymentStatus: 'pago_50',
      remainingCents: 5000,
    });

    // Filtros: legado de pagamento, legado de produção e os dois eixos.
    for (const query of [
      'status=pago_50',
      'status=em_producao',
      'productionStatus=em_producao&paymentStatus=pago_50',
    ]) {
      const lista = await amb.chamar('GET', `/api/orders?${query}`, { token: atendente.token });
      expect((dados(lista).orders as Dados[]).map((p) => p.id)).toContain(pedido.id);
    }
    const semCombinacao = await amb.chamar(
      'GET',
      '/api/orders?productionStatus=em_producao&paymentStatus=pago',
      { token: atendente.token },
    );
    expect((dados(semCombinacao).orders as Dados[]).map((p) => p.id)).not.toContain(pedido.id);

    // Status legado de pagamento não derruba a produção.
    pedido = await patchPedido(amb, atendente.token, pedido.id, { status: 'pago_50' });
    expect(pedido).toMatchObject({ productionStatus: 'em_producao', paymentStatus: 'pago_50' });

    // Pagar o restante muda só o pagamento; produção segue em produção.
    pedido = await patchPedido(amb, atendente.token, pedido.id, {
      paymentStatus: 'pago',
      paidOption: 'pago',
    });
    expect(pedido).toMatchObject({
      productionStatus: 'em_producao',
      paymentStatus: 'pago',
      remainingCents: 0,
    });

    pedido = await patchPedido(amb, atendente.token, pedido.id, { productionStatus: 'pronto' });
    expect(pedido).toMatchObject({ productionStatus: 'pronto', paymentStatus: 'pago', status: 'pago' });
    pedido = await patchPedido(amb, admin.token, pedido.id, { status: 'pagamento_confirmado_final' });
    expect(pedido).toMatchObject({
      productionStatus: 'pronto',
      paymentStatus: 'pago',
      status: 'pagamento_confirmado_final',
    });
    pedido = await entregarPedido(amb, atendente.token, pedido.id);
    expect(pedido).toMatchObject({ productionStatus: 'entregue', paymentStatus: 'pago' });
    expect(pedido.flow.currentStep).toBe(8);
  });

  it('arte contratada nasce em verificação com pagamento pendente; contratar depois recalcula o eixo', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const produto = await criarProduto(amb, admin.token);

    // Manual zerado + arte contratada: verificação + pendente (regra 18).
    const comArte = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'Cliente Arte',
        whatsapp: '(81) 99999-0001',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'manual',
        entry1AmountCents: 0,
        entry2AmountCents: 0,
        artOption: 'contratar',
      },
    });
    expect(dados(comArte).order).toMatchObject({
      status: 'pedido_em_verificacao',
      productionStatus: 'pedido_em_verificacao',
      paymentStatus: 'pagamento_pendente_aprovacao',
      totalCents: 14000,
      remainingCents: 14000,
    });

    // Pago 50% de R$ 100,00 e contrata arte: total R$ 140,00, entrada
    // continua R$ 50,00 (abaixo do sinal novo) e falta R$ 90,00.
    const pago50 = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'Cliente Sinal',
        whatsapp: '(81) 99999-0002',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    const idSinal = (dados(pago50).order as Dados).id;
    const contratado = await amb.chamar('POST', `/api/orders/${idSinal}/art-service`, {
      token: atendente.token,
    });
    expect(dados(contratado).order).toMatchObject({
      productionStatus: 'pedido_em_verificacao',
      paymentStatus: 'pagamento_pendente_aprovacao',
      entry1AmountCents: 5000,
      remainingCents: 9000,
    });

    // Pago total e contrata arte: vira pago 50% do total novo, devendo
    // os R$ 40,00 — nunca marcado como pago sem pagamento (Passo 7).
    const pago = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'Cliente Pago',
        whatsapp: '(81) 99999-0003',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago',
        artOption: 'enviar',
      },
    });
    const idPago = (dados(pago).order as Dados).id;
    const contratadoPago = await amb.chamar('POST', `/api/orders/${idPago}/art-service`, {
      token: atendente.token,
    });
    expect(dados(contratadoPago).order).toMatchObject({
      productionStatus: 'pedido_em_verificacao',
      paymentStatus: 'pago_50',
      entry1AmountCents: 10000,
      remainingCents: 4000,
    });
  });

  it('resumo agrega por produção e por pagamento', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const produto = await criarProduto(amb, admin.token);
    await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Resumo',
        whatsapp: '(81) 99999-0000',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    const resumo = await amb.chamar('GET', '/api/summary', { token: admin.token });
    expect(dados(resumo).byProductionStatus).toMatchObject({ orcamento_enviado: 1 });
    expect(dados(resumo).byPaymentStatus).toMatchObject({ pago_50: 1 });
  });
});

describe('migration V13 converte cada status antigo', () => {
  it('SQL da V13 e migrarStatusLegado concordam em todos os status', async () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const pasta = path.resolve(aqui, '../../../migrations');
    const arquivos = readdirSync(pasta)
      .filter((f) => f.endsWith('.sql'))
      .sort((a, b) => Number(/^V(\d+)/.exec(a)?.[1] ?? 0) - Number(/^V(\d+)/.exec(b)?.[1] ?? 0));
    const db = new SqliteD1Adapter(':memory:');
    for (const arquivo of arquivos.filter((f) => Number(/^V(\d+)/.exec(f)?.[1]) <= 12)) {
      db.executarScript(readFileSync(path.join(pasta, arquivo), 'utf8'));
    }

    // Um pedido por status antigo, com valores coerentes com a etapa.
    const casos: {
      status: string;
      entry1: number;
      paidOption?: string;
      approvedAt?: string | null;
      confirmedAt?: string | null;
      finalAt?: string | null;
      producao: string;
      pagamento: string;
    }[] = [
      { status: 'orcamento_enviado', entry1: 0, producao: 'orcamento_enviado', pagamento: 'aguardando_pagamento' },
      { status: 'aguardando_pagamento', entry1: 0, producao: 'orcamento_enviado', pagamento: 'aguardando_pagamento' },
      { status: 'pagamento_pendente_aprovacao', entry1: 3000, producao: 'orcamento_enviado', pagamento: 'pagamento_pendente_aprovacao' },
      { status: 'pago_50', entry1: 5000, paidOption: 'pago_50', producao: 'orcamento_enviado', pagamento: 'pago_50' },
      { status: 'pagamento_confirmado', entry1: 5000, confirmedAt: '2026-12-10T00:00:00Z', producao: 'orcamento_enviado', pagamento: 'pago_50' },
      { status: 'pedido_em_verificacao', entry1: 0, producao: 'pedido_em_verificacao', pagamento: 'pagamento_pendente_aprovacao' },
      { status: 'arte_em_criacao', entry1: 5000, producao: 'arte_em_criacao', pagamento: 'pago_50' },
      { status: 'arte_em_aprovacao', entry1: 3000, producao: 'arte_em_aprovacao', pagamento: 'pagamento_pendente_aprovacao' },
      { status: 'arte_aprovada', entry1: 5000, approvedAt: '2026-12-10T00:00:00Z', producao: 'arte_aprovada', pagamento: 'pago_50' },
      { status: 'em_producao', entry1: 5000, approvedAt: '2026-12-10T00:00:00Z', confirmedAt: '2026-12-10T00:00:00Z', producao: 'em_producao', pagamento: 'pago_50' },
      { status: 'pronto', entry1: 5000, approvedAt: '2026-12-10T00:00:00Z', confirmedAt: '2026-12-10T00:00:00Z', producao: 'pronto', pagamento: 'pago_50' },
      { status: 'pago', entry1: 10000, paidOption: 'pago', producao: 'orcamento_enviado', pagamento: 'pago' },
      { status: 'pago', entry1: 10000, paidOption: 'pago', approvedAt: '2026-12-10T00:00:00Z', producao: 'pronto', pagamento: 'pago' },
      { status: 'pagamento_confirmado_final', entry1: 10000, approvedAt: '2026-12-10T00:00:00Z', confirmedAt: '2026-12-10T00:00:00Z', finalAt: '2026-12-11T00:00:00Z', producao: 'pronto', pagamento: 'pago' },
      { status: 'entregue', entry1: 10000, approvedAt: '2026-12-10T00:00:00Z', confirmedAt: '2026-12-10T00:00:00Z', finalAt: '2026-12-11T00:00:00Z', producao: 'entregue', pagamento: 'pago' },
      { status: 'cancelado', entry1: 0, producao: 'cancelado', pagamento: 'aguardando_pagamento' },
    ];
    for (const [i, caso] of casos.entries()) {
      await db
        .prepare(
          `INSERT INTO orders (code, client_name, status, total_cents, paid_option,
             entry1_amount_cents, approved_at, payment_confirmed_at,
             payment_final_confirmed_at, created_at, updated_at)
           VALUES (?, 'Cliente Migração', ?, 10000, ?, ?, ?, ?, ?, '2026-12-09', '2026-12-09')`,
        )
        .bind(
          `CG-MIG-${i}`,
          caso.status,
          caso.paidOption ?? '',
          caso.entry1,
          caso.approvedAt ?? null,
          caso.confirmedAt ?? null,
          caso.finalAt ?? null,
        )
        .run();
    }

    const v13 = arquivos.find((f) => f.startsWith('V13__'));
    expect(v13).toBeTruthy();
    db.executarScript(readFileSync(path.join(pasta, v13 as string), 'utf8'));

    const linhas = (
      await db
        .prepare('SELECT status, production_status, payment_status FROM orders ORDER BY id')
        .all()
    ).results as Record<string, unknown>[];
    expect(linhas).toHaveLength(casos.length);
    casos.forEach((caso, i) => {
      // Histórico preservado: status antigo continua gravado.
      expect(linhas[i].status).toBe(caso.status);
      expect(linhas[i].production_status).toBe(caso.producao);
      expect(linhas[i].payment_status).toBe(caso.pagamento);
      // O espelho em TypeScript concorda com o SQL.
      expect(
        migrarStatusLegado({
          status: caso.status,
          totalCents: 10000,
          entry1AmountCents: caso.entry1,
          paidOption: caso.paidOption ?? '',
          approvedAt: caso.approvedAt ?? null,
          paymentConfirmedAt: caso.confirmedAt ?? null,
          paymentFinalConfirmedAt: caso.finalAt ?? null,
        }),
      ).toEqual({ productionStatus: caso.producao, paymentStatus: caso.pagamento });
    });
  });
});
