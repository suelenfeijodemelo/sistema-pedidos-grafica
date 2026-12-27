import type { TokenPayload } from '../security/auth';
import { ROTULOS_STATUS } from '@cardgraf/regras/status';
import { ehFuncionario } from './permissions';

/**
 * Notificações internas — regras puras de destinatários por perfil.
 *
 * Quem recebe o quê (decidido no servidor, nunca na tela; pedido da dona:
 * "notificar atendente e adm" e status para todos os envolvidos):
 * - TODOS os funcionários (admin, atendentes e designers) recebem os eventos de qualquer
 *   pedido (não só quem atende);
 * - o cliente dono do pedido também recebe;
 * - quem fez a ação não se autonotifica.
 * Eventos sem pedido (ex.: cliente novo) vão só para a equipe.
 */
export const TIPOS_NOTIFICACAO = [
  'novo_pedido',
  'pedido_em_verificacao',
  'arte_em_criacao',
  'arte_em_aprovacao',
  'pagamento_pendente_aprovacao',
  'aguardando_pagamento',
  'arte_aprovada',
  'pagamento',
  'pagamento_confirmado',
  'status_alterado',
  'atrasado',
  'orcamento',
  'cliente_novo',
  'entrega_retirada',
  'arquivo',
  'pedido_excluido',
  'responsavel_etapa',
  'pedido_abandonado',
  'senha_redefinida',
] as const;
export type TipoNotificacao = (typeof TIPOS_NOTIFICACAO)[number];

export interface PedidoParaNotificacao {
  id: number;
  code: string;
  clientUserId: number | null;
  attendantId: number | null;
}

export interface UsuarioParaNotificacao {
  id: number;
  role: string;
}

/** Um usuário recebe notificações deste pedido? (equipe toda + cliente dono) */
export function podeVerNotificacaoDoPedido(
  usuario: UsuarioParaNotificacao,
  pedido: PedidoParaNotificacao,
): boolean {
  if (ehFuncionario(usuario.role)) return true;
  if (usuario.role === 'cliente') return pedido.clientUserId === usuario.id;
  return false;
}

/**
 * Destinatários de um evento de pedido: todos os funcionários e o
 * cliente dono. Quem fez a ação não se autonotifica (exceto quando é o
 * cliente e o evento é de confirmação, controlado por `incluirAtor`).
 */
export function destinatariosDoPedido(
  usuarios: UsuarioParaNotificacao[],
  pedido: PedidoParaNotificacao,
  atorId: number,
  incluirAtor = false,
): number[] {
  return usuarios
    .filter((u) => podeVerNotificacaoDoPedido(u, pedido))
    .filter((u) => incluirAtor || u.id !== atorId)
    .map((u) => u.id);
}

/** Destinatários de evento da equipe (sem pedido, ex.: cliente novo). */
export function destinatariosEquipe(usuarios: UsuarioParaNotificacao[], atorId: number): number[] {
  return usuarios
    .filter((u) => ehFuncionario(u.role))
    .filter((u) => u.id !== atorId)
    .map((u) => u.id);
}

/** Rótulos de status (fonte única em @cardgraf/regras/status). */
export const ROTULOS_STATUS_NOTIFICACAO: Record<string, string> = ROTULOS_STATUS;

export function rotuloStatus(status: string): string {
  return ROTULOS_STATUS_NOTIFICACAO[status] ?? status;
}

/** TokenPayload mínimo para testes de visibilidade. */
export function usuarioToken(id: number, role: TokenPayload['role']): TokenPayload {
  return { sub: id, name: `Usuário ${id}`, role, canDelete: role === 'admin', sv: 0, exp: 0 };
}
