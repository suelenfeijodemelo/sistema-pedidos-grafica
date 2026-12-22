import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 1, Rodada 7 (aprovada por Suelen em 21/12/2026):
 * responsáveis por etapa interna, pessoa específica visível só para a
 * equipe, que pode assumir/atribuir/trocar/remover. Cliente/visitante
 * não vê nem altera; falta de responsável não trava o pedido.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;
const ETAPAS = ['atendimento_verificacao', 'arte', 'producao', 'entrega', 'pagamento'];

async function produto(amb: AmbienteTeste, tokenAdmin: string) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: { name: 'Cartão Rodada 7', category: 'Papelaria', basePriceCents: 10000, productionDays: 4 },
  });
  if (r.status !== 201) throw new Error(`produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

let contadorPedidoEquipe = 0;
async function pedidoEquipe(amb: AmbienteTeste, token: string, productId: number, nome: string) {
  contadorPedidoEquipe += 1;
  const r = await amb.chamar('POST', '/api/orders', {
    token,
    corpo: {
      clientName: nome,
      whatsapp: `(81) 99999-${String(7000 + contadorPedidoEquipe)}`,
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

const etapa = (pedido: Dados, stage: string) =>
  (pedido.stageAssignments as Dados[]).find((a) => a.stage === stage) as Dados;

async function atribuir(
  amb: AmbienteTeste,
  token: string,
  orderId: number,
  stage: string,
  responsibleUserId: unknown,
) {
  return amb.chamar('PUT', `/api/orders/${orderId}/stage-assignments/${stage}`, {
    token,
    corpo: { responsibleUserId },
  });
}

describe('Fase 1 Rodada 7 — responsáveis por etapa', () => {
  it('criação: equipe nasce responsável por atendimento e pagamento; cliente nasce sem e não vê internos', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);

    const daEquipe = await pedidoEquipe(amb, atendente.token, prod.id, 'Cliente Balcão');
    expect(daEquipe.attendantId).toBe(atendente.user.id);
    expect(daEquipe.attendantName).toBe(atendente.user.name);
    expect(daEquipe.stageAssignments).toHaveLength(5);
    expect(etapa(daEquipe, 'atendimento_verificacao')).toMatchObject({
      responsibleUserId: atendente.user.id,
      isValid: true,
      needsResponsible: false,
    });
    expect(etapa(daEquipe, 'pagamento').responsibleUserId).toBe(atendente.user.id);
    expect(etapa(daEquipe, 'arte').responsibleUserId).toBeNull();
    expect(daEquipe.needsResponsible).toBe(false);

    const doCliente = await pedidoCliente(amb, cliente.token, prod.id);
    // DTO do cliente: nenhum campo interno de responsáveis.
    expect(doCliente).not.toHaveProperty('stageAssignments');
    expect(doCliente).not.toHaveProperty('currentStageResponsible');
    expect(doCliente).not.toHaveProperty('needsResponsible');
    const listaCliente = dados(await amb.chamar('GET', '/api/orders', { token: cliente.token }));
    expect(listaCliente.orders[0]).not.toHaveProperty('stageAssignments');
    const detalheCliente = dados(
      await amb.chamar('GET', `/api/orders/${doCliente.id}`, { token: cliente.token }),
    );
    expect(detalheCliente.order).not.toHaveProperty('stageAssignments');

    // Para a equipe, pedido do cliente nasce sem responsável e destacado.
    const vistoEquipe = dados(
      await amb.chamar('GET', `/api/orders/${doCliente.id}`, { token: designer.token }),
    ).order as Dados;
    expect(vistoEquipe.needsResponsible).toBe(true);
    expect(vistoEquipe.currentStageResponsible.responsibleUserId).toBeNull();
    expect(vistoEquipe.paymentStageResponsible.needsResponsible).toBe(true);

    // Seletor só com funcionários ativos e papel; cliente fora.
    const resp = dados(
      await amb.chamar('GET', `/api/orders/${doCliente.id}/stage-assignments`, {
        token: admin.token,
      }),
    ).responsaveis as Dados;
    expect(resp.employees.map((e: Dados) => e.role).sort()).toEqual([
      'admin',
      'atendente',
      'designer',
    ]);
    expect(resp.employees.every((e: Dados) => e.roleLabel)).toBe(true);
    expect(resp.assignments).toHaveLength(5);

    // Cliente e visitante não veem nem alteram.
    expect(
      (await amb.chamar('GET', `/api/orders/${doCliente.id}/stage-assignments`, { token: cliente.token }))
        .status,
    ).toBe(403);
    expect((await amb.chamar('GET', `/api/orders/${doCliente.id}/stage-assignments`)).status).toBe(401);
    expect((await atribuir(amb, cliente.token, doCliente.id, 'arte', designer.user.id)).status).toBe(403);
    expect(
      (
        await amb.chamar('PUT', `/api/orders/${doCliente.id}/stage-assignments/arte`, {
          corpo: { responsibleUserId: designer.user.id },
        })
      ).status,
    ).toBe(401);

    // Não atribui cliente, inexistente nem etapa inválida; nada grava.
    const clienteAlvo = await atribuir(amb, admin.token, doCliente.id, 'arte', cliente.user.id);
    expect(clienteAlvo.status).toBe(422);
    expect(clienteAlvo.corpo.codigo).toBe('RESPONSAVEL_INVALIDO');
    expect((await atribuir(amb, admin.token, doCliente.id, 'arte', 999999)).status).toBe(422);
    const etapaRuim = await atribuir(amb, admin.token, doCliente.id, 'financeiro', designer.user.id);
    expect(etapaRuim.status).toBe(400);
    expect(etapaRuim.corpo.codigo).toBe('RESPONSAVEL_ETAPA_INVALIDA');
    expect(
      await amb.consultar('SELECT id FROM order_stage_assignments WHERE order_id = ?', doCliente.id),
    ).toHaveLength(0);
  });

  it('atribuir, trocar, assumir e remover em cada etapa, com histórico e sininho sem autonotificar', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const prod = await produto(amb, admin.token);
    const pedido = await pedidoEquipe(amb, admin.token, prod.id, 'Cliente Etapas');

    for (const stage of ETAPAS) {
      const atribuido = await atribuir(amb, admin.token, pedido.id, stage, designer.user.id);
      expect(atribuido.status, stage).toBe(200);
      expect(etapa(dados(atribuido).order, stage).responsibleUserId).toBe(designer.user.id);

      const trocado = await atribuir(amb, designer.token, pedido.id, stage, atendente.user.id);
      expect(etapa(dados(trocado).order, stage).responsibleUserId).toBe(atendente.user.id);

      // Assumir para si (designer assume de volta).
      const assumido = await atribuir(amb, designer.token, pedido.id, stage, designer.user.id);
      expect(etapa(dados(assumido).order, stage).responsibleUserId).toBe(designer.user.id);
      const historico = dados(assumido).responsaveis.history as Dados[];
      expect(historico.find((h) => h.stage === stage && h.isCurrent)?.action).toBe('assumiu');

      const removido = await atribuir(amb, atendente.token, pedido.id, stage, null);
      expect(etapa(dados(removido).order, stage).responsibleUserId).toBeNull();
      const historicoDepois = dados(removido).responsaveis.history as Dados[];
      const daEtapa = historicoDepois.filter((h) => h.stage === stage);
      expect(daEtapa[0]).toMatchObject({ action: 'remocao', responsibleName: '' });
      expect(daEtapa.some((h) => h.action === 'troca')).toBe(true);
      expect(daEtapa.every((h) => h.assignedByName && h.createdAt)).toBe(true);
    }

    // Sininho: designer foi avisado ao ser colocado; ao assumir para si,
    // não recebe aviso dele mesmo. Cliente nunca recebe esse tipo.
    const avisosDesigner = dados(
      await amb.chamar('GET', '/api/notifications?limit=100', { token: designer.token }),
    ).notifications as Dados[];
    const deResponsavel = avisosDesigner.filter((n) => n.type === 'responsavel_etapa');
    expect(deResponsavel.length).toBeGreaterThan(0);
    expect(deResponsavel.every((n) => n.orderId === pedido.id)).toBe(true);
    expect(deResponsavel.some((n) => n.actorName === designer.user.name)).toBe(false);
    const antes = deResponsavel.length;
    await atribuir(amb, designer.token, pedido.id, 'arte', designer.user.id);
    const depois = (
      dados(await amb.chamar('GET', '/api/notifications?limit=100', { token: designer.token }))
        .notifications as Dados[]
    ).filter((n) => n.type === 'responsavel_etapa');
    expect(depois).toHaveLength(antes);
  });

  it('status acompanha a etapa, falta de responsável não trava e cancelado não recebe novo', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);
    const pedido = await pedidoCliente(amb, cliente.token, prod.id);
    await atribuir(amb, admin.token, pedido.id, 'arte', designer.user.id);

    // Sem responsável de atendimento/pagamento, mudar status funciona.
    const arte = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { productionStatus: 'arte_em_criacao' },
    });
    expect(arte.status).toBe(200);
    expect(dados(arte).order.currentStage).toBe('arte');
    expect(dados(arte).order.currentStageResponsible.responsibleUserId).toBe(designer.user.id);
    expect(dados(arte).order.needsResponsible).toBe(true); // pagamento segue sem

    // Pronto (entrega) também muda sem responsável da etapa: a falta
    // avisa, não trava. Em produção continua exigindo arte aprovada +
    // pagamento confirmado pelas regras antigas, fora desta rodada.
    const producao = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { productionStatus: 'pronto' },
    });
    expect(producao.status).toBe(200);
    expect(dados(producao).order.currentStage).toBe('entrega');
    expect(dados(producao).order.currentStageResponsible.needsResponsible).toBe(true);
    // Atribuição de arte não foi apagada pela mudança de status.
    expect(etapa(dados(producao).order, 'arte').responsibleUserId).toBe(designer.user.id);

    const cancelado = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { productionStatus: 'cancelado' },
    });
    expect(cancelado.status).toBe(200);
    expect(dados(cancelado).order.currentStage).toBeNull();
    expect(dados(cancelado).order.needsResponsible).toBe(false);
    const recusado = await atribuir(amb, admin.token, pedido.id, 'producao', designer.user.id);
    expect(recusado.status).toBe(422);
    expect(recusado.corpo.codigo).toBe('PEDIDO_ENCERRADO');
    // Histórico preservado mesmo cancelado.
    const resp = dados(
      await amb.chamar('GET', `/api/orders/${pedido.id}/stage-assignments`, { token: admin.token }),
    ).responsaveis as Dados;
    expect(resp.history.some((h: Dados) => h.stage === 'arte')).toBe(true);
  });

  it('filtros Meus pedidos e Sem responsável combinam sem duplicar nem quebrar paginação', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prod = await produto(amb, admin.token);

    const meu = await pedidoEquipe(amb, atendente.token, prod.id, 'Cliente Meu');
    const doCliente = await pedidoCliente(amb, cliente.token, prod.id);
    const deOutro = await pedidoEquipe(amb, designer.token, prod.id, 'Cliente Outro');
    // Designer responde só pelo pagamento pendente do pedido do cliente:
    // entra em "Meus pedidos" dela e o pedido continua "sem responsável"
    // na etapa atual.
    await atribuir(amb, admin.token, doCliente.id, 'pagamento', designer.user.id);

    const ids = (r: RespostaTeste) => (dados(r).orders as Dados[]).map((o) => o.id);
    const meusAtendente = await amb.chamar('GET', '/api/orders?meusPedidos=1', {
      token: atendente.token,
    });
    expect(ids(meusAtendente)).toEqual([meu.id]);
    const meusDesigner = await amb.chamar('GET', '/api/orders?meusPedidos=1', {
      token: designer.token,
    });
    expect(ids(meusDesigner).sort()).toEqual([deOutro.id, doCliente.id].sort());
    // Sem duplicar quem responde etapa + pagamento.
    expect(new Set(ids(meusDesigner)).size).toBe(ids(meusDesigner).length);

    const sem = await amb.chamar('GET', '/api/orders?semResponsavel=1', { token: admin.token });
    expect(ids(sem)).toEqual([doCliente.id]);
    const combinados = await amb.chamar('GET', '/api/orders?meusPedidos=1&semResponsavel=1', {
      token: designer.token,
    });
    expect(ids(combinados)).toEqual([doCliente.id]);
    const comBusca = await amb.chamar(
      'GET',
      '/api/orders?semResponsavel=1&busca=Cliente%20Meu',
      { token: admin.token },
    );
    expect(ids(comBusca)).toEqual([]);
    const paginado = await amb.chamar('GET', '/api/orders?meusPedidos=1&limit=1&page=1', {
      token: designer.token,
    });
    expect(ids(paginado)).toHaveLength(1);
    expect(dados(paginado).orders[0].stageAssignments).toHaveLength(5);
    // Cliente mandando os filtros internos não vaza nem quebra: só os dele.
    const listaCliente = await amb.chamar('GET', '/api/orders?meusPedidos=1&semResponsavel=1', {
      token: cliente.token,
    });
    expect(ids(listaCliente)).toEqual([doCliente.id]);
    expect(dados(listaCliente).orders[0]).not.toHaveProperty('stageAssignments');
  });

  it('funcionário excluído ou rebaixado vira precisa trocar, com nome no histórico', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const prod = await produto(amb, admin.token);
    const pedido = await pedidoEquipe(amb, admin.token, prod.id, 'Cliente Troca');
    await atribuir(amb, admin.token, pedido.id, 'arte', designer.user.id);
    await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { productionStatus: 'arte_em_criacao' },
    });

    const exclusao = await amb.chamar('DELETE', `/api/users/${designer.user.id}`, {
      token: admin.token,
    });
    expect(exclusao.status).toBe(200);
    const visto = dados(await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: admin.token }))
      .order as Dados;
    expect(visto.currentStageResponsible).toMatchObject({
      responsibleUserId: null,
      responsibleName: designer.user.name,
      isValid: false,
      needsResponsible: true,
    });
    const resp = dados(
      await amb.chamar('GET', `/api/orders/${pedido.id}/stage-assignments`, { token: admin.token }),
    ).responsaveis as Dados;
    expect(resp.employees.some((e: Dados) => e.id === designer.user.id)).toBe(false);
    expect(resp.history.some((h: Dados) => h.responsibleName === designer.user.name)).toBe(true);
    expect((await atribuir(amb, admin.token, pedido.id, 'arte', designer.user.id)).status).toBe(422);
    // Entra no filtro sem responsável e a troca resolve.
    const sem = dados(await amb.chamar('GET', '/api/orders?semResponsavel=1', { token: admin.token }));
    expect((sem.orders as Dados[]).map((o) => o.id)).toContain(pedido.id);
    const trocado = await atribuir(amb, admin.token, pedido.id, 'arte', atendente.user.id);
    expect(etapa(dados(trocado).order, 'arte')).toMatchObject({
      responsibleUserId: atendente.user.id,
      isValid: true,
      needsResponsible: false,
    });

    // Rebaixar p/ cliente também invalida a atribuição vigente.
    await amb.chamar('PATCH', `/api/users/${atendente.user.id}`, {
      token: admin.token,
      corpo: { role: 'cliente' },
    });
    const depois = dados(
      await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: admin.token }),
    ).order as Dados;
    expect(etapa(depois, 'arte')).toMatchObject({
      responsibleName: atendente.user.name,
      isValid: false,
      needsResponsible: true,
    });
  });
});
