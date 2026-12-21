import { describe, expect, it, vi } from 'vitest';
import {
  FILTROS_CLIENTE,
  TAXA_JUROS_CARTAO_MENSAL,
  VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS,
  clientePagouSinalMinimo,
  dataPrevistaEntrega,
  montarDuasEntradas,
  prazoProducaoDias,
  simularParcelas,
  tipoPessoaPorDocumento,
} from '@cardgraf/regras/pagamento';
import { STATUS_FIXOS, statusInicialPedido } from '@cardgraf/regras/status';
import { rotuloStatus } from '../domain/notifications';
import { OrdersService } from '../services/orders.service';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import { criarPedidoSchema } from '../dto/orders.dto';

describe('Fase 2 — cartão de crédito parcelado com juros', () => {
  it('1x não tem juros; parcelado usa a taxa documentada (2,99% a.m.)', () => {
    expect(TAXA_JUROS_CARTAO_MENSAL).toBe(0.0299);
    expect(simularParcelas(10000, 1)).toMatchObject({ jurosCents: 0, totalCents: 10000 });
    const sim = simularParcelas(10000, 3);
    expect(sim.parcelas).toBe(3);
    expect(sim.valorParcelaCents).toBeGreaterThan(3333);
    expect(sim.totalCents).toBe(sim.valorParcelaCents * 3);
    expect(sim.jurosCents).toBe(sim.totalCents - 10000);
    expect(sim.jurosCents).toBeGreaterThan(0);
  });
  it('limita a 12 parcelas', () => {
    expect(simularParcelas(10000, 99).parcelas).toBe(12);
  });
});

describe('Fase 2 — duas entradas de pagamento', () => {
  it('não pago/manual zerado: as duas zeradas, restante inteiro p/ pagar', () => {
    // Regra nova da dona: manual NÃO auto-completa — sem valor digitado
    // as duas entradas ficam zeradas (antes o total ia p/ a 2ª). O que
    // falta pagar continua em remainingCents e o total em amountDue.
    const e = montarDuasEntradas({ totalCents: 10000, paidOption: '', entry2Method: 'Pix' });
    expect(e.entry1.amountCents).toBe(0);
    expect(e.entry1.method).toBe('');
    expect(e.entry2.amountCents).toBe(0);
    expect(e.entry2.method).toBe('');
    expect(e.remainingCents).toBe(10000);
    expect(e.amountDueCents).toBe(10000);
    // Valor manual explicitamente zerado nas duas: idem.
    const zerado = montarDuasEntradas({
      totalCents: 10000,
      paidOption: '',
      entry1AmountCents: 0,
      entry2AmountCents: 0,
    });
    expect(zerado.entry1.amountCents).toBe(0);
    expect(zerado.entry2.amountCents).toBe(0);
    expect(zerado.remainingCents).toBe(10000);
    expect(zerado.amountDueCents).toBe(10000);
  });
  it('pago 50%: sinal travado na metade, 2ª zerada e restante p/ retirada', () => {
    // Regra nova (interpretação da Suelen): a outra metade NÃO é uma 2ª
    // entrada — a 2ª fica zerada/sem forma e o restante vai em
    // remainingCents (pagar na retirada/antes da entrega).
    const e = montarDuasEntradas({
      totalCents: 10001,
      paidOption: 'pago_50',
      entry1Method: 'Pix',
      entry2Method: 'Dinheiro',
    });
    expect(e.entry1.amountCents).toBe(5001);
    expect(e.entry2.amountCents).toBe(0);
    expect(e.entry1.method).toBe('Pix');
    expect(e.entry2.method).toBe('');
    expect(e.remainingCents).toBe(5000);
    expect(e.amountDueCents).toBe(10001);
  });
  it('pago 100%: tudo na 1ª, restante zerado', () => {
    const e = montarDuasEntradas({ totalCents: 10000, paidOption: 'pago', entry1Method: 'Pix' });
    expect(e.entry1.amountCents).toBe(10000);
    expect(e.entry2.amountCents).toBe(0);
    expect(e.entry2.method).toBe('');
  });
  it('valor manual editável NÃO completa o outro (sem paidOption)', () => {
    // Regra nova da dona: só a 1ª digitada => 2ª continua zerada p/
    // inserir (antes completava o restante). Manual só vale sem
    // paidOption/singlePayment: com 'pago_50' o sinal é travado em 50%
    // e o manual divergente é ignorado (tema-cep-pagamento.test.ts).
    const e = montarDuasEntradas({
      totalCents: 10000,
      paidOption: '',
      entry1AmountCents: 3000,
      entry1Method: 'Pix',
      entry2Method: 'Boleto',
    });
    expect(e.entry1.amountCents).toBe(3000);
    expect(e.entry2.amountCents).toBe(0);
    expect(e.entry2.method).toBe('');
    expect(e.remainingCents).toBe(7000); // falta pagar (inclui 2ª devida)
    expect(e.amountDueCents).toBe(10000); // total + juros, sempre
    // Só a 2ª digitada: 1ª zerada, restante = total − 1ª (inteiro).
    const soSegunda = montarDuasEntradas({
      totalCents: 10000,
      paidOption: '',
      entry2AmountCents: 7000,
      entry2Method: 'Boleto',
    });
    expect(soSegunda.entry1.amountCents).toBe(0);
    expect(soSegunda.entry2.amountCents).toBe(7000);
    expect(soSegunda.remainingCents).toBe(10000);
    expect(soSegunda.amountDueCents).toBe(10000);
  });
  it('parcela única = uma forma só', () => {
    const e = montarDuasEntradas({
      totalCents: 10000,
      paidOption: '',
      singlePayment: true,
      entry1Method: 'Cartão de crédito',
      entry1Installments: 2,
    });
    expect(e.entry1.amountCents).toBe(10000);
    expect(e.entry2.amountCents).toBe(0);
    expect(e.entry1.interestCents).toBeGreaterThan(0);
    expect(e.amountDueCents).toBe(10000 + e.interestCents);
  });
  it('juros só no crédito parcelado, por entrada', () => {
    // Modo manual (sem paidOption): com 'pago_50' a 2ª entrada é zerada,
    // então juros de 2ª entrada só existem no manual/duas entradas.
    const e = montarDuasEntradas({
      totalCents: 20000,
      paidOption: '',
      entry1AmountCents: 10000,
      // Manual não auto-completa: a 2ª precisa vir digitada p/ ter juros.
      entry2AmountCents: 10000,
      entry1Method: 'Pix',
      entry2Method: 'Cartão de crédito',
      entry2Installments: 4,
    });
    expect(e.entry1.interestCents).toBe(0);
    expect(e.entry2.interestCents).toBeGreaterThan(0);
    expect(e.entry2.installments).toBe(4);
  });
});

describe('Fase 2 — cliente paga 50% + arte R$ 40', () => {
  it('sinal mínimo do cliente é metade do total', () => {
    expect(clientePagouSinalMinimo(10000, 5000)).toBe(true);
    expect(clientePagouSinalMinimo(10000, 4999)).toBe(false);
    expect(clientePagouSinalMinimo(10001, 5001)).toBe(true);
    expect(VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS).toBe(4000);
  });

  function montarOrders() {
    const criado: Record<string, unknown> = {};
    const itensSalvos: Record<string, unknown>[] = [];
    const pagamentosSalvos: Record<string, unknown>[] = [];
    const notificacoes: Record<string, unknown>[] = [];
    const orders = {
      buscarPorId: vi.fn(async () => ({ id: 7, ...criado })),
      criar: vi.fn(async (d: Record<string, unknown>) => {
        Object.assign(criado, d);
        return { id: 7, ...d };
      }),
      atualizar: vi.fn(async (_id: number, d: object) => {
        Object.assign(criado, d);
        return { id: 7, ...criado };
      }),
      inserirItens: vi.fn(async (itens: Record<string, unknown>[]) => {
        itensSalvos.push(...itens);
      }),
      itensDosPedidos: vi.fn(async () => itensSalvos.map((i, idx) => ({ id: idx + 1, ...i }))),
      arquivosDosPedidos: vi.fn(async () => []),
      pagamentosDosPedidos: vi.fn(async (ids: number[]) =>
        pagamentosSalvos.filter((pagamento) => ids.includes(Number(pagamento.orderId))),
      ),
      registrarPagamento: vi.fn(async (d: Record<string, unknown>) => {
        const pagamento = { id: pagamentosSalvos.length + 1, ...d };
        pagamentosSalvos.push(pagamento);
        return pagamento;
      }),
      atualizarPagamento: vi.fn(async (id: number, d: object) => {
        const pagamento = pagamentosSalvos.find((item) => item.id === id);
        if (!pagamento) return undefined;
        Object.assign(pagamento, d);
        return pagamento;
      }),
      buscarPagamento: vi.fn(async (orderId: number, paymentId: number) =>
        pagamentosSalvos.find((item) => item.orderId === orderId && item.id === paymentId),
      ),
    } as unknown as OrdersRepository;
    const products = {
      buscarPorIds: vi.fn(async () => [
        {
          id: 1,
          name: 'Sacola kraft',
          category: 'Sacolas',
          description: '',
          basePriceCents: 100,
          sizes: '[]',
          colorOptions: '[{"colors":1,"factor":1}]',
          photoKey: null,
          templateKey: null,
          templateName: null,
          active: 1,
          simulated: 0,
          productionDays: 5,
          variations:
            '[{"id":"azul","label":"Azul","description":"Azul royal","productionDays":9,"factor":1}]',
          createdAt: 'x',
        },
        {
          id: 2,
          name: 'Banner',
          category: 'Comunicação visual',
          description: '',
          basePriceCents: 6000,
          sizes: '[]',
          colorOptions: '[{"colors":1,"factor":1}]',
          photoKey: null,
          templateKey: null,
          templateName: null,
          active: 1,
          simulated: 0,
          productionDays: 3,
          variations: '[]',
          pricingMode: 'm2',
          pricePerM2Cents: 6000,
          supportsCut: 0,
          cutExtraPerM2Cents: 2000,
          createdAt: 'x',
        },
      ]),
    } as unknown as ProductsRepository;
    const notifications = {
      notificarPedido: vi.fn(
        async (_usuario: unknown, _pedido: unknown, evento: Record<string, unknown>) => {
          notificacoes.push(evento);
        },
      ),
    };
    const service = new OrdersService(
      orders,
      products,
      {} as Storage,
      async () => undefined,
      undefined,
      notifications as never,
    );
    return { service, criado, itensSalvos, notificacoes };
  }
  const cliente: TokenPayload = {
    sub: 3,
    name: 'Maria',
    role: 'cliente',
    canDelete: false,
    exp: 0,
  };

  it('cliente sem opção de arte é recusado; contratar soma R$ 40 e nasce em pedido em verificação', async () => {
    const { service, criado } = montarOrders();
    const base = {
      whatsapp: '81999990000',
      items: [{ productId: 1, quantity: 100 }],
      paidOption: 'pago_50' as const,
    };
    await expect(
      service.criar(cliente, criarPedidoSchema.parse({ ...base })),
    ).rejects.toMatchObject({ codigo: 'ARTE_OPCAO_OBRIGATORIA' });
    const dto = await service.criar(
      cliente,
      criarPedidoSchema.parse({
        ...base,
        artOption: 'contratar',
        entry1Method: 'Pix',
        entry2Method: 'Pix',
      }),
    );
    // 100 × R$ 1,00 = R$ 100, desconto 5% = R$ 95 + R$ 40 de arte = R$ 135.
    expect(dto.totalCents).toBe(13500);
    expect(dto.artFeeCents).toBe(4000);
    // Arte contratada nasce em verificação, independente do valor pago.
    expect(dto.status).toBe('pedido_em_verificacao');
    expect(dto.flow.currentStep).toBe(3);
    expect(dto.flow.steps[2].label).toBe('Pagamento confirmado');
    expect(dto.flow.steps[3].label).toBe('Pedido em verificação');
    // Prazos da arte: designer +1 dia útil, aprovação +4 dias úteis.
    expect(dto.designerContactDueDate).toBe(dataPrevistaEntrega(1, new Date(dto.createdAt)));
    expect(dto.artApprovalDueDate).toBe(dataPrevistaEntrega(4, new Date(dto.createdAt)));
    expect(dto.entry1AmountCents).toBe(6750);
    // Cliente informou 50%: 2ª entrada zerada e o valor fica pendente
    // até a equipe confirmar, sem abater do falta pagar.
    expect(dto.entry2AmountCents).toBe(0);
    expect(dto.entry2Method).toBe('');
    expect(dto.paidCents).toBe(0);
    expect(dto.pendingPaymentCents).toBe(6750);
    expect(dto.remainingCents).toBe(13500);
    expect(dto.amountDueCents).toBe(13500);
    expect(criado.clientName).toBe('Maria');
  });

  it('cliente sem valor manual: manual/valores digitados são recusados (só equipe)', async () => {
    const { service } = montarOrders();
    await expect(
      service.criar(
        cliente,
        criarPedidoSchema.parse({
          whatsapp: '81999990000',
          items: [{ productId: 1, quantity: 100 }],
          artOption: 'enviar',
          entry1AmountCents: 1000,
          entry1Method: 'Pix',
          entry2Method: 'Pix',
        }),
      ),
    ).rejects.toMatchObject({ codigo: 'VALOR_MANUAL_SOMENTE_EQUIPE' });
    await expect(
      service.criar(
        cliente,
        criarPedidoSchema.parse({
          whatsapp: '81999990000',
          items: [{ productId: 1, quantity: 100 }],
          artOption: 'enviar',
          paidOption: 'manual',
          entry1AmountCents: 9000,
          entry1Method: 'Pix',
        }),
      ),
    ).rejects.toMatchObject({ codigo: 'VALOR_MANUAL_SOMENTE_EQUIPE' });
  });

  it('cliente não usa "a combinar" nem escolhe prazo (vem da variação)', async () => {
    const { service } = montarOrders();
    await expect(
      service.criar(
        cliente,
        criarPedidoSchema.parse({
          whatsapp: '81999990000',
          items: [{ productId: 1, quantity: 10 }],
          artOption: 'enviar',
          entry1Method: 'A combinar',
          entry2Method: 'Pix',
        }),
      ),
    ).rejects.toMatchObject({ codigo: 'VALIDACAO' });
    const dto = await service.criar(
      cliente,
      criarPedidoSchema.parse({
        whatsapp: '81999990000',
        items: [{ productId: 1, quantity: 10, variationId: 'azul' }],
        artOption: 'enviar',
        paidOption: 'pago_50',
        entry1Method: 'Pix',
        entry2Method: 'Pix',
        dueDate: '2030-01-01',
      }),
    );
    expect(dto.productionDays).toBe(9); // prazo da variação vence o do produto (5)
    // Prazo de entrega só nasce na aprovação da arte: na criação é null
    // (o dueDate enviado é ignorado) e o estado é aguardando aprovação.
    expect(dto.dueDate).toBeNull();
    expect(dto.deadlineState).toBe('aguardando_aprovacao_arte');
    expect(dto.artApprovedAt).toBeNull();
    expect(dto.status).toBe('pagamento_pendente_aprovacao'); // cliente informa; equipe confirma
    expect(dto.artApprovalDueDate).toBeNull(); // sem arte contratada
    expect(dto.designerContactDueDate).toBeNull();
  });
  it('multi-itens: unidade + banner m² (4 itens) salva, soma e nasce pendente', async () => {
    // Regressão de produção: pedido com vários itens não salvava no D1
    // (insert em lote estourando variáveis — repositório agora insere
    // em lotes de 4). Aqui o service monta os 4 itens misturando
    // produto por unidade e banner por m².
    const { service, itensSalvos } = montarOrders();
    const dto = await service.criar(
      cliente,
      criarPedidoSchema.parse({
        whatsapp: '81999990000',
        artOption: 'enviar',
        paidOption: 'pago_50',
        entry1Method: 'Pix',
        items: [
          { productId: 1, quantity: 10 }, // sacola 10 × R$ 1,00 = R$ 10
          { productId: 2, quantity: 2, widthMeters: 1, heightMeters: 0.5 }, // banner 0,5 m² × 60 = 30 × 2 = R$ 60
          { productId: 1, quantity: 5, variationId: 'azul' }, // sacola azul 5 × R$ 1,00 = R$ 5
          { productId: 2, quantity: 1, widthMeters: 2, heightMeters: 1 }, // banner 2 m² × 60 = R$ 120
        ],
      }),
    );
    expect(itensSalvos).toHaveLength(4);
    expect(dto.items).toHaveLength(4);
    expect(dto.items.map((i) => i.totalCents)).toEqual([1000, 6000, 500, 12000]);
    expect(dto.subtotalCents).toBe(19500);
    expect(dto.totalCents).toBe(19500); // qtd. total 18: sem desconto
    expect(dto.status).toBe('pagamento_pendente_aprovacao');
    expect(dto.entry1AmountCents).toBe(9750);
    expect(dto.paidCents).toBe(0);
    expect(dto.pendingPaymentCents).toBe(9750);
    expect(dto.remainingCents).toBe(19500);
    expect(dto.items[1]).toMatchObject({ areaM2: 0.5, pricePerM2Cents: 6000 });
  });
  it('notificações iniciais: novo pedido cita o status e arte contratada avisa prazos', async () => {
    const { service, notificacoes } = montarOrders();
    await service.criar(
      cliente,
      criarPedidoSchema.parse({
        whatsapp: '81999990000',
        items: [{ productId: 1, quantity: 10 }],
        artOption: 'contratar',
        paidOption: 'pago_50',
        entry1Method: 'Pix',
      }),
    );
    const novo = notificacoes.find((n) => n.tipo === 'novo_pedido');
    expect(novo?.mensagem).toContain('Pedido em verificação');
    const arte = notificacoes.find((n) => n.tipo === 'pedido_em_verificacao');
    expect(arte?.mensagem).toContain('independente do valor pago');
    expect(arte?.mensagem).toContain('designer entra em contato até');
    expect(arte?.mensagem).toContain('4 dias úteis');
  });

  it('equipe sem pagamento: nasce pagamento pendente de aprovação e notifica', async () => {
    const { service, notificacoes } = montarOrders();
    const admin: TokenPayload = { sub: 1, name: 'Suelen', role: 'admin', canDelete: true, exp: 0 };
    const dto = await service.criar(
      admin,
      criarPedidoSchema.parse({
        whatsapp: '81999990000',
        clientName: 'Maria',
        items: [{ productId: 1, quantity: 10 }],
      }),
    );
    expect(dto.status).toBe('pagamento_pendente_aprovacao');
    expect(dto.entry1AmountCents).toBe(0);
    expect(dto.entry2AmountCents).toBe(0); // manual zerado, sem auto-completar
    expect(dto.remainingCents).toBe(dto.totalCents);
    expect(dto.dueDate).toBeNull();
    expect(notificacoes.some((n) => n.tipo === 'pagamento_pendente_aprovacao')).toBe(true);
  });

  it('contratarArte em pedido existente muda p/ pedido em verificação e notifica', async () => {
    const { service, notificacoes } = montarOrders();
    const criadoDto = await service.criar(
      cliente,
      criarPedidoSchema.parse({
        whatsapp: '81999990000',
        items: [{ productId: 1, quantity: 10 }],
        artOption: 'enviar',
        paidOption: 'pago_50',
        entry1Method: 'Pix',
      }),
    );
    expect(criadoDto.status).toBe('pagamento_pendente_aprovacao');
    const dto = await service.contratarArte(cliente, criadoDto.id);
    expect(dto.status).toBe('pedido_em_verificacao');
    expect(dto.artFeeCents).toBe(4000);
    expect(dto.totalCents).toBe(criadoDto.totalCents + 4000);
    // Passo 7: contratar arte não é pagamento — a 1ª entrada paga fica
    // igual e os R$ 40,00 inteiros entram no falta pagar.
    expect(dto.entry1AmountCents).toBe(criadoDto.entry1AmountCents);
    expect(dto.remainingCents).toBe(criadoDto.remainingCents + 4000);
    expect(dto.paidOption).toBe('');
    expect(dto.artApprovalDueDate).not.toBeNull();
    expect(dto.designerContactDueDate).not.toBeNull();
    expect(notificacoes.some((n) => n.tipo === 'pedido_em_verificacao')).toBe(true);
  });

  it('contratarArte em pedido já pago não marca a arte como paga', async () => {
    const { service } = montarOrders();
    const criadoDto = await service.criar(
      cliente,
      criarPedidoSchema.parse({
        whatsapp: '81999990000',
        items: [{ productId: 1, quantity: 10 }],
        artOption: 'enviar',
        paidOption: 'pago',
        entry1Method: 'Pix',
      }),
    );
    // Cliente informou o total; só conta como pago após a equipe confirmar.
    expect(criadoDto.paidCents).toBe(0);
    expect(criadoDto.pendingPaymentCents).toBe(criadoDto.totalCents);
    expect(criadoDto.remainingCents).toBe(criadoDto.totalCents);
    const admin: TokenPayload = { sub: 1, name: 'Suelen', role: 'admin', canDelete: true, exp: 0 };
    const confirmado = await service.confirmarPagamento(
      admin,
      criadoDto.id,
      criadoDto.payments[0].id,
    );
    expect(confirmado.order.remainingCents).toBe(0);
    const dto = await service.contratarArte(cliente, criadoDto.id);
    expect(dto.entry1AmountCents).toBe(criadoDto.entry1AmountCents);
    expect(dto.totalCents).toBe(criadoDto.totalCents + 4000);
    expect(dto.remainingCents).toBe(4000);
    expect(dto.paidOption).toBe('');
  });
});

describe('Fase 2 — prazo do produto e tipo física/jurídica', () => {
  it('prazo da variação vence; sem variação usa o do produto', () => {
    expect(prazoProducaoDias({ productionDays: 5 }, { productionDays: 9 })).toBe(9);
    expect(prazoProducaoDias({ productionDays: 5 }, { productionDays: null })).toBe(5);
    expect(prazoProducaoDias({})).toBe(7);
  });
  it('CPF = física, CNPJ = jurídica, vazio = null', () => {
    expect(tipoPessoaPorDocumento('123.456.789-00')).toBe('fisica');
    expect(tipoPessoaPorDocumento('12.345.678/0001-90')).toBe('juridica');
    expect(tipoPessoaPorDocumento('')).toBeNull();
    expect(tipoPessoaPorDocumento('123')).toBeNull();
  });
});

describe('status inicial do pedido (precedências) e filtros do cliente', () => {
  it('arte contratada nasce em verificação independente do valor pago', () => {
    expect(
      statusInicialPedido({
        artOption: 'contratar',
        paidOption: 'pago',
        entry1AmountCents: 10000,
        totalCents: 10000,
      }),
    ).toBe('pedido_em_verificacao');
    expect(
      statusInicialPedido({
        artOption: 'contratar',
        paidOption: 'pago_50',
        entry1AmountCents: 5000,
        totalCents: 10000,
      }),
    ).toBe('pedido_em_verificacao');
    // Valor manual parcial, zerado e parcela única: idem.
    expect(
      statusInicialPedido({ artOption: 'contratar', entry1AmountCents: 0, totalCents: 10000 }),
    ).toBe('pedido_em_verificacao');
    expect(
      statusInicialPedido({ artOption: 'contratar', entry1AmountCents: 3000, totalCents: 10000 }),
    ).toBe('pedido_em_verificacao');
    expect(
      statusInicialPedido({
        artOption: 'contratar',
        singlePayment: true,
        entry1AmountCents: 10000,
        totalCents: 10000,
      }),
    ).toBe('pedido_em_verificacao');
  });
  it('pago / parcela única / 1ª cobre o total => pago', () => {
    expect(
      statusInicialPedido({ paidOption: 'pago', entry1AmountCents: 10000, totalCents: 10000 }),
    ).toBe('pago');
    expect(
      statusInicialPedido({ singlePayment: true, entry1AmountCents: 10000, totalCents: 10000 }),
    ).toBe('pago');
    // Manual de 100% (sem opção travada) também nasce pago.
    expect(
      statusInicialPedido({ paidOption: '', entry1AmountCents: 10000, totalCents: 10000 }),
    ).toBe('pago');
  });
  it('pago_50, pagamento pendente de aprovação (<50%) e manual >=50% em verificação', () => {
    expect(
      statusInicialPedido({ paidOption: 'pago_50', entry1AmountCents: 5000, totalCents: 10000 }),
    ).toBe('pago_50');
    expect(statusInicialPedido({ paidOption: '', entry1AmountCents: 0, totalCents: 10000 })).toBe(
      'pagamento_pendente_aprovacao',
    );
    expect(
      statusInicialPedido({ paidOption: '', entry1AmountCents: 3000, totalCents: 10000 }),
    ).toBe('pagamento_pendente_aprovacao');
    expect(
      statusInicialPedido({ paidOption: '', entry1AmountCents: 5000, totalCents: 10000 }),
    ).toBe('pedido_em_verificacao');
    expect(
      statusInicialPedido({ paidOption: '', entry1AmountCents: 6000, totalCents: 10000 }),
    ).toBe('pedido_em_verificacao');
  });
  it('status novos são fixos, têm rótulo e estão nos filtros do cliente', () => {
    for (const status of [
      'pedido_em_verificacao',
      'arte_em_criacao',
      'arte_aprovada',
      'aguardando_pagamento',
      'pagamento_pendente_aprovacao',
    ] as const) {
      expect(STATUS_FIXOS).toContain(status);
      expect(FILTROS_CLIENTE).toContain(status);
    }
    expect(FILTROS_CLIENTE).toContain('pago_50');
    expect(FILTROS_CLIENTE).toContain('pago');
    expect(FILTROS_CLIENTE).toContain('arte_em_aprovacao'); // antigos mantidos
    expect(rotuloStatus('arte_aprovada')).toBe('Arte aprovada');
    expect(rotuloStatus('aguardando_pagamento')).toBe('Aguardando pagamento');
    expect(rotuloStatus('pedido_em_verificacao')).toBe('Pedido em verificação');
    expect(rotuloStatus('arte_em_criacao')).toBe('Arte em processo de criação');
    expect(rotuloStatus('pagamento_pendente_aprovacao')).toBe('Pagamento pendente de aprovação');
  });
});

describe('prazo em dias úteis (sábado/domingo não contam)', () => {
  // 2026-12-11 = sexta, 12 = sábado, 13 = domingo, 14 = segunda, 18 = sexta.
  const sexta = new Date('2026-12-11T12:00:00Z');
  const sabado = new Date('2026-12-12T12:00:00Z');
  const domingo = new Date('2026-12-13T12:00:00Z');
  it('sex+1=seg, sáb+1=seg, dom+5=sex, 0=hoje', () => {
    expect(dataPrevistaEntrega(1, sexta)).toBe('2026-12-14');
    expect(dataPrevistaEntrega(1, sabado)).toBe('2026-12-14');
    expect(dataPrevistaEntrega(5, domingo)).toBe('2026-12-18');
    expect(dataPrevistaEntrega(0, sabado)).toBe('2026-12-12');
    expect(dataPrevistaEntrega(5, sexta)).toBe('2026-12-18');
  });
});
