import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { criarServicos } from './container';
import { ok, tratarErro } from './http/responses';
import { servirFrontend } from './http/static-assets';
import { autenticacao, type AppEnv } from './middleware/auth';
import { rotasAuth } from './routes/auth.routes';
import { rotasOrders } from './routes/orders.routes';
import { rotasProducts } from './routes/products.routes';
import { rotasFinishes } from './routes/finishes.routes';
import { rotasStatuses } from './routes/statuses.routes';
import { rotasUsers } from './routes/users.routes';
import { rotasConfig } from './routes/config.routes';
import { rotasNotifications } from './routes/notifications.routes';
import { rotasCep } from './routes/cep.routes';
import { rotasDados } from './routes/dados.routes';
import { rotasIntegracoes } from './routes/integracoes.routes';
import { rotasInstallation } from './routes/installation.routes';
import { rotasLicense } from './routes/license.routes';
import { rotasOperation } from './routes/operation.routes';
import { limiteCorpoJson, rateLimit } from './middleware/rate-limit';
import { SCHEMA_SISTEMA } from '@cardgraf/regras/identidade';

/**
 * Monta a aplicação: API REST em /api/* + frontend compilado no restante.
 * Camadas: routes (controllers finos) -> services (regras de negócio)
 * -> repositories (acesso a dados), com DTOs validados na borda.
 * Ver README.md e AGENTS.md.
 */
const app = new Hono<AppEnv>();

app.use('/api/*', cors());
// Injeção de dependências: services criados por requisição a partir dos
// bindings da Cloudflare (banco D1, arquivos R2, segredo JWT).
app.use('/api/*', async (c, next) => {
  // Passo 9: e-mail/WhatsApp rodam com ctx.waitUntil, depois da
  // resposta — registrar pedido não espera o provedor. Sem contexto
  // de execução (servidor local/testes), o envio segue inline.
  let agendarPosResposta: ((tarefa: Promise<void>) => void) | undefined;
  try {
    const ctx = c.executionCtx;
    agendarPosResposta = (tarefa) => ctx.waitUntil(tarefa);
  } catch {
    agendarPosResposta = undefined;
  }
  c.set('servicos', criarServicos(c.env, agendarPosResposta));
  return next();
});
app.use('/api/*', limiteCorpoJson);
app.use('/api/*', autenticacao);
// Rate limit depois da autenticação: limite por usuário logado (e por IP
// no login), para um cliente em loop não derrubar os outros.
app.use('/api/*', rateLimit);
app.onError((erro, c) => tratarErro(erro, c));

app.get('/api/health', async (c) => {
  const identidade = await c.get('servicos').instalacao.publica();
  // 5B: versão/schema públicos p/ conferir atualização por instalação,
  // sem expor dado comercial nem segredo.
  return ok(c, {
    ok: true,
    app: identidade.shortName,
    systemVersion: identidade.systemVersion,
    schemaVersion: SCHEMA_SISTEMA,
    installationId: identidade.installationId,
    centralHeartbeatEnabled: c.get('servicos').centralHeartbeat.enabled,
  });
});
app.route('/api', rotasAuth());
app.route('/api', rotasUsers());
app.route('/api', rotasProducts());
app.route('/api', rotasFinishes());
app.route('/api', rotasStatuses());
app.route('/api', rotasOrders());
app.route('/api', rotasConfig());
app.route('/api', rotasNotifications());
// CEP autenticado (fora das rotas públicas) + rate limit próprio.
app.route('/api', rotasCep());
app.route('/api', rotasDados());
app.route('/api', rotasIntegracoes());
app.route('/api', rotasInstallation());
app.route('/api', rotasLicense());
app.route('/api', rotasOperation());

app.all('/api/*', (c) =>
  c.json({ codigo: 'NAO_ENCONTRADO', mensagem: 'Rota não encontrada.' }, 404),
);
// Qualquer rota fora de /api devolve o frontend React compilado, com o
// Content-Type corrigido pela extensão (sem isso o navegador baixa o
// index.html em vez de abrir o site — ver http/static-assets.ts).
// Na Cloudflare (Passo 10, Rodada B) o Worker só é chamado antes dos
// assets em /api/*: a tela é servida na borda com _headers e esta
// rota vira a segunda camada (servidor local/testes).
app.all('*', (c) => servirFrontend(c.env.ASSETS, c.req.raw));

export default app;
