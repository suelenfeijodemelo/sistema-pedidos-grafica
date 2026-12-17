import type { Context } from 'hono';
import { AppError } from './errors';

/**
 * Envelope padrão da API REST:
 *   sucesso: { data: ... }                 (+ meta, em listagens paginadas)
 *   erro:    { codigo, mensagem, detalhes? }
 * Nunca devolve stack trace nem dados sensíveis ao cliente.
 */
export function ok<T>(
  c: Context,
  data: T,
  status: 200 | 201 = 200,
  meta?: Record<string, unknown>,
) {
  return c.json(meta ? { data, meta } : { data }, status);
}

export function tratarErro(erro: unknown, c: Context) {
  const contexto = `${c.req.method} ${new URL(c.req.url).pathname}`;
  if (erro instanceof AppError) {
    // Log interno com contexto (sem corpo da requisição nem segredos).
    console.warn(`[api] ${contexto} -> ${erro.httpStatus} ${erro.codigo}: ${erro.message}`);
    if (erro.retryAfterSeconds !== undefined) {
      c.header('Retry-After', String(Math.max(1, Math.ceil(erro.retryAfterSeconds))));
    }
    return c.json(
      {
        codigo: erro.codigo,
        mensagem: erro.message,
        ...(erro.detalhes !== undefined ? { detalhes: erro.detalhes } : {}),
      },
      erro.httpStatus as 400,
    );
  }
  console.error(`[api] ${contexto} -> erro inesperado:`, erro);
  return c.json({ codigo: 'ERRO_INTERNO', mensagem: 'Algo deu errado. Tente novamente.' }, 500);
}
