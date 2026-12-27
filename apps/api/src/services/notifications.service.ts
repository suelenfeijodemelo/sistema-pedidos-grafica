import {
  destinatariosDoPedido,
  destinatariosEquipe,
  rotuloStatus,
  type PedidoParaNotificacao,
  type TipoNotificacao,
} from '../domain/notifications';
import { hojeISO } from '@cardgraf/regras/status';
import { AppError, notFound } from '../http/errors';
import { metaPaginacao } from '../http/pagination';
import { notificacaoDto, type ListarNotificacoesQuery } from '../dto/notifications.dto';
import type { NotificationsRepository } from '../repositories/notifications.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { UsersRepository } from '../repositories/users.repository';
import type { TokenPayload } from '../security/auth';
import type { ProvedorIdentidade } from './installation.service';

const agora = () => new Date().toISOString();

export interface EventoPedido {
  tipo: TipoNotificacao;
  titulo: string;
  mensagem: string;
  /** Chave anti-duplicação (ex.: `status:12:em_producao:2026-...`). */
  dedupe: string;
  incluirAtor?: boolean;
  /** Pedido ligado ao aviso da equipe (clique abre o detalhe). */
  orderId?: number | null;
}

/**
 * Central de notificações do próprio sistema.
 *
 * Geração no servidor, uma linha por destinatário conforme o perfil
 * (ver domain/notifications.ts). A tela faz polling espaçado (~60s
 * equipe / ~120s cliente, pausado de verdade com a aba escondida —
 * Passo 10, Rodada A, manual §45) — sem WebSocket, que o plano
 * gratuito não pede para este tamanho. Falha ao notificar NUNCA
 * derruba a ação principal (criar pedido, aprovar arte...): registra
 * no log e segue.
 */
export class NotificationsService {
  constructor(
    private notifications: NotificationsRepository,
    private users: UsersRepository,
    private orders?: OrdersRepository,
    private instalacao?: ProvedorIdentidade,
  ) {}

  /** Notifica todos os envolvidos: funcionários (admin/atendentes/designers) e o cliente dono. */
  async notificarPedido(
    ator: TokenPayload,
    pedido: PedidoParaNotificacao,
    evento: EventoPedido,
  ): Promise<void> {
    try {
      const usuarios = await this.users.listar();
      const destinatarios = destinatariosDoPedido(usuarios, pedido, ator.sub, evento.incluirAtor);
      await this.notifications.criarVarias(
        destinatarios.map((userId) => ({
          userId,
          type: evento.tipo,
          title: evento.titulo,
          message: evento.mensagem,
          orderId: pedido.id,
          actorName: ator.name,
          dedupeKey: evento.dedupe,
          isRead: 0,
          createdAt: agora(),
        })),
      );
    } catch (erro) {
      console.error('Falha ao gerar notificação de pedido', evento.tipo, erro);
    }
  }

  /**
   * Sininho só p/ a nova pessoa responsável por uma etapa (Rodada 7):
   * não avisa a equipe inteira nem o cliente, não autonotifica quem
   * assumiu e não usa e-mail/WhatsApp. Falha aqui não derruba a
   * atribuição já gravada.
   */
  async notificarResponsavel(
    ator: TokenPayload,
    destinatarioId: number,
    pedido: PedidoParaNotificacao,
    evento: Omit<EventoPedido, 'incluirAtor'>,
  ): Promise<void> {
    if (destinatarioId === ator.sub) return;
    try {
      await this.notifications.criarVarias([
        {
          userId: destinatarioId,
          type: evento.tipo,
          title: evento.titulo,
          message: evento.mensagem,
          orderId: pedido.id,
          actorName: ator.name,
          dedupeKey: evento.dedupe,
          isRead: 0,
          createdAt: agora(),
        },
      ]);
    } catch (erro) {
      console.error('Falha ao gerar notificação de responsável', evento.tipo, erro);
    }
  }

  /**
   * Aviso direto a UMA pessoa (ex.: senha redefinida pela
   * administradora, Rodada 3B): sininho só do destinatário, sem
   * pedido ligado e sem a senha no texto. Devolve se registrou, para
   * quem chama reportar o status honesto do canal interno — falha
   * aqui nunca desfaz a ação principal já gravada.
   */
  async notificarUsuario(
    ator: { sub: number; name: string },
    destinatarioId: number,
    evento: Omit<EventoPedido, 'incluirAtor' | 'orderId'>,
  ): Promise<boolean> {
    try {
      await this.notifications.criarVarias([
        {
          userId: destinatarioId,
          type: evento.tipo,
          title: evento.titulo,
          message: evento.mensagem,
          orderId: null,
          actorName: ator.name,
          dedupeKey: evento.dedupe,
          isRead: 0,
          createdAt: agora(),
        },
      ]);
      return true;
    } catch (erro) {
      console.error('Falha ao gerar notificação direta', evento.tipo, erro);
      return false;
    }
  }

  /** Notifica a equipe (evento sem pedido, ex.: cliente novo). */
  async notificarEquipe(
    ator: { sub: number; name: string },
    evento: Omit<EventoPedido, 'incluirAtor'>,
  ): Promise<void> {
    try {
      const usuarios = await this.users.listar();
      await this.notifications.criarVarias(
        destinatariosEquipe(usuarios, ator.sub).map((userId) => ({
          userId,
          type: evento.tipo,
          title: evento.titulo,
          message: evento.mensagem,
          orderId: evento.orderId ?? null,
          actorName: ator.name,
          dedupeKey: evento.dedupe,
          isRead: 0,
          createdAt: agora(),
        })),
      );
    } catch (erro) {
      console.error('Falha ao gerar notificação da equipe', evento.tipo, erro);
    }
  }

  /**
   * Gera (uma vez por pedido/prazo) o aviso de atrasado. Passo 10,
   * Rodada A: chamado SÓ pelo Cron de 30 min (index.ts), nunca mais a
   * cada poll/abertura do sininho — antes, cada contagem consultava
   * os pedidos atrasados. O dedupe_key continua impedindo repetição
   * entre rodadas do Cron. Aviso de atraso pode levar até ~30 min
   * para nascer depois da virada do prazo; os demais eventos seguem
   * imediatos, gerados na própria ação.
   */
  async gerarAtrasados(): Promise<void> {
    if (!this.orders) return;
    try {
      const hoje = hojeISO(new Date(), (await this.instalacao?.identidade())?.timezone);
      const atrasados = await this.orders.pedidosAtrasados(hoje, 100);
      if (!atrasados.length) return;
      const usuarios = await this.users.listar();
      const linhas = atrasados.flatMap((pedido) =>
        destinatariosDoPedido(usuarios, pedido, 0, true).map((userId) => ({
          userId,
          type: 'atrasado',
          title: `Pedido ${pedido.code} atrasado`,
          message: `O prazo de entrega (${pedido.dueDate}) passou e o pedido ainda não foi entregue.`,
          orderId: pedido.id,
          actorName: 'Sistema',
          dedupeKey: `atrasado:${pedido.id}:${pedido.dueDate}`,
          isRead: 0,
          createdAt: agora(),
        })),
      );
      await this.notifications.criarVarias(linhas);
    } catch (erro) {
      console.error('Falha ao gerar notificações de atraso', erro);
    }
  }

  async listar(usuario: TokenPayload, query: ListarNotificacoesQuery) {
    const { notificacoes, total, naoLidas } = await this.notifications.listarDoUsuario(
      usuario.sub,
      query.limit,
      (query.page - 1) * query.limit,
      query.naoLidas,
    );
    return {
      notifications: notificacoes.map(notificacaoDto),
      unreadCount: naoLidas,
      meta: metaPaginacao(query, total),
    };
  }

  async contarNaoLidas(usuario: TokenPayload) {
    return { unreadCount: await this.notifications.contarNaoLidas(usuario.sub) };
  }

  async marcarLida(usuario: TokenPayload, id: number) {
    const ok = await this.notifications.marcarLida(usuario.sub, id, agora());
    if (!ok) throw notFound('Notificação');
    return { ok: true, unreadCount: await this.notifications.contarNaoLidas(usuario.sub) };
  }

  async marcarTodasLidas(usuario: TokenPayload) {
    const marcadas = await this.notifications.marcarTodasLidas(usuario.sub, agora());
    return { ok: true, marcadas, unreadCount: 0 };
  }

  /**
   * Limpa as notificações já lidas do próprio usuário (pedido da
   * Suelen: depois de ler, poder limpar o sininho). Não lidas ficam e
   * o contador volta conferido do banco.
   */
  async limparLidas(usuario: TokenPayload) {
    const removidas = await this.notifications.apagarLidasDoUsuario(usuario.sub);
    return {
      ok: true,
      removidas,
      unreadCount: await this.notifications.contarNaoLidas(usuario.sub),
    };
  }

  /** Remove uma notificação já lida do próprio usuário. */
  async removerLida(usuario: TokenPayload, id: number) {
    const resultado = await this.notifications.removerLida(usuario.sub, id);
    if (resultado === 'nao_encontrada') throw notFound('Notificação');
    if (resultado === 'nao_lida') throw new AppError('NOTIFICACAO_NAO_LIDA');
    return {
      ok: true,
      removidas: 1,
      unreadCount: await this.notifications.contarNaoLidas(usuario.sub),
    };
  }
}

export { rotuloStatus };
