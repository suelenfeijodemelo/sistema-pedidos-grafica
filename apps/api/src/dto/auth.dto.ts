import { z } from 'zod';
import type { TokenPayload } from '../security/auth';

/** DTOs de entrada (validados com Zod na borda da API). */
const credenciais = {
  name: z.string().trim().min(1, 'Informe o nome.'),
  username: z
    .string()
    .trim()
    .min(1, 'Informe o usuário.')
    .transform((v) => v.toLowerCase()),
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.'),
};
export const VERSAO_LGPD = '2026-12-13';
export const setupSchema = z.object({ ...credenciais, lgpdAccepted: z.boolean().optional() });
export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1),
});
export const registrarClienteSchema = z.object({
  ...credenciais,
  whatsapp: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  document: z.string().trim().max(30).optional(),
  lgpdAccepted: z.boolean().optional(),
});
export const aceitarLgpdSchema = z.object({ version: z.string().max(30).optional() });
export const atualizarMeuPerfilSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  whatsapp: z.string().trim().max(30).nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  document: z.string().trim().max(30).nullable().optional(),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  maritalStatus: z.string().trim().max(40).nullable().optional(),
});
export type SetupDto = z.infer<typeof setupSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
export type RegistrarClienteDto = z.infer<typeof registrarClienteSchema>;

/** DTO de saída do usuário logado — nunca expõe hash de senha. */
export interface UsuarioDto {
  id: number;
  name: string;
  username?: string;
  role: TokenPayload['role'];
  canDelete: boolean;
  whatsapp: string | null;
  address: string | null;
  document: string | null;
  birthDate: string | null;
  maritalStatus: string | null;
  personType: string | null;
  lgpdAcceptedAt: string | null;
}
export function usuarioDto(u: {
  id: number;
  name: string;
  username?: string;
  role: string;
  canDelete: number | boolean;
  whatsapp?: string | null;
  address?: string | null;
  document?: string | null;
  birthDate?: string | null;
  maritalStatus?: string | null;
  personType?: string | null;
  lgpdAcceptedAt?: string | null;
}): UsuarioDto {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role as TokenPayload['role'],
    canDelete: u.canDelete === true || u.canDelete === 1,
    whatsapp: u.whatsapp ?? null,
    address: u.address ?? null,
    document: u.document ?? null,
    birthDate: u.birthDate ?? null,
    maritalStatus: u.maritalStatus ?? null,
    personType: u.personType ?? null,
    lgpdAcceptedAt: u.lgpdAcceptedAt ?? null,
  };
}
