import { Hono } from 'hono';
import {
  atualizarWebhookSchema,
  criarChaveApiSchema,
  criarWebhookSchema,
} from '../dto/integracoes.dto';
import { ok } from '../http/responses';
import { idDaRota, validarCorpo } from '../http/validate';
import type { AppEnv } from '../middleware/auth';

/**
 * Integrações (Fase 4, Rodada 4C). Gestão só administradora
 * (`integracoes.gerenciar`, sensível). Leituras /data/* aceitam
 * somente X-Api-Key com escopo — sem login de pessoa e sem escrita.
 */
export function rotasIntegracoes() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  app.get('/integrations', async (c) =>
    ok(c, await servicosDe(c).integracoes.listar(c.get('user'))),
  );
  app.post('/integrations/webhooks', async (c) => {
    servicosDe(c).integracoes.exigirAdmin(c.get('user'));
    return ok(
      c,
      await servicosDe(c).integracoes.criarWebhook(
        c.get('user'),
        await validarCorpo(c, criarWebhookSchema),
      ),
      201,
    );
  });
  app.patch('/integrations/webhooks/:id', async (c) => {
    servicosDe(c).integracoes.exigirAdmin(c.get('user'));
    return ok(
      c,
      await servicosDe(c).integracoes.atualizarWebhook(
        c.get('user'),
        idDaRota(c),
        await validarCorpo(c, atualizarWebhookSchema),
      ),
    );
  });
  app.delete('/integrations/webhooks/:id', async (c) =>
    ok(c, await servicosDe(c).integracoes.excluirWebhook(c.get('user'), idDaRota(c))),
  );
  app.post('/integrations/webhook-deliveries/:id/resend', async (c) =>
    ok(c, await servicosDe(c).integracoes.reenviarEntrega(c.get('user'), idDaRota(c))),
  );
  app.post('/integrations/api-keys', async (c) => {
    servicosDe(c).integracoes.exigirAdmin(c.get('user'));
    return ok(
      c,
      await servicosDe(c).integracoes.criarChave(
        c.get('user'),
        await validarCorpo(c, criarChaveApiSchema),
      ),
      201,
    );
  });
  app.delete('/integrations/api-keys/:id', async (c) =>
    ok(c, await servicosDe(c).integracoes.revogarChave(c.get('user'), idDaRota(c))),
  );

  // Somente leitura por chave de API (escopo conferido no service).
  app.get('/integrations/data/products', async (c) =>
    ok(c, await servicosDe(c).integracoes.lerProdutos(c.req.header('X-Api-Key'))),
  );
  app.get('/integrations/data/orders', async (c) =>
    ok(c, await servicosDe(c).integracoes.lerPedidos(c.req.header('X-Api-Key'))),
  );
  app.get('/integrations/data/customers', async (c) =>
    ok(c, await servicosDe(c).integracoes.lerClientes(c.req.header('X-Api-Key'))),
  );
  return app;
}
