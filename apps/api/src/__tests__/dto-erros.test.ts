import { describe, expect, it } from 'vitest';
import { criarPedidoSchema, listarPedidosQuerySchema, pedidoDto } from '../dto/orders.dto';
import { produtoDto } from '../dto/products.dto';
import { usuarioDto } from '../dto/auth.dto';
import { tratarErro } from '../http/responses';
import { BusinessRuleError } from '../http/errors';

describe('DTOs e validações (Zod)', () => {
  it('pedido válido passa e ganha padrões', () => {
    const dto = criarPedidoSchema.parse({
      clientName: 'Maria',
      items: [{ productId: 1, quantity: 100 }],
    });
    expect(dto.items[0]).toMatchObject({ size: '', colors: 1, quantity: 100 });
    expect(dto.depositPercent).toBe(50);
    expect(dto.paidOption).toBe('');
  });

  it('pedido sem itens é recusado', () => {
    expect(criarPedidoSchema.safeParse({ items: [] }).success).toBe(false);
  });

  it('quantidade zero/negativa e cores fora de 1-4 são recusadas', () => {
    expect(criarPedidoSchema.safeParse({ items: [{ productId: 1, quantity: 0 }] }).success).toBe(
      false,
    );
    expect(
      criarPedidoSchema.safeParse({ items: [{ productId: 1, quantity: 10, colors: 5 }] }).success,
    ).toBe(false);
  });

  it('paginação tem padrão e teto', () => {
    expect(listarPedidosQuerySchema.parse({})).toMatchObject({ page: 1, limit: 50 });
    expect(listarPedidosQuerySchema.safeParse({ limit: 9999 }).success).toBe(false);
  });

  it('DTO de saída nunca expõe campos internos/sensíveis', () => {
    const produto = produtoDto({
      id: 1,
      name: 'Sacola kraft',
      category: 'Papel',
      description: '',
      basePriceCents: 180,
      sizes: '[]',
      colorOptions: '[]',
      photoKey: 'segredo/foto.jpg',
      templateKey: 'segredo/gab.cdr',
      templateName: 'gab.cdr',
      active: 1,
      simulated: 1,
      productionDays: 7,
      variations: '[]',
      pricingMode: 'unidade',
      pricePerM2Cents: 0,
      supportsCut: 0,
      artFeeCents: 4000,
      minAreaM2X10000: null,
      minWidthMm: null,
      minHeightMm: null,
      globalDiscountWithPriceTiers: 0,
      cutExtraPerM2Cents: 2000,
      createdAt: '2026-12-13',
    });
    expect(produto).not.toHaveProperty('photoKey');
    expect(produto).not.toHaveProperty('templateKey');
    expect(produto.photoUrl).toBe('/api/products/1/photo');
    expect(produto.simulated).toBe(true); // interno marca exemplo p/ selo da equipe (5A); público omite

    const usuario = usuarioDto({ id: 1, name: 'Suelen', role: 'admin', canDelete: 1 });
    expect(usuario).toMatchObject({ id: 1, name: 'Suelen', role: 'admin', canDelete: true });
    expect(usuario).not.toHaveProperty('passwordHash');
  });

  it('DTO do pedido remove r2Key dos arquivos e calcula status efetivo', () => {
    const dto = pedidoDto(
      {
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
        status: 'em_producao',
        productionStatus: 'em_producao',
        paymentStatus: 'pago_50',
        customStatusId: null,
        subtotalCents: 100,
        discountCents: 0,
        tierDiscountCents: 0,
        globalDiscountCents: 0,
        totalCents: 100,
        depositPercent: 50,
        paidOption: '',
        dueDate: '2000-01-01',
        notes: '',
        customerId: null,
        entry1AmountCents: 0,
        entry1Method: '',
        entry1Installments: 1,
        entry1InterestCents: 0,
        entry2AmountCents: 100,
        entry2Method: 'Pix',
        entry2Installments: 1,
        entry2InterestCents: 0,
        interestCents: 0,
        amountDueCents: 100,
        deliveryType: 'entrega',
        pickupPointId: null,
        pickupPointName: '',
        artOption: '',
        artFeeCents: 0,
        finishesTotalCents: 0,
        productionDays: 7,
        attendantId: null,
        attendantName: '',
        approvedBy: 'Suelen',
        // Arte aprovada: o prazo (2000-01-01) está contando e já passou.
        approvedAt: '1999-12-20T10:00:00Z',
        paymentConfirmedAt: '1999-12-20T10:00:00Z',
        paymentConfirmedBy: 'Suelen',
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
        createdAt: '2026-12-13',
        updatedAt: '2026-12-13',
      },
      [],
      [
        {
          id: 1,
          orderId: 1,
          kind: 'layout_aprovacao',
          r2Key: 'segredo/layout.pdf',
          fileName: 'layout.pdf',
          contentType: 'application/pdf',
          sizeBytes: 10,
          uploadedBy: 'Suelen',
          createdAt: '2026-12-13',
        },
      ],
    );
    expect(dto.effectiveStatus).toBe('atrasado');
    expect(dto.dueDate).toBe('2000-01-01');
    expect(dto.deadlineState).toBe('contando');
    expect(dto.files[0]).not.toHaveProperty('r2Key');
  });
});

describe('mapeamento de exceptions para HTTP', () => {
  function contextoFalso() {
    const capturado: { corpo?: unknown; status?: number } = {};
    const c = {
      req: { method: 'POST', url: 'http://localhost/api/orders/1/approve' },
      json: (corpo: unknown, status: number) => {
        capturado.corpo = corpo;
        capturado.status = status;
        return capturado;
      },
    };
    return { c: c as never, capturado };
  }

  it('erro de domínio vira { codigo, mensagem } com HTTP do catálogo', () => {
    const { c, capturado } = contextoFalso();
    tratarErro(new BusinessRuleError('ARTE_SEM_LAYOUT'), c);
    expect(capturado.status).toBe(422);
    expect(capturado.corpo).toMatchObject({ codigo: 'ARTE_SEM_LAYOUT' });
    expect(JSON.stringify(capturado.corpo)).not.toContain('stack');
  });

  it('erro inesperado vira ERRO_INTERNO 500 sem vazar detalhe', () => {
    const { c, capturado } = contextoFalso();
    tratarErro(new Error('senha do banco vazou aqui'), c);
    expect(capturado.status).toBe(500);
    expect(capturado.corpo).toMatchObject({ codigo: 'ERRO_INTERNO' });
    expect(JSON.stringify(capturado.corpo)).not.toContain('senha');
  });
});
