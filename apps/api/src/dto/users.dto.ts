import { z } from 'zod';
import type { PermissaoChave } from '@cardgraf/regras/permissoes';
import { whatsappBrValido } from '../domain/whatsapp';
import { grupoDoPerfil, rotuloPerfil } from '../domain/permissions';
import {
  emailSchema,
  enderecoUsuarioSchema,
  usernameSemEspacoSchema,
  type EnderecoUsuario,
} from './auth.dto';

export type { EnderecoUsuario };

const nascimentoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data de nascimento válida.');

export const criarUsuarioSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome.'),
  username: usernameSemEspacoSchema,
  // Perfil criado pelo administrador também exige e-mail válido e único.
  // Como é o admin quem cadastra, vale como confirmação manual: a conta
  // nasce verificada (sem código), para o uso atual não travar quando o
  // provedor de e-mail ainda não está configurado.
  email: emailSchema,
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.'),
  role: z.enum(['admin', 'atendente', 'designer', 'cliente']),
  canDelete: z.boolean().optional(),
  accessProfileId: z.number().int().positive().nullable().optional(),
  whatsapp: z
    .string()
    .trim()
    .max(30)
    .refine(whatsappBrValido, 'Informe um WhatsApp válido com DDD, ex.: (81) 99999-9999.')
    .optional(),
  document: z.string().trim().max(30).nullable().optional(),
  birthDate: nascimentoSchema.nullable().optional(),
  // Legado aceito e ignorado: estado civil não é mais coletado
  // (Fase 1, Rodada 4); valor antigo no banco fica preservado.
  maritalStatus: z.string().trim().max(40).nullable().optional(),
  personType: z.enum(['fisica', 'juridica']).nullable().optional(),
  addresses: z
    .array(enderecoUsuarioSchema)
    .max(2, 'Cada usuário pode ter no máximo 2 endereços cadastrados.')
    .optional(),
});

/**
 * Painel da administradora: edita qualquer informação do usuário,
 * inclusive os campos que travam para o próprio usuário e a
 * confirmação manual do e-mail (emailVerified) — caminho alternativo
 * enquanto o envio de código não está ativado.
 */
export const atualizarUsuarioSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome.').optional(),
  // Sem refine de espaço aqui: conta antiga com espaço no usuário
  // precisa continuar editável; quem recusa espaço é o service, só
  // quando o usuário é TROCADO por um novo com espaço (manual §30).
  username: z
    .string()
    .trim()
    .min(1, 'Informe o usuário.')
    .transform((v) => v.toLowerCase())
    .optional(),
  // null = sem e-mail (conta antiga) ou adm removendo o e-mail. A tela
  // sempre envia o campo; antes ele não aceitava null e editar cliente
  // sem e-mail caía em VALIDACAO genérico (manual §30).
  email: emailSchema.nullable().optional(),
  emailVerified: z.boolean().optional(),
  role: z.enum(['admin', 'atendente', 'designer', 'cliente']).optional(),
  canDelete: z.boolean().optional(),
  accessProfileId: z.number().int().positive().nullable().optional(),
  // Senha NÃO se altera na edição geral (Rodada 3B): o campo continua
  // aceito no schema só para o service recusar com erro claro
  // orientando a ação específica "Redefinir senha" — sem isso, o Zod
  // descartaria o campo em silêncio e a tela acharia que trocou.
  password: z.string().optional(),
  whatsapp: z
    .string()
    .trim()
    .max(30)
    .refine(whatsappBrValido, 'Informe um WhatsApp válido com DDD, ex.: (81) 99999-9999.')
    .nullable()
    .optional(),
  document: z.string().trim().max(30).nullable().optional(),
  birthDate: nascimentoSchema.nullable().optional(),
  // Legado aceito e ignorado (ver criarUsuarioSchema).
  maritalStatus: z.string().trim().max(40).nullable().optional(),
  personType: z.enum(['fisica', 'juridica']).nullable().optional(),
  addresses: z
    .array(enderecoUsuarioSchema)
    .max(2, 'Cada usuário pode ter no máximo 2 endereços cadastrados.')
    .optional(),
  // Endereço legado (texto único) que a tela também envia; quando
  // `addresses` vem junto, ele é o espelho do principal.
  address: z.string().trim().max(300).nullable().optional(),
});
export type CriarUsuarioDto = z.infer<typeof criarUsuarioSchema>;
export type AtualizarUsuarioDto = z.infer<typeof atualizarUsuarioSchema>;

/**
 * Redefinição de senha de outra pessoa (ação separada e sensível,
 * Rodada 3B): a administradora confirma como conferiu a identidade,
 * escreve o motivo (fica na auditoria) e define a senha TEMPORÁRIA —
 * a pessoa troca por uma definitiva no primeiro acesso. A senha
 * temporária nunca vai para auditoria, notificação, e-mail ou
 * WhatsApp: só o hash é gravado.
 */
export const redefinirSenhaUsuarioSchema = z.object({
  identityConfirmed: z.literal(true, {
    error: 'Confirme que você conferiu a identidade da pessoa antes de redefinir a senha.',
  }),
  identityMethod: z.enum(
    ['presencial', 'whatsapp_cadastrado', 'email_verificado', 'documento', 'outro'],
    { error: 'Informe como a identidade foi conferida.' },
  ),
  reason: z
    .string()
    .trim()
    .min(3, 'Escreva o motivo da redefinição (pelo menos 3 caracteres).')
    .max(500, 'O motivo pode ter no máximo 500 caracteres.'),
  temporaryPassword: z
    .string()
    .min(6, 'Senha temporária com pelo menos 6 caracteres.')
    .max(128, 'Senha temporária com no máximo 128 caracteres.'),
});
export type RedefinirSenhaUsuarioDto = z.infer<typeof redefinirSenhaUsuarioSchema>;

/** Status honesto de cada aviso da redefinição (sem a senha). */
export type StatusAvisoInterno = 'registrado' | 'falhou';
export type StatusAvisoEmail = 'enviado' | 'nao_configurado' | 'sem_email_verificado' | 'falhou';
export type StatusAvisoWhatsapp = 'enviado' | 'nao_configurado' | 'sem_whatsapp' | 'falhou';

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
  /** Funcionários (admin/atendente/designer) separados de clientes. */
  grupo: 'funcionario' | 'cliente';
  rotuloPerfil: string;
  canDelete: boolean;
  accessProfileId: number | null;
  accessProfileName: string | null;
  isPrimaryAdmin: boolean;
  permissions: PermissaoChave[];
  /** Senha temporária aguardando troca no primeiro acesso (V23). */
  mustChangePassword: boolean;
  /** Quando a senha atual foi definida (nulo em conta antiga). */
  passwordChangedAt: string | null;
  whatsapp: string | null;
  document: string | null;
  address: string | null;
  addresses: EnderecoUsuario[];
  birthDate: string | null;
  personType: string | null;
  birthDateLocked: boolean;
  personTypeLocked: boolean;
  emailChangeAvailable: boolean;
  pendingEmail: string | null;
  lastEditedBy: string | null;
  lastEditedAt: string | null;
  lgpdAcceptedAt: string | null;
  lgpdVersion: string | null;
  createdAt: string;
}

export function perfilDto(
  u: {
    id: number;
    name: string;
    username: string;
    email?: string | null;
    emailVerifiedAt?: string | null;
    role: string;
    canDelete: number | boolean;
    accessProfileId?: number | null;
    accessProfileName?: string | null;
    isPrimaryAdmin?: number | boolean;
    permissions?: PermissaoChave[];
    mustChangePassword?: number | boolean;
    passwordChangedAt?: string | null;
    whatsapp?: string | null;
    document?: string | null;
    address?: string | null;
    birthDate?: string | null;
    personType?: string | null;
    birthDateLockedAt?: string | null;
    personTypeLockedAt?: string | null;
    emailChangeUsedAt?: string | null;
    pendingEmail?: string | null;
    lastEditedBy?: string | null;
    lastEditedAt?: string | null;
    lgpdAcceptedAt?: string | null;
    lgpdVersion?: string | null;
    createdAt: string;
  },
  addresses: EnderecoUsuario[] = [],
): PerfilDto {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    email: u.email ?? null,
    emailVerified: Boolean(u.emailVerifiedAt),
    emailVerifiedAt: u.emailVerifiedAt ?? null,
    role: u.role,
    grupo: grupoDoPerfil(u.role),
    rotuloPerfil: rotuloPerfil(u.role),
    canDelete: u.canDelete === true || u.canDelete === 1,
    accessProfileId: u.accessProfileId ?? null,
    accessProfileName: u.accessProfileName ?? null,
    isPrimaryAdmin: u.isPrimaryAdmin === true || u.isPrimaryAdmin === 1,
    permissions: u.permissions ?? [],
    mustChangePassword: u.mustChangePassword === true || u.mustChangePassword === 1,
    passwordChangedAt: u.passwordChangedAt ?? null,
    whatsapp: u.whatsapp ?? null,
    document: u.document ?? null,
    address: u.address ?? null,
    addresses,
    birthDate: u.birthDate ?? null,
    personType: u.personType ?? null,
    birthDateLocked: Boolean(u.birthDateLockedAt),
    personTypeLocked: Boolean(u.personTypeLockedAt),
    emailChangeAvailable: !u.emailChangeUsedAt,
    pendingEmail: u.pendingEmail ?? null,
    lastEditedBy: u.lastEditedBy ?? null,
    lastEditedAt: u.lastEditedAt ?? null,
    lgpdAcceptedAt: u.lgpdAcceptedAt ?? null,
    lgpdVersion: u.lgpdVersion ?? null,
    createdAt: u.createdAt,
  };
}
