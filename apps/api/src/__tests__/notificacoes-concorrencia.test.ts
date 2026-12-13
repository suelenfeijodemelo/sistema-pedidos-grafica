import { describe, expect, it, vi } from 'vitest';
import {
  destinatariosDoPedido,
  destinatariosEquipe,
  podeVerNotificacaoDoPedido,
} from '../domain/notifications';
import { NotificationsService } from '../services/notifications.service';
import { consumir } from '../middleware/rate-limit';
import type { NotificationsRepository } from '../repositories/notifications.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { UsersRepository } from '../repositories/users.repository';
import type { TokenPayload } from '../security/auth';

const usuarios = [
  { id: 1, role: 'admin' },
  { id: 2, role: 'atendente' },
  { id: 3, role: 'atendente' },
  { id: 4, role: 'cliente' },
  { id: 5, role: 'cliente' },
];
const pedidoDoCliente = { id: 10, code: 'CG-0010', clientUserId: 4, attendantId: null };
const pedidoDoAtendente2 = { id: 11, code: 'CG-0011', clientUserId: 4, attendantId: 2 };

describe('Notificações — visibilidade por perfil', () => {
  it('admin vê tudo; cliente só os próprios pedidos', () => {
    expect(podeVerNotificacaoDoPedido(usuarios[0], pedidoDoAtendente2)).toBe(true);
    expect(podeVerNotificacaoDoPedido(usuarios[3], pedidoDoAtendente2)).toBe(true);
    expect(podeVerNotificacaoDoPedido(usuarios[4], pedidoDoAtendente2)).toBe(false);
  });

  it('TODOS os atendentes recebem, mesmo pedido atendido pelo colega', () => {
    expect(podeVerNotificacaoDoPedido(usuarios[1], pedidoDoCliente)).toBe(true);
    expect(podeVerNotificacaoDoPedido(usuarios[2], pedidoDoCliente)).toBe(true);
    expect(podeVerNotificacaoDoPedido(usuarios[1], pedidoDoAtendente2)).toBe(true);
    expect(podeVerNotificacaoDoPedido(usuarios[2], pedidoDoAtendente2)).toBe(true);
  });

  it('destinatários: equipe toda + cliente dono, excluindo o ator', () => {
    // Cliente 4 criou o pedido: admin + 2 atendentes recebem, ele não.
    expect(destinatariosDoPedido(usuarios, pedidoDoCliente, 4)).toEqual([1, 2, 3]);
    // Atendente 2 aprovou a arte: admin + outro atendente + cliente dono.
    expect(destinatariosDoPedido(usuarios, pedidoDoAtendente2, 2)).toEqual([1, 3, 4]);
  });

  it('evento da equipe (cliente novo) não vai para clientes', () => {
    expect(destinatariosEquipe(usuarios, 4)).toEqual([1, 2, 3]);
    expect(destinatariosEquipe(usuarios, 1)).toEqual([2, 3]);
  });
});

describe('NotificationsService — geração e leitura', () => {
  function montar() {
    const criadas: Record<string, unknown>[] = [];
    const notifications = {
      criarVarias: vi.fn(async (linhas: Record<string, unknown>[]) => {
        criadas.push(...linhas);
      }),
      listarDoUsuario: vi.fn(async () => ({ notificacoes: [], total: 0, naoLidas: 0 })),
      contarNaoLidas: vi.fn(async () => 1), // a não lida (id 9) continua
      marcarLida: vi.fn(async (userId: number, id: number) => userId === 4 && id === 7),
      marcarTodasLidas: vi.fn(async () => 3),
      // Banco de mentira p/ limpar: 7 e 8 lidas do cliente 4, 9 não lida
      // dele, 10 lida de outro usuário (5) — limpar nunca toca 9 nem 10.
      apagarLidasDoUsuario: vi.fn(async (userId: number) => (userId === 4 ? 2 : 0)),
      removerLida: vi.fn(async (userId: number, id: number) => {
        if (userId === 4 && (id === 7 || id === 8)) return 'removida' as const;
        if (userId === 4 && id === 9) return 'nao_lida' as const;
        return 'nao_encontrada' as const;
      }),
      apagarLidasAntigas: vi.fn(async () => undefined),
    } as unknown as NotificationsRepository;
    const users = { listar: vi.fn(async () => usuarios) } as unknown as UsersRepository;
    const orders = {
      pedidosAtrasados: vi.fn(async () => [{ ...pedidoDoCliente, dueDate: '2020-01-01' }]),
    } as unknown as OrdersRepository;
    return {
      service: new NotificationsService(notifications, users, orders),
      criadas,
      notifications,
    };
  }
  const cliente: TokenPayload = {
    sub: 4,
    name: 'Cliente',
    role: 'cliente',
    canDelete: false,
    exp: 0,
  };

  it('gera uma linha por destinatário com dedupe_key', async () => {
    const { service, criadas } = montar();
    await service.notificarPedido(cliente, pedidoDoCliente, {
      tipo: 'novo_pedido',
      titulo: 'Novo pedido CG-0010',
      mensagem: 'Pedido registrado.',
      dedupe: 'novo_pedido:10',
    });
    expect(criadas.map((c) => c.userId)).toEqual([1, 2, 3]);
    expect(criadas.every((c) => c.dedupeKey === 'novo_pedido:10')).toBe(true);
  });

  it('atrasado é gerado com dedupe por pedido+prazo (polling não duplica)', async () => {
    const { service, criadas } = montar();
    await service.gerarAtrasadosSeNecessario();
    expect(criadas.length).toBeGreaterThan(0);
    expect(criadas.every((c) => c.dedupeKey === 'atrasado:10:2020-01-01')).toBe(true);
    expect(criadas.map((c) => c.userId)).toContain(4); // cliente dono também
  });

  it('marcar lida de outro usuário é recusado (404)', async () => {
    const { service } = montar();
    await expect(service.marcarLida({ ...cliente, sub: 5 }, 7)).rejects.toMatchObject({
      codigo: 'NOTIFICACAO_NAO_ENCONTRADA',
    });
    await expect(service.marcarLida(cliente, 7)).resolves.toMatchObject({ ok: true });
  });

  it('limpar lidas apaga só as lidas do próprio usuário e mantém o contador', async () => {
    const { service, notifications } = montar();
    await expect(service.limparLidas(cliente)).resolves.toMatchObject({
      ok: true,
      removidas: 2,
      unreadCount: 1, // não lida continua no sininho
    });
    expect(notifications.apagarLidasDoUsuario).toHaveBeenCalledWith(4);
    // Outro usuário sem lidas: nada sai, sem tocar nas do cliente 4.
    await expect(service.limparLidas({ ...cliente, sub: 5 })).resolves.toMatchObject({
      removidas: 0,
    });
  });

  it('remover individual: lida sai; não lida recusa; alheia é 404', async () => {
    const { service } = montar();
    await expect(service.removerLida(cliente, 7)).resolves.toMatchObject({
      ok: true,
      removidas: 1,
      unreadCount: 1,
    });
    await expect(service.removerLida(cliente, 9)).rejects.toMatchObject({
      codigo: 'NOTIFICACAO_NAO_LIDA',
    });
    await expect(service.removerLida(cliente, 10)).rejects.toMatchObject({
      codigo: 'NOTIFICACAO_NAO_ENCONTRADA',
    });
    await expect(service.removerLida({ ...cliente, sub: 5 }, 7)).rejects.toMatchObject({
      codigo: 'NOTIFICACAO_NAO_ENCONTRADA',
    });
  });

  it('falha ao notificar não derruba a ação principal', async () => {
    const { service, notifications } = montar();
    (notifications.criarVarias as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('banco ocupado'),
    );
    await expect(
      service.notificarPedido(cliente, pedidoDoCliente, {
        tipo: 'novo_pedido',
        titulo: 'x',
        mensagem: 'y',
        dedupe: 'novo_pedido:10',
      }),
    ).resolves.toBeUndefined();
  });
});

describe('Rate limit — janela fixa', () => {
  it('permite até o limite e barra o excesso na mesma janela', () => {
    const chave = `teste:${Math.random()}`;
    const agora = 1_000_000;
    expect(consumir(chave, 3, agora)).toBe(true);
    expect(consumir(chave, 3, agora + 1)).toBe(true);
    expect(consumir(chave, 3, agora + 2)).toBe(true);
    expect(consumir(chave, 3, agora + 3)).toBe(false);
    // Janela nova depois de 60s libera de novo.
    expect(consumir(chave, 3, agora + 61_000)).toBe(true);
  });

  it('chaves diferentes não se bloqueiam (100 usuários ≠ 1 usuário em loop)', () => {
    const agora = 2_000_000;
    for (let usuario = 0; usuario < 100; usuario++) {
      expect(consumir(`geral:${usuario}`, 600, agora)).toBe(true);
    }
  });
});
