import { z } from 'zod';
export const criarStatusSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do status.').max(60),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.')
    .optional(),
});
export const atualizarStatusSchema = criarStatusSchema.partial();
export type CriarStatusDto = z.infer<typeof criarStatusSchema>;
export type AtualizarStatusDto = z.infer<typeof atualizarStatusSchema>;
export interface StatusDto {
  id: number;
  name: string;
  color: string;
  createdAt: string;
}
