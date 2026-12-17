import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — notificações e CEP (Rodada 3):
 * notifications.routes.ts (6 rotas) + cep.routes.ts (1 rota).
 *
 * Notificação: uma linha por destinatário, cada perfil só vê/mexe nas
 * próprias (AGENTS.md regras 15/27, manual §15/§27); cliente só os
 * eventos dele. As notificações nascem de ações reais pela API
 * (cadastrar cliente, registrar pedido, mudar status), sem semear
 * linha na mão.
 *
 * CEP: a consulta externa (ViaCEP/BrasilAPI) é o único mundo externo
 * substituído, por resposta falsa no `fetch` global — o que se testa
 * é a rota/regra (autenticação, normalização, erros CEP_* e a reserva),
 * não o serviço de terceiros (docs/TESTES.md §1). Nenhuma rede real.
 */

// Resposta JSON dinâmica da API, conferida campo a campo nos expects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambienteComEquipe() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  // Clientes primeiro: cadastrar cliente notifica a equipe existente;
  // criando antes de atendente/designer, o sininho começa zerado.
  const cliente = await amb.criarPerfil(admin.token, 'cliente');
  const outroCliente = await amb.criarPerfil(admin.token, 'cliente');
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const designer = await amb.criarPerfil(admin.token, 'designer');
  return { amb, admin, atendente, designer, cliente, outroCliente };
}

/** Cadastrar cliente pela equipe notifica o resto da equipe (não o ator). */
async function gerarNotificacoes(amb: AmbienteTeste, atendente: Dados, designer: Dados) {
  for (const [perfil, nome] of [
    [atendente, 'Cliente Notificação Um'],
    [designer, 'Cliente Notificação Dois'],
  ] as const) {
    const r = await amb.chamar('POST', '/api/customers', {
      token: perfil.token,
      corpo: { name: nome },
    });
    if (r.status !== 201) throw new Error(`gerar notificação falhou: ${r.status} ${r.texto}`);
  }
}

const listar = async (amb: AmbienteTeste, token?: string, query = '') =>
  amb.chamar('GET', `/api/notifications${query}`, { token });

describe('sininho — listar e contar (GET /api/notifications*)', () => {
  it('cada perfil vê só as próprias, com contador, filtro e paginação', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    await gerarNotificacoes(amb, atendente, designer);
    // Admin recebeu dos dois cadastros; atendente/designer, só do outro.
    const esperado: Array<[Dados, number]> = [
      [admin, 2],
      [atendente, 1],
      [designer, 1],
      [cliente, 0],
      [outroCliente, 0],
    ];
    for (const [perfil, total] of esperado) {
      const lista = await listar(amb, perfil.token);
      expect(lista.status).toBe(200);
      expect(dados(lista).notifications).toHaveLength(total);
      expect(dados(lista).unreadCount).toBe(total);
      const contagem = await amb.chamar('GET', '/api/notifications/unread-count', {
        token: perfil.token,
      });
      expect(dados(contagem).unreadCount).toBe(total);
      expect(JSON.stringify(dados(lista))).not.toContain('dedupe');
    }

    expect((await listar(amb)).status).toBe(401);
    expect((await amb.chamar('GET', '/api/notifications/unread-count')).status).toBe(401);

    const pagina = await listar(amb, admin.token, '?limit=1&page=2');
    expect(dados(pagina).notifications).toHaveLength(1);
    expect(dados(pagina).unreadCount).toBe(2);
    const naoLidas = await listar(amb, admin.token, '?naoLidas=1');
    expect(dados(naoLidas).notifications).toHaveLength(2);
    for (const query of ['?page=0', '?limit=101', '?naoLidas=2']) {
      const r = await listar(amb, admin.token, query);
      expect(r.status).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }

    // Reler não duplica (dedupe_key): polling do sininho é seguro.
    await listar(amb, admin.token);
    expect(dados(await listar(amb, admin.token)).notifications).toHaveLength(2);
  });

  it('pedido do cliente notifica a equipe; mudança de status notifica o dono', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const produto = dados(
      await amb.chamar('POST', '/api/products', {
        token: admin.token,
        corpo: { name: 'Produto notificação', category: 'Teste', basePriceCents: 1000 },
      }),
    ).product as Dados;
    const pedido = dados(
      await amb.chamar('POST', '/api/orders', {
        token: cliente.token,
        corpo: {
          items: [{ productId: produto.id, quantity: 1 }],
          paidOption: 'pago_50',
          artOption: 'enviar',
        },
      }),
    ).order as Dados;

    // Novo pedido + pagamento da 1ª entrada + entrega: 3 eventos p/ equipe.
    for (const perfil of [admin, atendente, designer]) {
      const lista = dados(await listar(amb, perfil.token));
      expect(lista.notifications).toHaveLength(3);
      expect(lista.notifications.map((n: Dados) => n.type)).toContain('novo_pedido');
      for (const notificacao of lista.notifications as Dados[]) {
        expect(notificacao).toMatchObject({
          orderId: pedido.id,
          link: `/pedidos/${pedido.id}`,
          isRead: false,
        });
      }
    }
    // Quem fez o pedido não se autonotifica.
    expect(dados(await listar(amb, cliente.token)).notifications).toEqual([]);

    const mudanca = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'pedido_em_verificacao' },
    });
    expect(mudanca.status).toBe(200);
    const doCliente = dados(await listar(amb, cliente.token));
    expect(doCliente.notifications).toHaveLength(1);
    expect(doCliente.notifications[0].orderId).toBe(pedido.id);
    // Atendente que mudou não recebe a própria; admin/designer recebem.
    expect(dados(await listar(amb, atendente.token)).notifications).toHaveLength(3);
    expect(dados(await listar(amb, admin.token)).notifications).toHaveLength(4);
    expect(dados(await listar(amb, designer.token)).notifications).toHaveLength(4);
  });
});

describe('sininho — marcar lida e limpar (PATCH/POST/DELETE)', () => {
  it('marcar lida é só do dono; alheia e inexistente são 404', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    await gerarNotificacoes(amb, atendente, designer);
    const daAdmin = dados(await listar(amb, admin.token)).notifications[0] as Dados;

    expect((await amb.chamar('PATCH', `/api/notifications/${daAdmin.id}/read`)).status).toBe(401);
    for (const perfil of [atendente, designer, cliente]) {
      const r = await amb.chamar('PATCH', `/api/notifications/${daAdmin.id}/read`, {
        token: perfil.token,
      });
      expect(r.status).toBe(404);
    }
    expect(
      (await amb.chamar('PATCH', '/api/notifications/999999/read', { token: admin.token }))
        .status,
    ).toBe(404);

    const marcada = await amb.chamar('PATCH', `/api/notifications/${daAdmin.id}/read`, {
      token: admin.token,
    });
    expect(marcada.status).toBe(200);
    expect(dados(marcada).unreadCount).toBe(1);
    const naoLidas = dados(await listar(amb, admin.token, '?naoLidas=1'));
    expect(naoLidas.notifications).toHaveLength(1);
    expect(naoLidas.notifications[0].id).not.toBe(daAdmin.id);
  });

  it('marcar todas e limpar lidas mexem só nas próprias; não lidas ficam', async () => {
    const { amb, admin, atendente, designer } = await ambienteComEquipe();
    await gerarNotificacoes(amb, atendente, designer);

    expect((await amb.chamar('POST', '/api/notifications/read-all')).status).toBe(401);
    expect((await amb.chamar('DELETE', '/api/notifications/read')).status).toBe(401);

    const todas = await amb.chamar('POST', '/api/notifications/read-all', {
      token: admin.token,
    });
    expect(todas.status).toBe(200);
    expect(dados(todas)).toMatchObject({ marcadas: 2, unreadCount: 0 });
    // As dos outros continuam não lidas.
    expect(dados(await listar(amb, designer.token)).unreadCount).toBe(1);
    expect(dados(await listar(amb, atendente.token)).unreadCount).toBe(1);

    const limpeza = await amb.chamar('DELETE', '/api/notifications/read', {
      token: admin.token,
    });
    expect(dados(limpeza)).toMatchObject({ removidas: 2, unreadCount: 0 });
    expect(dados(await listar(amb, admin.token)).notifications).toEqual([]);

    // Limpar com só não lida: nada sai e o contador fica.
    const semLidas = await amb.chamar('DELETE', '/api/notifications/read', {
      token: designer.token,
    });
    expect(dados(semLidas)).toMatchObject({ removidas: 0, unreadCount: 1 });
    expect(dados(await listar(amb, designer.token)).notifications).toHaveLength(1);
  });

  it('remover individual só de já lida do dono; não lida é recusada', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    await gerarNotificacoes(amb, atendente, designer);
    const doDesigner = dados(await listar(amb, designer.token)).notifications[0] as Dados;
    const doAtendente = dados(await listar(amb, atendente.token)).notifications[0] as Dados;

    expect((await amb.chamar('DELETE', `/api/notifications/${doDesigner.id}`)).status).toBe(401);
    // Não lida não remove.
    const naoLida = await amb.chamar('DELETE', `/api/notifications/${doAtendente.id}`, {
      token: atendente.token,
    });
    expect(naoLida.status).toBe(422);
    expect(naoLida.corpo.codigo).toBe('NOTIFICACAO_NAO_LIDA');
    // Alheia não vaza existência, nem para a adm nem para o cliente.
    for (const perfil of [admin, cliente]) {
      expect(
        (await amb.chamar('DELETE', `/api/notifications/${doDesigner.id}`, { token: perfil.token }))
          .status,
      ).toBe(404);
    }
    expect(
      (await amb.chamar('DELETE', '/api/notifications/999999', { token: admin.token })).status,
    ).toBe(404);

    await amb.chamar('PATCH', `/api/notifications/${doDesigner.id}/read`, {
      token: designer.token,
    });
    const removida = await amb.chamar('DELETE', `/api/notifications/${doDesigner.id}`, {
      token: designer.token,
    });
    expect(removida.status).toBe(200);
    expect(dados(removida)).toMatchObject({ removidas: 1, unreadCount: 0 });
    expect(dados(await listar(amb, designer.token)).notifications).toEqual([]);
    // A do atendente continua lá, não lida.
    expect(dados(await listar(amb, atendente.token)).unreadCount).toBe(1);
  });
});

/** Troca o fetch global por resposta falsa só durante o caso (sem rede). */
async function comFetchFalso(
  falso: (url: string) => Promise<Response>,
  executar: (chamadas: string[]) => Promise<void>,
) {
  const original = globalThis.fetch;
  const chamadas: string[] = [];
  globalThis.fetch = (async (url: unknown) => {
    chamadas.push(String(url));
    return falso(String(url));
  }) as typeof fetch;
  try {
    await executar(chamadas);
  } finally {
    globalThis.fetch = original;
  }
}

const respostaJson = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const viaCepOk = () =>
  respostaJson({
    cep: '50000-000',
    logradouro: 'Rua Exemplo',
    bairro: 'Centro',
    localidade: 'Recife',
    uf: 'PE',
    complemento: '',
  });

describe('CEP (GET /api/cep/:cep)', () => {
  it('logado consulta e recebe endereço normalizado; visitante é 401', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    await comFetchFalso(
      async () => viaCepOk(),
      async (chamadas) => {
        expect((await amb.chamar('GET', '/api/cep/50000000')).status).toBe(401);
        for (const perfil of [admin, atendente, designer, cliente]) {
          const r = await amb.chamar('GET', '/api/cep/50000-000', { token: perfil.token });
          expect(r.status).toBe(200);
          expect(dados(r)).toMatchObject({
            cep: '50000-000',
            logradouro: 'Rua Exemplo',
            bairro: 'Centro',
            cidade: 'Recife',
            uf: 'PE',
          });
        }
        // Hífen some antes de consultar a fonte.
        expect(chamadas).toContain('https://viacep.com.br/ws/50000000/json/');
      },
    );
  });

  it('CEP malformado é 400 CEP_INVALIDO sem consultar a fonte', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    await comFetchFalso(
      async () => viaCepOk(),
      async (chamadas) => {
        for (const cep of ['123', 'abcdefgh', '500000000', '5000-000']) {
          const r = await amb.chamar('GET', `/api/cep/${cep}`, { token: cliente.token });
          expect(r.status).toBe(400);
          expect(r.corpo.codigo).toBe('CEP_INVALIDO');
        }
        expect(chamadas).toEqual([]);
      },
    );
  });

  it('não encontrado é 404 definitivo, sem cair para a reserva', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    await comFetchFalso(
      async () => respostaJson({ erro: true }),
      async (chamadas) => {
        const r = await amb.chamar('GET', '/api/cep/99999999', { token: cliente.token });
        expect(r.status).toBe(404);
        expect(r.corpo.codigo).toBe('CEP_NAO_ENCONTRADO');
        expect(chamadas).toHaveLength(1);
      },
    );
  });

  it('fonte principal fora cai para a reserva; as duas fora é 502 honesto', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    const brasilApi = () =>
      respostaJson({
        cep: '50000000',
        state: 'PE',
        city: 'Recife',
        neighborhood: 'Centro',
        street: 'Rua Exemplo',
      });

    // Rede fora e resposta malformada na principal: reserva resolve.
    for (const falhaPrincipal of [
      async () => {
        throw new Error('detalhe interno da rede');
      },
      async () => respostaJson({ qualquer: 'coisa' }),
      async () => respostaJson({ erro: 'indisponível' }, 503),
    ]) {
      await comFetchFalso(
        async (url) => (url.includes('brasilapi') ? brasilApi() : falhaPrincipal()),
        async (chamadas) => {
          const r = await amb.chamar('GET', '/api/cep/50000000', { token: cliente.token });
          expect(r.status).toBe(200);
          expect(dados(r)).toMatchObject({ cep: '50000-000', cidade: 'Recife', uf: 'PE' });
          expect(chamadas.some((u) => u.includes('brasilapi'))).toBe(true);
        },
      );
    }

    await comFetchFalso(
      async () => {
        throw new Error('detalhe interno da rede');
      },
      async (chamadas) => {
        const r = await amb.chamar('GET', '/api/cep/50000000', { token: cliente.token });
        expect(r.status).toBe(502);
        expect(r.corpo.codigo).toBe('CEP_INDISPONIVEL');
        expect(r.texto).not.toContain('detalhe interno');
        expect(chamadas).toHaveLength(2);
      },
    );
  });
});
