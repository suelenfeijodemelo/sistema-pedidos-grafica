import { Hono } from 'hono';
import {
  aceitarLgpdSchema,
  atualizarMeuPerfilSchema,
  loginSchema,
  registrarClienteSchema,
  setupSchema,
} from '../dto/auth.dto';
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
  app.get('/me', async (c) => ok(c, { user: await servicosDe(c).auth.meuPerfil(c.get('user')) }));
  app.patch('/me', async (c) =>
    ok(c, {
      user: await servicosDe(c).auth.atualizarMeuPerfil(
        c.get('user'),
        await validarCorpo(c, atualizarMeuPerfilSchema),
      ),
    }),
  );
  app.post('/me/lgpd-accept', async (c) => {
    const dto = await validarCorpo(c, aceitarLgpdSchema).catch(() => ({ version: undefined }));
    return ok(c, await servicosDe(c).auth.aceitarLgpd(c.get('user'), dto.version));
  });
  return app;
}
