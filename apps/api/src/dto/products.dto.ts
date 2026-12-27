import { z } from 'zod';
import type { productPriceTiers, products } from '../db/schema';
import type { ColorOption, ProductVariation, SizeOption } from '../domain/catalogo';
import {
  productFinishOptionDto,
  vinculoAcabamentoProdutoSchema,
  type ProductFinishOptionDto,
} from './finishes.dto';
import type { VinculoComAcabamentoRegistro } from '../repositories/finishes.repository';

export type { FinishDto, ProductFinishOptionDto } from './finishes.dto';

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
const dataVigencia = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data da vigência no formato AAAA-MM-DD.')
  .nullable()
  .optional();
/** Faixa de preço por quantidade (Rodada 8A): percentual, nunca preço fixo. */
export const faixaPrecoSchema = z.object({
  id: z.number().int().positive().optional(),
  variationId: z.string().trim().max(60).nullable().optional().default(''),
  minQuantity: z
    .number({ message: 'Informe a quantidade a partir da qual a faixa vale.' })
    .int('A quantidade da faixa precisa ser um número inteiro.')
    .min(1, 'A quantidade da faixa precisa ser pelo menos 1.')
    .max(1_000_000, 'A quantidade da faixa está alta demais.'),
  discountPercentX100: z
    .number({ message: 'Informe o percentual de desconto da faixa.' })
    .int('Informe o percentual da faixa em centésimos inteiros.')
    .min(0, 'O percentual de desconto da faixa não pode ser negativo.')
    .max(9000, 'O percentual de desconto da faixa pode ser no máximo 90%.'),
  active: z.boolean().optional().default(true),
  startsOn: dataVigencia,
  endsOn: dataVigencia,
});
export type FaixaPrecoDtoEntrada = z.infer<typeof faixaPrecoSchema>;
const camposFaixasArea = {
  minAreaM2X10000: z
    .number()
    .int('Informe a área mínima em centésimos de m² inteiros.')
    .min(0, 'A área mínima não pode ser negativa.')
    .max(25_000_000, 'A área mínima está alta demais.')
    .nullable()
    .optional(),
  minWidthMm: z
    .number()
    .int('Informe a largura mínima em milímetros inteiros.')
    .min(0, 'A largura mínima não pode ser negativa.')
    .max(50_000, 'A largura mínima está alta demais.')
    .nullable()
    .optional(),
  minHeightMm: z
    .number()
    .int('Informe a altura mínima em milímetros inteiros.')
    .min(0, 'A altura mínima não pode ser negativa.')
    .max(50_000, 'A altura mínima está alta demais.')
    .nullable()
    .optional(),
  globalDiscountWithPriceTiers: z.boolean().optional(),
  priceTiers: z.array(faixaPrecoSchema).max(100).optional(),
  confirmPriceTierWarning: z.boolean().optional(),
};
const campoArte = {
  artFeeCents: z
    .number({ message: 'Informe o valor da criação de arte.' })
    .int('Informe o valor da criação de arte em centavos inteiros.')
    .min(0, 'O valor da criação de arte não pode ser negativo.')
    .max(100_000_000, 'O valor da criação de arte está alto demais.')
    .optional(),
};

// Acabamentos do produto (Rodada 8B): quando a lista vem, substitui
// todos os vínculos; ausente, não mexe nos vínculos atuais.
const campoAcabamentosProduto = {
  finishes: z
    .array(vinculoAcabamentoProdutoSchema, {
      message: 'Confira os acabamentos do produto (campo finishes).',
    })
    .max(100, 'O produto pode ter no máximo 100 vínculos de acabamento.')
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
  ...camposFaixasArea,
  ...campoAcabamentosProduto,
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
  ...camposFaixasArea,
  ...campoAcabamentosProduto,
  active: z.boolean().optional(),
});
export type CriarProdutoDto = z.infer<typeof criarProdutoSchema>;
export type AtualizarProdutoDto = z.infer<typeof atualizarProdutoSchema>;

export interface FaixaPrecoDto {
  id: number;
  productId: number;
  variationId: string;
  minQuantity: number;
  discountPercentX100: number;
  active: boolean;
  startsOn: string | null;
  endsOn: string | null;
  createdAt: string;
  updatedAt: string;
}

export function faixaPrecoDto(f: typeof productPriceTiers.$inferSelect): FaixaPrecoDto {
  return {
    id: f.id,
    productId: f.productId,
    variationId: f.variationId ?? '',
    minQuantity: f.minQuantity,
    discountPercentX100: f.discountPercentX100,
    active: f.active === 1,
    startsOn: f.startsOn,
    endsOn: f.endsOn,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}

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
  /** Cobrança mínima por peça (nulo = sem mínimo). */
  minAreaM2X10000: number | null;
  minWidthMm: number | null;
  minHeightMm: number | null;
  /** Item com faixa também entra no desconto geral? Padrão: não. */
  globalDiscountWithPriceTiers: boolean;
  /** Faixas vigentes p/ cliente/visitante; todas p/ administradora. */
  priceTiers: FaixaPrecoDto[];
  /**
   * Acabamentos oferecidos: administradora vê vínculos/acabamentos
   * inativos p/ editar; cliente/visitante/equipe só vínculo ativo com
   * acabamento ativo (filtro feito no serviço, em lote sem N+1).
   */
  finishes: ProductFinishOptionDto[];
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

export function produtoDto(
  p: typeof products.$inferSelect,
  faixas: (typeof productPriceTiers.$inferSelect)[] = [],
  vinculosAcabamentos: VinculoComAcabamentoRegistro[] = [],
): ProdutoDto {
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
    minAreaM2X10000: p.minAreaM2X10000 ?? null,
    minWidthMm: p.minWidthMm ?? null,
    minHeightMm: p.minHeightMm ?? null,
    globalDiscountWithPriceTiers: p.globalDiscountWithPriceTiers === 1,
    priceTiers: faixas
      .filter((f) => f.productId === p.id)
      .sort((a, b) => a.variationId.localeCompare(b.variationId) || a.minQuantity - b.minQuantity)
      .map(faixaPrecoDto),
    finishes: vinculosAcabamentos
      .filter(({ vinculo }) => vinculo.productId === p.id)
      .sort(
        (a, b) =>
          a.vinculo.sortOrder - b.vinculo.sortOrder ||
          a.acabamento.sortOrder - b.acabamento.sortOrder ||
          a.acabamento.name.localeCompare(b.acabamento.name) ||
          a.vinculo.id - b.vinculo.id,
      )
      .map(({ vinculo, acabamento }) => productFinishOptionDto(vinculo, acabamento)),
    photoUrl: p.photoKey ? `/api/products/${p.id}/photo` : null,
    hasTemplate: Boolean(p.templateKey),
    templateName: p.templateName,
    active: p.active === 1,
    simulated: p.simulated === 1, // exemplo do setup (5A): revisar preço antes de ativar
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

export function produtoPublicoDto(
  p: typeof products.$inferSelect,
  faixas: (typeof productPriceTiers.$inferSelect)[] = [],
  vinculosAcabamentos: VinculoComAcabamentoRegistro[] = [],
): ProdutoPublicoDto {
  const completo = produtoDto(p, faixas, vinculosAcabamentos);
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
    minAreaM2X10000: completo.minAreaM2X10000,
    minWidthMm: completo.minWidthMm,
    minHeightMm: completo.minHeightMm,
    globalDiscountWithPriceTiers: completo.globalDiscountWithPriceTiers,
    priceTiers: completo.priceTiers,
    finishes: completo.finishes,
    photoUrl: completo.photoUrl,
    active: completo.active,
  };
}
