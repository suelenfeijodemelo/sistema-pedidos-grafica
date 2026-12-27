import { z } from 'zod';
import { CHAVES_PERMISSAO, type PermissaoChave } from '@cardgraf/regras/permissoes';

const permissaoSchema = z.enum(CHAVES_PERMISSAO as [PermissaoChave, ...PermissaoChave[]]);

export const criarPerfilAcessoSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do perfil.').max(80),
  description: z.string().trim().max(300).optional().default(''),
  cloneFromId: z.number().int().positive().optional(),
  permissions: z.array(permissaoSchema).max(CHAVES_PERMISSAO.length).optional(),
});

export const atualizarPerfilAcessoSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do perfil.').max(80).optional(),
  description: z.string().trim().max(300).optional(),
  active: z.boolean().optional(),
  permissions: z.array(permissaoSchema).max(CHAVES_PERMISSAO.length).optional(),
});

export type CriarPerfilAcessoDto = z.infer<typeof criarPerfilAcessoSchema>;
export type AtualizarPerfilAcessoDto = z.infer<typeof atualizarPerfilAcessoSchema>;

export interface PerfilAcessoDto {
  id: number;
  name: string;
  description: string;
  systemKey: string | null;
  active: boolean;
  permissions: PermissaoChave[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditoriaPermissaoDto {
  id: number;
  /**
   * De qual auditoria veio o item: permissões (V22) ou segurança
   * (V23, ex.: redefinição de senha). Os ids são de tabelas
   * diferentes — a chave única do item é source + id. Evento de
   * segurança só aparece para quem tem pessoas.redefinir_senha.
   */
  source: 'permissoes' | 'seguranca';
  actorUserId: number | null;
  actorName: string;
  action: string;
  targetType: string;
  targetId: number | null;
  targetName: string;
  before: unknown;
  after: unknown;
  /** Só em evento de segurança: como a identidade foi conferida. */
  identityMethod: string | null;
  /** Só em evento de segurança: motivo informado (nunca a senha). */
  reason: string | null;
  createdAt: string;
}
