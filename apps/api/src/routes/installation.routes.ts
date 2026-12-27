import { Hono } from 'hono';
import { identidadeEntradaSchema } from '../dto/installation.dto';
import { ok } from '../http/responses';
import { validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/** Identidade da instalação (5A): pública mínima + configuração sensível. */
export function rotasInstallation() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();
  app.get('/installation', async (c) =>
    ok(c, { installation: await servicosDe(c).instalacao.publica() }),
  );
  app.get('/installation/settings', async (c) =>
    ok(c, await servicosDe(c).instalacao.configuracao(c.get('user'))),
  );
  app.put('/installation', async (c) =>
    ok(
      c,
      await servicosDe(c).instalacao.atualizar(
        c.get('user'),
        await validarCorpo(c, identidadeEntradaSchema),
      ),
    ),
  );
  app.get('/installation/icon.svg', async (c) =>
    c.body(await servicosDe(c).instalacao.iconeSvg(), 200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    }),
  );
  app.get('/installation/manifest.webmanifest', async (c) =>
    c.json(await servicosDe(c).instalacao.manifest(), 200, {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    }),
  );
  return app;
}
