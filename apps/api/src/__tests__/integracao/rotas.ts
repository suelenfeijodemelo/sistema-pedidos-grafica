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
 * - `personalizar-notificacoes-cep`: casos completos de aparência,
 *   pontos de retirada, clientes, notificações e CEP — Rodada 3.
 *   Com isso, as rotas têm casos completos (ver docs/TESTES.md).
 * - Passo 8, Rodada 2: +4 rotas de pagamentos (73 no total).
 * - Fase 1, Rodada 8B: +6 rotas de acabamentos (84 no total; casos
 *   completos em `fase1-rodada8b.test.ts`).
 * - Fase 2, 4.3+4.5+4.6: +4 rotas de abandonados/recuperação (88 no
 *   total; casos completos em `fase2-status-recuperacao.test.ts`).
 * - Fase 3, Rodada 3A: +4 rotas de perfis de acesso (92 no total;
 *   casos completos em `fase3-rodada3a.test.ts`).
 * - Fase 3, Rodada 3B: +6 rotas de senha/recibo (98 no total;
 * - Fase 4, Rodada 4A: +7 rotas do editor visual (105 no total;
 *   casos completos em `fase4-rodada4a.test.ts`).
 * - Fase 4, Rodada 4B: +6 rotas de dados (111 no total; casos
 *   completos em `fase4-rodada4b.test.ts`).
 *   casos completos em `fase3-rodada3b.test.ts`).
 * - Fase 4, Rodada 4C: +10 rotas de integrações (121 no total;
 *   casos completos em `fase4-rodada4c.test.ts`).
 * - Fase 4, Rodada 4D: +3 rotas do feed OLX (124 no total; casos
 *   completos em `fase4-rodada4d.test.ts`).
 * - Fase 5, Rodada 5A: +5 rotas de identidade (129 no total; casos
 *   completos em `fase5-rodada5a.test.ts`).
 * - Fase 5, Rodada 5C: +2 rotas de licença (131 no total; casos
 *   completos em `fase5-rodada5c.test.ts`).
 * - Fase 5, Rodada 5E: +7 rotas de operação/suporte/saída (138 no
 *   total; casos completos em `fase5-rodada5e.test.ts`).
 */
export interface RotaApi {
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Modelo da rota, como está no código (com :id etc.), já com /api. */
  rota: string;
  /** Pública = visitante sem login pode chamar (middleware/auth.ts). */
  publica: boolean;
  /** Leitura por X-Api-Key: sem JWT, mas 401 sem chave válida. */
  chaveApi?: boolean;
  cobertura:
    | 'conta-e-acesso'
    | 'catalogo-pedidos'
    | 'personalizar-notificacoes-cep'
    | 'acabamentos-rodada8b'
    | 'recuperacao-fase2'
    | 'permissoes-fase3'
    | 'senha-recibo-fase3'
    | 'editor-visual-fase4'
    | 'dados-fase4'
    | 'integracoes-fase4'
    | 'identidade-fase5'
    | 'licenca-fase5'
    | 'operacao-fase5';
  /** Rodada em que os casos completos entram. */
  rodada: 1 | 2 | 3 | 8 | 9 | 10 | 11 | 12;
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
const rodada3 = (metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'personalizar-notificacoes-cep',
  rodada: 3,
});
const acabamentos8b = (metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'acabamentos-rodada8b',
  rodada: 8,
});

const recuperacaoFase2 = (metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'recuperacao-fase2',
  rodada: 9,
});

const permissoesFase3 = (metodo: RotaApi['metodo'], rota: string): RotaApi => ({
  metodo,
  rota,
  publica: false,
  cobertura: 'permissoes-fase3',
  rodada: 10,
});

const senhaReciboFase3 = (metodo: RotaApi['metodo'], rota: string): RotaApi => ({
  metodo,
  rota,
  publica: false,
  cobertura: 'senha-recibo-fase3',
  rodada: 10,
});

const editorVisualFase4 = (metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'editor-visual-fase4',
  rodada: 11,
});

const dadosFase4 = (metodo: RotaApi['metodo'], rota: string): RotaApi => ({
  metodo,
  rota,
  publica: false,
  cobertura: 'dados-fase4',
  rodada: 11,
});

const integracoesFase4 = (
  metodo: RotaApi['metodo'],
  rota: string,
  publica = false,
): RotaApi => ({
  metodo,
  rota,
  // Leitura por chave não é pública: sem X-Api-Key responde 401.
  publica: false,
  chaveApi: publica,
  cobertura: 'integracoes-fase4',
  rodada: 11,
});

const identidadeFase5 = (metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'identidade-fase5',
  rodada: 12,
});

const licencaFase5 = (metodo: RotaApi['metodo'], rota: string): RotaApi => ({
  metodo,
  rota,
  publica: false,
  cobertura: 'licenca-fase5',
  rodada: 12,
});

const operacaoFase5 = (metodo: RotaApi['metodo'], rota: string, publica = false): RotaApi => ({
  metodo,
  rota,
  publica,
  cobertura: 'operacao-fase5',
  rodada: 12,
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
  senhaReciboFase3('POST', '/api/users/:id/reset-password'),
  permissoesFase3('GET', '/api/access-profiles'),
  permissoesFase3('GET', '/api/access-profiles/audit'),
  permissoesFase3('POST', '/api/access-profiles'),
  permissoesFase3('PATCH', '/api/access-profiles/:id'),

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
  catalogoPedidos('GET', '/api/orders/:id/payments'),
  catalogoPedidos('POST', '/api/orders/:id/payments'),
  catalogoPedidos('POST', '/api/orders/:id/payments/:paymentId/confirm'),
  catalogoPedidos('POST', '/api/orders/:id/payments/:paymentId/reverse'),
  catalogoPedidos('POST', '/api/orders/:id/art-service'),
  // Responsáveis por etapa (Fase 1, Rodada 7): só equipe.
  catalogoPedidos('GET', '/api/orders/:id/stage-assignments'),
  catalogoPedidos('PUT', '/api/orders/:id/stage-assignments/:stage'),
  // Abandonados/recuperação (Fase 2, 4.5/4.6): recuperar e
  // configuração só da administradora; opt-out é da equipe.
  recuperacaoFase2('POST', '/api/orders/:id/recover-abandoned'),
  recuperacaoFase2('PATCH', '/api/orders/:id/recovery-opt-out'),
  // Entrega assinada/recibo (Fase 3, Rodada 3B).
  senhaReciboFase3('POST', '/api/orders/:id/deliver'),
  senhaReciboFase3('GET', '/api/orders/:id/receipt'),
  senhaReciboFase3('GET', '/api/orders/:id/receipt/download'),
  senhaReciboFase3('POST', '/api/orders/:id/receipt/resend-email'),
  senhaReciboFase3('POST', '/api/orders/:id/receipt/versions'),
  catalogoPedidos('GET', '/api/storage/status'),
  catalogoPedidos('GET', '/api/clients'),
  catalogoPedidos('GET', '/api/summary'),

  // Personalizar, pontos de retirada e clientes — config.routes.ts (Rodada 3)
  rodada3('GET', '/api/appearance', true),
  rodada3('PUT', '/api/appearance'),
  // Restaurar padrão com cópia/desfazer (Fase 1, Rodada 6): só adm.
  rodada3('GET', '/api/appearance/restore-backup'),
  rodada3('POST', '/api/appearance/restore-default'),
  rodada3('POST', '/api/appearance/restore-backup'),
  // Só logo/banner/vitrine são públicas; os demais destinos exigem login.
  // Editor visual (Fase 4, Rodada 4A): rascunho/histórico só equipe
  // com permissão; imagem do rascunho só com token de prévia na URL.
  editorVisualFase4('GET', '/api/appearance/editor'),
  editorVisualFase4('PUT', '/api/appearance/draft'),
  editorVisualFase4('POST', '/api/appearance/draft/publish'),
  editorVisualFase4('DELETE', '/api/appearance/draft'),
  editorVisualFase4('GET', '/api/appearance/versions'),
  editorVisualFase4('POST', '/api/appearance/versions/:id/restore'),
  editorVisualFase4('GET', '/api/appearance/draft/images/:destino', true),
  rodada3('GET', '/api/appearance/images/:destino', true),
  rodada3('PUT', '/api/appearance/images/:destino'),
  rodada3('DELETE', '/api/appearance/images/:destino'),
  rodada3('GET', '/api/pickup-points', true),
  rodada3('POST', '/api/pickup-points'),
  rodada3('PATCH', '/api/pickup-points/:id'),
  rodada3('DELETE', '/api/pickup-points/:id'),
  recuperacaoFase2('GET', '/api/recovery-settings'),
  recuperacaoFase2('PUT', '/api/recovery-settings'),
  rodada3('GET', '/api/customers'),
  rodada3('POST', '/api/customers/:id/reativar'),
  rodada3('GET', '/api/customers/:id'),
  rodada3('POST', '/api/customers'),
  rodada3('PATCH', '/api/customers/:id'),

  // Notificações — notifications.routes.ts (Rodada 3)
  rodada3('GET', '/api/notifications'),
  rodada3('GET', '/api/notifications/unread-count'),
  rodada3('PATCH', '/api/notifications/:id/read'),
  rodada3('POST', '/api/notifications/read-all'),
  rodada3('DELETE', '/api/notifications/read'),
  rodada3('DELETE', '/api/notifications/:id'),

  // CEP — cep.routes.ts (Rodada 3)
  rodada3('GET', '/api/cep/:cep'),

  // Acabamentos — finishes.routes.ts (Fase 1, Rodada 8B): cadastro e
  // foto só da administradora; só a leitura da foto é pública.
  acabamentos8b('GET', '/api/finishes'),
  acabamentos8b('POST', '/api/finishes'),
  acabamentos8b('PATCH', '/api/finishes/:id'),
  acabamentos8b('DELETE', '/api/finishes/:id'),
  acabamentos8b('POST', '/api/finishes/:id/photo'),
  acabamentos8b('GET', '/api/finishes/:id/photo', true),

  // Dados — dados.routes.ts (Fase 4, Rodada 4B): exportar/importar
  // só com dados.exportar/dados.importar (nascem só da administradora).
  dadosFase4('GET', '/api/data/exports/products'),
  dadosFase4('GET', '/api/data/exports/orders'),
  dadosFase4('GET', '/api/data/exports/customers'),
  dadosFase4('GET', '/api/data/history'),
  dadosFase4('POST', '/api/data/imports/products/preview'),
  dadosFase4('POST', '/api/data/imports/products/confirm'),
  dadosFase4('GET', '/api/data/marketplace/olx/preview'),
  dadosFase4('PUT', '/api/data/marketplace/olx/config'),
  dadosFase4('POST', '/api/data/marketplace/olx/export'),

  // Integrações — integracoes.routes.ts (Fase 4, Rodada 4C): gestão
  // só administradora; leituras /data só com X-Api-Key + escopo.
  integracoesFase4('GET', '/api/integrations'),
  integracoesFase4('POST', '/api/integrations/webhooks'),
  integracoesFase4('PATCH', '/api/integrations/webhooks/:id'),
  integracoesFase4('DELETE', '/api/integrations/webhooks/:id'),
  integracoesFase4('POST', '/api/integrations/webhook-deliveries/:id/resend'),
  integracoesFase4('POST', '/api/integrations/api-keys'),
  integracoesFase4('DELETE', '/api/integrations/api-keys/:id'),
  integracoesFase4('GET', '/api/integrations/data/products', true),
  integracoesFase4('GET', '/api/integrations/data/orders', true),
  integracoesFase4('GET', '/api/integrations/data/customers', true),

  // Identidade da instalação — installation.routes.ts (Fase 5, 5A):
  // leitura pública mínima/ícone/manifest; configuração só com
  // site.identidade (sensível, só administradora).
  identidadeFase5('GET', '/api/installation', true),
  identidadeFase5('GET', '/api/installation/settings'),
  identidadeFase5('PUT', '/api/installation'),
  identidadeFase5('GET', '/api/installation/icon.svg', true),
  identidadeFase5('GET', '/api/installation/manifest.webmanifest', true),
  licencaFase5('GET', '/api/license'),
  licencaFase5('POST', '/api/license/import'),
  operacaoFase5('GET', '/api/operation'),
  operacaoFase5('POST', '/api/operation/support-grants'),
  operacaoFase5('POST', '/api/operation/support-grants/:id/revoke'),
  operacaoFase5('POST', '/api/operation/support-access/check', true),
  operacaoFase5('POST', '/api/operation/exit/start'),
  operacaoFase5('POST', '/api/operation/exit/export'),
  operacaoFase5('POST', '/api/operation/exit/update'),
];

/** Troca os parâmetros por valores concretos para a varredura sem login. */
export function caminhoConcreto(rota: string): string {
  return rota
    .replace(':destino', 'logo')
    .replace(':variationId', 'v1')
    .replace(':fileId', '999999')
    .replace(':cep', '50000000')
    .replace(':stage', 'arte')
    .replace(/:id/g, '999999');
}
