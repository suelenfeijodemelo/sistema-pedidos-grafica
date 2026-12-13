import type { MiddlewareHandler } from 'hono';
import type { Servicos } from '../container';
import type { Bindings } from '../env';
import { unauthorized } from '../http/errors';
import { validarToken, type TokenPayload } from '../security/auth';

export type AppVariables = { user: TokenPayload; servicos: Servicos };
export type AppEnv = { Bindings: Bindings; Variables: AppVariables };

/** Rotas públicas (sem login). Foto do produto é pública p/ o catálogo. */
const ROTAS_PUBLICAS = new Set([
  '/api/health',
  '/api/setup/status',
  '/api/setup',
  '/api/auth/login',
  '/api/auth/register-client',
]);

export const autenticacao: MiddlewareHandler<AppEnv> = async (c, next) => {
  const caminho = new URL(c.req.url).pathname;
  const fotoPublica =
    c.req.method === 'GET' &&
    (/^\/api\/products\/\d+\/photo$/.test(caminho) ||
      /^\/api\/products\/\d+\/variations\/[A-Za-z0-9_-]+\/photo$/.test(caminho));
  const aparenciaPublica = c.req.method === 'GET' && caminho === '/api/appearance';
  if (ROTAS_PUBLICAS.has(caminho) || fotoPublica || aparenciaPublica) return next();
  const token = (c.req.header('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const usuario = token ? await validarToken(token, c.env.JWT_SECRET) : null;
  if (!usuario) throw unauthorized();
  c.set('user', usuario);
  return next();
};
