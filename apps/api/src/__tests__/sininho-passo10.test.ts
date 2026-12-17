import { describe, expect, it, vi } from 'vitest';
import {
  deveAvisarNovaNotificacao,
  esperaAposFalhaSininho,
  intervaloPollingSininho,
  retryAfterMsDe,
} from '../../../web/src/utils/sininho';
import { podeRepetirLeitura } from '../../../web/src/utils/retryLeitura';
import { NotificationsService } from '../services/notifications.service';
import type { NotificationsRepository } from '../repositories/notifications.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { UsersRepository } from '../repositories/users.repository';
import type { TokenPayload } from '../security/auth';

/**
 * Passo 10, Rodada A — sininho espaçado (manual §45):
 * equipe ~60s, cliente ~120s, jitter ±20%, poll sem retry da tela
 * respeitando backoff/Retry-After, atrasados só pelo Cron (a geração
 * em si e o Cron estão provados na integração; aqui, que listar/
 * contar NÃO geram mais).
 */

describe('sininho — intervalo do polling por perfil, com jitter', () => {
  it('equipe busca a cada ~60s e cliente a cada ~120s (±20%)', () => {
    expect(intervaloPollingSininho(true, () => 0)).toBe(48_000);
    expect(intervaloPollingSininho(true, () => 0.5)).toBe(60_000);
    expect(intervaloPollingSininho(true, () => 1)).toBe(72_000);
    expect(intervaloPollingSininho(false, () => 0)).toBe(96_000);
    expect(intervaloPollingSininho(false, () => 0.5)).toBe(120_000);
    expect(intervaloPollingSininho(false, () => 1)).toBe(144_000);
  });

  it('sorteio fora de 0..1 não estoura a faixa', () => {
    expect(intervaloPollingSininho(true, () => -5)).toBe(48_000);
    expect(intervaloPollingSininho(true, () => 5)).toBe(72_000);
  });
});

describe('sininho — recuo após falha, respeitando Retry-After', () => {
  const semJitter = () => 0.5;

  it('dobra a espera a cada falha seguida, com teto de 8 min', () => {
    expect(
      esperaAposFalhaSininho({ ehEquipe: true, falhasSeguidas: 1, aleatorio: semJitter }),
    ).toBe(120_000);
    expect(
      esperaAposFalhaSininho({ ehEquipe: true, falhasSeguidas: 2, aleatorio: semJitter }),
    ).toBe(240_000);
    expect(
      esperaAposFalhaSininho({ ehEquipe: true, falhasSeguidas: 9, aleatorio: semJitter }),
    ).toBe(480_000);
    expect(
      esperaAposFalhaSininho({ ehEquipe: false, falhasSeguidas: 1, aleatorio: semJitter }),
    ).toBe(240_000);
    expect(
      esperaAposFalhaSininho({ ehEquipe: false, falhasSeguidas: 9, aleatorio: semJitter }),
    ).toBe(480_000);
  });

  it('Retry-After maior que o recuo manda na espera (nunca volta antes)', () => {
    const espera = esperaAposFalhaSininho({
      ehEquipe: true,
      falhasSeguidas: 1,
      retryAfterMs: 300_000,
      aleatorio: () => 0,
    });
    expect(espera).toBeGreaterThanOrEqual(300_000);
  });

  it('Retry-After menor não encurta o recuo', () => {
    expect(
      esperaAposFalhaSininho({
        ehEquipe: true,
        falhasSeguidas: 2,
        retryAfterMs: 30_000,
        aleatorio: semJitter,
      }),
    ).toBe(240_000);
  });

  it('lê Retry-After em segundos e em data HTTP; inválido vira undefined', () => {
    expect(retryAfterMsDe('30')).toBe(30_000);
    expect(retryAfterMsDe('0')).toBe(0);
    const agora = Date.parse('2026-12-16T03:00:00Z');
    expect(retryAfterMsDe('Wed, 16 Dec 2026 03:02:00 GMT', agora)).toBe(120_000);
    expect(retryAfterMsDe('Wed, 16 Dec 2026 02:00:00 GMT', agora)).toBe(0);
    expect(retryAfterMsDe(null)).toBeUndefined();
    expect(retryAfterMsDe('daqui a pouco')).toBeUndefined();
  });
});

describe('sininho — toast de notificação nova', () => {
  it('avisa quando o contador sobe depois da primeira leitura (inclusive de 0)', () => {
    expect(deveAvisarNovaNotificacao(0, 1, true)).toBe(true);
    expect(deveAvisarNovaNotificacao(2, 3, true)).toBe(true);
    expect(deveAvisarNovaNotificacao(3, 3, true)).toBe(false);
    expect(deveAvisarNovaNotificacao(3, 1, true)).toBe(false);
    // Primeira leitura ao abrir a tela não é novidade.
    expect(deveAvisarNovaNotificacao(0, 5, false)).toBe(false);
  });
});

describe('poll sem retry agressivo (decisão do cliente HTTP)', () => {
  it('poll (semRetry) não repete; leitura comum repete; escrita nunca', () => {
    // O apiClient usa esta decisão: semRetry => 1 tentativa só, e o
    // erro leva o Retry-After (lido por retryAfterMsDe, testado acima)
    // para o recuo do componente agendar a próxima.
    expect(podeRepetirLeitura('GET', true)).toBe(false);
    expect(podeRepetirLeitura('GET', false)).toBe(true);
    expect(podeRepetirLeitura('GET')).toBe(true);
    expect(podeRepetirLeitura('POST')).toBe(false);
    expect(podeRepetirLeitura('PATCH', false)).toBe(false);
    expect(podeRepetirLeitura('DELETE')).toBe(false);
  });
});

describe('atrasados fora do poll (só Cron gera)', () => {
  it('listar e contar não consultam pedidos atrasados nem geram aviso', async () => {
    const pedidosAtrasados = vi.fn(async () => [
      { id: 10, code: 'CG-0010', clientUserId: 4, attendantId: null, dueDate: '2020-01-01' },
    ]);
    const criarVarias = vi.fn(async () => undefined);
    const service = new NotificationsService(
      {
        criarVarias,
        listarDoUsuario: vi.fn(async () => ({ notificacoes: [], total: 0, naoLidas: 0 })),
        contarNaoLidas: vi.fn(async () => 0),
      } as unknown as NotificationsRepository,
      { listar: vi.fn(async () => [{ id: 4, role: 'cliente' }]) } as unknown as UsersRepository,
      { pedidosAtrasados } as unknown as OrdersRepository,
    );
    const cliente: TokenPayload = {
      sub: 4,
      name: 'Cliente',
      role: 'cliente',
      canDelete: false,
      exp: 0,
    };
    await service.listar(cliente, { page: 1, limit: 50 } as never);
    await service.contarNaoLidas(cliente);
    expect(pedidosAtrasados).not.toHaveBeenCalled();
    expect(criarVarias).not.toHaveBeenCalled();

    // Quem gera é a chamada do Cron, com a mesma anti-duplicação.
    await service.gerarAtrasados();
    expect(pedidosAtrasados).toHaveBeenCalledTimes(1);
    expect(criarVarias).toHaveBeenCalledTimes(1);
  });
});
