import { Hono } from 'hono';
import { loginSchema, registrarClienteSchema, setupSchema } from '../dto/auth.dto';
import { ok } from '../http/responses';
import { validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/** Controllers finos: validam DTO, chamam o service, devolvem o envelope. */
export function rotasAuth() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();
  app.get('/setup/status', async (c) =>
    ok(c, { needsAdmin: await servicosDe(c).auth.precisaAdmin() }),
  );
  app.post('/setup', async (c) =>
    ok(c, await servicosDe(c).auth.setup(await validarCorpo(c, setupSchema)), 201),
  );
  app.post('/auth/login', async (c) =>
    ok(c, await servicosDe(c).auth.login(await validarCorpo(c, loginSchema))),
  );
  app.post('/auth/register-client', async (c) =>
    ok(
      c,
      await servicosDe(c).auth.registrarCliente(await validarCorpo(c, registrarClienteSchema)),
      201,
    ),
  );
  app.get('/me', (c) => {
    const u = c.get('user');
    return ok(c, { user: { id: u.sub, name: u.name, role: u.role, canDelete: u.canDelete } });
  });
  return app;
}
