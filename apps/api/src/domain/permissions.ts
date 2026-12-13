import type { TokenPayload } from '../security/auth';
export type Role = TokenPayload['role'];

/** Regras de permissão validadas pela Suelen — funções puras e testáveis. */
export const podeGerenciarProdutos = (u: TokenPayload) => u.role === 'admin';
export const podeExcluirStatus = (u: TokenPayload) => u.role === 'admin';
export const podeGerenciarPerfis = (u: TokenPayload) => u.role === 'admin';
export const ehEquipe = (u: TokenPayload) => u.role === 'admin' || u.role === 'atendente';

/**
 * Excluir pedido: admin em qualquer status; atendente COM permissão só
 * pedido cancelado (status fixo); sem permissão/cliente nunca.
 */
export function podeExcluirPedido(
  usuario: TokenPayload,
  pedido: { status: string; customStatusId: number | null },
): boolean {
  if (usuario.role === 'admin') return true;
  return (
    usuario.role === 'atendente' &&
    usuario.canDelete &&
    pedido.status === 'cancelado' &&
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
