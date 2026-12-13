import { z } from 'zod';
import type { products } from '../db/schema';
import type { ColorOption, SizeOption } from '../domain/catalogo';

const sizeOption = z.object({ label: z.string().min(1), factor: z.number().positive() });
const colorOption = z.object({
  colors: z.number().int().min(1).max(4),
  factor: z.number().positive(),
});

export const criarProdutoSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do produto.'),
  category: z.string().trim().max(80).optional(),
  description: z.string().max(500).optional(),
  basePriceCents: z.number().int().min(0).default(0),
  sizes: z.array(sizeOption).max(20).optional(),
  colorOptions: z.array(colorOption).max(4).optional(),
});
export const atualizarProdutoSchema = criarProdutoSchema.partial().extend({
  active: z.boolean().optional(),
});
export type CriarProdutoDto = z.infer<typeof criarProdutoSchema>;
export type AtualizarProdutoDto = z.infer<typeof atualizarProdutoSchema>;

/** DTO de saída: sem chaves internas do R2 (photoKey/templateKey). */
export interface ProdutoDto {
  id: number;
  name: string;
  category: string;
  description: string;
  basePriceCents: number;
  sizes: SizeOption[];
  colorOptions: ColorOption[];
  photoUrl: string | null;
  hasTemplate: boolean;
  templateName: string | null;
  active: boolean;
  simulated: boolean;
  createdAt: string;
}
export function produtoDto(p: typeof products.$inferSelect): ProdutoDto {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    description: p.description,
    basePriceCents: p.basePriceCents,
    sizes: JSON.parse(p.sizes) as SizeOption[],
    colorOptions: JSON.parse(p.colorOptions) as ColorOption[],
    photoUrl: p.photoKey ? `/api/products/${p.id}/photo` : null,
    hasTemplate: Boolean(p.templateKey),
    templateName: p.templateName,
    active: p.active === 1,
    simulated: p.simulated === 1,
    createdAt: p.createdAt,
  };
}
