import { describe, expect, it, vi } from 'vitest';
import { OrdersService } from '../services/orders.service';
import { dataPrevistaEntrega } from '@cardgraf/regras/pagamento';
import type { OrdersRepository, PedidoRegistro } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import { criarPedidoSchema } from '../dto/orders.dto';

const atendente: TokenPayload = {
  sub: 2,
  name: 'Atendente',
  role: 'atendente',
  canDelete: true,
  exp: 0,
};

function pedidoBase(extra: Partial<PedidoRegistro> = {}): PedidoRegistro {
  return {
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

function montarService(temLayout: boolean) {
  const pedido = pedidoBase();
  const orders = {
    buscarPorId: vi.fn(async () => pedido),
    temArquivoDoTipo: vi.fn(async () => temLayout),
    atualizar: vi.fn(async (_id: number, dados: Partial<PedidoRegistro>) => ({
      ...pedido,
      ...dados,
    })),
    itensDosPedidos: vi.fn(async () => []),
    arquivosDosPedidos: vi.fn(async () => []),
  } as unknown as OrdersRepository;
  const products = {} as ProductsRepository;
  const storage = {} as Storage;
  return { service: new OrdersService(orders, products, storage, async () => undefined), orders };
}

describe('OrdersService.aprovarArte', () => {
  it('recusa aprovar sem layout anexado (ARTE_SEM_LAYOUT)', async () => {
    const { service } = montarService(false);
    await expect(service.aprovarArte(atendente, 1)).rejects.toMatchObject({
      codigo: 'ARTE_SEM_LAYOUT',
    });
  });

  it('aprova com layout, registra quem aprovou, vai p/ arte aprovada e nasce o prazo', async () => {
    const { service, orders } = montarService(true);
    const dto = await service.aprovarArte(atendente, 1);
    expect(dto.status).toBe('arte_aprovada');
    expect(dto.approvedBy).toBe('Atendente');
    expect(dto.approvedAt).toBeTruthy();
    expect(dto.artApprovedAt).toBe(dto.approvedAt);
    expect(dto.deadlineState).toBe('contando');
    // Prazo = aprovação + productionDays (7) em dias úteis.
    expect(dto.dueDate).toBe(dataPrevistaEntrega(7, new Date(dto.approvedAt as string)));
    expect(orders.atualizar).toHaveBeenCalled();
  });

  it('cliente não aprova arte (SEM_PERMISSAO)', async () => {
    const { service } = montarService(true);
    const cliente: TokenPayload = {
      sub: 9,
      name: 'Cliente',
      role: 'cliente',
      canDelete: false,
      exp: 0,
    };
    await expect(service.aprovarArte(cliente, 1)).rejects.toMatchObject({
      codigo: 'SEM_PERMISSAO',
    });
  });
});

describe('OrdersService.criar — valor do pedido', () => {
  it('pedido com total igual a zero não registra (PEDIDO_VALOR_INVALIDO)', async () => {
    const orders = {
      criar: vi.fn(async () => pedidoBase()),
      itensDosPedidos: vi.fn(async () => []),
      arquivosDosPedidos: vi.fn(async () => []),
    } as unknown as OrdersRepository;
    const products = {
      buscarPorIds: vi.fn(async () => [
        {
          id: 1,
          name: 'Produto sem preço',
          category: 'Teste',
          description: '',
          basePriceCents: 0,
          sizes: '[]',
          colorOptions: '[{"colors":1,"factor":1}]',
          photoKey: null,
          templateKey: null,
          templateName: null,
          active: 1,
          simulated: 0,
          productionDays: 5,
          variations: '[]',
          pricingMode: 'unidade',
          pricePerM2Cents: 0,
          supportsCut: 0,
          cutExtraPerM2Cents: 0,
          createdAt: 'x',
        },
      ]),
    } as unknown as ProductsRepository;
    const service = new OrdersService(orders, products, {} as Storage, async () => undefined);
    await expect(
      service.criar(
        atendente,
        criarPedidoSchema.parse({
          clientName: 'Maria',
          items: [{ productId: 1, quantity: 10 }],
          artOption: 'enviar',
        }),
      ),
    ).rejects.toMatchObject({ codigo: 'PEDIDO_VALOR_INVALIDO' });
    expect(orders.criar).not.toHaveBeenCalled();
  });
});
