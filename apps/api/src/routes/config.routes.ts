import { Hono } from 'hono';
import {
  aparenciaSchema,
  atualizarClienteSchema,
  clienteSchema,
  atualizarPontoRetiradaSchema,
  pontoRetiradaSchema,
} from '../dto/config.dto';
import { ok } from '../http/responses';
import { idDaRota, validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/** Personalização do dashboard/banners, pontos de retirada e clientes. */
export function rotasConfig() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  app.get('/appearance', async (c) => {
    // Aparência muda raramente: cache curto alivia o banco com muita gente.
    c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return ok(c, { appearance: await servicosDe(c).config.aparencia() });
  });
  app.put('/appearance', async (c) =>
    ok(c, {
      appearance: await servicosDe(c).config.salvarAparencia(
        c.get('user'),
        await validarCorpo(c, aparenciaSchema),
      ),
    }),
  );

  app.get('/pickup-points', async (c) => {
    const todos = c.req.query('todos') === '1' && c.get('user').role === 'admin';
    return ok(c, { pickupPoints: await servicosDe(c).config.listarPontosRetirada(!todos) });
  });
  app.post('/pickup-points', async (c) =>
    ok(
      c,
      {
        pickupPoint: await servicosDe(c).config.criarPontoRetirada(
          c.get('user'),
          await validarCorpo(c, pontoRetiradaSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/pickup-points/:id', async (c) =>
    ok(c, {
      pickupPoint: await servicosDe(c).config.atualizarPontoRetirada(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarPontoRetiradaSchema),
      ),
    }),
  );
  app.delete('/pickup-points/:id', async (c) => {
    await servicosDe(c).config.excluirPontoRetirada(c.get('user'), idDaRota(c));
    return ok(c, { ok: true });
  });

  app.get('/customers', async (c) =>
    ok(c, { customers: await servicosDe(c).config.clientes(c.get('user')) }),
  );
  app.get('/customers/:id', async (c) =>
    ok(c, { customer: await servicosDe(c).config.cliente(c.get('user'), idDaRota(c)) }),
  );
  app.post('/customers', async (c) =>
    ok(
      c,
      {
        customer: await servicosDe(c).config.criarCliente(
          c.get('user'),
          await validarCorpo(c, clienteSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/customers/:id', async (c) =>
    ok(c, {
      customer: await servicosDe(c).config.atualizarCliente(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarClienteSchema),
      ),
    }),
  );
  return app;
}
