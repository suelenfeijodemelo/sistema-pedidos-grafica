import type { TokenPayload } from '../security/auth';

/**
 * Notificações internas — regras puras de visibilidade por perfil.
 *
 * Quem recebe o quê (decidido no servidor, nunca na tela):
 * - admin: tudo;
 * - atendente: pedidos que ele atende ou pedidos sem atendente
 *   (ex.: pedido criado pelo cliente, aguardando alguém pegar);
 * - cliente: só os próprios pedidos.
 * Eventos sem pedido (ex.: cliente novo) vão só para a equipe.
 */
export const TIPOS_NOTIFICACAO = [
  'novo_pedido',
  'pedido_em_verificacao',
  'arte_em_criacao',
  'arte_em_aprovacao',
  'pagamento_pendente_aprovacao',
  'arte_aprovada',
  'pagamento',
  'status_alterado',
  'atrasado',
  'orcamento',
  'cliente_novo',
  'entrega_retirada',
  'arquivo',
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

/** Um usuário pode ver notificações deste pedido? */
export function podeVerNotificacaoDoPedido(
  usuario: UsuarioParaNotificacao,
  pedido: PedidoParaNotificacao,
): boolean {
  if (usuario.role === 'admin') return true;
  if (usuario.role === 'atendente') {
    return pedido.attendantId === null || pedido.attendantId === usuario.id;
  }
  if (usuario.role === 'cliente') return pedido.clientUserId === usuario.id;
  return false;
}

/**
 * Destinatários de um evento de pedido. Quem fez a ação não se
 * autonotifica (exceto quando é o cliente e o evento é de confirmação,
 * controlado por `incluirAtor`).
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
    .filter((u) => u.role === 'admin' || u.role === 'atendente')
    .filter((u) => u.id !== atorId)
    .map((u) => u.id);
}

export const ROTULOS_STATUS_NOTIFICACAO: Record<string, string> = {
  orcamento_enviado: 'Orçamento enviado',
  pedido_em_verificacao: 'Pedido em verificação',
  arte_em_criacao: 'Arte em processo de criação',
  arte_em_aprovacao: 'Arte em aprovação',
  pagamento_pendente_aprovacao: 'Pagamento pendente de aprovação',
  aguardando_pagamento: 'Aguardando pagamento',
  pago_50: 'Pago 50%',
  pago: 'Pago',
  em_producao: 'Em produção',
  pronto: 'Pronto',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
  atrasado: 'Atrasado',
};

export function rotuloStatus(status: string): string {
  return ROTULOS_STATUS_NOTIFICACAO[status] ?? status;
}

/** TokenPayload mínimo para testes de visibilidade. */
export function usuarioToken(id: number, role: TokenPayload['role']): TokenPayload {
  return { sub: id, name: `Usuário ${id}`, role, canDelete: role === 'admin', exp: 0 };
}
