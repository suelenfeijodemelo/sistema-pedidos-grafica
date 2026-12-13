import { Hono } from 'hono';
import { atualizarUsuarioSchema, criarUsuarioSchema } from '../dto/users.dto';
import { ok } from '../http/responses';
import { idDaRota, validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

export function rotasUsers() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();
  app.get('/users', async (c) => ok(c, { users: await servicosDe(c).users.listar(c.get('user')) }));
  app.post('/users', async (c) =>
    ok(
      c,
      {
        user: await servicosDe(c).users.criar(
          c.get('user'),
          await validarCorpo(c, criarUsuarioSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/users/:id', async (c) => {
    await servicosDe(c).users.atualizar(
      c.get('user'),
      idDaRota(c),
      await validarCorpo(c, atualizarUsuarioSchema),
    );
    return ok(c, { ok: true });
  });
  app.delete('/users/:id', async (c) => {
    await servicosDe(c).users.excluir(c.get('user'), idDaRota(c));
    return ok(c, { ok: true });
  });
  return app;
}
