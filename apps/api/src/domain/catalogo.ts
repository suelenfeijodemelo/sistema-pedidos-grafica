/**
 * catalogo.ts — tabela de preços inicial.
 *
 * Valores iniciais editáveis na aba "Produtos / Tabela" (somente
 * administrador). A tarja "simulado" foi retirada na Fase 2.
 *
 * Regras de produto confirmadas pela Suelen:
 * - Sacola camiseta: só fundo branco.
 * - Sacola kraft: impressão em 1, 2, 3 ou 4 cores.
 * - Tags: sem cordinha, sem ilhós, cantos arredondados.
 * - Sacolas de papel nos tamanhos PP, P, M e G.
 * - Nenhuma tela menciona quantidade mínima.
 */

export interface SizeOption {
  label: string;
  factor: number;
  description?: string;
  productionDays?: number | null;
}
export interface ColorOption {
  colors: number;
  factor: number;
  description?: string;
  productionDays?: number | null;
}

/** Variação do produto (cor/tamanho/modelo) com foto e descrição próprias. */
export interface ProductVariation {
  id: string;
  label: string;
  description: string;
  /** Chave interna no R2 — nunca sai no DTO (vira photoUrl). */
  photoKey?: string | null;
  /** Prazo próprio da variação; null/ausente usa o prazo do produto. */
  productionDays?: number | null;
  factor?: number;
}

export interface SeedProduct {
  name: string;
  category: string;
  description: string;
  basePriceCents: number;
  sizes: SizeOption[];
  colorOptions: ColorOption[];
  productionDays?: number;
  /** 'unidade' (padrão) ou 'm2' (banner/adesivo: largura × altura). */
  pricingMode?: 'unidade' | 'm2';
  /** Preço por m² em centavos (só p/ pricingMode 'm2'; editável na tabela). */
  pricePerM2Cents?: number;
  /** Adesivo: oferece com/sem recorte. */
  supportsCut?: boolean;
  /** Adicional do recorte por m² em centavos (padrão R$ 20,00/m²). */
  cutExtraPerM2Cents?: number;
}

const TAMANHOS_SACOLA_PAPEL: SizeOption[] = [
  { label: 'PP', factor: 0.85 },
  { label: 'P', factor: 1 },
  { label: 'M', factor: 1.25 },
  { label: 'G', factor: 1.55 },
];

const CORES_1_A_4: ColorOption[] = [
  { colors: 1, factor: 1 },
  { colors: 2, factor: 1.25 },
  { colors: 3, factor: 1.5 },
  { colors: 4, factor: 1.8 },
];

const SEM_TAMANHO: SizeOption[] = [];
const UMA_COR: ColorOption[] = [{ colors: 1, factor: 1 }];

export const CATALOGO_SIMULADO: SeedProduct[] = [
  {
    name: 'Sacola de papel kraft',
    category: 'Sacolas de papel',
    description: 'Sacola kraft com alça, impressão em 1, 2, 3 ou 4 cores.',
    basePriceCents: 180,
    sizes: TAMANHOS_SACOLA_PAPEL,
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Sacola offset fundo branco',
    category: 'Sacolas de papel',
    description: 'Sacola de papel offset com fundo branco e alça de cordão.',
    basePriceCents: 210,
    sizes: TAMANHOS_SACOLA_PAPEL,
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Sacola offset fundo chapado',
    category: 'Sacolas de papel',
    description: 'Sacola de papel offset com fundo colorido chapado e alça de cordão.',
    basePriceCents: 240,
    sizes: TAMANHOS_SACOLA_PAPEL,
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Saco delivery',
    category: 'Sacolas de papel',
    description: 'Saco de papel kraft sem alça, que fica em pé, laterais sanfonadas.',
    basePriceCents: 90,
    sizes: TAMANHOS_SACOLA_PAPEL,
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Sacola boca de palhaço',
    category: 'Sacolas plásticas',
    description: 'Sacola plástica com alça vazada recortada no topo.',
    basePriceCents: 65,
    sizes: [
      { label: 'P', factor: 1 },
      { label: 'M', factor: 1.3 },
      { label: 'G', factor: 1.6 },
    ],
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Sacola camiseta — fundo branco',
    category: 'Sacolas plásticas',
    description: 'Sacola plástica tipo camiseta, somente fundo branco.',
    basePriceCents: 55,
    sizes: [
      { label: 'P', factor: 1 },
      { label: 'M', factor: 1.3 },
      { label: 'G', factor: 1.6 },
    ],
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Tags com cantos arredondados',
    category: 'Papelaria',
    description: 'Tags retangulares com cantos arredondados, sem cordinha e sem ilhós.',
    basePriceCents: 35,
    sizes: SEM_TAMANHO,
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Cartão de visita',
    category: 'Papelaria',
    description: 'Cartão de visita em papel couché.',
    basePriceCents: 45,
    sizes: SEM_TAMANHO,
    colorOptions: CORES_1_A_4,
  },
  {
    // Vendido por m²: sem recorte R$ 80,00/m²; com recorte +R$ 20,00/m²
    // (= R$ 100,00/m²). Valores iniciais editáveis na tabela de preços.
    name: 'Adesivo',
    category: 'Adesivos',
    description:
      'Adesivo personalizado vendido por m² (largura × altura). Com recorte no formato da arte: +R$ 20,00 por m².',
    basePriceCents: 8000,
    sizes: SEM_TAMANHO,
    colorOptions: UMA_COR,
    pricingMode: 'm2',
    pricePerM2Cents: 8000,
    supportsCut: true,
    cutExtraPerM2Cents: 2000,
  },
  {
    // Vendido por m²: largura × altura × preço do m² (editável na tabela).
    name: 'Banner',
    category: 'Comunicação visual',
    description: 'Banner em lona com impressão colorida, vendido por m² (largura × altura).',
    basePriceCents: 6000,
    sizes: SEM_TAMANHO,
    colorOptions: UMA_COR,
    pricingMode: 'm2',
    pricePerM2Cents: 6000,
    supportsCut: false,
    cutExtraPerM2Cents: 2000,
  },
  {
    name: 'Panfleto',
    category: 'Papelaria',
    description: 'Panfleto em papel couché.',
    basePriceCents: 18,
    sizes: [
      { label: '10x15 cm', factor: 1 },
      { label: '15x21 cm', factor: 1.7 },
    ],
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Pulseira personalizada',
    category: 'Brindes',
    description: 'Pulseira personalizada para eventos.',
    basePriceCents: 60,
    sizes: SEM_TAMANHO,
    colorOptions: UMA_COR,
  },
  {
    name: 'Copo personalizado',
    category: 'Brindes',
    description: 'Copo personalizado com a arte da sua marca.',
    basePriceCents: 350,
    sizes: SEM_TAMANHO,
    colorOptions: CORES_1_A_4,
  },
  {
    name: 'Caneca personalizada',
    category: 'Brindes',
    description: 'Caneca de cerâmica personalizada.',
    basePriceCents: 1800,
    sizes: SEM_TAMANHO,
    colorOptions: UMA_COR,
  },
  {
    name: 'Camisa personalizada',
    category: 'Brindes',
    description: 'Camisa personalizada com sublimação/estampa.',
    basePriceCents: 3500,
    sizes: [
      { label: 'P', factor: 1 },
      { label: 'M', factor: 1 },
      { label: 'G', factor: 1.1 },
      { label: 'GG', factor: 1.2 },
    ],
    colorOptions: UMA_COR,
  },
  {
    name: 'Ímã de geladeira',
    category: 'Brindes',
    description: 'Ímã de geladeira personalizado.',
    basePriceCents: 120,
    sizes: SEM_TAMANHO,
    colorOptions: UMA_COR,
  },
];

/**
 * Desconto por quantidade (sobre o subtotal do pedido).
 * Edite aqui se quiser outras faixas — ou, no futuro, mova para a tela de
 * configurações.
 */
export function descontoPorQuantidade(quantidadeTotal: number): number {
  if (quantidadeTotal >= 1000) return 0.15;
  if (quantidadeTotal >= 500) return 0.1;
  if (quantidadeTotal >= 300) return 0.07;
  if (quantidadeTotal >= 100) return 0.05;
  return 0;
}
