import { Hono } from 'hono';
import { atualizarProdutoSchema, criarProdutoSchema } from '../dto/products.dto';
import { ok } from '../http/responses';
import { arquivoDoFormulario, idDaRota, validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

export function rotasProducts() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  app.get('/products', async (c) => {
    // Rota pública de leitura (vitrine do visitante): sem login devolve o
    // DTO público (sem gabarito/dados internos); logado, o DTO completo
    // que a equipe/cliente já usava. Escrever continua exigindo login.
    const usuario = c.get('user') as unknown;
    const products = usuario
      ? await servicosDe(c).products.listar(c.get('user'))
      : await servicosDe(c).products.listarPublico();
    // Catálogo muda pouco: cache curto acelera a abertura (público só na
    // vitrine; o DTO completo logado fica em cache privado do navegador).
    c.header(
      'Cache-Control',
      usuario
        ? 'private, max-age=30, stale-while-revalidate=120'
        : 'public, max-age=30, stale-while-revalidate=120',
    );
    return ok(c, { products });
  });
  app.post('/products', async (c) =>
    ok(
      c,
      {
        product: await servicosDe(c).products.criar(
          c.get('user'),
          await validarCorpo(c, criarProdutoSchema),
        ),
      },
      201,
    ),
  );
  app.patch('/products/:id', async (c) =>
    ok(c, {
      product: await servicosDe(c).products.atualizar(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarProdutoSchema),
      ),
    }),
  );
  app.delete('/products/:id', async (c) => {
    await servicosDe(c).products.excluir(c.get('user'), idDaRota(c));
    return ok(c, { ok: true });
  });
  app.post('/products/:id/photo', async (c) =>
    ok(c, {
      product: await servicosDe(c).products.enviarFotoOuGabarito(
        c.get('user'),
        idDaRota(c),
        'photo',
        await arquivoDoFormulario(c),
      ),
    }),
  );
  app.post('/products/:id/template', async (c) =>
    ok(c, {
      product: await servicosDe(c).products.enviarFotoOuGabarito(
        c.get('user'),
        idDaRota(c),
        'template',
        await arquivoDoFormulario(c),
      ),
    }),
  );

  app.post('/products/:id/variations/:variationId/photo', async (c) =>
    ok(c, {
      product: await servicosDe(c).products.enviarFotoVariacao(
        c.get('user'),
        idDaRota(c),
        c.req.param('variationId'),
        await arquivoDoFormulario(c),
      ),
    }),
  );
  app.get('/products/:id/variations/:variationId/photo', async (c) => {
    const objeto = await servicosDe(c).products.baixarFotoVariacao(
      idDaRota(c),
      c.req.param('variationId'),
    );
    return new Response(objeto.body, {
      headers: { 'Content-Type': objeto.contentType, 'Cache-Control': 'public, max-age=86400' },
    });
  });
  app.get('/products/:id/photo', async (c) => {
    const objeto = await servicosDe(c).products.baixarFoto(idDaRota(c));
    return new Response(objeto.body, {
      headers: { 'Content-Type': objeto.contentType, 'Cache-Control': 'public, max-age=86400' },
    });
  });
  app.get('/products/:id/template', async (c) => {
    const objeto = await servicosDe(c).products.baixarGabarito(c.get('user'), idDaRota(c));
    return new Response(objeto.body, {
      headers: {
        'Content-Type': objeto.contentType,
        'Content-Disposition': `attachment; filename="${objeto.fileName}"`,
      },
    });
  });
  return app;
}
