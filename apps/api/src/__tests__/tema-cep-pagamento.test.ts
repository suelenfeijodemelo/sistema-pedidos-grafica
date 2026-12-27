import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { APARENCIA_PADRAO, aparenciaSchema } from '../dto/config.dto';
import { atualizarPedidoSchema, criarPedidoSchema } from '../dto/orders.dto';
import { formatarCep, mapearBrasilApi, mapearViaCep, normalizarCep } from '../domain/cep';
import { montarDuasEntradas } from '@cardgraf/regras/pagamento';
import { tratarErro } from '../http/responses';
import type { AppEnv } from '../middleware/auth';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository, PedidoRegistro } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import { rotasCep } from '../routes/cep.routes';
import type { TokenPayload } from '../security/auth';
import { CepService } from '../services/cep.service';
import { ConfigService } from '../services/config.service';
import { OrdersService } from '../services/orders.service';

const admin: TokenPayload = { sub: 1, name: 'Suelen', role: 'admin', canDelete: true, exp: 0 };
const cliente: TokenPayload = { sub: 3, name: 'Maria', role: 'cliente', canDelete: false, exp: 0 };

describe('tema modular da aparência', () => {
  it('padrões do tema modular', () => {
    expect(APARENCIA_PADRAO).toMatchObject({
      corFonteTitulo: '#111111',
      corFonteGeral: '#1c1c1c',
      corFonteDescricao: '#525252',
      tamanhoTitulo: 20,
      tamanhoDescricao: 14,
      corCard: '#ffffff',
      corBanner: '#111111',
      corRodape: '#111111',
      corMenu: '#111111',
    });
  });

  it('valida cores #RRGGBB e faixas de tamanho (inteiros)', () => {
    expect(
      aparenciaSchema.safeParse({ corCard: '#a1B2c3', tamanhoTitulo: 14, tamanhoDescricao: 24 })
        .success,
    ).toBe(true);
    expect(aparenciaSchema.safeParse({ corFonteTitulo: 'vermelho' }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ corMenu: '#12345' }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ tamanhoTitulo: 13 }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ tamanhoTitulo: 41 }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ tamanhoTitulo: 20.5 }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ tamanhoDescricao: 10 }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ tamanhoDescricao: 25 }).success).toBe(false);
  });

  it('JSON antigo salvo (sem os campos novos) ganha os padrões na leitura', async () => {
    const config = {
      lerConfig: vi.fn(async () => JSON.stringify({ corPrimaria: '#123456', aviso: 'Oi' })),
      gravarConfig: vi.fn(async () => undefined),
    } as unknown as ConfigRepository;
    const service = new ConfigService(config, {} as OrdersRepository);
    const aparencia = await service.aparencia();
    expect(aparencia.corPrimaria).toBe('#123456');
    expect(aparencia.aviso).toBe('Oi');
    expect(aparencia.corFonteTitulo).toBe('#111111');
    expect(aparencia.tamanhoTitulo).toBe(20);
    expect(aparencia.corMenu).toBe('#111111');
  });

  it('salvar parcial não reseta o restante do tema', async () => {
    let salvo: string | null = null;
    const config = {
      lerConfig: vi.fn(async () => salvo),
      gravarConfig: vi.fn(async (_chave: string, valor: string) => {
        salvo = valor;
      }),
    } as unknown as ConfigRepository;
    const service = new ConfigService(config, {} as OrdersRepository);
    await service.salvarAparencia(admin, { corFonteTitulo: '#ff0000', tamanhoTitulo: 28 });
    const depois = await service.salvarAparencia(admin, { corCard: '#000000' });
    expect(depois.corFonteTitulo).toBe('#ff0000');
    expect(depois.tamanhoTitulo).toBe(28);
    expect(depois.corCard).toBe('#000000');
    expect(depois.tamanhoDescricao).toBe(14);
  });
});

describe('CEP — domínio puro', () => {
  it('normaliza com/sem hífen e recusa formato inválido', () => {
    expect(normalizarCep('50000-000')).toBe('50000000');
    expect(normalizarCep('50000000')).toBe('50000000');
    expect(normalizarCep(' 50000-000 ')).toBe('50000000');
    expect(normalizarCep('5000-000')).toBeNull();
    expect(normalizarCep('500000000')).toBeNull();
    expect(normalizarCep('abcdefgh')).toBeNull();
    expect(normalizarCep('50000 000')).toBeNull();
    expect(normalizarCep('')).toBeNull();
    expect(normalizarCep(undefined)).toBeNull();
    expect(formatarCep('50000000')).toBe('50000-000');
    expect(formatarCep('50000-000')).toBe('50000-000');
  });

  it('mapeia ViaCEP (localidade -> cidade) e descarta campos extras', () => {
    expect(
      mapearViaCep({
        cep: '50000-000',
        logradouro: 'Rua Exemplo',
        complemento: 'lado ímpar',
        bairro: 'Centro',
        localidade: 'Recife',
        uf: 'pe',
        ibge: '2611606',
        ddd: '81',
      }),
    ).toEqual({
      cep: '50000-000',
      logradouro: 'Rua Exemplo',
      bairro: 'Centro',
      cidade: 'Recife',
      uf: 'PE',
      complemento: 'lado ímpar',
    });
    expect(mapearViaCep({ erro: true })).toBeNull();
    expect(mapearViaCep({ erro: 'true' })).toBeNull();
    expect(mapearViaCep(null)).toBeNull();
    expect(mapearViaCep({ cep: 'x' })).toBeNull();
  });

  it('mapeia BrasilAPI (street/neighborhood/city/state) sem complemento', () => {
    expect(
      mapearBrasilApi({
        cep: '50000000',
        state: 'pe',
        city: 'Recife',
        neighborhood: 'Centro',
        street: 'Rua Exemplo',
        service: 'correios',
      }),
    ).toEqual({
      cep: '50000-000',
      logradouro: 'Rua Exemplo',
      bairro: 'Centro',
      cidade: 'Recife',
      uf: 'PE',
      complemento: '',
    });
    expect(mapearBrasilApi(null)).toBeNull();
    expect(mapearBrasilApi({ cep: '50000000' })).toBeNull();
  });
});

describe('CEP — service ViaCEP (fetch mockado, sem internet)', () => {
  const respostaJson = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  it('consulta com 8 dígitos e devolve o endereço mapeado', async () => {
    const buscar = vi.fn(async () =>
      respostaJson({
        cep: '50000-000',
        logradouro: 'Rua Exemplo',
        bairro: 'Centro',
        localidade: 'Recife',
        uf: 'PE',
        complemento: '',
      }),
    );
    const service = new CepService(buscar as unknown as typeof fetch);
    await expect(service.consultar('50000-000')).resolves.toMatchObject({
      cep: '50000-000',
      cidade: 'Recife',
      uf: 'PE',
    });
    expect(buscar).toHaveBeenCalledWith(
      'https://viacep.com.br/ws/50000000/json/',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('CEP inválido é 400 CEP_INVALIDO sem chamar a rede', async () => {
    const buscar = vi.fn(async () => respostaJson({}));
    const service = new CepService(buscar as unknown as typeof fetch);
    await expect(service.consultar('123')).rejects.toMatchObject({
      codigo: 'CEP_INVALIDO',
      httpStatus: 400,
    });
    expect(buscar).not.toHaveBeenCalled();
  });

  it('{ erro: true } vira 404 CEP_NAO_ENCONTRADO sem fallback p/ BrasilAPI', async () => {
    const buscar = vi.fn(async () => respostaJson({ erro: true }));
    const service = new CepService(buscar as unknown as typeof fetch);
    await expect(service.consultar('99999999')).rejects.toMatchObject({
      codigo: 'CEP_NAO_ENCONTRADO',
      httpStatus: 404,
    });
    expect(buscar).toHaveBeenCalledTimes(1); // só o ViaCEP
  });

  it('ViaCEP fora (rede/HTTP/malformado) cai p/ BrasilAPI e mapeia', async () => {
    const brasilApi = {
      cep: '50000000',
      state: 'PE',
      city: 'Recife',
      neighborhood: 'Centro',
      street: 'Rua Exemplo',
    };
    const falhasViaCep: Array<() => Promise<Response>> = [
      async () => {
        throw new Error('rede fora');
      },
      async () => respostaJson({ erro: 'indisponível' }, 503),
      async () => respostaJson({ qualquer: 'coisa' }), // malformado
      async () => new Response('não é json', { status: 200 }),
    ];
    for (const falha of falhasViaCep) {
      const buscar = vi.fn(async (url: string) =>
        url.includes('brasilapi') ? respostaJson(brasilApi) : falha(),
      );
      const service = new CepService(buscar as unknown as typeof fetch);
      await expect(service.consultar('50000-000')).resolves.toEqual({
        cep: '50000-000',
        logradouro: 'Rua Exemplo',
        bairro: 'Centro',
        cidade: 'Recife',
        uf: 'PE',
        complemento: '',
      });
      expect(buscar).toHaveBeenCalledWith(
        'https://brasilapi.com.br/api/cep/v2/50000000',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    }
  });

  it('as duas fontes fora vira 502 CEP_INDISPONIVEL', async () => {
    const buscar = vi.fn(async () => {
      throw new Error('tudo fora');
    });
    const service = new CepService(buscar as unknown as typeof fetch);
    await expect(service.consultar('50000000')).rejects.toMatchObject({
      codigo: 'CEP_INDISPONIVEL',
      httpStatus: 502,
    });
    expect(buscar).toHaveBeenCalledTimes(2); // ViaCEP + BrasilAPI
  });

  it('falha de rede/HTTP/JSON vira 502 CEP_INDISPONIVEL sem vazar o erro cru', async () => {
    const casos: Array<() => Promise<Response>> = [
      async () => {
        throw new Error('detalhe interno da rede');
      },
      async () => respostaJson({ segredo: 'x' }, 500),
      async () => new Response('não é json', { status: 200 }),
      async () => respostaJson({ qualquer: 'coisa' }),
    ];
    for (const buscar of casos) {
      const service = new CepService(buscar as unknown as typeof fetch);
      const erro = await service.consultar('50000000').catch((e: unknown) => e);
      expect(erro).toMatchObject({ codigo: 'CEP_INDISPONIVEL', httpStatus: 502 });
      expect((erro as Error).message).not.toContain('detalhe interno');
      expect((erro as Error).message).not.toContain('segredo');
    }
  });

  it('timeout aborta a chamada e vira 502', async () => {
    const buscar = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('abortado')));
      });
    const service = new CepService(buscar as unknown as typeof fetch, 10);
    await expect(service.consultar('50000000')).rejects.toMatchObject({
      codigo: 'CEP_INDISPONIVEL',
      httpStatus: 502,
    });
  });

  it('rota GET /api/cep/:cep devolve envelope { data } e erro padronizado', async () => {
    const buscar = async () =>
      respostaJson({
        cep: '50000-000',
        logradouro: 'Rua Exemplo',
        bairro: 'Centro',
        localidade: 'Recife',
        uf: 'PE',
        complemento: '',
      });
    const app = new Hono<AppEnv>();
    app.use('*', async (c, next) => {
      c.set('servicos', { cep: new CepService(buscar as unknown as typeof fetch) } as never);
      await next();
    });
    app.onError((erro, c) => tratarErro(erro, c));
    app.route('/api', rotasCep());

    const okResposta = await app.request('/api/cep/50000000');
    expect(okResposta.status).toBe(200);
    await expect(okResposta.json()).resolves.toEqual({
      data: {
        cep: '50000-000',
        logradouro: 'Rua Exemplo',
        bairro: 'Centro',
        cidade: 'Recife',
        uf: 'PE',
        complemento: '',
      },
    });

    const erroResposta = await app.request('/api/cep/123');
    expect(erroResposta.status).toBe(400);
    await expect(erroResposta.json()).resolves.toMatchObject({ codigo: 'CEP_INVALIDO' });
  });
});

describe('CEP + endereço estruturado no DTO do pedido', () => {
  const item = { productId: 1, quantity: 10 };

  it('criar: normaliza CEP, padrões vazios e limites de número/referência', () => {
    const dto = criarPedidoSchema.parse({
      whatsapp: '81999990000',
      items: [item],
      cep: '50000000',
      addressNumber: ' 123 ',
      addressReference: ' Perto da praça ',
    });
    expect(dto.cep).toBe('50000-000');
    expect(dto.addressNumber).toBe('123');
    expect(dto.addressReference).toBe('Perto da praça');

    const semEndereco = criarPedidoSchema.parse({ whatsapp: '81999990000', items: [item] });
    expect(semEndereco).toMatchObject({ cep: '', addressNumber: '', addressReference: '' });
    expect(criarPedidoSchema.parse({ whatsapp: '81999990000', items: [item], cep: '' }).cep).toBe(
      '',
    );

    expect(criarPedidoSchema.safeParse({ items: [item], cep: '5000-000' }).success).toBe(false);
    expect(criarPedidoSchema.safeParse({ items: [item], cep: 'abcdefgh' }).success).toBe(false);
    expect(
      criarPedidoSchema.safeParse({ items: [item], addressNumber: '1'.repeat(21) }).success,
    ).toBe(false);
    expect(
      criarPedidoSchema.safeParse({ items: [item], addressReference: 'a'.repeat(121) }).success,
    ).toBe(false);
  });

  it('atualizar: ausente não mexe, vazio limpa, CEP normaliza', () => {
    const vazio = atualizarPedidoSchema.parse({});
    expect(vazio.cep).toBeUndefined();
    expect(vazio.addressNumber).toBeUndefined();
    expect(vazio.addressReference).toBeUndefined();
    expect(atualizarPedidoSchema.parse({ cep: '', addressNumber: '' })).toMatchObject({
      cep: '',
      addressNumber: '',
    });
    expect(atualizarPedidoSchema.parse({ cep: '50000000' }).cep).toBe('50000-000');
    expect(atualizarPedidoSchema.safeParse({ cep: '123' }).success).toBe(false);
  });
});

describe('pagamento travado (pago_50 / pago / único)', () => {
  it('pago_50 ignora manual divergente: 1ª = 50%, 2ª zerada, restante = outra metade', () => {
    const e = montarDuasEntradas({
      totalCents: 10000,
      paidOption: 'pago_50',
      entry1AmountCents: 9000,
      entry2AmountCents: 1000,
      entry1Method: 'Pix',
      entry2Method: 'Dinheiro',
    });
    expect(e.entry1.amountCents).toBe(5000);
    expect(e.entry2.amountCents).toBe(0);
    expect(e.entry2.method).toBe('');
    expect(e.remainingCents).toBe(5000);
    expect(e.amountDueCents).toBe(10000);
    expect(e.depositPercent).toBe(50);
  });

  it('pago_50 no cartão: juros só do sinal e amountDue = total + juros', () => {
    const e = montarDuasEntradas({
      totalCents: 10000,
      paidOption: 'pago_50',
      entry1Method: 'Cartão de crédito',
      entry1Installments: 3,
      entry2Method: 'Cartão de crédito',
      entry2Installments: 3,
    });
    expect(e.entry1.interestCents).toBeGreaterThan(0);
    expect(e.entry2.interestCents).toBe(0);
    expect(e.amountDueCents).toBe(10000 + e.interestCents);
    expect(e.remainingCents).toBe(5000); // restante sem juros
  });

  it('pago ignora manual: 1ª = 100%, 2ª zerada, restante 0', () => {
    const e = montarDuasEntradas({
      totalCents: 10000,
      paidOption: 'pago',
      entry1AmountCents: 1000,
      entry2AmountCents: 9000,
      entry1Method: 'Pix',
      entry2Method: 'Dinheiro',
    });
    expect(e.entry1.amountCents).toBe(10000);
    expect(e.entry2.amountCents).toBe(0);
    expect(e.entry2.method).toBe('');
    expect(e.remainingCents).toBe(0);
    expect(e.amountDueCents).toBe(10000);
  });

  it('pagamento único vence paidOption e manual: tudo na 1ª, restante 0', () => {
    const e = montarDuasEntradas({
      totalCents: 10000,
      paidOption: 'pago_50',
      singlePayment: true,
      entry1AmountCents: 1000,
      entry2AmountCents: 9000,
      entry1Method: 'Pix',
      entry2Method: 'Dinheiro',
    });
    expect(e.entry1.amountCents).toBe(10000);
    expect(e.entry2.amountCents).toBe(0);
    expect(e.entry2.method).toBe('');
    expect(e.remainingCents).toBe(0);
    expect(e.amountDueCents).toBe(10000);
  });

  it('sem paidOption e sem único: manual sem auto-completar (regra nova)', () => {
    const manual = montarDuasEntradas({
      totalCents: 10000,
      paidOption: '',
      entry1AmountCents: 3000,
      entry2AmountCents: 7000,
      entry1Method: 'Pix',
      entry2Method: 'Boleto',
    });
    expect(manual.entry1.amountCents).toBe(3000);
    expect(manual.entry2.amountCents).toBe(7000);
    expect(manual.entry2.method).toBe('Boleto');
    expect(manual.remainingCents).toBe(7000);
    expect(manual.amountDueCents).toBe(10000);

    // Sem valor manual as duas ficam zeradas (antes o total ia p/ a 2ª);
    // falta pagar o total inteiro e amountDue continua total + juros.
    const naoPagou = montarDuasEntradas({ totalCents: 10000, paidOption: '', entry2Method: 'Pix' });
    expect(naoPagou.entry1.amountCents).toBe(0);
    expect(naoPagou.entry2.amountCents).toBe(0);
    expect(naoPagou.remainingCents).toBe(10000);
    expect(naoPagou.amountDueCents).toBe(10000);
  });
});

describe('pedido: CEP gravado e sinal do cliente', () => {
  function montarOrders() {
    const criado: Record<string, unknown> = {};
    const orders = {
      criar: vi.fn(async (d: Record<string, unknown>) => {
        Object.assign(criado, d);
        return { id: 7, ...d };
      }),
      atualizar: vi.fn(async (_id: number, d: object) => ({ id: 7, ...criado, ...d })),
      inserirItens: vi.fn(async () => undefined),
      itensDosPedidos: vi.fn(async () => []),
      arquivosDosPedidos: vi.fn(async () => []),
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
          variations: '[]',
          createdAt: 'x',
        },
      ]),
    } as unknown as ProductsRepository;
    const service = new OrdersService(orders, products, {} as Storage, async () => undefined);
    return { service, criado };
  }

  it('criar grava cep/número/referência e devolve na saída', async () => {
    const { service, criado } = montarOrders();
    const dto = await service.criar(
      cliente,
      criarPedidoSchema.parse({
        whatsapp: '81999990000',
        items: [{ productId: 1, quantity: 100 }],
        artOption: 'enviar',
        paidOption: 'pago_50',
        entry1Method: 'Pix',
        address: 'Rua Exemplo, Centro, Recife/PE',
        cep: '50000000',
        addressNumber: '123',
        addressReference: 'Perto da praça',
      }),
    );
    expect(criado).toMatchObject({
      cep: '50000-000',
      addressNumber: '123',
      addressReference: 'Perto da praça',
    });
    expect(dto).toMatchObject({
      cep: '50000-000',
      addressNumber: '123',
      addressReference: 'Perto da praça',
      entry2AmountCents: 0,
    });
  });

  it('cliente sem opção cai no 50% travado; valor manual é recusado (só equipe)', async () => {
    const { service } = montarOrders();
    const base = {
      whatsapp: '81999990000',
      items: [{ productId: 1, quantity: 100 }],
      artOption: 'enviar' as const,
    };
    // Total: 100 × R$ 1,00 − 5% = R$ 95,00.
    const travado = await service.criar(
      cliente,
      criarPedidoSchema.parse({ ...base, entry1Method: 'Pix' }),
    );
    expect(travado.paidOption).toBe('pago_50');
    expect(travado.entry1AmountCents).toBe(4750);
    expect(travado.entry2AmountCents).toBe(0);
    // Cliente informou a metade: pendente até a equipe confirmar,
    // então ainda não abate do falta pagar (Passo 8, Rodada 2).
    expect(travado.paidCents).toBe(0);
    expect(travado.pendingPaymentCents).toBe(4750);
    expect(travado.remainingCents).toBe(9500);

    await expect(
      service.criar(
        cliente,
        criarPedidoSchema.parse({ ...base, entry1AmountCents: 8000, entry1Method: 'Pix' }),
      ),
    ).rejects.toMatchObject({ codigo: 'VALOR_MANUAL_SOMENTE_EQUIPE' });
  });

  it('atualizar grava endereço estruturado e trava pago_50 ignorando manual', async () => {
    const pedido: PedidoRegistro = {
      id: 1,
      code: 'CG-0001',
      clientUserId: null,
        clientEmail: '',
      clientName: 'Maria',
      whatsapp: '',
      address: '',
      cep: '',
      addressNumber: '',
      addressReference: '',
      document: '',
      paymentMethod: 'Pix',
      status: 'arte_em_aprovacao',
      productionStatus: 'arte_em_aprovacao',
      paymentStatus: 'pagamento_pendente_aprovacao',
      customStatusId: null,
      subtotalCents: 10000,
      discountCents: 0,
      tierDiscountCents: 0,
      globalDiscountCents: 0,
      totalCents: 10000,
      depositPercent: 50,
      paidOption: '',
      dueDate: null,
      notes: '',
      customerId: null,
      entry1AmountCents: 3000,
      entry1Method: 'Pix',
      entry1Installments: 1,
      entry1InterestCents: 0,
      entry2AmountCents: 7000,
      entry2Method: 'Boleto',
      entry2Installments: 1,
      entry2InterestCents: 0,
      interestCents: 0,
      amountDueCents: 10000,
      deliveryType: 'entrega',
      pickupPointId: null,
      pickupPointName: '',
      artOption: 'enviar',
      artFeeCents: 0,
      finishesTotalCents: 0,
      productionDays: 7,
      attendantId: 1,
      attendantName: 'Suelen',
      approvedBy: null,
      approvedAt: null,
      paymentConfirmedAt: null,
      paymentConfirmedBy: null,
      paymentFinalConfirmedAt: null,
      paymentFinalConfirmedBy: null,
      idempotencyKey: null,
      abandonedAt: null,
      abandonedRecoveredAt: null,
      abandonedRecoveredById: null,
      abandonedRecoveredByName: null,
      recoveryOptOutAt: null,
      recoveryOptOutById: null,
      recoveryOptOutByName: null,
      deliveredAt: null,
      deliveredById: null,
      deliveredByName: null,
      receiverName: null,
      receiverDocumentMasked: null,
      deliveryReceiptCurrentId: null,
      createdAt: '2026-12-13T00:00:00Z',
      updatedAt: '2026-12-13T00:00:00Z',
    };
    const orders = {
      buscarPorId: vi.fn(async () => pedido),
      atualizar: vi.fn(async (_id: number, d: Partial<PedidoRegistro>) => ({ ...pedido, ...d })),
      itensDosPedidos: vi.fn(async () => []),
      arquivosDosPedidos: vi.fn(async () => []),
    } as unknown as OrdersRepository;
    const service = new OrdersService(
      orders,
      {} as ProductsRepository,
      {} as Storage,
      async () => undefined,
    );
    const dto = await service.atualizar(
      admin,
      1,
      atualizarPedidoSchema.parse({
        cep: '50000000',
        addressNumber: '45',
        addressReference: 'Fundos',
        paidOption: 'pago_50',
        entry1AmountCents: 9000,
        entry2AmountCents: 1000,
        entry2Method: 'Dinheiro',
      }),
    );
    expect(dto).toMatchObject({
      cep: '50000-000',
      addressNumber: '45',
      addressReference: 'Fundos',
      paidOption: 'pago_50',
      entry1AmountCents: 5000,
      entry2AmountCents: 0,
      entry2Method: '',
      remainingCents: 5000,
      amountDueCents: 10000,
    });
  });
});
