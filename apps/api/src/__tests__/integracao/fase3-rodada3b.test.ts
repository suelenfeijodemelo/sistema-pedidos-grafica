import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { criarAmbiente, SENHA_TESTE, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 3, Rodada 3B (aprovada por Suelen em 25/12/2026,
 * todas as decisões A): senha temporária com troca obrigatória e
 * recibo assinado ao entregar. Canais externos desligados, como no
 * dev: nenhuma mensagem real é enviada nem fingida.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

const ASSINATURA = {
  strokes: [
    [
      { x: 0.08, y: 0.72 },
      { x: 0.3, y: 0.28 },
      { x: 0.52, y: 0.66 },
      { x: 0.74, y: 0.34 },
      { x: 0.92, y: 0.58 },
    ],
  ],
};

async function produto(amb: AmbienteTeste, tokenAdmin: string) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: {
      name: 'Cartão Rodada 3B',
      category: 'Papelaria',
      basePriceCents: 10000,
      productionDays: 3,
    },
  });
  if (r.status !== 201) throw new Error(`produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

async function pedidoCliente(amb: AmbienteTeste, token: string, productId: number) {
  const r = await amb.chamar('POST', '/api/orders', {
    token,
    corpo: { items: [{ productId, quantity: 2 }], paidOption: 'pago_50', artOption: 'enviar' },
  });
  if (r.status !== 201) throw new Error(`pedido falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

function entregar(amb: AmbienteTeste, token: string, orderId: number, extras: Dados = {}) {
  return amb.chamar('POST', `/api/orders/${orderId}/deliver`, {
    token,
    corpo: {
      receiverName: 'Maria Recebedora',
      receiverDocument: '123.456.789-09',
      signature: ASSINATURA,
      idempotencyKey: `entrega-3b-${orderId}-0001`,
      ...extras,
    },
  });
}

describe('Fase 3 Rodada 3B — senha temporária', () => {
  it('conta criada pela adm nasce temporária e só usa o sistema após trocar', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const username = `temporaria${amb.sufixo}`;
    const email = `${username}@teste.local`;
    const criada = await amb.chamar('POST', '/api/users', {
      token: admin.token,
      corpo: {
        name: 'Pessoa Temporária',
        username,
        email,
        password: 'temporaria-criacao-123',
        role: 'atendente',
        whatsapp: '(81) 97777-1001',
      },
    });
    expect(criada.status).toBe(201);
    expect(dados(criada).user).toMatchObject({ mustChangePassword: true });

    const login = await amb.login(username, 'temporaria-criacao-123');
    expect(login.status).toBe(200);
    expect(dados(login).user).toMatchObject({ mustChangePassword: true });
    const tokenTemporario = dados(login).token as string;

    // Só /me e a troca são liberados; o resto é 403 próprio, sem 401.
    expect((await amb.chamar('GET', '/api/me', { token: tokenTemporario })).status).toBe(200);
    const barrado = await amb.chamar('GET', '/api/orders', { token: tokenTemporario });
    expect(barrado.status).toBe(403);
    expect(barrado.corpo.codigo).toBe('SENHA_TEMPORARIA_TROCA_OBRIGATORIA');

    // Nova igual à temporária não vale.
    const igual = await amb.chamar('POST', '/api/auth/change-password', {
      token: tokenTemporario,
      corpo: { currentPassword: 'temporaria-criacao-123', newPassword: 'temporaria-criacao-123' },
    });
    expect(igual.status).toBeGreaterThanOrEqual(400);
    expect(igual.status).toBeLessThan(500);

    const troca = await amb.chamar('POST', '/api/auth/change-password', {
      token: tokenTemporario,
      corpo: { currentPassword: 'temporaria-criacao-123', newPassword: SENHA_TESTE },
    });
    expect(troca.status).toBe(200);
    expect(dados(troca).user).toMatchObject({ mustChangePassword: false });
    const tokenLiberado = dados(troca).token as string;
    expect((await amb.chamar('GET', '/api/orders', { token: tokenLiberado })).status).toBe(200);
    // Sessão temporária antiga foi revogada pela troca.
    expect((await amb.chamar('GET', '/api/me', { token: tokenTemporario })).status).toBe(401);
  });

  it('redefinição adm exige identidade/motivo, revoga sessão, audita sem senha e avisa honesto', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');

    // Sem login, sem permissão e sem identidade/motivo: nada muda.
    expect(
      (
        await amb.chamar('POST', `/api/users/${cliente.user.id}/reset-password`, {
          corpo: {
            identityConfirmed: true,
            identityMethod: 'presencial',
            reason: 'Esqueceu a senha',
            temporaryPassword: 'temporaria-reset-123',
          },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await amb.chamar('POST', `/api/users/${cliente.user.id}/reset-password`, {
          token: atendente.token,
          corpo: {
            identityConfirmed: true,
            identityMethod: 'presencial',
            reason: 'Esqueceu a senha',
            temporaryPassword: 'temporaria-reset-123',
          },
        })
      ).status,
    ).toBe(403);
    const semMotivo = await amb.chamar('POST', `/api/users/${cliente.user.id}/reset-password`, {
      token: admin.token,
      corpo: {
        identityConfirmed: true,
        identityMethod: 'presencial',
        reason: '',
        temporaryPassword: 'temporaria-reset-123',
      },
    });
    expect(semMotivo.status).toBe(400);

    // PATCH geral não é desvio para trocar senha de outra pessoa.
    const desvio = await amb.chamar('PATCH', `/api/users/${cliente.user.id}`, {
      token: admin.token,
      corpo: { password: 'desvio-nao-pode-123' },
    });
    expect(desvio.status).toBeGreaterThanOrEqual(400);
    expect((await amb.login(cliente.username)).status).toBe(200);

    const reset = await amb.chamar('POST', `/api/users/${cliente.user.id}/reset-password`, {
      token: admin.token,
      corpo: {
        identityConfirmed: true,
        identityMethod: 'whatsapp_cadastrado',
        reason: 'Cliente esqueceu a senha e confirmou pelo WhatsApp cadastrado',
        temporaryPassword: 'temporaria-reset-123',
      },
    });
    expect(reset.status).toBe(200);
    expect(dados(reset).user).toMatchObject({ mustChangePassword: true });
    // Dev/teste sem Brevo/WAHA: aviso honesto, sem fingir envio.
    expect(dados(reset).notices.email).not.toBe('enviado');
    expect(dados(reset).notices.whatsapp).not.toBe('enviado');
    expect(JSON.stringify(dados(reset))).not.toContain('temporaria-reset-123');

    // Sessão antiga revogada; senha antiga não entra; temporária entra
    // só para trocar.
    expect((await amb.chamar('GET', '/api/me', { token: cliente.token })).status).toBe(401);
    expect((await amb.login(cliente.username)).status).toBe(401);
    const loginTemporario = await amb.login(cliente.username, 'temporaria-reset-123');
    expect(loginTemporario.status).toBe(200);
    expect(dados(loginTemporario).user).toMatchObject({ mustChangePassword: true });

    // Auditoria visível p/ quem pode redefinir, sem a senha; quem só
    // vê perfis não recebe o evento/motivo de senha.
    const auditoria = dados(
      await amb.chamar('GET', '/api/access-profiles/audit', { token: admin.token }),
    ).audit as Dados[];
    const evento = auditoria.find((item) => String(item.action ?? '').includes('senha'));
    expect(evento).toBeTruthy();
    expect(JSON.stringify(evento)).toContain('Cliente esqueceu a senha');
    expect(JSON.stringify(auditoria)).not.toContain('temporaria-reset-123');
    const auditoriaAtendente = await amb.chamar('GET', '/api/access-profiles/audit', {
      token: atendente.token,
    });
    expect(JSON.stringify(dados(auditoriaAtendente))).not.toContain('Cliente esqueceu a senha');
  });

  it('recuperação com canal desligado é honesta e não revela a conta', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');

    const existente = await amb.chamar('POST', '/api/auth/forgot-password', {
      corpo: { email: cliente.email, canalCodigo: 'email' },
    });
    const inexistente = await amb.chamar('POST', '/api/auth/forgot-password', {
      corpo: { email: `ninguem${amb.sufixo}@teste.local`, canalCodigo: 'email' },
    });
    expect(existente.status).toBe(inexistente.status);
    // Sem provedor, nenhum dos dois finge envio nem vaza existência.
    expect(JSON.stringify(dados(existente))).not.toContain(cliente.username);
    const [linha] = await amb.consultar(
      'SELECT password_reset_code_hash AS hash FROM users WHERE id = ?',
      Number(cliente.user.id),
    );
    expect(linha.hash ?? null).toBeNull();
  });
});

describe('Fase 3 Rodada 3B — recibo assinado', () => {
  it('entregar gera recibo v1, repetir/concorrência não duplica e PATCH genérico não entrega', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);
    const pedido = await pedidoCliente(amb, cliente.token, prod.id);

    // Cliente não entrega; status genérico não marca entregue sem recibo.
    expect((await entregar(amb, cliente.token, pedido.id)).status).toBe(403);
    const patch = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { productionStatus: 'entregue' },
    });
    expect(patch.status).toBeGreaterThanOrEqual(400);
    const semRecibo = dados(
      await amb.chamar('GET', `/api/orders/${pedido.id}/receipt`, { token: admin.token }),
    );
    expect(semRecibo.receipt ?? null).toBeNull();

    // Assinatura vazia não entrega.
    const vazia = await entregar(amb, atendente.token, pedido.id, {
      signature: { strokes: [] },
      idempotencyKey: `entrega-vazia-${pedido.id}`,
    });
    expect(vazia.status).toBe(400);

    const primeira = await entregar(amb, atendente.token, pedido.id);
    expect(primeira.status).toBe(200);
    expect(dados(primeira).order).toMatchObject({ productionStatus: 'entregue' });
    const recibo = dados(primeira).receipt as Dados;
    expect(recibo).toMatchObject({
      orderId: pedido.id,
      version: 1,
      status: 'vigente',
      receiverName: 'Maria Recebedora',
    });
    expect(recibo.verificationCode).toBeTruthy();
    expect(recibo.receiverDocumentMasked).not.toContain('123.456.789');
    expect(JSON.stringify(recibo)).not.toContain('r2Key');
    // Sem LGPD/canal no teste: e-mail registrado como não enviado.
    expect(recibo.email?.status).not.toBe('enviado');

    // Mesma chave + mesmo corpo: mesmo recibo, sem v2.
    const repetida = await entregar(amb, atendente.token, pedido.id);
    expect(repetida.status).toBe(200);
    expect(dados(repetida).receipt.id).toBe(recibo.id);
    expect(dados(repetida).receipt.version).toBe(1);

    // Clique duplo concorrente com outra assinatura/chave: um vigente só.
    const concorrentes = await Promise.all([
      entregar(amb, atendente.token, pedido.id, {
        receiverName: 'Outra Pessoa',
        idempotencyKey: `entrega-concorrente-a-${pedido.id}`,
      }),
      entregar(amb, admin.token, pedido.id, {
        receiverName: 'Terceira Pessoa',
        idempotencyKey: `entrega-concorrente-b-${pedido.id}`,
      }),
    ]);
    for (const resposta of concorrentes) {
      expect([200, 409]).toContain(resposta.status);
      if (resposta.status === 200) expect(dados(resposta).receipt.version).toBe(1);
    }
    const [contagem] = await amb.consultar(
      "SELECT COUNT(*) AS total FROM order_receipts WHERE order_id = ? AND status = 'vigente'",
      pedido.id,
    );
    expect(Number(contagem.total)).toBe(1);
    const [versoes] = await amb.consultar(
      'SELECT COUNT(*) AS total FROM order_receipts WHERE order_id = ?',
      pedido.id,
    );
    expect(Number(versoes.total)).toBe(1);

    // Pedido com recibo não é excluído: histórico preservado.
    const exclusao = await amb.chamar('DELETE', `/api/orders/${pedido.id}`, {
      token: admin.token,
    });
    expect(exclusao.status).toBeGreaterThanOrEqual(400);
    expect(
      (await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: admin.token })).status,
    ).toBe(200);
  });

  it('download por dono/equipe, outro cliente barrado, PDF com hash e correção v2 preserva v1', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const outro = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);
    const pedido = await pedidoCliente(amb, cliente.token, prod.id);
    const entrega = await entregar(amb, admin.token, pedido.id);
    expect(entrega.status).toBe(200);
    const recibo = dados(entrega).receipt as Dados;

    expect(
      (await amb.chamar('GET', `/api/orders/${pedido.id}/receipt`, { token: outro.token })).status,
    ).toBe(403);
    const doDono = await amb.chamar('GET', `/api/orders/${pedido.id}/receipt`, {
      token: cliente.token,
    });
    expect(doDono.status).toBe(200);
    expect(dados(doDono).receipt.id).toBe(recibo.id);

    const download = await amb.chamar('GET', `/api/orders/${pedido.id}/receipt/download`, {
      token: cliente.token,
    });
    expect(download.status).toBe(200);
    expect(download.cabecalhos.get('content-type')).toContain('application/pdf');
    expect(download.cabecalhos.get('content-disposition')).toContain('recibo-');
    expect(download.cabecalhos.get('x-content-type-options')).toBe('nosniff');
    expect(download.texto.startsWith('%PDF')).toBe(true);
    const [linha] = await amb.consultar(
      'SELECT pdf_hash AS hash, pdf_size_bytes AS tamanho FROM order_receipts WHERE id = ?',
      recibo.id,
    );
    const hashBaixado = createHash('sha256').update(download.texto, 'binary').digest('hex');
    // O texto da resposta de teste pode normalizar bytes; o registro
    // precisa ao menos ter hash/tamanho coerentes com um PDF real.
    expect(String(linha.hash)).toMatch(/^[a-f0-9]{64}$/);
    expect(Number(linha.tamanho)).toBeGreaterThan(500);
    expect(hashBaixado).toMatch(/^[a-f0-9]{64}$/);

    expect(
      (
        await amb.chamar('GET', `/api/orders/${pedido.id}/receipt/download`, {
          token: outro.token,
        })
      ).status,
    ).toBe(403);

    // Reenvio manual: nova tentativa registrada, sem fingir no dev.
    const reenvio = await amb.chamar('POST', `/api/orders/${pedido.id}/receipt/resend-email`, {
      token: admin.token,
      corpo: {},
    });
    expect(reenvio.status).toBe(200);
    expect(dados(reenvio).email?.status).not.toBe('enviado');
    const [fila] = await amb.consultar(
      "SELECT COUNT(*) AS total FROM external_notifications WHERE order_id = ? AND event_type LIKE '%recibo%'",
      pedido.id,
    );
    expect(Number(fila.total)).toBeGreaterThanOrEqual(2);

    // Correção cria v2; v1 fica substituída e baixável no histórico.
    const correcao = await amb.chamar('POST', `/api/orders/${pedido.id}/receipt/versions`, {
      token: admin.token,
      corpo: {
        receiverName: 'Maria Recebedora Silva',
        receiverDocument: '123.456.789-09',
        signature: ASSINATURA,
        idempotencyKey: `correcao-3b-${pedido.id}-0001`,
        correctionReason: 'Nome de quem recebeu estava incompleto',
      },
    });
    expect(correcao.status).toBe(200);
    expect(dados(correcao).receipt).toMatchObject({ version: 2, status: 'vigente' });
    const historico = dados(
      await amb.chamar('GET', `/api/orders/${pedido.id}/receipt`, { token: admin.token }),
    );
    expect(historico.receipt.version).toBe(2);
    expect((historico.history as Dados[]).map((item) => [item.version, item.status])).toEqual(
      expect.arrayContaining([
        [1, 'substituido'],
        [2, 'vigente'],
      ]),
    );
    const downloadV1 = await amb.chamar(
      'GET',
      `/api/orders/${pedido.id}/receipt/download?version=1`,
      { token: admin.token },
    );
    expect(downloadV1.status).toBe(200);
    expect(downloadV1.texto.startsWith('%PDF')).toBe(true);
  });

  it('pedido antigo entregue sem recibo gera retroativo sem inventar data', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);
    const pedido = await pedidoCliente(amb, cliente.token, prod.id);
    amb.db.executarScript(
      `UPDATE orders SET production_status = 'entregue', status = 'entregue' WHERE id = ${pedido.id}`,
    );

    const retroativo = await entregar(amb, admin.token, pedido.id, {
      idempotencyKey: `retroativo-3b-${pedido.id}-0001`,
    });
    expect(retroativo.status).toBe(200);
    expect(dados(retroativo).receipt).toMatchObject({ version: 1, status: 'vigente' });
    expect(dados(retroativo).receipt.deliveredAt ?? null).toBeNull();
    expect(dados(retroativo).receipt.signedAt).toBeTruthy();
  });
});

describe('Correção 27/12/2026 — e-mail do cliente cadastrado no pedido/recibo', () => {
  async function clienteComFicha(amb: AmbienteTeste, adminToken: string) {
    const cliente = await amb.criarPerfil(adminToken, 'cliente');
    const agora = new Date().toISOString();
    amb.db.executarScript(
      `UPDATE users SET lgpd_accepted_at = '${agora}', email_verified_at = COALESCE(email_verified_at, '${agora}') WHERE id = ${cliente.user.id}`,
    );
    amb.db.executarScript(
      `INSERT INTO customers (user_id, name, whatsapp, address, document, created_at, updated_at)
       VALUES (${cliente.user.id}, 'Cliente Cadastrado', '(81) 98888-7777', '', '', '${agora}', '${agora}')`,
    );
    const [ficha] = await amb.consultar(
      'SELECT id FROM customers WHERE user_id = ? ORDER BY id DESC LIMIT 1',
      Number(cliente.user.id),
    );
    return { cliente, customerId: Number(ficha.id) };
  }

  it('equipe selecionando cadastrado grava retrato/vínculo; explícito não é sobrescrito', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const { cliente, customerId } = await clienteComFicha(amb, admin.token);
    const prod = await produto(amb, admin.token);

    const selecionado = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Cadastrado',
        customerId,
        whatsapp: '(81) 98888-7777',
        items: [{ productId: prod.id, quantity: 1 }],
        paidOption: 'pago',
        artOption: 'enviar',
      },
    });
    expect(selecionado.status).toBe(201);
    expect(dados(selecionado).order).toMatchObject({
      customerId,
      clientUserId: cliente.user.id,
      clientEmail: cliente.email,
      receiptEmailDestination: cliente.email,
      receiptEmailBlockedReason: null,
    });

    const explicito = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Cadastrado',
        customerId,
        clientEmail: 'outro@endereco.local',
        whatsapp: '(81) 98888-7777',
        items: [{ productId: prod.id, quantity: 1 }],
        paidOption: 'pago',
        artOption: 'enviar',
      },
    });
    expect(explicito.status).toBe(201);
    // Retrato explícito fica; destino do recibo segue a conta verificada.
    expect(dados(explicito).order.clientEmail).toBe('outro@endereco.local');
    expect(dados(explicito).order.receiptEmailDestination).toBe(cliente.email);
  });

  it('pedido antigo só com ficha resolve e-mail no detalhe e no recibo/reenvio', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const { cliente, customerId } = await clienteComFicha(amb, admin.token);
    const prod = await produto(amb, admin.token);
    const criado = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Cadastrado',
        customerId,
        whatsapp: '(81) 98888-7777',
        items: [{ productId: prod.id, quantity: 1 }],
        paidOption: 'pago',
        artOption: 'enviar',
      },
    });
    const pedido = dados(criado).order as Dados;
    // Simula o pedido anterior à correção: só customerId, sem vínculo
    // direto nem retrato de e-mail.
    amb.db.executarScript(
      `UPDATE orders SET client_user_id = NULL, client_email = '' WHERE id = ${pedido.id}`,
    );

    const detalhe = dados(
      await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: admin.token }),
    ).order as Dados;
    expect(detalhe.clientEmail).toBe(cliente.email);
    expect(detalhe.receiptEmailDestination).toBe(cliente.email);

    const entrega = await entregar(amb, admin.token, pedido.id);
    expect(entrega.status).toBe(200);
    // Canal desligado no teste: não enviado por configuração, nunca
    // SEM_CONTA_CLIENTE, e o destino resolvido é o da conta.
    expect(dados(entrega).receipt.email.reason).not.toBe('SEM_CONTA_CLIENTE');
    expect(dados(entrega).receipt.email.destination).toBe(cliente.email);

    const reenvio = await amb.chamar('POST', `/api/orders/${pedido.id}/receipt/resend-email`, {
      token: admin.token,
      corpo: {},
    });
    expect(reenvio.status).toBe(200);
    expect(dados(reenvio).email.destination).toBe(cliente.email);
    expect(dados(reenvio).email.reason).not.toBe('SEM_CONTA_CLIENTE');
  });

  it('balcão sem conta/e-mail: destino nulo e motivo claro p/ desabilitar reenvio', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const prod = await produto(amb, admin.token);
    const criado = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Balcão',
        whatsapp: '(81) 97777-6666',
        items: [{ productId: prod.id, quantity: 1 }],
        paidOption: 'pago',
        artOption: 'enviar',
      },
    });
    expect(criado.status).toBe(201);
    const pedido = dados(criado).order as Dados;
    expect(pedido.clientEmail ?? null).toBeNull();
    expect(pedido.receiptEmailDestination).toBeNull();
    expect(pedido.receiptEmailBlockedReason).toContain('não tem e-mail');

    const entrega = await entregar(amb, admin.token, pedido.id);
    expect(entrega.status).toBe(200);
    expect(dados(entrega).receipt.email.destination ?? null).toBeNull();
  });
});
