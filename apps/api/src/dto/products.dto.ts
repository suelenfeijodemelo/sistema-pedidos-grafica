import { z } from 'zod';
import type { products } from '../db/schema';
import type { ColorOption, ProductVariation, SizeOption } from '../domain/catalogo';

const sizeOption = z.object({
  label: z.string().min(1).max(40),
  factor: z.number().positive().max(100),
  description: z.string().max(500).optional(),
  productionDays: z.number().int().min(0).max(365).nullable().optional(),
});
const colorOption = z.object({
  colors: z.number().int().min(1).max(4),
  factor: z.number().positive().max(100),
  description: z.string().max(500).optional(),
  productionDays: z.number().int().min(0).max(365).nullable().optional(),
});
export const variationSchema = z.object({
  id: z.string().min(1).max(60),
  label: z.string().trim().min(1, 'Informe o nome da variação.').max(80),
  description: z.string().max(500).optional().default(''),
  productionDays: z.number().int().min(0).max(365).nullable().optional(),
  factor: z.number().positive().max(100).optional(),
});

// Cobrança por unidade ou por m² (banner/adesivo: largura × altura).
export const pricingModeSchema = z.enum(['unidade', 'm2']);
const camposM2 = {
  pricingMode: pricingModeSchema.optional(),
  pricePerM2Cents: z.number().int().min(0).optional(),
  supportsCut: z.boolean().optional(),
  cutExtraPerM2Cents: z.number().int().min(0).optional(),
};
// Criação de arte do produto (Rodada 5): centavos, nunca negativo;
// 0 = arte grátis. Ausente no cadastro = padrão R$ 40,00 no serviço.
const campoArte = {
  artFeeCents: z
    .number({ message: 'Informe o valor da criação de arte.' })
    .int('Informe o valor da criação de arte em centavos inteiros.')
    .min(0, 'O valor da criação de arte não pode ser negativo.')
    .max(100_000_000, 'O valor da criação de arte está alto demais.')
    .optional(),
};

export const criarProdutoSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do produto.'),
  category: z.string().trim().max(80).optional(),
  description: z.string().max(500).optional(),
  basePriceCents: z.number().int().min(0).default(0),
  sizes: z.array(sizeOption).max(20).optional(),
  colorOptions: z.array(colorOption).max(4).optional(),
  productionDays: z.number().int().min(0).max(365).optional(),
  variations: z.array(variationSchema).max(50).optional(),
  ...camposM2,
  ...campoArte,
});
// Sem .default() aqui: editar um campo não pode zerar os outros.
export const atualizarProdutoSchema = z.object({
  name: z.string().trim().min(1).optional(),
  category: z.string().trim().max(80).optional(),
  description: z.string().max(500).optional(),
  basePriceCents: z.number().int().min(0).optional(),
  sizes: z.array(sizeOption).max(20).optional(),
  colorOptions: z.array(colorOption).max(4).optional(),
  productionDays: z.number().int().min(0).max(365).optional(),
  variations: z.array(variationSchema).max(50).optional(),
  ...camposM2,
  ...campoArte,
  active: z.boolean().optional(),
});
export type CriarProdutoDto = z.infer<typeof criarProdutoSchema>;
export type AtualizarProdutoDto = z.infer<typeof atualizarProdutoSchema>;

export interface VariacaoDto {
  id: string;
  label: string;
  description: string;
  photoUrl: string | null;
  productionDays: number | null;
  factor: number;
}

/** DTO de saída: sem chaves internas do R2 (photoKey/templateKey). */
export interface ProdutoDto {
  id: number;
  name: string;
  category: string;
  description: string;
  basePriceCents: number;
  sizes: SizeOption[];
  colorOptions: ColorOption[];
  productionDays: number;
  variations: VariacaoDto[];
  /** 'unidade' ou 'm2' (banner/adesivo: largura × altura × preço do m²). */
  pricingMode: 'unidade' | 'm2';
  pricePerM2Cents: number;
  /** Adesivo: oferece com/sem recorte (+ adicional por m²). */
  supportsCut: boolean;
  cutExtraPerM2Cents: number;
  /** Criação de arte deste produto (centavos; 0 = grátis). */
  artFeeCents: number;
  photoUrl: string | null;
  hasTemplate: boolean;
  templateName: string | null;
  active: boolean;
  simulated: boolean;
  createdAt: string;
}

export function parseVariations(raw: string | null | undefined): ProductVariation[] {
  try {
    const lista = JSON.parse(raw || '[]') as ProductVariation[];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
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
    productionDays: p.productionDays ?? 7,
    variations: parseVariations(p.variations).map((v) => ({
      id: v.id,
      label: v.label,
      description: v.description ?? '',
      photoUrl: v.photoKey ? `/api/products/${p.id}/variations/${v.id}/photo` : null,
      productionDays: v.productionDays ?? null,
      factor: v.factor ?? 1,
    })),
    pricingMode: p.pricingMode === 'm2' ? 'm2' : 'unidade',
    pricePerM2Cents: p.pricePerM2Cents ?? 0,
    supportsCut: p.supportsCut === 1,
    cutExtraPerM2Cents: p.cutExtraPerM2Cents ?? 2000,
    artFeeCents: p.artFeeCents ?? 4000,
    photoUrl: p.photoKey ? `/api/products/${p.id}/photo` : null,
    hasTemplate: Boolean(p.templateKey),
    templateName: p.templateName,
    active: p.active === 1,
    simulated: false, // tarja "simulado" retirada na Fase 2
    createdAt: p.createdAt,
  };
}

/**
 * DTO da vitrine pública (visitante sem login): só o que o catálogo e o
 * carrossel de boas-vindas mostram. Sem gabarito (hasTemplate/templateName),
 * sem campos internos de controle (simulated/createdAt); `active`
 * vai porque a vitrine precisa marcar "Indisponível" (Fase 1, Rodada 3) e, como no
 * DTO completo, nunca photoKey/templateKey.
 */
export type ProdutoPublicoDto = Omit<
  ProdutoDto,
  'hasTemplate' | 'templateName' | 'simulated' | 'createdAt'
>;

export function produtoPublicoDto(p: typeof products.$inferSelect): ProdutoPublicoDto {
  const completo = produtoDto(p);
  return {
    id: completo.id,
    name: completo.name,
    category: completo.category,
    description: completo.description,
    basePriceCents: completo.basePriceCents,
    sizes: completo.sizes,
    colorOptions: completo.colorOptions,
    productionDays: completo.productionDays,
    variations: completo.variations,
    pricingMode: completo.pricingMode,
    pricePerM2Cents: completo.pricePerM2Cents,
    supportsCut: completo.supportsCut,
    cutExtraPerM2Cents: completo.cutExtraPerM2Cents,
    artFeeCents: completo.artFeeCents,
    photoUrl: completo.photoUrl,
    active: completo.active,
  };
}
