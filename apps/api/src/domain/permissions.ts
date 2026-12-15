import type { TokenPayload } from '../security/auth';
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
export const podeGerenciarProdutos = (u: TokenPayload) => u.role === 'admin';
export const podeExcluirStatus = (u: TokenPayload) => u.role === 'admin';
export const podeGerenciarPerfis = (u: TokenPayload) => u.role === 'admin';
export const ehEquipe = (u: TokenPayload) => ehFuncionario(u.role);

/**
 * Excluir pedido: admin em qualquer status; atendente/designer COM permissão só
 * pedido cancelado (status fixo); sem permissão/cliente nunca.
 */
export function podeExcluirPedido(
  usuario: TokenPayload,
  pedido: { status: string; productionStatus?: string | null; customStatusId: number | null },
): boolean {
  if (usuario.role === 'admin') return true;
  return (
    (usuario.role === 'atendente' || usuario.role === 'designer') &&
    usuario.canDelete &&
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
