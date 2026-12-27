/**
 * index.ts — ponto de entrada do Worker (Cloudflare).
 * A aplicação em si fica em app.ts; aqui só exportamos para a Cloudflare:
 * - fetch: requisições HTTP (API + frontend), com ctx.waitUntil
 *   disponível para e-mail/WhatsApp fora do caminho da resposta;
 * - scheduled: Cron Trigger a cada 30 min (wrangler.toml) que reenvia
 *   as notificações externas pendentes da fila (Passo 9) e gera os
 *   avisos internos de pedido atrasado (Passo 10, Rodada A — antes
 *   isso rodava a cada poll do sininho). São 48 invocações/dia,
 *   folgado na cota gratuita da conta; no dev os canais seguem
 *   desligados e pendente vira 'nao_enviado' com o motivo, sem enviar
 *   nada real. Aviso já enviado nunca reenvia (dedupe_key +
 *   reivindicação condicional da fila) e atrasado não duplica
 *   (dedupe_key por pedido+prazo).
 */
import app from './app';
import { criarServicos } from './container';
import type { Bindings } from './env';

export default {
  fetch: (requisicao: Request, env: Bindings, ctx: ExecutionContext) =>
    app.fetch(requisicao, env, ctx),
  scheduled: (_controlador: ScheduledController, env: Bindings, ctx: ExecutionContext) => {
    const servicos = criarServicos(env);
    ctx.waitUntil(
      Promise.all([
        // Recuperação antes da fila: enfileira e já tenta enviar no
        // mesmo Cron quando está dentro da janela seg–sáb 8h–18h.
        servicos.recuperacao
          .processarCron()
          .catch((erro) => console.error('Falha no Cron de recuperação', erro))
          .then(() => servicos.notificacoesExternas.processarPendentes(10)),
        servicos.notifications.gerarAtrasados(),
        // Webhooks (4C): entregas pendentes/retry no mesmo Cron.
        servicos.integracoes
          .processarPendentes(10)
          .catch((erro) => console.error('Falha no Cron de webhooks', erro)),
        // Rodada D: contadores de falha de login expirados saem da
        // tabela (não cresce sem limite).
        servicos.auth.limparTentativasLoginExpiradas(),
        // Heartbeat do central (5D): desligado por padrão; ligado,
        // manda só metadado assinado e falha não derruba o Cron.
        servicos.centralHeartbeat.enviarSeLigado().catch(() => false),
      ]).then(() => undefined),
    );
  },
};
