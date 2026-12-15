/**
 * Inventário de TODAS as rotas da API para os testes de integração.
 *
 * O teste `cobertura-rotas.test.ts` lê os arquivos de rotas
 * (`apps/api/src/routes/*.ts` + `app.ts`) e FALHA se existir rota que
 * não esteja aqui — rota nova sem teste não entra despercebida.
 *
 * `cobertura` diz até onde o teste de integração já vai:
 * - `conta-e-acesso`: casos completos (sucesso, sem login, perfil sem
 *   permissão, inválido, inexistente, dado de outro) — Rodada 1.
 * - `catalogo-pedidos`: casos completos de produtos, status e pedidos
 *   — Rodada 2.
 * - `sem-login`: por enquanto só o caso "sem login" da varredura geral;
 *   os casos completos entram na Rodada 3 (ver docs/TESTES.md).
 */
export interface RotaApi {
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Modelo da rota, como está no código (com :id etc.), já com /api. */
  rota: string;
  /** Pública = visitante sem login pode chamar (middleware/auth.ts). */
  publica: boolean;
  cobertura: 'conta-e-acesso' | 'catalogo-pedidos' | 'sem-login';
  /** Rodada em que os casos completos entram. */
  rodada: 1 | 2 | 3;
}

const conta = (metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'conta-e-acesso',
  rodada: 1,
});
const catalogoPedidos = (metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'catalogo-pedidos',
  rodada: 2,
});
const depois = (rodada: 3, metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'sem-login',
  rodada,
});

export const TODAS_ROTAS_API: RotaApi[] = [
  // Saúde do sistema (app.ts)
  conta('GET', '/api/health', true),

  // Conta e acesso — auth.routes.ts (Rodada 1)
  conta('GET', '/api/setup/status', true),
  conta('POST', '/api/setup', true),
  conta('GET', '/api/auth/canais-codigo', true),
  conta('POST', '/api/auth/login', true),
  conta('POST', '/api/auth/register-client', true),
  conta('POST', '/api/auth/verify-email', true),
  conta('POST', '/api/auth/resend-verification', true),
  conta('POST', '/api/auth/forgot-password', true),
  conta('POST', '/api/auth/reset-password', true),
  conta('POST', '/api/auth/change-password'),
  conta('GET', '/api/me'),
  conta('PATCH', '/api/me'),
  conta('POST', '/api/auth/me/email-change'),
  conta('POST', '/api/auth/me/email-change/confirm'),
  conta('POST', '/api/me/lgpd-accept'),

  // Perfis — users.routes.ts (Rodada 1)
  conta('GET', '/api/users'),
  conta('POST', '/api/users'),
  conta('PATCH', '/api/users/:id'),
  conta('DELETE', '/api/users/:id'),

  // Catálogo/produtos — products.routes.ts (Rodada 2)
  catalogoPedidos('GET', '/api/products', true),
  catalogoPedidos('POST', '/api/products'),
  catalogoPedidos('PATCH', '/api/products/:id'),
  catalogoPedidos('DELETE', '/api/products/:id'),
  catalogoPedidos('POST', '/api/products/:id/photo'),
  catalogoPedidos('POST', '/api/products/:id/template'),
  catalogoPedidos('POST', '/api/products/:id/variations/:variationId/photo'),
  catalogoPedidos('GET', '/api/products/:id/variations/:variationId/photo', true),
  catalogoPedidos('GET', '/api/products/:id/photo', true),
  catalogoPedidos('GET', '/api/products/:id/template'),

  // Status personalizados — statuses.routes.ts (Rodada 2)
  catalogoPedidos('GET', '/api/statuses'),
  catalogoPedidos('POST', '/api/statuses'),
  catalogoPedidos('PATCH', '/api/statuses/:id'),
  catalogoPedidos('DELETE', '/api/statuses/:id'),

  // Pedidos — orders.routes.ts (Rodada 2)
  catalogoPedidos('GET', '/api/orders'),
  catalogoPedidos('POST', '/api/orders'),
  catalogoPedidos('POST', '/api/orders/bulk-delete'),
  catalogoPedidos('GET', '/api/orders/:id'),
  catalogoPedidos('PATCH', '/api/orders/:id'),
  catalogoPedidos('DELETE', '/api/orders/:id'),
  catalogoPedidos('POST', '/api/orders/:id/approve'),
  catalogoPedidos('POST', '/api/orders/:id/files'),
  catalogoPedidos('GET', '/api/orders/:id/files/:fileId/download'),
  catalogoPedidos('DELETE', '/api/orders/:id/files/:fileId'),
  catalogoPedidos('POST', '/api/orders/:id/art-service'),
  catalogoPedidos('GET', '/api/storage/status'),
  catalogoPedidos('GET', '/api/clients'),
  catalogoPedidos('GET', '/api/summary'),

  // Personalizar, pontos de retirada e clientes — config.routes.ts (Rodada 3)
  depois(3, 'GET', '/api/appearance', true),
  depois(3, 'PUT', '/api/appearance'),
  // Só logo/banner/vitrine são públicas; os demais destinos exigem login.
  depois(3, 'GET', '/api/appearance/images/:destino', true),
  depois(3, 'PUT', '/api/appearance/images/:destino'),
  depois(3, 'DELETE', '/api/appearance/images/:destino'),
  depois(3, 'GET', '/api/pickup-points', true),
  depois(3, 'POST', '/api/pickup-points'),
  depois(3, 'PATCH', '/api/pickup-points/:id'),
  depois(3, 'DELETE', '/api/pickup-points/:id'),
  depois(3, 'GET', '/api/customers'),
  depois(3, 'POST', '/api/customers/:id/reativar'),
  depois(3, 'GET', '/api/customers/:id'),
  depois(3, 'POST', '/api/customers'),
  depois(3, 'PATCH', '/api/customers/:id'),

  // Notificações — notifications.routes.ts (Rodada 3)
  depois(3, 'GET', '/api/notifications'),
  depois(3, 'GET', '/api/notifications/unread-count'),
  depois(3, 'PATCH', '/api/notifications/:id/read'),
  depois(3, 'POST', '/api/notifications/read-all'),
  depois(3, 'DELETE', '/api/notifications/read'),
  depois(3, 'DELETE', '/api/notifications/:id'),

  // CEP — cep.routes.ts (Rodada 3)
  depois(3, 'GET', '/api/cep/:cep'),
];

/** Troca os parâmetros por valores concretos para a varredura sem login. */
export function caminhoConcreto(rota: string): string {
  return rota
    .replace(':destino', 'logo')
    .replace(':variationId', 'v1')
    .replace(':fileId', '999999')
    .replace(':cep', '50000000')
    .replace(/:id/g, '999999');
}
