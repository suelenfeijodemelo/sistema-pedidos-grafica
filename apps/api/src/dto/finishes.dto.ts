import { z } from 'zod';
import type { finishes, orderItemFinishes, productFinishes } from '../db/schema';
import type { ModoCobrancaAcabamento, ModoSelecaoAcabamento } from '@cardgraf/regras/pricing';

/**
 * Acabamentos (Fase 1, Rodada 8B): DTOs de entrada/saída do cadastro
 * da administradora, do vínculo com o produto e do retrato no pedido.
 * Preço só existe se ela cadastrar (decisão 7A): `priceCents` é
 * obrigatório na criação e zero só quando ela cadastrar zero — nenhum
 * valor nasce inventado pelo sistema. A saída nunca expõe `photoKey`.
 */
export const finishPricingModeSchema = z.enum(['linha', 'unidade', 'm2', 'pedido'], {
  message:
    'Escolha a forma de cobrança do acabamento: por linha, por unidade, por m² ou uma vez no pedido.',
});
export const finishSelectionModeSchema = z.enum(['unica', 'multipla'], {
  message: 'Escolha a seleção do acabamento: única ou múltipla.',
});

const quantidadePorPeca = (rotulo: string) =>
  z
    .number({ message: `Informe a ${rotulo} do acabamento por peça.` })
    .int(`A ${rotulo} do acabamento por peça precisa ser um número inteiro.`)
    .min(1, `A ${rotulo} do acabamento por peça precisa ser pelo menos 1.`)
    .max(1_000_000, `A ${rotulo} do acabamento por peça está alta demais.`)
    .nullable()
    .optional();

const camposAcabamento = {
  description: z
    .string({ message: 'Informe a descrição do acabamento.' })
    .max(1000, 'A descrição do acabamento está longa demais.')
    .optional(),
  // URL externa opcional; a foto enviada pelo painel (campo arquivo)
  // vence e é servida em GET /api/finishes/:id/photo. Nulo limpa a foto.
  photoUrl: z
    .string({ message: 'Informe a foto do acabamento.' })
    .trim()
    .max(2000, 'O endereço da foto do acabamento está longo demais.')
    .refine(
      (valor) => valor === '' || /^https?:\/\/\S+$/.test(valor),
      'A foto do acabamento precisa ser um endereço http(s) válido ou ficar vazia.',
    )
    .nullable()
    .optional(),
  active: z.boolean({ message: 'Informe se o acabamento está ativo.' }).optional(),
  sortOrder: z
    .number({ message: 'Informe a ordem de exibição do acabamento.' })
    .int('A ordem de exibição do acabamento precisa ser um número inteiro.')
    .min(-10_000, 'A ordem de exibição do acabamento está baixa demais.')
    .max(10_000, 'A ordem de exibição do acabamento está alta demais.')
    .optional(),
  pricingMode: finishPricingModeSchema.optional(),
  additionalDays: z
    .number({ message: 'Informe o prazo adicional do acabamento em dias.' })
    .int('O prazo adicional do acabamento precisa ser um número inteiro de dias.')
    .min(0, 'O prazo adicional do acabamento não pode ser negativo.')
    .max(365, 'O prazo adicional do acabamento pode ser no máximo 365 dias.')
    .optional(),
  quantityEnabled: z
    .boolean({ message: 'Informe se o acabamento tem quantidade por peça.' })
    .optional(),
  minQuantityPerUnit: quantidadePorPeca('quantidade mínima'),
  maxQuantityPerUnit: quantidadePorPeca('quantidade máxima'),
  defaultQuantityPerUnit: quantidadePorPeca('quantidade padrão'),
};

const precoAcabamento = z
  .number({ message: 'Informe o preço do acabamento (campo priceCents).' })
  .int('Informe o preço do acabamento em centavos inteiros.')
  .min(0, 'O preço do acabamento não pode ser negativo.')
  .max(100_000_000, 'O preço do acabamento está alto demais.');

export const criarAcabamentoSchema = z.object({
  name: z
    .string({ message: 'Informe o nome do acabamento.' })
    .trim()
    .min(1, 'Informe o nome do acabamento.')
    .max(120, 'O nome do acabamento está longo demais.'),
  ...camposAcabamento,
  // Obrigatório na criação (decisão 7A): sem preço cadastrado pela
  // administradora, o acabamento não nasce — nem grátis inventado.
  priceCents: precoAcabamento,
});
export const atualizarAcabamentoSchema = z.object({
  name: z
    .string({ message: 'Informe o nome do acabamento.' })
    .trim()
    .min(1, 'Informe o nome do acabamento.')
    .max(120, 'O nome do acabamento está longo demais.')
    .optional(),
  ...camposAcabamento,
  priceCents: precoAcabamento.optional(),
});
export type CriarAcabamentoDto = z.infer<typeof criarAcabamentoSchema>;
export type AtualizarAcabamentoDto = z.infer<typeof atualizarAcabamentoSchema>;

/**
 * Vínculo enviado no cadastro/edição do produto: quando `finishes`
 * vem no produto, a lista substitui todos os vínculos dele.
 */
export const vinculoAcabamentoProdutoSchema = z.object({
  finishId: z
    .number({ message: 'Escolha o acabamento do vínculo (campo finishId).' })
    .int('O acabamento do vínculo precisa ser um identificador inteiro.')
    .positive('Escolha um acabamento válido para o vínculo.'),
  variationId: z
    .string({ message: 'Informe a variação do vínculo do acabamento.' })
    .trim()
    .max(60, 'A variação do vínculo do acabamento está longa demais.')
    .nullable()
    .optional(),
  priceOverrideCents: z
    .number({ message: 'Informe o preço do acabamento neste produto.' })
    .int('Informe o preço do acabamento neste produto em centavos inteiros.')
    .min(0, 'O preço do acabamento neste produto não pode ser negativo.')
    .max(100_000_000, 'O preço do acabamento neste produto está alto demais.')
    .nullable()
    .optional(),
  required: z.boolean({ message: 'Informe se o acabamento é obrigatório.' }).optional(),
  selectionMode: finishSelectionModeSchema.optional(),
  groupKey: z
    .string({ message: 'Informe o grupo de seleção do acabamento.' })
    .trim()
    .max(80, 'O grupo de seleção do acabamento está longo demais.')
    .nullable()
    .optional(),
  active: z.boolean({ message: 'Informe se o vínculo do acabamento está ativo.' }).optional(),
  sortOrder: z
    .number({ message: 'Informe a ordem de exibição do acabamento no produto.' })
    .int('A ordem de exibição do acabamento no produto precisa ser um número inteiro.')
    .min(-10_000, 'A ordem de exibição do acabamento no produto está baixa demais.')
    .max(10_000, 'A ordem de exibição do acabamento no produto está alta demais.')
    .optional(),
});
export type VinculoAcabamentoProdutoDtoEntrada = z.infer<typeof vinculoAcabamentoProdutoSchema>;

/** Acabamento do cadastro (saída), sem a chave interna da foto. */
export interface FinishDto {
  id: number;
  name: string;
  description: string;
  photoUrl: string | null;
  active: boolean;
  sortOrder: number;
  pricingMode: ModoCobrancaAcabamento;
  priceCents: number;
  additionalDays: number;
  quantityEnabled: boolean;
  minQuantityPerUnit: number | null;
  maxQuantityPerUnit: number | null;
  defaultQuantityPerUnit: number | null;
  createdAt: string;
  updatedAt: string;
}

export function finishDto(f: typeof finishes.$inferSelect): FinishDto {
  return {
    id: f.id,
    name: f.name,
    description: f.description ?? '',
    // Foto enviada (R2) é servida pela rota pública; sem ela, vale a
    // URL externa cadastrada no painel, se houver.
    photoUrl: f.photoKey ? `/api/finishes/${f.id}/photo` : (f.photoUrl ?? null),
    active: f.active === 1,
    sortOrder: f.sortOrder ?? 0,
    pricingMode: (['linha', 'unidade', 'm2', 'pedido'].includes(f.pricingMode)
      ? f.pricingMode
      : 'linha') as ModoCobrancaAcabamento,
    priceCents: f.priceCents,
    additionalDays: f.additionalDays ?? 0,
    quantityEnabled: f.quantityEnabled === 1,
    minQuantityPerUnit: f.minQuantityPerUnit ?? null,
    maxQuantityPerUnit: f.maxQuantityPerUnit ?? null,
    defaultQuantityPerUnit: f.defaultQuantityPerUnit ?? null,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}

/** Opção de acabamento oferecida num produto/variação (saída). */
export interface ProductFinishOptionDto {
  id: number;
  productId: number;
  finishId: number;
  variationId: string;
  priceOverrideCents: number | null;
  /** Preço efetivo: o deste produto/variação, ou o do acabamento. */
  priceCents: number;
  required: boolean;
  selectionMode: ModoSelecaoAcabamento;
  groupKey: string;
  active: boolean;
  sortOrder: number;
  finish: FinishDto;
}

export function productFinishOptionDto(
  vinculo: typeof productFinishes.$inferSelect,
  acabamento: typeof finishes.$inferSelect,
): ProductFinishOptionDto {
  return {
    id: vinculo.id,
    productId: vinculo.productId,
    finishId: vinculo.finishId,
    variationId: vinculo.variationId ?? '',
    priceOverrideCents: vinculo.priceOverrideCents ?? null,
    priceCents: vinculo.priceOverrideCents ?? acabamento.priceCents,
    required: vinculo.required === 1,
    selectionMode: vinculo.selectionMode === 'unica' ? 'unica' : 'multipla',
    groupKey: vinculo.groupKey ?? '',
    active: vinculo.active === 1,
    sortOrder: vinculo.sortOrder ?? 0,
    finish: finishDto(acabamento),
  };
}

/** Retrato do acabamento gravado no item do pedido (saída). */
export interface OrderItemFinishDto {
  id: number;
  orderId: number;
  orderItemId: number;
  finishId: number;
  productFinishId: number | null;
  name: string;
  pricingMode: ModoCobrancaAcabamento;
  priceCents: number;
  quantityPerUnit: number;
  totalQuantity: number;
  chargedAreaM2X10000: number | null;
  totalCents: number;
  additionalDays: number;
  chargedOnce: boolean;
  createdAt: string;
}

export function orderItemFinishDto(
  retrato: typeof orderItemFinishes.$inferSelect,
): OrderItemFinishDto {
  return {
    id: retrato.id,
    orderId: retrato.orderId,
    orderItemId: retrato.orderItemId,
    finishId: retrato.finishId,
    productFinishId: retrato.productFinishId ?? null,
    name: retrato.name,
    pricingMode: (['linha', 'unidade', 'm2', 'pedido'].includes(retrato.pricingMode)
      ? retrato.pricingMode
      : 'linha') as ModoCobrancaAcabamento,
    priceCents: retrato.priceCents,
    quantityPerUnit: retrato.quantityPerUnit ?? 1,
    totalQuantity: retrato.totalQuantity ?? 1,
    chargedAreaM2X10000: retrato.chargedAreaM2X10000 ?? null,
    totalCents: retrato.totalCents ?? 0,
    additionalDays: retrato.additionalDays ?? 0,
    chargedOnce: retrato.chargedOnce === 1,
    createdAt: retrato.createdAt,
  };
}
