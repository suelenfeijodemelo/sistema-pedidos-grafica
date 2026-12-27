import { describe, expect, it } from 'vitest';
import { criarAmbiente, SENHA_TESTE, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — fluxos completos ponta a ponta na API (Rodada 2):
 * cadastro → pedido → arte → aprovação → pagamento → entrega →
 * exclusão, com e sem criação de arte, respeitando fluxo/status/prazo
 * de AGENTS.md (prazo só após arte aprovada + pagamento confirmado).
 */

// Resposta JSON dinâmica da API, conferida campo a campo nos expects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function criarProduto(amb: AmbienteTeste, tokenAdmin: string, extras: Dados = {}) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: {
      name: 'Cartão fluxo teste',
      category: 'Papelaria',
      basePriceCents: 10000,
      productionDays: 4,
      ...extras,
    },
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
      receiverName: 'Cliente Fluxo',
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
      idempotencyKey: `fluxo-entrega-${id}`,
    },
  });
  if (r.status !== 200) throw new Error(`entrega falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

describe('fluxo completo sem criação de arte (cliente envia a arte)', () => {
  it('cadastro → verificação → pedido 50% → layout → pagamento → aprovação → produção → entrega assinada', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const produto = await criarProduto(amb, admin.token);

    // Visitante vê a vitrine, mas não conclui pedido sem login.
    const vitrine = await amb.chamar('GET', '/api/products');
    expect((dados(vitrine).products as Dados[]).some((p) => p.id === produto.id)).toBe(true);
    expect(
      (
        await amb.chamar('POST', '/api/orders', {
          corpo: {
            items: [{ productId: produto.id, quantity: 1 }],
            paidOption: 'pago_50',
            artOption: 'enviar',
          },
        })
      ).status,
    ).toBe(401);

    // Cadastro público + código (hash semeado como o envio faria; sem
    // provedor, nada é fingido) + login.
    const username = `fluxo${amb.sufixo}`;
    const email = `${username}@teste.local`;
    const cadastro = await amb.chamar('POST', '/api/auth/register-client', {
      corpo: {
        name: 'Cliente Fluxo',
        email,
        password: SENHA_TESTE,
        whatsapp: '(81) 99999-0000',
        birthDate: '1990-05-10',
        lgpdAccepted: true,
      },
    });
    expect(cadastro.status).toBe(201);
    expect(dados(cadastro)).toMatchObject({ emailDeliveryConfigured: false, emailSent: false });
    const [linha] = await amb.consultar('SELECT id FROM users WHERE username = ?', username);
    await amb.semearCodigo(Number(linha.id), 'verificar', '123456');
    const verificacao = await amb.chamar('POST', '/api/auth/verify-email', {
      corpo: { email, code: '123456' },
    });
    expect(verificacao.status).toBe(200);
    const tokenCliente = verificacao.corpo.data?.token as string;
    expect(tokenCliente).toBeTruthy();
    expect((await amb.login(email)).status).toBe(200);

    // Cliente informa 50%: fica pendente até a equipe confirmar
    // (Rodada 2) — não conta como pago e falta o total inteiro.
    const criado = await amb.chamar('POST', '/api/orders', {
      token: tokenCliente,
      corpo: {
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(criado.status).toBe(201);
    let pedido = dados(criado).order as Dados;
    expect(pedido).toMatchObject({
      status: 'pagamento_pendente_aprovacao',
      paymentStatus: 'pagamento_pendente_aprovacao',
      totalCents: 10000,
      entry1AmountCents: 5000,
      paidCents: 0,
      pendingPaymentCents: 5000,
      remainingCents: 10000,
      dueDate: null,
      deadlineState: 'aguardando_aprovacao_arte',
    });
    expect(pedido.flow.steps).toHaveLength(9);

    // Equipe foi notificada do pedido novo (adm + atendente + designer).
    const notificacoes = await amb.consultar(
      'SELECT user_id FROM notifications WHERE order_id = ? AND type = ?',
      pedido.id,
      'novo_pedido',
    );
    const destinatarios = new Set(notificacoes.map((n) => Number(n.user_id)));
    expect(destinatarios.has(Number(admin.user.id))).toBe(true);
    expect(destinatarios.has(Number(atendente.user.id))).toBe(true);
    expect(destinatarios.has(Number(designer.user.id))).toBe(true);

    // Cliente anexa layout + comprovante; equipe confirma o pagamento.
    for (const kind of ['layout_aprovacao', 'comprovante']) {
      const anexo = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
        token: tokenCliente,
        campos: { kind },
        arquivo: { nome: `${kind}.pdf`, tipo: 'application/pdf', conteudo: kind },
      });
      expect(anexo.status).toBe(201);
    }
    pedido = await patchPedido(amb, atendente.token, pedido.id, {
      status: 'pagamento_confirmado',
    });
    expect(pedido).toMatchObject({ paymentConfirmed: true, dueDate: null });

    // Designer aprova com layout: prazo nasce (arte + pagamento).
    const aprovada = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: designer.token,
    });
    pedido = dados(aprovada).order as Dados;
    expect(pedido.status).toBe('arte_aprovada');
    expect(pedido.dueDate).toBeTruthy();
    expect(pedido.deadlineState).toBe('contando');

    pedido = await patchPedido(amb, atendente.token, pedido.id, { status: 'em_producao' });
    expect(pedido.status).toBe('em_producao');
    pedido = await patchPedido(amb, designer.token, pedido.id, { status: 'pronto' });
    expect(pedido.status).toBe('pronto');

    // Restante pago, confirmação final e entrega.
    pedido = await patchPedido(amb, atendente.token, pedido.id, {
      status: 'pago',
      paidOption: 'pago',
    });
    expect(pedido).toMatchObject({ status: 'pago', entry1AmountCents: 10000, remainingCents: 0 });
    pedido = await patchPedido(amb, admin.token, pedido.id, {
      status: 'pagamento_confirmado_final',
    });
    expect(pedido.status).toBe('pagamento_confirmado_final');
    pedido = await entregarPedido(amb, atendente.token, pedido.id);
    expect(pedido).toMatchObject({ status: 'entregue', deadlineState: 'entregue' });
    expect(pedido.flow.currentStep).toBe(8);

    // Cliente acompanha o próprio pedido entregue; com recibo
    // assinado, nem a adm exclui (histórico da entrega preservado).
    const meus = await amb.chamar('GET', '/api/orders?status=entregue', { token: tokenCliente });
    expect((dados(meus).orders as Dados[]).map((p) => p.id)).toEqual([pedido.id]);
    expect(pedido.receipt).toMatchObject({ version: 1, status: 'vigente' });
    expect(
      (await amb.chamar('DELETE', `/api/orders/${pedido.id}`, { token: admin.token })).status,
    ).toBe(422);
    expect(
      (await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: admin.token })).status,
    ).toBe(200);
  });
});

describe('fluxo completo com criação de arte contratada', () => {
  it('nasce em verificação → arte em criação/aprovação → aprovada → produção → entrega', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token);

    const criado = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: {
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'contratar',
      },
    });
    expect(criado.status).toBe(201);
    let pedido = dados(criado).order as Dados;
    expect(pedido).toMatchObject({
      status: 'pedido_em_verificacao',
      totalCents: 14000,
      artFeeCents: 4000,
      entry1AmountCents: 7000,
      paidCents: 0,
      pendingPaymentCents: 7000,
      remainingCents: 14000,
      dueDate: null,
    });
    expect(pedido.flow.steps).toHaveLength(12);
    expect(pedido.flow.currentStep).toBe(3);
    expect(pedido.designerContactDueDate).toBeTruthy();
    expect(pedido.artApprovalDueDate).toBeTruthy();

    pedido = await patchPedido(amb, designer.token, pedido.id, { status: 'arte_em_criacao' });
    expect(pedido.flow.currentStep).toBe(4);
    pedido = await patchPedido(amb, designer.token, pedido.id, { status: 'arte_em_aprovacao' });
    expect(pedido.flow.currentStep).toBe(5);

    // Sem layout anexado não aprova, mesmo com a arte "pronta" no status.
    const semLayout = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: designer.token,
    });
    expect(semLayout.status).toBe(422);
    expect(semLayout.corpo.codigo).toBe('ARTE_SEM_LAYOUT');

    await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: designer.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: { nome: 'layout.pdf', tipo: 'application/pdf', conteudo: 'layout' },
    });
    const aprovada = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: atendente.token,
    });
    pedido = dados(aprovada).order as Dados;
    expect(pedido).toMatchObject({
      status: 'arte_aprovada',
      paymentConfirmed: true,
      deadlineState: 'contando',
    });
    expect(pedido.dueDate).toBeTruthy();
    expect(pedido.flow.currentStep).toBe(6);

    pedido = await patchPedido(amb, atendente.token, pedido.id, { status: 'em_producao' });
    pedido = await patchPedido(amb, atendente.token, pedido.id, { status: 'pronto' });
    pedido = await patchPedido(amb, atendente.token, pedido.id, {
      status: 'pago',
      paidOption: 'pago',
    });
    expect(pedido.remainingCents).toBe(0);
    pedido = await patchPedido(amb, admin.token, pedido.id, {
      status: 'pagamento_confirmado_final',
    });
    pedido = await entregarPedido(amb, atendente.token, pedido.id);
    expect(pedido.status).toBe('entregue');
    expect(pedido.flow.currentStep).toBe(11);
  });
});

describe('fluxo da equipe no balcão até a exclusão', () => {
  it('manual zerado → sinal → arte → produção → cancelamento de outro → exclusão com permissão', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const atendentePode = await amb.criarPerfil(admin.token, 'atendente', { canDelete: true });
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const produto = await criarProduto(amb, admin.token);

    const criado = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'Cliente Balcão Fluxo',
        whatsapp: '(81) 97777-0000',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'manual',
        entry1AmountCents: 0,
        entry2AmountCents: 0,
      },
    });
    let pedido = dados(criado).order as Dados;
    // Status inicial do manual zerado: "pagamento pendente de
    // aprovação" (decisão da Suelen, docs/REGRAS.md regra 18).
    expect(pedido).toMatchObject({
      status: 'pagamento_pendente_aprovacao',
      remainingCents: 10000,
      attendantId: Number(atendente.user.id),
    });

    // Sinal manual de 50% + layout + aprovação: prazo conta.
    pedido = await patchPedido(amb, atendente.token, pedido.id, {
      paidOption: '',
      entry1AmountCents: 5000,
      entry2AmountCents: 0,
    });
    expect(pedido.remainingCents).toBe(5000);
    await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: designer.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: { nome: 'layout.pdf', tipo: 'application/pdf', conteudo: 'layout' },
    });
    const aprovada = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: designer.token,
    });
    pedido = dados(aprovada).order as Dados;
    expect(pedido.deadlineState).toBe('contando');
    pedido = await patchPedido(amb, atendente.token, pedido.id, { status: 'em_producao' });
    expect(pedido.status).toBe('em_producao');

    // Outro pedido cancelado: atendente com permissão exclui; sem, não.
    const canceladoCriado = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'Cliente Cancelou',
        whatsapp: '(81) 97777-0001',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
      },
    });
    const cancelado = dados(canceladoCriado).order as Dados;
    await patchPedido(amb, atendente.token, cancelado.id, { status: 'cancelado' });
    expect(
      (await amb.chamar('DELETE', `/api/orders/${cancelado.id}`, { token: atendente.token }))
        .status,
    ).toBe(403);
    expect(
      (await amb.chamar('DELETE', `/api/orders/${cancelado.id}`, { token: atendentePode.token }))
        .status,
    ).toBe(200);
    expect(
      (await amb.chamar('GET', `/api/orders/${cancelado.id}`, { token: admin.token })).status,
    ).toBe(404);
  });
  // Decisão da Suelen (14/12/2026): manual zerado nasce em
  // "pagamento pendente de aprovação" (erro conhecido nº 10,
  // corrigido na Rodada 4 de correções).
  it('manual zerado nasce em pagamento pendente de aprovação', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const produto = await criarProduto(amb, admin.token);
    const criado = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'Cliente Balcão Decisão',
        whatsapp: '(81) 97777-0000',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'manual',
        entry1AmountCents: 0,
        entry2AmountCents: 0,
      },
    });
    expect(dados(criado).order.status).toBe('pagamento_pendente_aprovacao');
  });
});
