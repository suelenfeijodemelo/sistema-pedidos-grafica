import { Hono } from 'hono';
import { atualizarStatusSchema, criarStatusSchema } from '../dto/statuses.dto';
import { ok } from '../http/responses';
import { idDaRota, validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

export function rotasStatuses() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();
  app.get('/statuses', async (c) => ok(c, { statuses: await servicosDe(c).statuses.listar() }));
  app.post('/statuses', async (c) =>
    ok(
      c,
      {
        status: await servicosDe(c).statuses.criar(
          c.get('user'),
          await validarCorpo(c, criarStatusSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/statuses/:id', async (c) =>
    ok(c, {
      status: await servicosDe(c).statuses.atualizar(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarStatusSchema),
      ),
    }),
  );
  app.delete('/statuses/:id', async (c) => {
    await servicosDe(c).statuses.excluir(c.get('user'), idDaRota(c));
    return ok(c, { ok: true });
  });
  return app;
}
