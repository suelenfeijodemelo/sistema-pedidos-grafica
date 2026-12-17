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
  // Contagem leve para o sininho (polling ~60s equipe / ~120s cliente).
  app.get('/notifications/unread-count', async (c) =>
    ok(c, await servicosDe(c).notifications.contarNaoLidas(c.get('user'))),
  );
  app.patch('/notifications/:id/read', async (c) =>
    ok(c, await servicosDe(c).notifications.marcarLida(c.get('user'), idDaRota(c))),
  );
  app.post('/notifications/read-all', async (c) =>
    ok(c, await servicosDe(c).notifications.marcarTodasLidas(c.get('user'))),
  );
  // Limpar o sininho depois de ler: apaga só as já lidas do próprio
  // usuário (não lidas ficam). Rota fixa antes de /:id por clareza.
  app.delete('/notifications/read', async (c) =>
    ok(c, await servicosDe(c).notifications.limparLidas(c.get('user'))),
  );
  app.delete('/notifications/:id', async (c) =>
    ok(c, await servicosDe(c).notifications.removerLida(c.get('user'), idDaRota(c))),
  );
  return app;
}
