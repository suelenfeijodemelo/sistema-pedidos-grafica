import { describe, expect, it } from 'vitest';
import { criarServicos } from '../../container';
import { criarAmbiente, SEGREDO_TESTE, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 2, 4.3+4.5+4.6 (aprovada por Suelen em
 * 25/12/2026, todas as decisões A): status simplificado do cliente,
 * pedidos abandonados e recuperação automática de pagamento.
 * Canais externos desligados, como no dev: nenhuma mensagem real.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

// Segunda 28/12/2026, 12h em Recife (UTC-3) = dentro da janela.
const SEGUNDA = new Date('2026-12-28T15:00:00.000Z');
// Domingo 27/12/2026, 12h em Recife = fora da janela.
const DOMINGO = new Date('2026-12-27T15:00:00.000Z');
const MARCO = '2026-12-20T15:00:00.000Z';
const TEXTO =
  'Olá, {nome}! Seu pedido {codigo} continua disponível. Falta pagar {valor}. Acompanhe: {link}';

async function produto(amb: AmbienteTeste, tokenAdmin: string) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: {
      name: 'Cartão Fase 2',
      category: 'Papelaria',
      basePriceCents: 10000,
      productionDays: 4,
    },
  });
  if (r.status !== 201) throw new Error(`produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

let contadorEquipe = 0;
async function pedidoEquipe(amb: AmbienteTeste, token: string, productId: number, nome: string) {
  contadorEquipe += 1;
  const r = await amb.chamar('POST', '/api/orders', {
    token,
    corpo: {
      clientName: nome,
      whatsapp: `(81) 99999-${String(8000 + contadorEquipe)}`,
      items: [{ productId, quantity: 1 }],
      paidOption: '',
      artOption: 'enviar',
    },
  });
  if (r.status !== 201) throw new Error(`pedido equipe falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

async function pedidoCliente(amb: AmbienteTeste, token: string, productId: number) {
  const r = await amb.chamar('POST', '/api/orders', {
    token,
    corpo: { items: [{ productId, quantity: 1 }], paidOption: '', artOption: 'enviar' },
  });
  if (r.status !== 201) throw new Error(`pedido cliente falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

function sql(amb: AmbienteTeste, comando: string) {
  amb.db.executarScript(comando);
}

function envelhecer(
  amb: AmbienteTeste,
  orderId: number,
  createdAt: string,
  productionStatus?: string,
) {
  sql(
    amb,
    `UPDATE orders SET created_at = '${createdAt}', updated_at = '${createdAt}'${
      productionStatus ? `, production_status = '${productionStatus}'` : ''
    } WHERE id = ${orderId}`,
  );
}

function limparPagamentos(amb: AmbienteTeste, orderId: number) {
  // Pedido de cliente nasce com o sinal informado pendente; p/ simular
  // "ainda não pagou nada" o teste estorna esse registro inicial.
  sql(amb, `UPDATE payments SET status = 'estornado' WHERE order_id = ${orderId}`);
  sql(amb, `UPDATE orders SET payment_status = 'aguardando_pagamento' WHERE id = ${orderId}`);
}

function pagamento(amb: AmbienteTeste, orderId: number, cents: number, status: string) {
  sql(
    amb,
    `INSERT INTO payments (order_id, amount_cents, method, status, origin, created_at, updated_at)
     VALUES (${orderId}, ${cents}, 'Pix', '${status}', 'equipe', '2026-12-21T15:00:00.000Z', '2026-12-21T15:00:00.000Z')`,
  );
}

function semearConfig(amb: AmbienteTeste, enabled = true, enabledSince: string | null = MARCO) {
  const valor = JSON.stringify({ enabled, text: TEXTO, enabledSince }).replace(/'/g, "''");
  sql(
    amb,
    `INSERT INTO settings (key, value) VALUES ('recuperacao_pedidos_v1', '${valor}')
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
}

function servicos(amb: AmbienteTeste) {
  return criarServicos({
    DB: amb.db,
    ASSETS: { fetch: async () => new Response('nao encontrado', { status: 404 }) },
    JWT_SECRET: SEGREDO_TESTE,
    APP_NAME: 'CardGraf SG (teste)',
  } as never);
}

function aceitarLgpd(amb: AmbienteTeste, userId: number) {
  sql(amb, `UPDATE users SET lgpd_accepted_at = '2026-12-20T15:00:00.000Z' WHERE id = ${userId}`);
}

describe('Fase 2 — 4.3 status simplificado do cliente', () => {
  it('filtra por grupo no servidor, pagamento separado e interno não vaza', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);

    const recebido = await pedidoCliente(amb, cliente.token, prod.id);
    limparPagamentos(amb, recebido.id);
    const arteCriacao = await pedidoCliente(amb, cliente.token, prod.id);
    const arteAprovacao = await pedidoCliente(amb, cliente.token, prod.id);
    const pronto = await pedidoCliente(amb, cliente.token, prod.id);
    const cancelado = await pedidoCliente(amb, cliente.token, prod.id);
    envelhecer(amb, arteCriacao.id, arteCriacao.createdAt, 'arte_em_criacao');
    envelhecer(amb, arteAprovacao.id, arteAprovacao.createdAt, 'arte_em_aprovacao');
    envelhecer(amb, pronto.id, pronto.createdAt, 'pronto');
    envelhecer(amb, cancelado.id, cancelado.createdAt, 'cancelado');
    // Status personalizado interno não pode vazar para o cliente.
    sql(amb, `INSERT INTO custom_statuses (name, color) VALUES ('Segredo interno', '#123456')`);
    const [personalizado] = await amb.consultar('SELECT id FROM custom_statuses');
    sql(
      amb,
      `UPDATE orders SET custom_status_id = ${personalizado.id} WHERE id = ${arteAprovacao.id}`,
    );
    pagamento(amb, arteCriacao.id, 1000, 'confirmado'); // parcial < 50%
    pagamento(amb, pronto.id, 5000, 'confirmado'); // sinal confirmado

    const arte = dados(
      await amb.chamar('GET', '/api/orders?clientStatus=arte', { token: cliente.token }),
    );
    expect(arte.orders.map((o: Dados) => o.id).sort()).toEqual(
      [arteCriacao.id, arteAprovacao.id].sort(),
    );
    expect(arte.abandonadosTotal).toBeUndefined();
    for (const pedido of arte.orders as Dados[]) {
      expect(pedido.clientStatus).toMatchObject({ key: 'arte', label: 'Arte' });
      expect(pedido.clientStatus.steps).toHaveLength(5);
      expect(pedido).not.toHaveProperty('recovery');
      expect(pedido).not.toHaveProperty('idempotencyKey');
      expect(JSON.stringify(pedido.clientStatus)).not.toContain('Segredo interno');
    }
    const parcial = (arte.orders as Dados[]).find((o) => o.id === arteCriacao.id);
    expect(parcial?.clientStatus.paymentLabel).toBe('Pagamento em conferência');

    const detalheRecebido = dados(
      await amb.chamar('GET', `/api/orders/${recebido.id}`, { token: cliente.token }),
    ).order as Dados;
    expect(detalheRecebido.clientStatus).toMatchObject({
      key: 'recebido',
      label: 'Recebido',
      paymentLabel: 'Aguardando pagamento',
    });

    const detalhePronto = dados(
      await amb.chamar('GET', `/api/orders/${pronto.id}`, { token: cliente.token }),
    ).order as Dados;
    expect(detalhePronto.clientStatus).toMatchObject({
      key: 'pronto',
      paymentLabel: 'Sinal de 50% confirmado',
    });

    const listaCancelado = dados(
      await amb.chamar('GET', '/api/orders?clientStatus=cancelado', { token: cliente.token }),
    );
    expect(listaCancelado.orders).toHaveLength(1);
    expect(listaCancelado.orders[0].clientStatus.currentStep).toBeNull();

    // Equipe continua detalhada e recebe o bloco de recuperação.
    const vistoEquipe = dados(
      await amb.chamar('GET', `/api/orders/${arteAprovacao.id}`, { token: admin.token }),
    ).order as Dados;
    expect(vistoEquipe.productionStatus).toBe('arte_em_aprovacao');
    expect(vistoEquipe.recovery).toMatchObject({ isAbandoned: false });
    expect(vistoEquipe).not.toHaveProperty('idempotencyKey');
  });
});

describe('Fase 2 — 4.5 pedidos abandonados', () => {
  it('bloco fora da lista principal, parcial entra, sinal/pendente saem, só adm recupera', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);
    const antigo = '2026-12-20T15:00:00.000Z'; // > 5 dias em 28/12

    const abandonado = await pedidoCliente(amb, cliente.token, prod.id);
    const parcial = await pedidoEquipe(amb, admin.token, prod.id, 'Parcial Antigo');
    const sinal = await pedidoEquipe(amb, admin.token, prod.id, 'Sinal Antigo');
    const pendente = await pedidoEquipe(amb, admin.token, prod.id, 'Pendente Antigo');
    const avancado = await pedidoEquipe(amb, admin.token, prod.id, 'Produção Antiga');
    limparPagamentos(amb, abandonado.id);
    for (const p of [abandonado, parcial, sinal, pendente, avancado]) envelhecer(amb, p.id, antigo);
    envelhecer(amb, avancado.id, antigo, 'em_producao');
    pagamento(amb, parcial.id, 1000, 'confirmado');
    pagamento(amb, sinal.id, 5000, 'confirmado');
    pagamento(amb, pendente.id, 1000, 'pendente');

    const principal = dados(
      await amb.chamar('GET', '/api/orders?limit=100', { token: admin.token }),
    );
    const idsPrincipal = (principal.orders as Dados[]).map((o) => o.id);
    expect(idsPrincipal).not.toContain(abandonado.id);
    expect(idsPrincipal).not.toContain(parcial.id);
    expect(idsPrincipal).toContain(sinal.id);
    expect(idsPrincipal).toContain(pendente.id);
    expect(principal.abandonadosTotal).toBe(2);

    const bloco = dados(
      await amb.chamar('GET', '/api/orders?abandonados=1&limit=100', { token: atendente.token }),
    );
    expect((bloco.orders as Dados[]).map((o) => o.id).sort()).toEqual(
      [abandonado.id, parcial.id].sort(),
    );
    expect(bloco.abandonadosTotal).toBe(2);
    expect(bloco.orders.every((o: Dados) => o.recovery?.isAbandoned)).toBe(true);

    // Cliente vê o próprio pedido normalmente, sem bloco nem contador.
    const doCliente = dados(await amb.chamar('GET', '/api/orders', { token: cliente.token }));
    expect((doCliente.orders as Dados[]).map((o) => o.id)).toContain(abandonado.id);
    expect(doCliente.abandonadosTotal).toBeUndefined();
    expect(doCliente.orders[0]).not.toHaveProperty('recovery');

    // Recuperar: visitante 401, atendente/cliente 403, adm consegue.
    expect(
      (await amb.chamar('POST', `/api/orders/${abandonado.id}/recover-abandoned`, { corpo: {} }))
        .status,
    ).toBe(401);
    for (const perfil of [atendente, cliente]) {
      expect(
        (
          await amb.chamar('POST', `/api/orders/${abandonado.id}/recover-abandoned`, {
            token: perfil.token,
            corpo: {},
          })
        ).status,
      ).toBe(403);
    }
    const recuperado = await amb.chamar('POST', `/api/orders/${abandonado.id}/recover-abandoned`, {
      token: admin.token,
      corpo: {},
    });
    expect(recuperado.status).toBe(200);
    expect(dados(recuperado).order.recovery).toMatchObject({
      isAbandoned: false,
      recoveredByName: admin.user.name,
    });
    expect(dados(recuperado).order.recovery.recoveredAt).toBeTruthy();

    const principalDepois = dados(
      await amb.chamar('GET', '/api/orders?limit=100', { token: admin.token }),
    );
    expect((principalDepois.orders as Dados[]).map((o) => o.id)).toContain(abandonado.id);
    expect(principalDepois.abandonadosTotal).toBe(1);

    // De novo não é abandonado: erro nomeado, sem fingir sucesso.
    const deNovo = await amb.chamar('POST', `/api/orders/${abandonado.id}/recover-abandoned`, {
      token: admin.token,
      corpo: {},
    });
    expect(deNovo.status).toBe(422);
    expect(deNovo.corpo.codigo).toBe('PEDIDO_NAO_ABANDONADO');
  });
});

describe('Fase 2 — 4.6 configuração e opt-out', () => {
  it('só adm configura, marco preserva/reinicia, variável inválida recusa, restaurar visual não apaga', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');

    expect((await amb.chamar('GET', '/api/recovery-settings')).status).toBe(401);
    for (const perfil of [atendente, cliente]) {
      expect(
        (await amb.chamar('GET', '/api/recovery-settings', { token: perfil.token })).status,
      ).toBe(403);
      expect(
        (
          await amb.chamar('PUT', '/api/recovery-settings', {
            token: perfil.token,
            corpo: { enabled: true, text: TEXTO },
          })
        ).status,
      ).toBe(403);
    }

    semearConfig(amb);
    const lida = dados(await amb.chamar('GET', '/api/recovery-settings', { token: admin.token }));
    expect(lida.recovery).toMatchObject({ enabled: true, text: TEXTO, enabledSince: MARCO });

    const invalida = await amb.chamar('PUT', '/api/recovery-settings', {
      token: admin.token,
      corpo: { enabled: true, text: 'Olá {nome}, use o cupom {cupom} neste pedido agora.' },
    });
    expect(invalida.status).toBe(400);

    const editada = dados(
      await amb.chamar('PUT', '/api/recovery-settings', {
        token: admin.token,
        corpo: { enabled: true, text: `${TEXTO} Estamos à disposição!` },
      }),
    );
    expect(editada.recovery.enabledSince).toBe(MARCO); // editar texto preserva o marco

    const desligada = dados(
      await amb.chamar('PUT', '/api/recovery-settings', {
        token: admin.token,
        corpo: { enabled: false, text: editada.recovery.text },
      }),
    );
    expect(desligada.recovery.enabledSince).toBe(MARCO);
    const religada = dados(
      await amb.chamar('PUT', '/api/recovery-settings', {
        token: admin.token,
        corpo: { enabled: true, text: editada.recovery.text },
      }),
    );
    expect(religada.recovery.enabledSince).not.toBe(MARCO); // religar reinicia o marco

    // Restaurar o padrão visual não apaga a chave própria.
    const aparencia = dados(await amb.chamar('GET', '/api/appearance')).appearance;
    const restaurada = await amb.chamar('POST', '/api/appearance/restore-default', {
      token: admin.token,
      corpo: { aparenciaAtual: aparencia },
    });
    expect(restaurada.status).toBe(200);
    const depois = dados(await amb.chamar('GET', '/api/recovery-settings', { token: admin.token }));
    expect(depois.recovery).toMatchObject({
      enabled: true,
      text: editada.recovery.text,
      enabledSince: religada.recovery.enabledSince,
    });
  });

  it('opt-out da equipe por pedido/cliente, registrado e reversível; cliente não altera', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);
    const pedido = await pedidoCliente(amb, cliente.token, prod.id);

    expect(
      (
        await amb.chamar('PATCH', `/api/orders/${pedido.id}/recovery-opt-out`, {
          corpo: { scope: 'pedido', optOut: true },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await amb.chamar('PATCH', `/api/orders/${pedido.id}/recovery-opt-out`, {
          token: cliente.token,
          corpo: { scope: 'pedido', optOut: true },
        })
      ).status,
    ).toBe(403);

    const porPedido = dados(
      await amb.chamar('PATCH', `/api/orders/${pedido.id}/recovery-opt-out`, {
        token: atendente.token,
        corpo: { scope: 'pedido', optOut: true },
      }),
    ).order as Dados;
    expect(porPedido.recovery.orderOptOutAt).toBeTruthy();
    expect(porPedido.recovery.orderOptOutByName).toBe(atendente.user.name);

    const desfeito = dados(
      await amb.chamar('PATCH', `/api/orders/${pedido.id}/recovery-opt-out`, {
        token: atendente.token,
        corpo: { scope: 'pedido', optOut: false },
      }),
    ).order as Dados;
    expect(desfeito.recovery.orderOptOutAt).toBeNull();

    const respostaOptOut = await amb.chamar('PATCH', `/api/orders/${pedido.id}/recovery-opt-out`, {
      token: admin.token,
      corpo: { scope: 'cliente', optOut: true },
    });
    expect(respostaOptOut.status, respostaOptOut.texto).toBe(200);
    const porCliente = dados(respostaOptOut).order as Dados;
    expect(
      porCliente.recovery.customerOptOutAt || porCliente.recovery.accountOptOutAt,
    ).toBeTruthy();
    const [conta] = await amb.consultar(
      'SELECT recovery_opt_out_at FROM users WHERE id = ?',
      cliente.user.id as number,
    );
    expect(conta.recovery_opt_out_at).toBeTruthy();
  });
});

describe('Fase 2 — Cron de abandono e recuperação', () => {
  it('carimba uma vez com sininho, um canal por ciclo, antigo/balcão/sem LGPD/opt-out fora', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const semLgpd = await amb.criarPerfil(admin.token, 'cliente');
    const comOptOut = await amb.criarPerfil(admin.token, 'cliente');
    aceitarLgpd(amb, cliente.user.id as number);
    aceitarLgpd(amb, comOptOut.user.id as number);
    const prod = await produto(amb, admin.token);
    semearConfig(amb);

    const elegivel = await pedidoCliente(amb, cliente.token, prod.id);
    limparPagamentos(amb, elegivel.id);
    envelhecer(amb, elegivel.id, '2026-12-26T15:00:00.000Z'); // 2 dias: mensagem, não abandono
    const antigo = await pedidoCliente(amb, cliente.token, prod.id);
    limparPagamentos(amb, antigo.id);
    envelhecer(amb, antigo.id, '2026-12-19T15:00:00.000Z'); // antes do marco: bloco, sem mensagem
    const balcao = await pedidoEquipe(amb, admin.token, prod.id, 'Balcão Sem Conta');
    envelhecer(amb, balcao.id, '2026-12-26T15:00:00.000Z');
    const semConsentimento = await pedidoCliente(amb, semLgpd.token, prod.id);
    limparPagamentos(amb, semConsentimento.id);
    envelhecer(amb, semConsentimento.id, '2026-12-26T15:00:00.000Z');
    const optOut = await pedidoCliente(amb, comOptOut.token, prod.id);
    limparPagamentos(amb, optOut.id);
    envelhecer(amb, optOut.id, '2026-12-26T15:00:00.000Z');
    await amb.chamar('PATCH', `/api/orders/${optOut.id}/recovery-opt-out`, {
      token: atendente.token,
      corpo: { scope: 'cliente', optOut: true },
    });

    const svc = servicos(amb);
    // Domingo: fora da janela não enfileira recuperação.
    const domingo = await svc.recuperacao.processarCron(DOMINGO);
    expect(domingo.recuperacoesEnfileiradas).toBe(0);
    expect(domingo.abandonadosCarimbados).toBe(1); // carimbo não depende da janela de mensagem
    expect(
      await amb.consultar(
        "SELECT id FROM external_notifications WHERE event_type = 'recuperacao_pagamento'",
      ),
    ).toHaveLength(0);

    const segunda = await svc.recuperacao.processarCron(SEGUNDA);
    expect(segunda.abandonadosCarimbados).toBe(0); // antigo já carimbado no domingo
    expect(segunda.recuperacoesEnfileiradas).toBe(1); // só o elegível

    const linhas = await amb.consultar(
      "SELECT order_id, channel, status, last_error, payload FROM external_notifications WHERE event_type = 'recuperacao_pagamento'",
    );
    expect(linhas).toHaveLength(1);
    expect(linhas[0].order_id).toBe(elegivel.id);
    // Um canal por ciclo; WAHA do sistema desligado = nao_enviado honesto.
    expect(linhas[0].channel).toBe('whatsapp');
    expect(linhas[0].status).toBe('nao_enviado');
    expect(linhas[0].last_error).toBe('WHATSAPP_NAO_CONFIGURADO');
    expect(String(linhas[0].payload)).toContain(elegivel.code);

    // Segunda rodada: dedupe — nem carimbo nem mensagem duplicam.
    const repetida = await svc.recuperacao.processarCron(SEGUNDA);
    expect(repetida).toEqual({ abandonadosCarimbados: 0, recuperacoesEnfileiradas: 0 });
    expect(
      await amb.consultar(
        "SELECT id FROM external_notifications WHERE event_type = 'recuperacao_pagamento'",
      ),
    ).toHaveLength(1);

    // Sininho só da equipe, uma vez, ligado ao pedido abandonado.
    for (const perfil of [admin, atendente]) {
      const avisos = dados(
        await amb.chamar('GET', '/api/notifications?limit=100', { token: perfil.token }),
      ).notifications as Dados[];
      const deAbandono = avisos.filter((n) => n.type === 'pedido_abandonado');
      expect(deAbandono).toHaveLength(1);
      expect(deAbandono[0].orderId).toBe(antigo.id);
    }
    const avisosCliente = dados(
      await amb.chamar('GET', '/api/notifications?limit=100', { token: cliente.token }),
    ).notifications as Dados[];
    expect(avisosCliente.some((n) => n.type === 'pedido_abandonado')).toBe(false);
  });

  it('revalida antes de enviar: sinal, cancelado, pendente, opt-out e horário barram', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    aceitarLgpd(amb, cliente.user.id as number);
    const prod = await produto(amb, admin.token);
    semearConfig(amb);
    const svc = servicos(amb);

    async function cenario(mudar: (id: number) => void) {
      const pedido = await pedidoCliente(amb, cliente.token, prod.id);
      limparPagamentos(amb, pedido.id);
      envelhecer(amb, pedido.id, '2026-12-26T15:00:00.000Z');
      mudar(pedido.id);
      const linha = { orderId: pedido.id, channel: 'whatsapp' } as never;
      return svc.recuperacao.validarAntesDeEnviar(linha, '2026-12-26T15:00:00.000Z', SEGUNDA);
    }

    expect(await cenario(() => undefined)).toMatchObject({ acao: 'enviar' });
    expect(await cenario((id) => pagamento(amb, id, 5000, 'confirmado'))).toMatchObject({
      acao: 'nao_enviado',
      motivo: 'SINAL_CONFIRMADO',
    });
    expect(
      await cenario((id) => envelhecer(amb, id, '2026-12-26T15:00:00.000Z', 'cancelado')),
    ).toMatchObject({ acao: 'nao_enviado', motivo: 'PEDIDO_CANCELADO' });
    expect(await cenario((id) => pagamento(amb, id, 1000, 'pendente'))).toMatchObject({
      acao: 'nao_enviado',
      motivo: 'PAGAMENTO_EM_CONFERENCIA',
    });
    expect(
      await cenario((id) =>
        sql(
          amb,
          `UPDATE orders SET recovery_opt_out_at = '2026-12-27T15:00:00.000Z' WHERE id = ${id}`,
        ),
      ),
    ).toMatchObject({ acao: 'nao_enviado', motivo: 'OPT_OUT' });

    const pedido = await pedidoCliente(amb, cliente.token, prod.id);
    limparPagamentos(amb, pedido.id);
    envelhecer(amb, pedido.id, '2026-12-26T15:00:00.000Z');
    const foraDoHorario = await svc.recuperacao.validarAntesDeEnviar(
      { orderId: pedido.id, channel: 'whatsapp' } as never,
      '2026-12-26T15:00:00.000Z',
      DOMINGO,
    );
    expect(foraDoHorario).toMatchObject({ acao: 'adiar', motivo: 'FORA_DO_HORARIO' });
  });
});
