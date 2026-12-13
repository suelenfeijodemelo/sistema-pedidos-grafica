import { Hono } from 'hono';
import { listarNotificacoesQuerySchema } from '../dto/notifications.dto';
import { ok } from '../http/responses';
import { idDaRota, validarQuery } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/** Central de notificações: cada perfil só enxerga as suas. */
export function rotasNotifications() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  app.get('/notifications', async (c) => {
    const resultado = await servicosDe(c).notifications.listar(
      c.get('user'),
      validarQuery(c, listarNotificacoesQuerySchema),
    );
    return ok(
      c,
      { notifications: resultado.notifications, unreadCount: resultado.unreadCount },
      200,
      resultado.meta,
    );
  });
  // Contagem leve para o sininho (polling de 30s na tela).
  app.get('/notifications/unread-count', async (c) =>
    ok(c, await servicosDe(c).notifications.contarNaoLidas(c.get('user'))),
  );
  app.patch('/notifications/:id/read', async (c) =>
    ok(c, await servicosDe(c).notifications.marcarLida(c.get('user'), idDaRota(c))),
  );
  app.post('/notifications/read-all', async (c) =>
    ok(c, await servicosDe(c).notifications.marcarTodasLidas(c.get('user'))),
  );
  return app;
}
