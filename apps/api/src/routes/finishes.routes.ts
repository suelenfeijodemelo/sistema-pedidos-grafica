import { Hono } from 'hono';
import { atualizarAcabamentoSchema, criarAcabamentoSchema } from '../dto/finishes.dto';
import { ok } from '../http/responses';
import { arquivoDoFormulario, idDaRota, validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/**
 * Acabamentos (Rodada 8B): cadastro só da administradora (listar,
 * criar, editar, desativar e enviar foto). A foto é pública p/ o
 * catálogo, igual à foto do produto; todo o resto exige login e o
 * serviço recusa cliente/visitante/equipe não-admin no servidor.
 */
export function rotasFinishes() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  app.get('/finishes', async (c) =>
    ok(c, { finishes: await servicosDe(c).finishes.listar(c.get('user')) }),
  );
  app.post('/finishes', async (c) =>
    ok(
      c,
      {
        finish: await servicosDe(c).finishes.criar(
          c.get('user'),
          await validarCorpo(c, criarAcabamentoSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/finishes/:id', async (c) =>
    ok(c, {
      finish: await servicosDe(c).finishes.atualizar(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarAcabamentoSchema),
      ),
    }),
  );
  app.delete('/finishes/:id', async (c) =>
    ok(c, {
      ok: true,
      finish: await servicosDe(c).finishes.excluir(c.get('user'), idDaRota(c)),
    }),
  );
  app.post('/finishes/:id/photo', async (c) =>
    ok(c, {
      finish: await servicosDe(c).finishes.enviarFoto(
        c.get('user'),
        idDaRota(c),
        await arquivoDoFormulario(c),
      ),
    }),
  );
  app.get('/finishes/:id/photo', async (c) => {
    const objeto = await servicosDe(c).finishes.baixarFoto(idDaRota(c));
    return new Response(objeto.body, {
      headers: { 'Content-Type': objeto.contentType, 'Cache-Control': 'public, max-age=86400' },
    });
  });
  return app;
}
