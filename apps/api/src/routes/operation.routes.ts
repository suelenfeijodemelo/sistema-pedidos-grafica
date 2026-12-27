import { Hono } from 'hono';
import {
  atualizarSaidaSchema,
  conferirSuporteSchema,
  criarSuporteSchema,
  iniciarSaidaSchema,
} from '../dto/operation.dto';
import { ok } from '../http/responses';
import { validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/** Operação/LGPD/suporte/saída (5E): só administradora, exceto conferir código. */
export function rotasOperation() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();
  app.get('/operation', async (c) => ok(c, await servicosDe(c).operacao.status(c.get('user'))));
  app.post('/operation/support-grants', async (c) =>
    ok(
      c,
      await servicosDe(c).operacao.criarSuporte(
        c.get('user'),
        await validarCorpo(c, criarSuporteSchema),
      ),
    ),
  );
  app.post('/operation/support-grants/:id/revoke', async (c) =>
    ok(c, await servicosDe(c).operacao.revogarSuporte(c.get('user'), Number(c.req.param('id')))),
  );
  app.post('/operation/support-access/check', async (c) => {
    const dto = await validarCorpo(c, conferirSuporteSchema);
    return ok(c, await servicosDe(c).operacao.conferirSuporte(dto.code));
  });
  app.post('/operation/exit/start', async (c) => {
    const dto = await validarCorpo(c, iniciarSaidaSchema);
    return ok(
      c,
      await servicosDe(c).operacao.iniciarSaida(c.get('user'), dto.reason, dto.downloadDays),
    );
  });
  app.post('/operation/exit/export', async (c) => {
    const arquivo = await servicosDe(c).operacao.exportarSaida(c.get('user'));
    return new Response(arquivo.conteudo, {
      headers: {
        'Content-Type': arquivo.tipo,
        'Content-Disposition': `attachment; filename="${arquivo.nome}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
  app.post('/operation/exit/update', async (c) => {
    const dto = await validarCorpo(c, atualizarSaidaSchema);
    return ok(
      c,
      await servicosDe(c).operacao.atualizarSaida(
        c.get('user'),
        dto.checklist,
        dto.confirmDeletion,
      ),
    );
  });
  return app;
}
