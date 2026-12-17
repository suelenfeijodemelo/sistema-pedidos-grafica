import type { MiddlewareHandler } from 'hono';
import { AppError } from '../http/errors';
import { ehRotaPublica, type AppEnv } from './auth';

/**
 * Rate limiting básico por janela fixa, em memória do isolate.
 *
 * Objetivo: um cliente com bug/loop ou tentativa de força bruta não
 * derruba o sistema para os outros 99 usuários nem queima a cota
 * gratuita (100 mil requisições/dia). Limites folgados para uso real:
 * - geral autenticado: 600 requisições/min por usuário;
 * - login/cadastro: 30/min por IP+usuário (força bruta numa conta),
 *   sem bloquear 100 pessoas da mesma rede logando juntas;
 * - códigos de e-mail (verificar/reenviar/esqueci/redefinir) e troca de
 *   senha: 10/min por IP+e-mail (ou IP+usuário logado), além das 5
 *   tentativas e do cooldown de 60s guardados no banco;
 * - polling de notificações: 120/min por usuário (a tela usa 2/min);
 * - consulta de CEP: 60/min por usuário (protege a cota do ViaCEP);
 * - vitrine pública (catálogo/aparência/fotos, sem login): 600/min por
 *   IP — folga p/ rede compartilhada (loja/NAT) carregando as fotos do
 *   carrossel, mas barra loop/scraping agressivo de um mesmo IP.
 *
 * Honestidade técnica: a memória é por isolate da Cloudflare, então o
 * limite é aproximado (não é um contador global). A camada persistente
 * do login (só falhas por conta/IP, atraso progressivo, contador no
 * banco) é o Passo 10, Rodada D — domain/login-tentativas.ts +
 * services/auth.service.ts. Este middleware continua sendo a trava de
 * rajada por minuto.
 */
interface Janela {
  inicio: number;
  contagem: number;
}
const janelas = new Map<string, Janela>();
const JANELA_MS = 60_000;

export function consumir(chave: string, limite: number, agora = Date.now()): boolean {
  const atual = janelas.get(chave);
  if (!atual || agora - atual.inicio >= JANELA_MS) {
    janelas.set(chave, { inicio: agora, contagem: 1 });
    // Limpeza ocasional para o Map não crescer sem limite no isolate.
    if (janelas.size > 5000) {
      for (const [k, v] of janelas) if (agora - v.inicio >= JANELA_MS) janelas.delete(k);
    }
    return true;
  }
  atual.contagem += 1;
  return atual.contagem <= limite;
}

export const rateLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const caminho = new URL(c.req.url).pathname;
  const ip = c.req.header('CF-Connecting-IP') ?? c.req.header('X-Forwarded-For') ?? 'local';
  const usuario = c.get('user') as { sub: number } | undefined;

  let chave: string;
  let limite: number;
  const ROTAS_CODIGO = new Set([
    '/api/auth/verify-email',
    '/api/auth/resend-verification',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
    '/api/auth/change-password',
  ]);
  if (ROTAS_CODIGO.has(caminho)) {
    // Limite baixo por IP+e-mail: adivinhar código de 6 dígitos ou
    // disparar e-mails em massa fica barrado sem afetar outras contas
    // da mesma rede. Na troca de senha (logado, sem e-mail no corpo),
    // a chave usa o id do usuário.
    let email: string;
    try {
      const corpo = (await c.req.raw.clone().json()) as { email?: string };
      email = String(corpo.email ?? '').toLowerCase();
    } catch {
      email = '';
    }
    chave = `codigo:${ip}:${email || usuario?.sub || 'sem-email'}`;
    limite = 10;
  } else if (
    caminho === '/api/auth/login' ||
    caminho === '/api/auth/register-client' ||
    caminho === '/api/setup'
  ) {
    // Por IP + usuário: força bruta numa conta é barrada, mas 100 pessoas
    // da mesma loja/rede (mesmo IP) logando juntas NÃO se bloqueiam.
    let nomeUsuario: string;
    try {
      const corpo = (await c.req.raw.clone().json()) as { username?: string };
      nomeUsuario = String(corpo.username ?? '').toLowerCase();
    } catch {
      nomeUsuario = 'sem-usuario';
    }
    chave = `auth:${ip}:${nomeUsuario}`;
    limite = 30;
  } else if (!usuario && ehRotaPublica(c.req.method, caminho)) {
    // Visitante sem login: limite por IP só da vitrine pública.
    chave = `publico:${ip}`;
    limite = 600;
  } else if (caminho.startsWith('/api/notifications')) {
    chave = `notif:${usuario?.sub ?? ip}`;
    limite = 120;
  } else if (caminho.startsWith('/api/cep/')) {
    chave = `cep:${usuario?.sub ?? ip}`;
    limite = 60;
  } else {
    chave = `geral:${usuario?.sub ?? ip}`;
    limite = 600;
  }

  if (!consumir(chave, limite)) {
    // Retry-After sai pelo tratarErro (AppError.retryAfterSeconds).
    throw new AppError('MUITAS_REQUISICOES', undefined, undefined, 30);
  }
  return next();
};

/** Limite de corpo JSON (uploads têm limite próprio de 25 MB no service). */
export const limiteCorpoJson: MiddlewareHandler<AppEnv> = async (c, next) => {
  const tipo = c.req.header('Content-Type') ?? '';
  const tamanho = Number(c.req.header('Content-Length') ?? 0);
  if (tipo.includes('application/json') && tamanho > 1_000_000) {
    throw new AppError('CORPO_MUITO_GRANDE', 'Dados enviados grandes demais (máx. 1 MB).');
  }
  return next();
};
