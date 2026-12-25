import type { TokenPayload } from '../security/auth';
import {
  ehPermissaoSensivel,
  permissoesLegadas,
  type PermissaoChave,
} from '@cardgraf/regras/permissoes';

export type { PermissaoChave };
export type Role = TokenPayload['role'];

/**
 * Funcionários × clientes (pedido da Suelen): funcionário é quem trabalha
 * na CardGraf (administradora, atendente e designer gráfico); cliente é
 * quem compra. Designer gráfico tem as MESMAS permissões do atendente —
 * muda a função/rótulo, não o acesso.
 */
export const PERFIS_FUNCIONARIO: Role[] = ['admin', 'atendente', 'designer'];
export const ehFuncionario = (role: string) => PERFIS_FUNCIONARIO.includes(role as Role);
export const grupoDoPerfil = (role: string): 'funcionario' | 'cliente' =>
  ehFuncionario(role) ? 'funcionario' : 'cliente';
export const ROTULOS_PERFIL: Record<string, string> = {
  admin: 'Administrador',
  atendente: 'Atendente',
  designer: 'Designer gráfico',
  cliente: 'Cliente',
};
export const rotuloPerfil = (role: string) => ROTULOS_PERFIL[role] ?? role;

/** Regras de permissão validadas pela Suelen — funções puras e testáveis. */
export function permissoesEfetivas(u: TokenPayload): PermissaoChave[] {
  if (u.role === 'cliente') return [];
  if (u.role === 'admin' && u.isPrimaryAdmin) return permissoesLegadas('admin', true);
  return u.permissions ?? permissoesLegadas(u.role, u.canDelete);
}

export function temPermissao(u: TokenPayload, chave: PermissaoChave): boolean {
  if (u.role === 'cliente') return false;
  if (ehPermissaoSensivel(chave) && u.role !== 'admin') return false;
  return permissoesEfetivas(u).includes(chave);
}

export const podeGerenciarProdutos = (u: TokenPayload) =>
  temPermissao(u, 'produtos.criar_editar');
export const podeExcluirStatus = (u: TokenPayload) => temPermissao(u, 'status.excluir');
export const podeGerenciarPerfis = (u: TokenPayload) =>
  temPermissao(u, 'pessoas.gerenciar_permissoes');
export const ehEquipe = (u: TokenPayload) => ehFuncionario(u.role);

/**
 * Excluir pedido: admin em qualquer status; atendente/designer COM permissão só
 * pedido cancelado (status fixo); sem permissão/cliente nunca.
 */
export function podeExcluirPedido(
  usuario: TokenPayload,
  pedido: { status: string; productionStatus?: string | null; customStatusId: number | null },
): boolean {
  if (temPermissao(usuario, 'pedidos.excluir_qualquer')) return true;
  return (
    temPermissao(usuario, 'pedidos.excluir_cancelado') &&
    // Cancelado é do eixo de produção (Passo 8); legado é reserva.
    (pedido.productionStatus || pedido.status) === 'cancelado' &&
    !pedido.customStatusId
  );
}

/** Cliente só acessa os próprios pedidos; equipe acessa todos. */
export function podeAcessarPedido(
  usuario: TokenPayload,
  pedido: { clientUserId: number | null },
): boolean {
  return ehEquipe(usuario) || pedido.clientUserId === usuario.sub;
}

/** Arte só aprova com layout de aprovação anexado. */
export const podeAprovarArte = (temLayoutAnexado: boolean) => temLayoutAnexado;
