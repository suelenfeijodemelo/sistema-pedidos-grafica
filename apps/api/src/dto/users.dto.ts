import { z } from 'zod';
import { emailSchema } from './auth.dto';

export const criarUsuarioSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome.'),
  username: z
    .string()
    .trim()
    .min(1, 'Informe o usuário.')
    .transform((v) => v.toLowerCase()),
  // Perfil criado pelo administrador também exige e-mail válido e único.
  // Como é o admin quem cadastra, vale como confirmação manual: a conta
  // nasce verificada (sem código), para o uso atual não travar quando o
  // provedor de e-mail ainda não está configurado.
  email: emailSchema,
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.'),
  role: z.enum(['admin', 'atendente', 'cliente']),
  canDelete: z.boolean().optional(),
  whatsapp: z.string().trim().max(30).optional(),
});
export const atualizarUsuarioSchema = z.object({
  name: z.string().trim().min(1).optional(),
  // Admin editando o e-mail = confirmação manual (marca verificado e
  // limpa códigos pendentes). Ver UsersService.atualizar.
  email: emailSchema.optional(),
  role: z.enum(['admin', 'atendente', 'cliente']).optional(),
  canDelete: z.boolean().optional(),
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.').optional(),
});
export type CriarUsuarioDto = z.infer<typeof criarUsuarioSchema>;
export type AtualizarUsuarioDto = z.infer<typeof atualizarUsuarioSchema>;

/**
 * DTO de saída do perfil (lista do admin) — campos explícitos, nunca
 * hash de senha/código nem versão de sessão. Conta antiga sem e-mail
 * vem com email=null.
 */
export interface PerfilDto {
  id: number;
  name: string;
  username: string;
  email: string | null;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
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

export function perfilDto(u: {
  id: number;
  name: string;
  username: string;
  email?: string | null;
  emailVerifiedAt?: string | null;
  role: string;
  canDelete: number | boolean;
  whatsapp?: string | null;
  document?: string | null;
  address?: string | null;
  birthDate?: string | null;
  maritalStatus?: string | null;
  personType?: string | null;
  lgpdAcceptedAt?: string | null;
  lgpdVersion?: string | null;
  createdAt: string;
}): PerfilDto {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    email: u.email ?? null,
    emailVerified: Boolean(u.emailVerifiedAt),
    emailVerifiedAt: u.emailVerifiedAt ?? null,
    role: u.role,
    canDelete: u.canDelete === true || u.canDelete === 1,
    whatsapp: u.whatsapp ?? null,
    document: u.document ?? null,
    address: u.address ?? null,
    birthDate: u.birthDate ?? null,
    maritalStatus: u.maritalStatus ?? null,
    personType: u.personType ?? null,
    lgpdAcceptedAt: u.lgpdAcceptedAt ?? null,
    lgpdVersion: u.lgpdVersion ?? null,
    createdAt: u.createdAt,
  };
}
