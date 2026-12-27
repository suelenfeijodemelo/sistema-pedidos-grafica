import { z } from 'zod';
import type { PermissaoChave } from '@cardgraf/regras/permissoes';
import { whatsappBrValido } from '../domain/whatsapp';
import { catalogoSetupSchema, identidadeEntradaSchema } from './installation.dto';
import type { TokenPayload } from '../security/auth';
import type { EnderecoUsuario } from '../domain/perfil';

export type { EnderecoUsuario };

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
/**
 * Nome de usuário de entrada: sem espaços (pedido da Suelen, manual §30).
 * Vale para cadastro novo (cliente, primeiro acesso e perfil criado pela
 * adm). O LOGIN não usa este schema de propósito: conta antiga criada
 * com espaço continua entrando normalmente (transição segura).
 */
export const usernameSemEspacoSchema = z
  .string()
  .trim()
  .min(1, 'Informe o usuário.')
  .refine(
    (v) => !/\s/.test(v),
    'O usuário não pode ter espaços. Use letras, números, ponto ou underline, sem espaços (ex.: maria.silva).',
  )
  .transform((v) => v.toLowerCase());
const credenciais = {
  name: z.string().trim().min(1, 'Informe o nome.'),
  username: usernameSemEspacoSchema,
  password: z.string().min(6, 'Senha com pelo menos 6 caracteres.'),
};
export const VERSAO_LGPD = '2026-12-13';
export const setupSchema = z.object({
  ...credenciais,
  // E-mail obrigatório e único também no primeiro acesso (administrador).
  email: emailSchema,
  lgpdAccepted: z.boolean().optional(),
  // Setup de instalação nova (5A): token temporário de uso único,
  // identidade da gráfica e escolha do catálogo. Sem escolha, vazio
  // (nunca preço de outra gráfica ativo por padrão).
  setupToken: z.string().trim().max(300).optional(),
  catalogMode: catalogoSetupSchema.optional(),
  identity: identidadeEntradaSchema.optional(),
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
const nascimentoSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data de nascimento válida.');
export const enderecoUsuarioSchema = z.object({
  id: z.number().int().positive().optional(),
  rotulo: z.string().trim().max(60).optional().default(''),
  endereco: z.string().trim().max(300).optional().default(''),
  cep: z.string().trim().max(9).optional().default(''),
  numero: z.string().trim().max(20).optional().default(''),
  referencia: z.string().trim().max(120).optional().default(''),
  principal: z.boolean().optional().default(false),
});
export const canalCodigoSchema = z.enum(['email', 'whatsapp']);
export type CanalCodigo = z.infer<typeof canalCodigoSchema>;
export const registrarClienteSchema = z.object({
  // Cadastro menor (decisão da Suelen, 20/12/2026): só nome, e-mail,
  // senha, WhatsApp e nascimento. O usuário é gerado no servidor a
  // partir do e-mail; endereço e CPF/CNPJ são pedidos no pedido/perfil.
  name: credenciais.name,
  password: credenciais.password,
  // Cadastro público exige e-mail: a conta só entra depois de confirmar
  // o código de 6 dígitos enviado para ele.
  email: emailSchema,
  // WhatsApp obrigatório: é por ele que a equipe avisa sobre o pedido.
  whatsapp: z
    .string({
      error:
        'Informe o WhatsApp: ele é obrigatório no cadastro, porque é por ele que avisamos sobre o seu pedido.',
    })
    .trim()
    .max(30)
    .refine(
      whatsappBrValido,
      'Informe um WhatsApp válido com DDD, ex.: (81) 99999-9999. Ele é obrigatório: é por ele que avisamos sobre o seu pedido.',
    ),
  // Nascimento OBRIGATÓRIO no cadastro (manual §30) e precisa ser 18+
  // (regra no service, com código MENOR_DE_IDADE); já nasce travado.
  birthDate: z
    .string({ error: 'Informe a data de nascimento: ela é obrigatória no cadastro.' })
    .regex(
      /^\d{4}-\d{2}-\d{2}$/,
      'Informe a data de nascimento válida: ela é obrigatória no cadastro.',
    ),
  lgpdAccepted: z.boolean().optional(),
  // Canal escolhido p/ receber o código (e-mail ou WhatsApp/WAHA).
  canalCodigo: canalCodigoSchema.optional(),
});
export const verificarEmailSchema = z.object({ email: emailSchema, code: codigoSchema });
export const reenviarVerificacaoSchema = z.object({
  email: emailSchema,
  canalCodigo: canalCodigoSchema.optional(),
});
export const esqueciSenhaSchema = z.object({
  email: emailSchema,
  canalCodigo: canalCodigoSchema.optional(),
});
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
  // Usuário editável em Meu perfil (gerado no cadastro menor). Sem
  // espaços para usuário NOVO — a trava fica no service, porque conta
  // antiga com espaço pode manter o dela ao salvar o perfil.
  username: z
    .string()
    .trim()
    .min(1, 'Informe o usuário.')
    .max(60)
    .transform((v) => v.toLowerCase())
    .optional(),
  // E-mail NÃO troca por aqui para cliente/atendente: a troca única com
  // reverificação é POST /auth/me/email-change. Admin enviando o
  // próprio e-mail aqui = confirmação manual (compatibilidade).
  email: emailSchema.optional(),
  whatsapp: z
    .string()
    .trim()
    .max(30)
    .refine(whatsappBrValido, 'Informe um WhatsApp válido com DDD, ex.: (81) 99999-9999.')
    .nullable()
    .optional(),
  address: z.string().trim().max(300).nullable().optional(),
  // Até 2 endereços, editáveis sempre (regra/tetos no service).
  addresses: z
    .array(enderecoUsuarioSchema)
    .max(2, 'Você pode ter no máximo 2 endereços cadastrados.')
    .optional(),
  document: z.string().trim().max(30).nullable().optional(),
  // Nascimento/tipo de pessoa: 1ª definição trava (CAMPO_TRAVADO
  // depois; nascimento exige 18+). Estado civil saiu da coleta
  // (Fase 1, Rodada 4): cliente antigo pode enviar maritalStatus,
  // mas o servidor ignora e nunca grava valor novo.
  birthDate: nascimentoSchema.nullable().optional(),
  maritalStatus: z.string().trim().max(40).nullable().optional(),
  personType: z.enum(['fisica', 'juridica']).nullable().optional(),
});
export const trocarEmailSchema = z.object({ email: emailSchema });
export const confirmarTrocaEmailSchema = z.object({ code: codigoSchema });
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
  accessProfileId: number | null;
  accessProfileName: string | null;
  isPrimaryAdmin: boolean;
  permissions: PermissaoChave[];
  /** Senha temporária: precisa trocar antes de usar o sistema (V23). */
  mustChangePassword: boolean;
  /** Quando a senha atual foi definida (nulo em conta antiga). */
  passwordChangedAt: string | null;
  whatsapp: string | null;
  address: string | null;
  document: string | null;
  birthDate: string | null;
  personType: string | null;
  /** Até 2 endereços cadastrados (editáveis sempre). */
  addresses: EnderecoUsuario[];
  /** Campos de definição única já travados para o próprio usuário. */
  birthDateLocked: boolean;
  personTypeLocked: boolean;
  /** Troca única de e-mail ainda disponível? */
  emailChangeAvailable: boolean;
  /** Novo e-mail aguardando o código de reverificação, se houver. */
  pendingEmail: string | null;
  lastEditedBy: string | null;
  lastEditedAt: string | null;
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
  accessProfileId?: number | null;
  accessProfileName?: string | null;
  isPrimaryAdmin?: number | boolean;
  permissions?: PermissaoChave[];
  mustChangePassword?: number | boolean;
  passwordChangedAt?: string | null;
  whatsapp?: string | null;
  address?: string | null;
  document?: string | null;
  birthDate?: string | null;
  personType?: string | null;
  addresses?: EnderecoUsuario[];
  birthDateLockedAt?: string | null;
  personTypeLockedAt?: string | null;
  emailChangeUsedAt?: string | null;
  pendingEmail?: string | null;
  lastEditedBy?: string | null;
  lastEditedAt?: string | null;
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
    accessProfileId: u.accessProfileId ?? null,
    accessProfileName: u.accessProfileName ?? null,
    isPrimaryAdmin: u.isPrimaryAdmin === true || u.isPrimaryAdmin === 1,
    permissions: u.permissions ?? [],
    mustChangePassword: u.mustChangePassword === true || u.mustChangePassword === 1,
    passwordChangedAt: u.passwordChangedAt ?? null,
    whatsapp: u.whatsapp ?? null,
    address: u.address ?? null,
    document: u.document ?? null,
    birthDate: u.birthDate ?? null,
    personType: u.personType ?? null,
    addresses: u.addresses ?? [],
    birthDateLocked: Boolean(u.birthDateLockedAt),
    personTypeLocked: Boolean(u.personTypeLockedAt),
    emailChangeAvailable: !u.email && !u.emailChangeUsedAt, // cliente só adiciona a 1ª vez
    pendingEmail: u.pendingEmail ?? null,
    lastEditedBy: u.lastEditedBy ?? null,
    lastEditedAt: u.lastEditedAt ?? null,
    lgpdAcceptedAt: u.lgpdAcceptedAt ?? null,
    createdAt: u.createdAt,
  };
}
