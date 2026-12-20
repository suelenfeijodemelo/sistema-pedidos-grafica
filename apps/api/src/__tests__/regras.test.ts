import { describe, expect, it } from 'vitest';
import { descontoPorQuantidade } from '../domain/catalogo';
import {
  podeAprovarArte,
  podeExcluirPedido,
  podeExcluirStatus,
  podeGerenciarProdutos,
} from '../domain/permissions';
import { calcularPedido, precoUnitarioCentavos, valorPagoCentavos } from '@cardgraf/regras/pricing';
import { statusEfetivo } from '@cardgraf/regras/status';
import { AppError, BusinessRuleError, CODIGOS_ERRO } from '../http/errors';
import type { TokenPayload } from '../security/auth';

const usuario = (role: TokenPayload['role'], canDelete = false): TokenPayload => ({
  sub: 1,
  name: 'Teste',
  role,
  canDelete,
  exp: 0,
});

describe('cálculo de orçamento', () => {
  it('preço unitário aplica fator de tamanho e de cores', () => {
    const produto = {
      basePriceCents: 180,
      sizes: [
        { label: 'PP', factor: 0.85 },
        { label: 'M', factor: 1.25 },
      ],
      colorOptions: [
        { colors: 1, factor: 1 },
        { colors: 4, factor: 1.8 },
      ],
    };
    expect(precoUnitarioCentavos(produto, 'PP', 1)).toBe(153);
    expect(precoUnitarioCentavos(produto, 'M', 4)).toBe(405);
    expect(precoUnitarioCentavos(produto, 'inexistente', 99)).toBe(180);
  });

  it('desconto por quantidade nas faixas certas', () => {
    expect(descontoPorQuantidade(99)).toBe(0);
    expect(descontoPorQuantidade(100)).toBe(0.05);
    expect(descontoPorQuantidade(300)).toBe(0.07);
    expect(descontoPorQuantidade(500)).toBe(0.1);
    expect(descontoPorQuantidade(1000)).toBe(0.15);
  });

  it('total = subtotal - desconto', () => {
    const itens = [
      {
        productId: 1,
        productName: 'Sacola kraft',
        size: 'P',
        colors: 1,
        quantity: 100,
        unitPriceCents: 180,
        totalCents: 18000,
      },
    ];
    expect(calcularPedido(itens, descontoPorQuantidade)).toEqual({
      subtotalCents: 18000,
      discountCents: 900,
      totalCents: 17100,
    });
  });

  it('valor pago conforme opção já pagou/sinal', () => {
    // Fase 2: não pagou = 1ª entrada zerada.
    expect(valorPagoCentavos({ totalCents: 10000, depositPercent: 50, paidOption: '' })).toBe(0);
    expect(
      valorPagoCentavos({ totalCents: 10000, depositPercent: 50, paidOption: 'pago_50' }),
    ).toBe(5000);
    expect(valorPagoCentavos({ totalCents: 10000, depositPercent: 50, paidOption: 'pago' })).toBe(
      10000,
    );
  });
});

describe('permissões', () => {
  it('só admin cadastra produto e exclui status', () => {
    expect(podeGerenciarProdutos(usuario('admin'))).toBe(true);
    expect(podeGerenciarProdutos(usuario('atendente', true))).toBe(false);
    expect(podeExcluirStatus(usuario('cliente'))).toBe(false);
  });

  it('excluir pedido: admin sempre; atendente c/ permissão só cancelado', () => {
    const emProducao = { status: 'em_producao', customStatusId: null };
    const cancelado = { status: 'cancelado', customStatusId: null };
    const canceladoCustom = { status: 'cancelado', customStatusId: 3 };
    expect(podeExcluirPedido(usuario('admin'), emProducao)).toBe(true);
    expect(podeExcluirPedido(usuario('atendente', true), cancelado)).toBe(true);
    expect(podeExcluirPedido(usuario('atendente', true), emProducao)).toBe(false);
    expect(podeExcluirPedido(usuario('atendente', true), canceladoCustom)).toBe(false);
    expect(podeExcluirPedido(usuario('atendente', false), cancelado)).toBe(false);
    expect(podeExcluirPedido(usuario('cliente', true), cancelado)).toBe(false);
  });
});

describe('aprovação da arte e atrasado automático', () => {
  it('arte só aprova com layout anexado', () => {
    expect(podeAprovarArte(false)).toBe(false);
    expect(podeAprovarArte(true)).toBe(true);
  });

  it('passou do prazo sem entregar => atrasado (só com arte aprovada)', () => {
    const hoje = '2026-12-13';
    const aprovado = '2026-12-01T10:00:00Z';
    expect(
      statusEfetivo(
        {
          status: 'em_producao',
          customStatusId: null,
          dueDate: '2026-12-10',
          approvedAt: aprovado,
        },
        hoje,
      ),
    ).toBe('atrasado');
    // Sem aprovação o prazo nem começou: nunca atrasado, mesmo com
    // dueDate antigo (legado) já passado.
    expect(
      statusEfetivo(
        {
          status: 'arte_em_aprovacao',
          customStatusId: null,
          dueDate: '2026-12-10',
          approvedAt: null,
        },
        hoje,
      ),
    ).toBe('arte_em_aprovacao');
    expect(
      statusEfetivo(
        { status: 'entregue', customStatusId: null, dueDate: '2026-12-10', approvedAt: aprovado },
        hoje,
      ),
    ).toBe('entregue');
    expect(
      statusEfetivo(
        { status: 'cancelado', customStatusId: null, dueDate: '2026-12-10', approvedAt: aprovado },
        hoje,
      ),
    ).toBe('cancelado');
    expect(
      statusEfetivo(
        { status: 'pago', customStatusId: null, dueDate: '2026-12-20', approvedAt: aprovado },
        hoje,
      ),
    ).toBe('pago');
  });

  it('status personalizado aparece como custom:<id>', () => {
    expect(statusEfetivo({ status: 'pago', customStatusId: 7, dueDate: null }, '2026-12-13')).toBe(
      'custom:7',
    );
  });
});

describe('exceções e códigos de erro', () => {
  it('catálogo tem HTTP e mensagem amigável para cada código', () => {
    for (const [codigo, info] of Object.entries(CODIGOS_ERRO)) {
      expect(info.http, codigo).toBeGreaterThanOrEqual(400);
      expect(info.mensagem.length, codigo).toBeGreaterThan(5);
    }
  });

  it('BusinessRuleError carrega código estável e status', () => {
    const erro = new BusinessRuleError('ARTE_SEM_LAYOUT');
    expect(erro).toBeInstanceOf(AppError);
    expect(erro.codigo).toBe('ARTE_SEM_LAYOUT');
    expect(erro.httpStatus).toBe(422);
    expect(erro.message).toContain('layout');
  });
});
