import { Hono } from 'hono';
import { importarLicencaSchema } from '../dto/license.dto';
import { ok } from '../http/responses';
import { validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/** Plano e licença local (5C): só administradora, sem rede central. */
export function rotasLicense() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) => c.get('servicos');
  const app = new Hono<AppEnv>();
  app.get('/license', async (c) => ok(c, await servicosDe(c).licenca.status(c.get('user'))));
  app.post('/license/import', async (c) => {
    const dto = await validarCorpo(c, importarLicencaSchema);
    return ok(c, await servicosDe(c).licenca.importar(c.get('user'), dto.token));
  });
  return app;
}
