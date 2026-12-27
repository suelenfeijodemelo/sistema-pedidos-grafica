import { Hono } from 'hono';
import {
  confirmarImportacaoProdutosSchema,
  exportacaoPeriodoQuerySchema,
  exportacaoProdutosQuerySchema,
  feedOlxConfigSchema,
  feedOlxExportSchema,
  importarProdutosSchema,
} from '../dto/dados.dto';
import { ok } from '../http/responses';
import { validarCorpo, validarQuery } from '../http/validate';
import type { AppEnv } from '../middleware/auth';
import type { ArquivoExportado } from '../services/dados.service';

/**
 * Exportação/importação e feed OLX (Fase 4, Rodadas 4B/4D). Download protegido:
 * sem login 401, sem `dados.exportar` 403 — nenhum link público.
 * Importação exige `dados.importar` e confirmação do mesmo arquivo.
 */
export function rotasDados() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  const baixar = (arquivo: ArquivoExportado) =>
    new Response(arquivo.conteudo, {
      headers: {
        'Content-Type': arquivo.tipo,
        'Content-Disposition': `attachment; filename="${arquivo.nome}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });

  app.get('/data/exports/products', async (c) => {
    const query = validarQuery(c, exportacaoProdutosQuerySchema);
    return baixar(await servicosDe(c).dados.exportarProdutos(c.get('user'), query.format));
  });
  app.get('/data/exports/orders', async (c) => {
    const query = validarQuery(c, exportacaoPeriodoQuerySchema);
    return baixar(await servicosDe(c).dados.exportarPedidos(c.get('user'), query));
  });
  app.get('/data/exports/customers', async (c) => {
    const query = validarQuery(c, exportacaoPeriodoQuerySchema);
    return baixar(await servicosDe(c).dados.exportarClientes(c.get('user'), query));
  });
  app.get('/data/marketplace/olx/preview', async (c) =>
    ok(c, {
      preview: await servicosDe(c).dados.previaFeedOlx(
        c.get('user'),
        new URL(c.req.url).origin,
      ),
    }),
  );
  app.put('/data/marketplace/olx/config', async (c) =>
    ok(c, {
      preview: await servicosDe(c).dados.salvarConfigFeedOlx(
        c.get('user'),
        await validarCorpo(c, feedOlxConfigSchema),
        new URL(c.req.url).origin,
      ),
    }),
  );
  app.post('/data/marketplace/olx/export', async (c) =>
    baixar(
      await servicosDe(c).dados.exportarFeedOlx(
        c.get('user'),
        await validarCorpo(c, feedOlxExportSchema),
        new URL(c.req.url).origin,
      ),
    ),
  );
  app.get('/data/history', async (c) =>
    ok(c, { history: await servicosDe(c).dados.historico(c.get('user')) }),
  );
  app.post('/data/imports/products/preview', async (c) =>
    ok(c, {
      preview: await servicosDe(c).dados.previaImportacaoProdutos(
        c.get('user'),
        await validarCorpo(c, importarProdutosSchema),
      ),
    }),
  );
  app.post('/data/imports/products/confirm', async (c) =>
    ok(c, {
      result: await servicosDe(c).dados.confirmarImportacaoProdutos(
        c.get('user'),
        await validarCorpo(c, confirmarImportacaoProdutosSchema),
      ),
    }),
  );
  return app;
}
