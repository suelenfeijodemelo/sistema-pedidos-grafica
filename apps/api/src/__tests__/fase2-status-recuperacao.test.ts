import { describe, expect, it } from 'vitest';
import {
  dentroHorarioRecuperacao,
  elegivelMensagemRecuperacao,
  pedidoAbandonado,
  proximoHorarioRecuperacao,
  renderizarTextoRecuperacao,
} from '@cardgraf/regras/recuperacao';
import { producoesDoStatusCliente, statusCliente } from '@cardgraf/regras/status';

const base = {
  status: 'orcamento_enviado',
  paymentStatus: 'aguardando_pagamento',
  totalCents: 10000,
  confirmedCents: 0,
  pendingCents: 0,
};

describe('4.3 — status simplificado do cliente', () => {
  it('mapeia os 9 status de produção para as 5 etapas + cancelado', () => {
    const casos = [
      ['orcamento_enviado', 'recebido', 'Orçamento enviado', 0],
      ['pedido_em_verificacao', 'recebido', 'Em verificação pela equipe', 0],
      ['arte_em_criacao', 'arte', 'Arte em criação', 1],
      ['arte_em_aprovacao', 'arte', 'Aguardando sua aprovação', 1],
      ['arte_aprovada', 'arte', 'Arte aprovada, aguardando produção', 1],
      ['em_producao', 'producao', 'Em produção', 2],
      ['pronto', 'pronto', 'Pronto para retirada/entrega', 3],
      ['entregue', 'entregue', 'Entregue', 4],
      ['cancelado', 'cancelado', 'Pedido cancelado', null],
    ] as const;
    for (const [productionStatus, key, detail, currentStep] of casos) {
      const resultado = statusCliente({ ...base, productionStatus });
      expect(resultado.key).toBe(key);
      expect(resultado.detail).toBe(detail);
      expect(resultado.currentStep).toBe(currentStep);
      expect(resultado.steps.map((e) => e.label)).toEqual([
        'Recebido',
        'Arte',
        'Produção',
        'Pronto',
        'Entregue',
      ]);
    }
  });

  it('status personalizado não vaza: vale o eixo de produção', () => {
    const resultado = statusCliente({
      ...base,
      productionStatus: 'arte_em_criacao',
      customStatusId: 99,
    });
    expect(resultado.key).toBe('arte');
    expect(JSON.stringify(resultado)).not.toContain('custom');
  });

  it('arte contratada sem pagamento é Recebido + aguardando pagamento', () => {
    const resultado = statusCliente({
      ...base,
      productionStatus: 'pedido_em_verificacao',
      paymentStatus: 'pagamento_pendente_aprovacao',
    });
    expect(resultado.label).toBe('Recebido');
    expect(resultado.paymentLabel).toBe('Pagamento em conferência');
  });

  it('pagamento usa as somas reais, sem falsa confirmação', () => {
    expect(statusCliente({ ...base, productionStatus: 'orcamento_enviado' }).paymentLabel).toBe(
      'Aguardando pagamento',
    );
    expect(
      statusCliente({
        ...base,
        productionStatus: 'orcamento_enviado',
        paymentStatus: 'pago_50',
        confirmedCents: 0,
        pendingCents: 5000,
      }).paymentLabel,
    ).toBe('Pagamento em conferência');
    expect(
      statusCliente({
        ...base,
        productionStatus: 'orcamento_enviado',
        confirmedCents: 4999,
      }).paymentLabel,
    ).toBe('Pagamento em conferência');
    expect(
      statusCliente({
        ...base,
        productionStatus: 'orcamento_enviado',
        confirmedCents: 5000,
      }).paymentLabel,
    ).toBe('Sinal de 50% confirmado');
    expect(
      statusCliente({
        ...base,
        productionStatus: 'orcamento_enviado',
        confirmedCents: 10000,
      }).paymentLabel,
    ).toBe('Pago');
  });

  it('atrasado é aviso sobre a produção, não uma etapa nova', () => {
    const resultado = statusCliente(
      {
        ...base,
        productionStatus: 'em_producao',
        paymentStatus: 'pago_50',
        confirmedCents: 5000,
        approvedAt: '2026-12-01T12:00:00.000Z',
        paymentConfirmedAt: '2026-12-01T12:00:00.000Z',
        dueDate: '2026-12-10',
      },
      '2026-12-11',
    );
    expect(resultado.key).toBe('producao');
    expect(resultado.delayed).toBe(true);
  });

  it('filtro por grupo traduz para as produções certas', () => {
    expect(producoesDoStatusCliente('recebido')).toEqual([
      'orcamento_enviado',
      'pedido_em_verificacao',
    ]);
    expect(producoesDoStatusCliente('arte')).toEqual([
      'arte_em_criacao',
      'arte_em_aprovacao',
      'arte_aprovada',
    ]);
    expect(producoesDoStatusCliente('cancelado')).toEqual(['cancelado']);
    expect(producoesDoStatusCliente('inexistente')).toEqual([]);
  });
});

describe('4.5/4.6 — abandonado e recuperação (regras puras)', () => {
  const pedido = {
    productionStatus: 'orcamento_enviado',
    totalCents: 10000,
    confirmedCents: 0,
    pendingCents: 0,
    createdAt: '2026-12-20T12:00:00.000Z',
  };

  it('abandono só depois de mais de 5 dias corridos do ciclo', () => {
    expect(pedidoAbandonado(pedido, new Date('2026-12-25T12:00:00.000Z'))).toBe(false);
    expect(pedidoAbandonado(pedido, new Date('2026-12-25T12:00:00.001Z'))).toBe(true);
    // Recuperação manual reinicia o relógio.
    expect(
      pedidoAbandonado(
        { ...pedido, abandonedRecoveredAt: '2026-12-25T12:00:00.000Z' },
        new Date('2026-12-30T12:00:00.000Z'),
      ),
    ).toBe(false);
  });

  it('parcial confirmado abaixo de 50% continua elegível; sinal sai', () => {
    const depois = new Date('2026-12-26T12:00:00.000Z');
    expect(pedidoAbandonado({ ...pedido, confirmedCents: 4999 }, depois)).toBe(true);
    expect(pedidoAbandonado({ ...pedido, confirmedCents: 5000 }, depois)).toBe(false);
  });

  it('pendente em conferência pausa abandono e mensagem', () => {
    const depois = new Date('2026-12-26T12:00:00.000Z');
    expect(pedidoAbandonado({ ...pedido, pendingCents: 1 }, depois)).toBe(false);
    expect(
      elegivelMensagemRecuperacao(
        { ...pedido, pendingCents: 5000 },
        { agora: depois, enabledSince: '2026-12-19T00:00:00.000Z' },
      ),
    ).toBe(false);
  });

  it('produção avançada, pronto, entregue e cancelado ficam fora', () => {
    const depois = new Date('2026-12-26T12:00:00.000Z');
    for (const productionStatus of ['em_producao', 'pronto', 'entregue', 'cancelado']) {
      expect(pedidoAbandonado({ ...pedido, productionStatus }, depois)).toBe(false);
    }
    for (const productionStatus of [
      'pedido_em_verificacao',
      'arte_em_criacao',
      'arte_em_aprovacao',
      'arte_aprovada',
    ]) {
      expect(pedidoAbandonado({ ...pedido, productionStatus }, depois)).toBe(true);
    }
  });

  it('mensagem com 1 dia e só para pedido criado depois do marco', () => {
    const marco = '2026-12-20T11:59:59.000Z';
    expect(
      elegivelMensagemRecuperacao(pedido, {
        agora: new Date('2026-12-21T11:59:59.999Z'),
        enabledSince: marco,
      }),
    ).toBe(false);
    expect(
      elegivelMensagemRecuperacao(pedido, {
        agora: new Date('2026-12-21T12:00:00.000Z'),
        enabledSince: marco,
      }),
    ).toBe(true);
    // Pedido antigo (criado antes de ligar) nunca recebe automático.
    expect(
      elegivelMensagemRecuperacao(pedido, {
        agora: new Date('2026-12-26T12:00:00.000Z'),
        enabledSince: '2026-12-20T12:00:00.000Z',
      }),
    ).toBe(false);
    expect(
      elegivelMensagemRecuperacao(pedido, {
        agora: new Date('2026-12-26T12:00:00.000Z'),
        enabledSince: null,
      }),
    ).toBe(false);
  });

  it('janela seg–sáb 8h–18h de Recife e próximo horário', () => {
    // 2026-12-25 é sexta; Recife = UTC-3.
    expect(dentroHorarioRecuperacao(new Date('2026-12-25T10:59:59.000Z'))).toBe(false);
    expect(dentroHorarioRecuperacao(new Date('2026-12-25T11:00:00.000Z'))).toBe(true);
    expect(dentroHorarioRecuperacao(new Date('2026-12-25T20:59:59.000Z'))).toBe(true);
    expect(dentroHorarioRecuperacao(new Date('2026-12-25T21:00:00.000Z'))).toBe(false);
    // Sábado 26/12 dentro; domingo 27/12 fora, próximo é segunda 8h.
    expect(dentroHorarioRecuperacao(new Date('2026-12-26T15:00:00.000Z'))).toBe(true);
    expect(dentroHorarioRecuperacao(new Date('2026-12-27T15:00:00.000Z'))).toBe(false);
    expect(proximoHorarioRecuperacao(new Date('2026-12-27T15:00:00.000Z')).toISOString()).toBe(
      '2026-12-28T11:00:00.000Z',
    );
    expect(proximoHorarioRecuperacao(new Date('2026-12-25T21:30:00.000Z')).toISOString()).toBe(
      '2026-12-26T11:00:00.000Z',
    );
  });

  it('texto troca nome/código/valor/link e preserva o resto', () => {
    expect(
      renderizarTextoRecuperacao('Olá, {nome}! Pedido {codigo}: {valor}. {link} {outro}', {
        nome: 'Maria',
        codigo: 'CG-0001',
        valor: 'R$ 100,00',
        link: 'https://exemplo.test',
      }),
    ).toBe('Olá, Maria! Pedido CG-0001: R$ 100,00. https://exemplo.test {outro}');
  });
});
