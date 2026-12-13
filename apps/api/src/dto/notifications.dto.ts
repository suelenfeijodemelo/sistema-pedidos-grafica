import { z } from 'zod';
import { paginacaoSchema } from '../http/pagination';
import type { NotificacaoRegistro } from '../repositories/notifications.repository';

/** Query da central: paginada e com filtro opcional de não lidas. */
export const listarNotificacoesQuerySchema = paginacaoSchema.extend({
  naoLidas: z
    .enum(['0', '1'])
    .optional()
    .transform((v) => v === '1'),
});
export type ListarNotificacoesQuery = z.infer<typeof listarNotificacoesQuerySchema>;

/** DTO de saída: sem dedupe_key nem campos internos. */
export function notificacaoDto(n: NotificacaoRegistro) {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    orderId: n.orderId,
    // Destino ao clicar na notificação (a tela abre o pedido pelo orderId).
    link: n.orderId ? `/pedidos/${n.orderId}` : null,
    actorName: n.actorName,
    isRead: n.isRead === 1,
    createdAt: n.createdAt,
    readAt: n.readAt,
  };
}
export type NotificacaoDto = ReturnType<typeof notificacaoDto>;
