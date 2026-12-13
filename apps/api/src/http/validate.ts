import type { Context } from 'hono';
import type { ZodType } from 'zod';
import { badRequest, ValidationError } from './errors';

/** Valida corpo/query com Zod e devolve o DTO tipado (ou 400 padronizado). */
export async function validarCorpo<T>(c: Context, schema: ZodType<T>): Promise<T> {
  const corpo = await c.req.json().catch(() => null);
  const resultado = schema.safeParse(corpo);
  if (!resultado.success) {
    throw badRequest(
      'Dados inválidos.',
      resultado.error.issues.map((i) => ({
        campo: i.path.join('.'),
        mensagem: i.message,
      })),
    );
  }
  return resultado.data;
}

export function validarQuery<T>(c: Context, schema: ZodType<T>): T {
  const resultado = schema.safeParse(c.req.query());
  if (!resultado.success) {
    throw badRequest(
      'Parâmetros inválidos.',
      resultado.error.issues.map((i) => ({
        campo: i.path.join('.'),
        mensagem: i.message,
      })),
    );
  }
  return resultado.data;
}

export function idDaRota(c: Context, nome = 'id'): number {
  const id = Number(c.req.param(nome));
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Identificador inválido.');
  return id;
}

export async function arquivoDoFormulario(c: Context): Promise<File> {
  const formulario = await c.req.formData().catch(() => null);
  const arquivo = formulario?.get('arquivo');
  if (!arquivo || typeof arquivo === 'string')
    throw new ValidationError(undefined, undefined, 'ARQUIVO_AUSENTE');
  return arquivo;
}
