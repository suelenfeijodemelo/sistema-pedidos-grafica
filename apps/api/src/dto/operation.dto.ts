import { z } from 'zod';

export const criarSuporteSchema = z.object({
  supportName: z.string().trim().min(2).max(120),
  supportContact: z.string().trim().max(200).optional().default(''),
  scope: z.enum(['diagnostico', 'configuracao', 'dados']),
  reason: z.string().trim().min(5).max(500),
  durationHours: z.number().int().min(1).max(72),
  consentConfirmed: z.literal(true),
});
export type CriarSuporteDto = z.infer<typeof criarSuporteSchema>;

export const conferirSuporteSchema = z.object({
  code: z.string().trim().min(10).max(200),
});

export const iniciarSaidaSchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
  downloadDays: z.number().int().min(1).max(90).optional().default(30),
});

const checklistSchema = z
  .object({
    exportacaoBaixada: z.boolean().optional(),
    arquivosConferidos: z.boolean().optional(),
    canaisDesligados: z.boolean().optional(),
    acessosRevogados: z.boolean().optional(),
    cobrancaEncerrada: z.boolean().optional(),
  })
  .strict();

export const atualizarSaidaSchema = z.object({
  checklist: checklistSchema.optional(),
  confirmDeletion: z.boolean().optional().default(false),
});
