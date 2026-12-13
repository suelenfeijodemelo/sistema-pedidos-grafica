import { describe, expect, it, vi } from 'vitest';
import {
  TAXA_JUROS_CARTAO_MENSAL,
  VALOR_CRIACAO_ARTE_CENTAVOS,
  clientePagouSinalMinimo,
  dataPrevistaEntrega,
  montarDuasEntradas,
  prazoProducaoDias,
  simularParcelas,
  tipoPessoaPorDocumento,
} from '../domain/pagamento';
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
  it('não pago: 1ª zerada (sem forma) e restante inteiro na 2ª', () => {
    const e = montarDuasEntradas({ totalCents: 10000, paidOption: '', entry2Method: 'Pix' });
    expect(e.entry1.amountCents).toBe(0);
    expect(e.entry1.method).toBe('');
    expect(e.entry2.amountCents).toBe(10000);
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
  it('valor manual editável: um manual completa o outro (sem paidOption)', () => {
    // Manual só vale sem paidOption/singlePayment: com 'pago_50' o sinal é
    // travado em 50% e o manual divergente é ignorado (teste novo em
    // tema-cep-pagamento.test.ts).
    const e = montarDuasEntradas({
      totalCents: 10000,
      paidOption: '',
      entry1AmountCents: 3000,
      entry1Method: 'Pix',
      entry2Method: 'Boleto',
    });
    expect(e.entry1.amountCents).toBe(3000);
    expect(e.entry2.amountCents).toBe(7000);
    expect(e.remainingCents).toBe(7000);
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
    expect(VALOR_CRIACAO_ARTE_CENTAVOS).toBe(4000);
  });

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
          variations:
            '[{"id":"azul","label":"Azul","description":"Azul royal","productionDays":9,"factor":1}]',
          createdAt: 'x',
        },
      ]),
    } as unknown as ProductsRepository;
    const service = new OrdersService(orders, products, {} as Storage, async () => undefined);
    return { service, criado };
  }
  const cliente: TokenPayload = {
    sub: 3,
    name: 'Maria',
    role: 'cliente',
    canDelete: false,
    exp: 0,
  };

  it('cliente sem opção de arte é recusado; contratar soma R$ 40 e nasce em arte em aprovação', async () => {
    const { service, criado } = montarOrders();
    const base = { items: [{ productId: 1, quantity: 100 }], paidOption: 'pago_50' as const };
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
    expect(dto.status).toBe('arte_em_aprovacao');
    expect(dto.entry1AmountCents).toBe(6750);
    // Pago 50%: 2ª entrada zerada; a outra metade é o restante.
    expect(dto.entry2AmountCents).toBe(0);
    expect(dto.entry2Method).toBe('');
    expect(dto.remainingCents).toBe(6750);
    expect(dto.amountDueCents).toBe(13500);
    expect(criado.clientName).toBe('Maria');
  });

  it('cliente com entrada menor que 50% é recusado (CLIENTE_SINAL_50)', async () => {
    const { service } = montarOrders();
    await expect(
      service.criar(
        cliente,
        criarPedidoSchema.parse({
          items: [{ productId: 1, quantity: 100 }],
          artOption: 'enviar',
          entry1AmountCents: 1000,
          entry1Method: 'Pix',
          entry2Method: 'Pix',
        }),
      ),
    ).rejects.toMatchObject({ codigo: 'CLIENTE_SINAL_50' });
  });

  it('cliente não usa "a combinar" nem escolhe prazo (vem da variação)', async () => {
    const { service } = montarOrders();
    await expect(
      service.criar(
        cliente,
        criarPedidoSchema.parse({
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
        items: [{ productId: 1, quantity: 10, variationId: 'azul' }],
        artOption: 'enviar',
        paidOption: 'pago_50',
        entry1Method: 'Pix',
        entry2Method: 'Pix',
        dueDate: '2030-01-01',
      }),
    );
    expect(dto.productionDays).toBe(9); // prazo da variação vence o do produto (5)
    expect(dto.dueDate).toBe(dataPrevistaEntrega(9));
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
