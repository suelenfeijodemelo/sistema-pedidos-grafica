import { z } from 'zod';

/** Paginação padrão das listagens: ?page=1&limit=50 (máx. 100 — teto p/ não sobrecarregar com muitos usuários). */
export const paginacaoSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type Paginacao = z.infer<typeof paginacaoSchema>;

export function metaPaginacao(p: Paginacao, total: number) {
  return {
    page: p.page,
    limit: p.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / p.limit)),
  };
}
