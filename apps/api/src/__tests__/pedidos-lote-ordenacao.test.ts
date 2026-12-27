import { describe, expect, it, vi } from 'vitest';
import { OrdersService } from '../services/orders.service';
import { excluirPedidosLoteSchema, listarPedidosQuerySchema } from '../dto/orders.dto';
import type { OrdersRepository, PedidoRegistro } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';

const admin: TokenPayload = { sub: 1, name: 'Adm', role: 'admin', canDelete: true, exp: 0 };
const atendente: TokenPayload = {
  sub: 2,
  name: 'Atendente',
  role: 'atendente',
  canDelete: true,
  exp: 0,
};
const designerSemPermissao: TokenPayload = {
  sub: 3,
  name: 'Designer',
  role: 'designer',
  canDelete: false,
  exp: 0,
};
const cliente: TokenPayload = {
  sub: 9,
  name: 'Cliente',
  role: 'cliente',
  canDelete: false,
  exp: 0,
};

function pedido(id: number, status: string, extra: Partial<PedidoRegistro> = {}): PedidoRegistro {
  return {
    id,
    code: `CG-${String(id).padStart(4, '0')}`,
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
    status,
    productionStatus: status,
    paymentStatus: 'pago_50',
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
    entry1AmountCents: 5000,
    entry1Method: 'Pix',
    entry1Installments: 1,
    entry1InterestCents: 0,
    entry2AmountCents: 5000,
    entry2Method: 'Pix',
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
    attendantId: 2,
    attendantName: 'Atendente',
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
    ...extra,
  };
}

function montar(pedidos: PedidoRegistro[]) {
  const orders = {
    buscarPorIds: vi.fn(async (ids: number[]) => pedidos.filter((p) => ids.includes(p.id))),
    arquivosDosPedidos: vi.fn(async () => []),
    excluirVarios: vi.fn(async () => undefined),
    listar: vi.fn(async () => ({ pedidos: [], total: 0 })),
    itensDosPedidos: vi.fn(async () => []),
    arquivosDosPedidos2: vi.fn(async () => []),
  } as unknown as OrdersRepository & Record<string, ReturnType<typeof vi.fn>>;
  const storage = { delete: vi.fn(async () => undefined) } as unknown as Storage;
  const notifications = { notificarEquipe: vi.fn(async () => undefined) };
  const service = new OrdersService(
    orders,
    {} as ProductsRepository,
    storage,
    async () => undefined,
    undefined,
    notifications as never,
  );
  return { service, orders, notifications };
}

describe('exclusão em massa de pedidos (seleção por status)', () => {
  it('adm exclui qualquer status e conta os que não existem', async () => {
    const { service, orders, notifications } = montar([
      pedido(1, 'em_producao'),
      pedido(2, 'cancelado'),
    ]);
    const r = await service.excluirEmLote(admin, { ids: [1, 2, 2, 99] });
    expect(r.excluidos).toBe(2);
    expect(r.naoExcluidos).toBe(1);
    expect(r.idsExcluidos).toEqual([1, 2]);
    expect(orders.excluirVarios).toHaveBeenCalledWith([1, 2]);
    expect(notifications.notificarEquipe).toHaveBeenCalled();
  });

  it('atendente com permissão só exclui cancelado; os demais são pulados', async () => {
    const { service, orders } = montar([pedido(1, 'em_producao'), pedido(2, 'cancelado')]);
    const r = await service.excluirEmLote(atendente, { ids: [1, 2] });
    expect(r.excluidos).toBe(1);
    expect(r.naoExcluidos).toBe(1);
    expect(r.detalhesNaoExcluidos[0].codigo).toBe('CG-0001');
    expect(orders.excluirVarios).toHaveBeenCalledWith([2]);
  });

  it('designer sem permissão e cliente não excluem nada', async () => {
    const { service, orders } = montar([pedido(1, 'cancelado')]);
    expect((await service.excluirEmLote(designerSemPermissao, { ids: [1] })).excluidos).toBe(0);
    expect((await service.excluirEmLote(cliente, { ids: [1] })).excluidos).toBe(0);
    expect(orders.excluirVarios).not.toHaveBeenCalled();
  });

  it('DTO limita a seleção a 1–100 ids positivos', () => {
    expect(excluirPedidosLoteSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(excluirPedidosLoteSchema.safeParse({ ids: [0] }).success).toBe(false);
    expect(
      excluirPedidosLoteSchema.safeParse({ ids: Array.from({ length: 101 }, (_, i) => i + 1) })
        .success,
    ).toBe(false);
    expect(excluirPedidosLoteSchema.safeParse({ ids: [1, 2] }).success).toBe(true);
  });
});

describe('ordenação da lista de pedidos', () => {
  it('DTO aceita data/nome crescente e decrescente, padrão mais recentes', () => {
    expect(listarPedidosQuerySchema.parse({}).ordenar).toBe('data_desc');
    for (const ordenar of ['data_asc', 'nome_asc', 'nome_desc'] as const) {
      expect(listarPedidosQuerySchema.parse({ ordenar }).ordenar).toBe(ordenar);
    }
    expect(listarPedidosQuerySchema.safeParse({ ordenar: 'preco' }).success).toBe(false);
  });

  it('service repassa ordenação, busca, status e paginação ao repositório', async () => {
    const { service, orders } = montar([]);
    await service.listar(admin, {
      page: 2,
      limit: 50,
      busca: 'maria',
      status: 'cancelado',
      ordenar: 'nome_asc',
    });
    expect(orders.listar).toHaveBeenCalledWith(
      expect.objectContaining({
        busca: 'maria',
        statusEfetivo: 'cancelado',
        ordenar: 'nome_asc',
        limit: 50,
        offset: 50,
      }),
    );
  });
});
