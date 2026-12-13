import { Hono } from 'hono';
import { ok } from '../http/responses';
import type { AppEnv } from '../middleware/auth';

/**
 * GET /api/cep/:cep — endereço pelo CEP (ViaCEP no servidor, com
 * BrasilAPI de reserva se o ViaCEP falhar; ver services/cep.service).
 * Autenticada pelo middleware global de app.ts (não está nas rotas
 * públicas) e com rate limit próprio por usuário (middleware/rate-limit).
 * Sucesso: { data: { cep, logradouro, bairro, cidade, uf, complemento } }.
 * Erros: CEP_INVALIDO 400 · CEP_NAO_ENCONTRADO 404 · CEP_INDISPONIVEL 502.
 */
export function rotasCep() {
  const servicosDe = (c: { get: (k: 'servicos') => import('../container').Servicos }) =>
    c.get('servicos');
  const app = new Hono<AppEnv>();

  app.get('/cep/:cep', async (c) => ok(c, await servicosDe(c).cep.consultar(c.req.param('cep'))));
  return app;
}
