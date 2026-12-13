import { z } from 'zod';
export const criarUsuarioSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome.'),
  username: z
    .string()
    .trim()
    .min(1, 'Informe o usuário.')
    .transform((v) => v.toLowerCase()),
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.'),
  role: z.enum(['admin', 'atendente', 'cliente']),
  canDelete: z.boolean().optional(),
  whatsapp: z.string().trim().max(30).optional(),
});
export const atualizarUsuarioSchema = z.object({
  name: z.string().trim().min(1).optional(),
  role: z.enum(['admin', 'atendente', 'cliente']).optional(),
  canDelete: z.boolean().optional(),
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.').optional(),
});
export type CriarUsuarioDto = z.infer<typeof criarUsuarioSchema>;
export type AtualizarUsuarioDto = z.infer<typeof atualizarUsuarioSchema>;

export interface PerfilDto {
  id: number;
  name: string;
  username: string;
  role: string;
  canDelete: boolean;
  whatsapp: string | null;
  document: string | null;
  address: string | null;
  birthDate: string | null;
  maritalStatus: string | null;
  personType: string | null;
  lgpdAcceptedAt: string | null;
  lgpdVersion: string | null;
  createdAt: string;
}
