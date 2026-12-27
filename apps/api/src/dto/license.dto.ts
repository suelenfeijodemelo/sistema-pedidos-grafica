import { z } from 'zod';
export const importarLicencaSchema = z.object({
  token: z.string().trim().min(20,'Cole o token completo da licença.').max(8000),
});
export type ImportarLicencaDto = z.infer<typeof importarLicencaSchema>;
