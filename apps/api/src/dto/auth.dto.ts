import { z } from 'zod';
import type { TokenPayload } from '../security/auth';

/** DTOs de entrada (validados com Zod na borda da API). */
/**
 * E-mail válido, normalizado (sem espaços, minúsculas) antes de gravar —
 * a unicidade no banco é sobre esse valor normalizado.
 */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Informe um e-mail válido.'));
const codigoSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Informe o código de 6 dígitos enviado para o seu e-mail.');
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
export const setupSchema = z.object({
  ...credenciais,
  // E-mail obrigatório e único também no primeiro acesso (administrador).
  email: emailSchema,
  lgpdAccepted: z.boolean().optional(),
});
export const loginSchema = z.object({
  // Aceita o nome de usuário OU o e-mail cadastrado.
  username: z
    .string()
    .trim()
    .min(1)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1),
});
export const registrarClienteSchema = z.object({
  ...credenciais,
  // Cadastro público exige e-mail: a conta só entra depois de confirmar
  // o código de 6 dígitos enviado para ele.
  email: emailSchema,
  whatsapp: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  document: z.string().trim().max(30).optional(),
  lgpdAccepted: z.boolean().optional(),
});
export const verificarEmailSchema = z.object({ email: emailSchema, code: codigoSchema });
export const reenviarVerificacaoSchema = z.object({ email: emailSchema });
export const esqueciSenhaSchema = z.object({ email: emailSchema });
export const redefinirSenhaSchema = z.object({
  email: emailSchema,
  code: codigoSchema,
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.'),
});
export const trocarSenhaSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.'),
  newPassword: z.string().min(6, 'Senha com pelo menos 6 caracteres.'),
});
export const aceitarLgpdSchema = z.object({ version: z.string().max(30).optional() });
export const atualizarMeuPerfilSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  // Só o administrador altera e-mail (o próprio ou o de outro perfil);
  // atendente/cliente enviando e-mail diferente recebe EMAIL_SOMENTE_ADMIN.
  email: emailSchema.optional(),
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
export type VerificarEmailDto = z.infer<typeof verificarEmailSchema>;
export type RedefinirSenhaDto = z.infer<typeof redefinirSenhaSchema>;
export type TrocarSenhaDto = z.infer<typeof trocarSenhaSchema>;

/**
 * DTO de saída do usuário logado — nunca expõe hash de senha, hash de
 * código de verificação/recuperação nem a versão da sessão.
 * Conta antiga (anterior ao e-mail) vem com email=null: a tela mostra
 * "e-mail não cadastrado" e o login dela continua liberado.
 */
export interface UsuarioDto {
  id: number;
  name: string;
  username?: string;
  email: string | null;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  role: TokenPayload['role'];
  canDelete: boolean;
  whatsapp: string | null;
  address: string | null;
  document: string | null;
  birthDate: string | null;
  maritalStatus: string | null;
  personType: string | null;
  lgpdAcceptedAt: string | null;
  createdAt?: string;
}
export function usuarioDto(u: {
  id: number;
  name: string;
  username?: string;
  email?: string | null;
  emailVerifiedAt?: string | null;
  role: string;
  canDelete: number | boolean;
  whatsapp?: string | null;
  address?: string | null;
  document?: string | null;
  birthDate?: string | null;
  maritalStatus?: string | null;
  personType?: string | null;
  lgpdAcceptedAt?: string | null;
  createdAt?: string;
}): UsuarioDto {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    email: u.email ?? null,
    emailVerified: Boolean(u.emailVerifiedAt),
    emailVerifiedAt: u.emailVerifiedAt ?? null,
    role: u.role as TokenPayload['role'],
    canDelete: u.canDelete === true || u.canDelete === 1,
    whatsapp: u.whatsapp ?? null,
    address: u.address ?? null,
    document: u.document ?? null,
    birthDate: u.birthDate ?? null,
    maritalStatus: u.maritalStatus ?? null,
    personType: u.personType ?? null,
    lgpdAcceptedAt: u.lgpdAcceptedAt ?? null,
    createdAt: u.createdAt,
  };
}
