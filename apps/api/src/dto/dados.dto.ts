import { z } from 'zod';

/**
 * DTOs de exportação/importação (Fase 4, Rodadas 4B e 4D).
 * O arquivo de importação viaja como texto no JSON (a tela lê o
 * arquivo no aparelho); limites duros ficam no serviço e no
 * middleware de corpo (1 MB).
 */
const dataOpcional = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data no formato AAAA-MM-DD.')
  .optional();

export const exportacaoProdutosQuerySchema = z.object({
  format: z.enum(['csv', 'json'], { message: 'Escolha o formato: csv ou json.' }).default('csv'),
});

export const exportacaoPeriodoQuerySchema = z.object({
  from: dataOpcional,
  to: dataOpcional,
  columns: z.string().max(2000).optional(),
});

export const importarProdutosSchema = z.object({
  format: z.enum(['csv', 'json'], { message: 'Escolha o formato do arquivo: csv ou json.' }),
  fileName: z.string().trim().max(200).optional().default(''),
  content: z
    .string({ message: 'Envie o conteúdo do arquivo de produtos.' })
    .min(1, 'O arquivo de produtos está vazio.')
    .max(900_000, 'O arquivo passa de 900 mil caracteres. Divida em arquivos menores.'),
});

export const confirmarImportacaoProdutosSchema = importarProdutosSchema.extend({
  previewHash: z
    .string({ message: 'Faça a prévia do arquivo antes de confirmar.' })
    .min(16, 'Faça a prévia do arquivo antes de confirmar.')
    .max(128),
  confirmPriceChanges: z.boolean().optional().default(false),
});

export type ExportacaoProdutosQuery = z.infer<typeof exportacaoProdutosQuerySchema>;
export type ExportacaoPeriodoQuery = z.infer<typeof exportacaoPeriodoQuerySchema>;
export type ImportarProdutosDto = z.infer<typeof importarProdutosSchema>;
export type ConfirmarImportacaoProdutosDto = z.infer<typeof confirmarImportacaoProdutosSchema>;

/** Feed de produtos para a OLX (Rodada 4D): regras editáveis da dona. */
export const feedOlxConfigSchema = z.object({
  adjustmentPercentX100: z
    .number({ message: 'Informe o ajuste percentual do feed.' })
    .int('Informe o ajuste do feed em centésimos de percentual inteiros.')
    .min(-9000, 'O ajuste do feed pode reduzir no máximo 90%.')
    .max(100_000, 'O ajuste do feed pode aumentar no máximo 1.000%.'),
  includedProductIds: z
    .array(
      z.number().int().positive('Confira os produtos selecionados para o feed.'),
      { message: 'Confira os produtos selecionados para o feed.' },
    )
    .max(5000, 'Produtos demais selecionados para o feed.'),
});

export const feedOlxExportSchema = z.object({
  format: z.enum(['csv', 'json'], { message: 'Escolha o formato: csv ou json.' }),
  previewHash: z
    .string({ message: 'Faça a conferência do feed antes de baixar.' })
    .min(16, 'Faça a conferência do feed antes de baixar.')
    .max(128),
});

export type FeedOlxConfigDto = z.infer<typeof feedOlxConfigSchema>;
export type FeedOlxExportDto = z.infer<typeof feedOlxExportSchema>;
