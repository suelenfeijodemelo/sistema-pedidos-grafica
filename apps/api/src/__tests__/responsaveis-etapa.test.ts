import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SqliteD1Adapter } from '../local/d1-adapters';
import {
  ETAPAS_RESPONSAVEL_PEDIDO,
  etapaResponsavelDaProducao,
} from '@cardgraf/regras/status';

/**
 * Rodada 7 — regra pura das etapas e migration V18 com pedido antigo:
 * quem lançou vira atendimento/verificação + pagamento, sem inventar
 * arte/produção/entrega; cancelado nasce só como histórico.
 */
describe('responsáveis por etapa — etapas e migration V18', () => {
  it('mapeia cada status de produção p/ a etapa interna certa', () => {
    expect(ETAPAS_RESPONSAVEL_PEDIDO).toEqual([
      'atendimento_verificacao',
      'arte',
      'producao',
      'entrega',
      'pagamento',
    ]);
    expect(etapaResponsavelDaProducao('orcamento_enviado')).toBe('atendimento_verificacao');
    expect(etapaResponsavelDaProducao('pedido_em_verificacao')).toBe('atendimento_verificacao');
    expect(etapaResponsavelDaProducao('arte_em_criacao')).toBe('arte');
    expect(etapaResponsavelDaProducao('arte_em_aprovacao')).toBe('arte');
    expect(etapaResponsavelDaProducao('arte_aprovada')).toBe('arte');
    expect(etapaResponsavelDaProducao('em_producao')).toBe('producao');
    expect(etapaResponsavelDaProducao('pronto')).toBe('entrega');
    expect(etapaResponsavelDaProducao('entregue')).toBe('entrega');
    expect(etapaResponsavelDaProducao('cancelado')).toBeNull();
  });

  it('V18 migra attendant_id válido, preserva pedidos/usuários e não inventa etapas', async () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const pasta = path.resolve(aqui, '../../migrations');
    const arquivos = readdirSync(pasta)
      .filter((f) => f.endsWith('.sql'))
      .sort((a, b) => Number(/^V(\d+)/.exec(a)?.[1] ?? 0) - Number(/^V(\d+)/.exec(b)?.[1] ?? 0));
    const db = new SqliteD1Adapter(':memory:');
    for (const arquivo of arquivos.filter((f) => !f.startsWith('V18__'))) {
      db.executarScript(readFileSync(path.join(pasta, arquivo), 'utf8'));
    }
    db.executarScript(`
      INSERT INTO users (id, name, username, password_hash, role, created_at) VALUES
        (1, 'Atendente Antiga', 'atendente-antiga', 'hash-falso', 'atendente', '2026-12-01T10:00:00.000Z'),
        (2, 'Cliente Antigo', 'cliente-antigo', 'hash-falso', 'cliente', '2026-12-01T10:00:00.000Z');
      INSERT INTO orders (
        id, code, client_name, whatsapp, production_status, payment_status,
        attendant_id, attendant_name, created_at, updated_at
      ) VALUES
        (10, 'CG-0010', 'Cliente Um', '(81) 99999-0001', 'em_producao', 'pago_50', 1, 'Atendente Antiga', '2026-12-02T10:00:00.000Z', '2026-12-03T10:00:00.000Z'),
        (11, 'CG-0011', 'Cliente Dois', '(81) 99999-0002', 'cancelado', 'aguardando_pagamento', 1, 'Atendente Antiga', '2026-12-02T11:00:00.000Z', '2026-12-04T10:00:00.000Z'),
        (12, 'CG-0012', 'Cliente Três', '(81) 99999-0003', 'orcamento_enviado', 'aguardando_pagamento', NULL, '', '2026-12-02T12:00:00.000Z', '2026-12-02T12:00:00.000Z'),
        (13, 'CG-0013', 'Cliente Quatro', '(81) 99999-0004', 'orcamento_enviado', 'aguardando_pagamento', 2, 'Cliente Antigo', '2026-12-02T13:00:00.000Z', '2026-12-02T13:00:00.000Z');
    `);
    const antes = await db.prepare('SELECT COUNT(*) AS total FROM orders').all();
    expect(antes.results[0]?.total).toBe(4);

    db.executarScript(
      readFileSync(path.join(pasta, 'V18__responsaveis_por_etapa.sql'), 'utf8'),
    );

    const pedidos = await db.prepare('SELECT COUNT(*) AS total FROM orders').all();
    const usuarios = await db.prepare('SELECT COUNT(*) AS total FROM users').all();
    expect(pedidos.results[0]?.total).toBe(4);
    expect(usuarios.results[0]?.total).toBe(2);
    const linhas = (
      await db
        .prepare(
          `SELECT order_id, stage, responsible_user_id, responsible_name, responsible_role,
                  action, is_current
             FROM order_stage_assignments ORDER BY order_id, stage`,
        )
        .all()
    ).results;
    expect(linhas).toEqual([
      expect.objectContaining({
        order_id: 10,
        stage: 'atendimento_verificacao',
        responsible_user_id: 1,
        responsible_name: 'Atendente Antiga',
        responsible_role: 'atendente',
        action: 'migracao',
        is_current: 1,
      }),
      expect.objectContaining({ order_id: 10, stage: 'pagamento', is_current: 1 }),
      expect.objectContaining({
        order_id: 11,
        stage: 'atendimento_verificacao',
        action: 'migracao',
        is_current: 0,
      }),
      expect.objectContaining({ order_id: 11, stage: 'pagamento', is_current: 0 }),
    ]);
    // Sem attendant e attendant cliente: nada inventado.
    expect(linhas.some((l) => l.order_id === 12 || l.order_id === 13)).toBe(false);
    // Unicidade da vigente por pedido+etapa.
    expect(() =>
      db.executarScript(`
        INSERT INTO order_stage_assignments (
          order_id, stage, responsible_user_id, responsible_name, action, is_current, created_at
        ) VALUES (10, 'pagamento', 1, 'Atendente Antiga', 'troca', 1, '2026-12-05T10:00:00.000Z')
      `),
    ).toThrow();
  });
});
