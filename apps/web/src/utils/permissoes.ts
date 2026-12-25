import {
  CHAVES_PERMISSAO,
  PERMISSOES_EQUIPE_PADRAO,
  ehPermissaoSensivel,
  type PermissaoChave,
} from '@cardgraf/regras/permissoes';
import type { Usuario } from '../types';

export type { PermissaoChave };

/** A tela só esconde; a trava de verdade fica no servidor. */
export function temPermissao(
  usuario: Pick<Usuario, 'role' | 'canDelete' | 'permissions' | 'isPrimaryAdmin'> | null | undefined,
  chave: PermissaoChave,
): boolean {
  if (!usuario || usuario.role === 'cliente') return false;
  if (ehPermissaoSensivel(chave) && usuario.role !== 'admin') return false;
  if (usuario.isPrimaryAdmin) return true;
  if (usuario.permissions) return usuario.permissions.includes(chave);
  // Sessão antiga salva antes da Rodada 3A: equivalência inicial.
  if (usuario.role === 'admin') return CHAVES_PERMISSAO.includes(chave);
  return (
    PERMISSOES_EQUIPE_PADRAO.includes(chave) ||
    (chave === 'pedidos.excluir_cancelado' && usuario.canDelete)
  );
}

export function temAlgumaPermissao(
  usuario: Parameters<typeof temPermissao>[0],
  chaves: PermissaoChave[],
): boolean {
  return chaves.some((chave) => temPermissao(usuario, chave));
}
