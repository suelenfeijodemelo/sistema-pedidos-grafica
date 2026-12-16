/**
 * index.ts — ponto de entrada do Worker (Cloudflare).
 * A aplicação em si fica em app.ts; aqui só exportamos para a Cloudflare:
 * - fetch: requisições HTTP (API + frontend), com ctx.waitUntil
 *   disponível para e-mail/WhatsApp fora do caminho da resposta;
 * - scheduled: Cron Trigger a cada 30 min (wrangler.toml) que reenvia
 *   as notificações externas pendentes da fila (Passo 9). São 48
 *   invocações/dia, folgado na cota gratuita da conta; no dev os
 *   canais seguem desligados e pendente vira 'nao_enviado' com o
 *   motivo, sem enviar nada real. Aviso já enviado nunca reenvia
 *   (dedupe_key + reivindicação condicional da fila).
 */
import app from './app';
import { criarServicos } from './container';
import type { Bindings } from './env';

export default {
  fetch: (requisicao: Request, env: Bindings, ctx: ExecutionContext) =>
    app.fetch(requisicao, env, ctx),
  scheduled: (_controlador: ScheduledController, env: Bindings, ctx: ExecutionContext) => {
    ctx.waitUntil(criarServicos(env).notificacoesExternas.processarPendentes(10));
  },
};
