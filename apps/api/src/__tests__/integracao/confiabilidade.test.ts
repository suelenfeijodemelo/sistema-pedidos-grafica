import { describe, expect, it } from 'vitest';
import { criarAmbiente, type RespostaTeste } from './ajuda';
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

describe('Passo 9.2 — e-mail/WhatsApp fora da resposta e reenvio pelo Cron', () => {
  it('com waitUntil, notificar retorna antes do provedor responder e envia uma vez só', async () => {
    const { NotificacoesExternasService } =
      await import('../../services/notificacoes-externas.service');
    const { EmailService } = await import('../../services/email.service');
    const { WhatsappCodigoService } = await import('../../services/whatsapp-codigo.service');

    // Fila falsa com dedupe/reivindicação reais o bastante p/ o fluxo.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const linhas = new Map<string, any>();
    let proximoId = 1;
    const fila = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      reservar: async (dadosLinha: any) => {
        if (linhas.has(dadosLinha.dedupeKey)) return null;
        const linha = { ...dadosLinha, id: proximoId++ };
        linhas.set(dadosLinha.dedupeKey, linha);
        return linha;
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      atualizar: async (id: number, dadosLinha: any) => {
        for (const linha of linhas.values()) if (linha.id === id) Object.assign(linha, dadosLinha);
      },
      buscarPorDedupe: async (chave: string) => linhas.get(chave),
      reivindicarPendentes: async (agoraISO: string, limite: number) =>
        [...linhas.values()]
          .filter(
            (l) => l.status === 'pendente' && (!l.nextAttemptAt || l.nextAttemptAt <= agoraISO),
          )
          .slice(0, limite)
          .map((l) => {
            l.status = 'enviando';
            return l;
          }),
      contarEnviadosDesde: async () => 0,
    };

    // Provedor de e-mail lento: só responde quando o teste libera.
    let liberarEmail: (() => void) | undefined;
    let chamadasEmail = 0;
    const emailLento = new EmailService(
      { provider: 'brevo', apiKey: 'chave-teste', from: 'loja@exemplo.com' },
      async () => {
        chamadasEmail += 1;
        await new Promise<void>((resolve) => {
          liberarEmail = resolve;
        });
        return new Response('{}', { status: 201 });
      },
    );
    const agendadas: Promise<void>[] = [];
    const servico = new NotificacoesExternasService(
      fila as never,
      emailLento,
      new WhatsappCodigoService({}),
      undefined,
      {
        buscarPorId: async () => ({
          id: 9,
          email: 'maria@exemplo.com',
          emailVerifiedAt: '2026-12-13T00:00:00Z',
          whatsapp: '5581999998888',
          lgpdAcceptedAt: '2026-12-13T00:00:00Z',
        }),
      } as never,
      (tarefa) => agendadas.push(tarefa),
    );

    const pedido = {
      id: 7,
      code: 'CG-0007',
      clientUserId: 9,
      clientName: 'Maria Silva',
      whatsapp: '5581999998888',
      status: 'pago_50',
      productionStatus: 'orcamento_enviado',
      paymentStatus: 'pago_50',
      productionStatusLabel: 'Orçamento enviado',
      paymentStatusLabel: 'Pago 50%',
      customStatusId: null,
      artOption: 'enviar',
      subtotalCents: 20000,
      discountCents: 0,
      artFeeCents: 0,
      totalCents: 20000,
      entry1AmountCents: 10000,
      entry1Method: 'Pix',
      entry2AmountCents: 0,
      entry2Method: 'Pix',
      remainingCents: 10000,
      deliveryType: 'retirada',
      pickupPointName: 'Balcão Recife',
      address: '',
      dueDate: null,
      flow: { steps: [], currentStep: 0 },
      items: [],
    };

    // A resposta NÃO espera o provedor: notificar retorna com o
    // e-mail ainda pendurado, agendado via waitUntil.
    await servico.notificarPedidoRegistrado(pedido as never);
    expect(agendadas).toHaveLength(1);
    // Deixa a tarefa andar até chamar o provedor (sem liberar).
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(chamadasEmail).toBe(1);

    liberarEmail?.();
    await Promise.all(agendadas);
    const linhaEmail = [...linhas.values()].find((l) => l.channel === 'email');
    expect(linhaEmail.status).toBe('enviado');

    // Reprocessar (Cron) não reenvia o que já foi enviado.
    await servico.processarPendentes();
    expect(chamadasEmail).toBe(1);
    expect(linhaEmail.attempts).toBe(1);
  });

  it('Cron reenvia só pendentes; no dev (canal desligado) vira nao_enviado sem enviar', async () => {
    const { amb } = await ambienteComProduto();
    const worker = (await import('../../index')).default;
    const agora = new Date().toISOString();
    const payload = JSON.stringify({
      mensagem: { assunto: 'Oi', texto: 'Oi', html: '<p>Oi</p>', whatsapp: 'Oi' },
    });
    amb.db.executarScript(
      `INSERT INTO external_notifications
         (order_id, channel, event_type, dedupe_key, destination, status, attempts, next_attempt_at, payload, created_at, updated_at, sent_at)
       VALUES
         (NULL, 'email', 'status_alterado', 'cron:pendente:email', 'maria@exemplo.com', 'pendente', 1, '${agora}', '${payload}', '${agora}', '${agora}', NULL),
         (NULL, 'email', 'status_alterado', 'cron:enviado:email', 'maria@exemplo.com', 'enviado', 1, NULL, '${payload}', '${agora}', '${agora}', '${agora}')`,
    );
    const agendadas: Promise<void>[] = [];
    worker.scheduled(
      {} as never,
      { DB: amb.db, JWT_SECRET: 'segredo-teste-cron' } as never,
      { waitUntil: (tarefa: Promise<void>) => agendadas.push(tarefa) } as never,
    );
    expect(agendadas).toHaveLength(1);
    await Promise.all(agendadas);

    const linhas = await amb.consultar(
      'SELECT dedupe_key, status, attempts, last_error FROM external_notifications ORDER BY id',
    );
    // Pendente sem provedor: nao_enviado honesto, sem fingir envio.
    expect(linhas[0]).toMatchObject({ status: 'nao_enviado', last_error: 'EMAIL_NAO_CONFIGURADO' });
    // Já enviado: intocado pelo Cron.
    expect(linhas[1]).toMatchObject({ status: 'enviado', attempts: 1 });
  });
});

describe('Passo 9.3 — datas em America/Recife e feriados nacionais', () => {
  it('prazo pula fim de semana e feriado nacional (Natal, Sexta Santa, 20/11)', async () => {
    const { dataPrevistaEntrega } = await import('@cardgraf/regras/pagamento');
    const { ehFeriadoNacional, domingoDePascoa } = await import('@cardgraf/regras/datas');
    // Quinta 24/12/2026 + 1 dia útil: 25/12 feriado, 26–27 fim de
    // semana => segunda 28/12.
    expect(dataPrevistaEntrega(1, new Date('2026-12-24T15:00:00Z'))).toBe('2026-12-28');
    // Sexta-feira Santa 2026 = 03/04 (Páscoa 05/04): quinta 02/04 + 1
    // => segunda 06/04.
    expect(domingoDePascoa(2026)).toBe('2026-04-05');
    expect(ehFeriadoNacional('2026-04-03')).toBe(true);
    expect(dataPrevistaEntrega(1, new Date('2026-04-02T15:00:00Z'))).toBe('2026-04-06');
    // Consciência Negra 20/11/2026 (sexta): quinta 19/11 + 1 => segunda 23/11.
    expect(dataPrevistaEntrega(1, new Date('2026-11-19T15:00:00Z'))).toBe('2026-11-23');
    // Carnaval/Corpus Christi são ponto facultativo: ainda contam
    // como dia útil até a dona decidir (docs/REGRAS.md).
    expect(ehFeriadoNacional('2026-02-17')).toBe(false);
  });

  it('virada do dia segue Recife: 21h30 na loja ainda é o mesmo dia', async () => {
    const { hojeISO, statusEfetivo } = await import('@cardgraf/regras/status');
    const { dataPrevistaEntrega } = await import('@cardgraf/regras/pagamento');
    // 18/12/2026 00:30 UTC = 17/12 21:30 em Recife (quinta).
    const instante = new Date('2026-12-18T00:30:00Z');
    expect(hojeISO(instante)).toBe('2026-12-17');
    // +1 dia útil a partir de quinta 17/12 = sexta 18/12 (não segunda).
    expect(dataPrevistaEntrega(1, instante)).toBe('2026-12-18');
    // Pedido com prazo 17/12 não está atrasado às 21h30 de Recife.
    const pedido = {
      status: 'em_producao',
      productionStatus: 'em_producao',
      paymentStatus: 'pago_50',
      customStatusId: null,
      dueDate: '2026-12-17',
      approvedAt: '2026-12-14T15:00:00Z',
      paymentConfirmedAt: '2026-12-14T15:00:00Z',
      paymentFinalConfirmedAt: null,
    };
    expect(statusEfetivo(pedido, hojeISO(instante))).toBe('em_producao');
    expect(statusEfetivo(pedido, '2026-12-18')).toBe('atrasado');
  });
});

describe('Passo 10, Rodada A — atrasados nascem no Cron, não no poll do sininho', () => {
  it('contar/listar não gera aviso; o Cron gera uma vez e não duplica', async () => {
    const { amb, admin, cliente } = await ambienteComProduto();
    const agora = new Date().toISOString();
    // Pedido falso já atrasado: arte aprovada + pagamento confirmado e
    // prazo vencido (regra do atrasado automático, manual §15/§44).
    amb.db.executarScript(
      `INSERT INTO orders (code, client_user_id, client_name, status, production_status,
         payment_status, total_cents, due_date, approved_at, payment_confirmed_at,
         created_at, updated_at)
       VALUES ('CG-ATRASADO-TESTE', ${cliente.user.id}, 'Cliente Atraso', 'em_producao',
         'em_producao', 'pago_50', 20000, '2020-01-01', '${agora}', '${agora}',
         '${agora}', '${agora}')`,
    );

    // Poll do sininho (contagem e lista) NÃO gera o aviso de atrasado.
    const contagem = await amb.chamar('GET', '/api/notifications/unread-count', {
      token: admin.token,
    });
    expect(contagem.status).toBe(200);
    const listaAntes = await amb.chamar('GET', '/api/notifications', { token: admin.token });
    const tiposAntes = (dados(listaAntes).notifications as Dados[]).map((n) => n.type);
    expect(tiposAntes).not.toContain('atrasado');

    // O Cron de 30 min gera: equipe + cliente dono, uma linha cada.
    const worker = (await import('../../index')).default;
    const rodarCron = async () => {
      const agendadas: Promise<void>[] = [];
      worker.scheduled(
        {} as never,
        { DB: amb.db, JWT_SECRET: 'segredo-teste-cron' } as never,
        { waitUntil: (tarefa: Promise<void>) => agendadas.push(tarefa) } as never,
      );
      await Promise.all(agendadas);
    };
    await rodarCron();
    const listaDepois = await amb.chamar('GET', '/api/notifications', { token: admin.token });
    const atrasadosAdmin = (dados(listaDepois).notifications as Dados[]).filter(
      (n) => n.type === 'atrasado',
    );
    expect(atrasadosAdmin).toHaveLength(1);
    expect(atrasadosAdmin[0].title).toContain('CG-ATRASADO-TESTE');
    const listaCliente = await amb.chamar('GET', '/api/notifications', { token: cliente.token });
    expect(
      (dados(listaCliente).notifications as Dados[]).filter((n) => n.type === 'atrasado'),
    ).toHaveLength(1);
    // Contador do poll reflete o aviso gerado pelo Cron.
    const contagemDepois = await amb.chamar('GET', '/api/notifications/unread-count', {
      token: admin.token,
    });
    expect(dados(contagemDepois).unreadCount).toBeGreaterThan(dados(contagem).unreadCount);

    // Cron de novo: dedupe_key impede duplicar.
    await rodarCron();
    const linhas = await amb.consultar("SELECT id FROM notifications WHERE type = 'atrasado'");
    expect(linhas).toHaveLength(2); // adm + cliente dono, sem repetição
  });
});
