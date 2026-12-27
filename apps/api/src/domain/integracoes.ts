/**
 * Integrações (Fase 4, Rodada 4C): regras puras de webhooks de saída
 * e chaves de API somente leitura.
 *
 * Segurança em camadas:
 * - webhook só HTTPS público, sem credencial na URL, sem porta
 *   alternativa e sem endereço interno/local/metadata (SSRF);
 * - payload mínimo montado por lista branca: nunca documento,
 *   endereço, WhatsApp, e-mail, assinatura, senha ou segredo;
 * - assinatura HMAC-SHA256 sobre `timestamp.corpo` (replay fica
 *   detectável pelo timestamp) e segredo exibido uma única vez;
 * - chave de API aleatória guardada só como hash SHA-256 + prefixo.
 * DNS que resolve para rede interna não é visível daqui (o fetch do
 * Worker resolve fora); por isso também não seguimos redirect e o
 * destino precisa ser HTTPS público na porta padrão.
 */

export const EVENTOS_WEBHOOK = [
  'order.created',
  'order.status_changed',
  'order.payment_confirmed',
  'order.ready',
  'order.delivered',
  'order.abandoned',
] as const;
export type EventoWebhook = (typeof EVENTOS_WEBHOOK)[number];
export const ehEventoWebhook = (v: string): v is EventoWebhook =>
  (EVENTOS_WEBHOOK as readonly string[]).includes(v);

export const ROTULOS_EVENTO_WEBHOOK: Record<EventoWebhook, string> = {
  'order.created': 'Pedido criado',
  'order.status_changed': 'Status do pedido mudou',
  'order.payment_confirmed': 'Pagamento confirmado',
  'order.ready': 'Pedido pronto',
  'order.delivered': 'Pedido entregue/retirado',
  'order.abandoned': 'Pedido abandonado',
};

export const ESCOPOS_API = ['produtos.ler', 'pedidos.ler', 'clientes.ler'] as const;
export type EscopoApi = (typeof ESCOPOS_API)[number];
export const ehEscopoApi = (v: string): v is EscopoApi =>
  (ESCOPOS_API as readonly string[]).includes(v);

export const MAX_TENTATIVAS_WEBHOOK = 5;
/** Espera antes da próxima tentativa, por nº de tentativas já feitas. */
export const ESPERA_WEBHOOK_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000];
export const LIMITE_CHAVE_API_MINUTO = 60;

const encoder = new TextEncoder();

function bytesBase64Url(bytes: Uint8Array): string {
  let binario = '';
  bytes.forEach((b) => (binario += String.fromCharCode(b)));
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function base64UrlBytes(texto: string): Uint8Array {
  const base64 = texto.replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}
export function segredoAleatorio(prefixo: string, bytes = 32): string {
  return `${prefixo}${bytesBase64Url(crypto.getRandomValues(new Uint8Array(bytes)))}`;
}

export async function sha256Base64Url(texto: string): Promise<string> {
  const resumo = await crypto.subtle.digest('SHA-256', encoder.encode(texto));
  return bytesBase64Url(new Uint8Array(resumo));
}

/** Assinatura do webhook: HMAC-SHA256 de `timestamp.corpo`. */
export async function assinarWebhook(
  segredo: string,
  timestampSegundos: number,
  corpo: string,
): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw',
    encoder.encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const assinatura = await crypto.subtle.sign(
    'HMAC',
    chave,
    encoder.encode(`${timestampSegundos}.${corpo}`),
  );
  const hex = [...new Uint8Array(assinatura)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `t=${timestampSegundos},v1=${hex}`;
}

/**
 * Cifra o segredo do webhook para guardar no banco (AES-GCM, chave
 * derivada do segredo do servidor). Sem isso, quem lesse o banco
 * poderia forjar assinaturas. Se o segredo do servidor trocar, os
 * webhooks antigos param de assinar e precisam ser recriados —
 * comportamento honesto, registrado no manual.
 */
async function chaveCifra(segredoServidor: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`cardgraf-webhook-secret:${segredoServidor}`),
  );
  return crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function cifrarSegredoWebhook(
  segredo: string,
  segredoServidor: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    await chaveCifra(segredoServidor),
    encoder.encode(segredo),
  );
  return `v1.${bytesBase64Url(iv)}.${bytesBase64Url(new Uint8Array(cifrado))}`;
}
export async function decifrarSegredoWebhook(
  guardado: string,
  segredoServidor: string,
): Promise<string> {
  const [, iv, cifrado] = guardado.split('.');
  if (!iv || !cifrado) throw new Error('Segredo de webhook em formato desconhecido.');
  const aberto = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64UrlBytes(iv) as BufferSource },
    await chaveCifra(segredoServidor),
    base64UrlBytes(cifrado) as BufferSource,
  );
  return new TextDecoder().decode(aberto);
}

/** IPv4 privado/reservado/loopback/link-local/metadata? */
function ipv4Interno(host: string): boolean | null {
  const partes = host.split('.');
  if (partes.length !== 4 || partes.some((p) => !/^\d{1,3}$/.test(p))) return null;
  const [a, b] = partes.map(Number);
  if (partes.some((p) => Number(p) > 255)) return true;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) || // link-local + metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast/reservado
  );
}
function ipv6Interno(hostBruto: string): boolean {
  const host = hostBruto.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host.includes(':')) return false;
  if (host === '::1' || host === '::') return true;
  // Link-local fe80::/10, unique-local fc00::/7, multicast ff00::/8.
  const primeiro = host.split(':')[0];
  const valor = Number.parseInt(primeiro || '0', 16);
  if (valor >= 0xfe80 && valor <= 0xfebf) return true;
  if (valor >= 0xfc00 && valor <= 0xfdff) return true;
  if (valor >= 0xff00) return true;
  // IPv4 mapeado ::ffff:a.b.c.d ou ::ffff:xxxx:xxxx
  const mapeado = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(host);
  if (mapeado) return ipv4Interno(mapeado[1]) ?? true;
  if (host.startsWith('::ffff:')) return true;
  return false;
}

export interface UrlWebhookValidada {
  url: string;
}
/**
 * Valida o endereço do webhook. Devolve a URL normalizada ou lança
 * Error com mensagem nomeando o problema (a rota vira VALIDACAO).
 */
export function validarUrlWebhook(bruta: string): UrlWebhookValidada {
  let url: URL;
  try {
    url = new URL(bruta.trim());
  } catch {
    throw new Error('Informe um endereço válido para o webhook, começando com https://.');
  }
  if (url.protocol !== 'https:')
    throw new Error('O webhook precisa ser HTTPS (endereço começando com https://).');
  if (url.username || url.password)
    throw new Error('O endereço do webhook não pode conter usuário/senha na URL.');
  if (url.port && url.port !== '443')
    throw new Error('O webhook precisa usar a porta padrão do HTTPS (443).');
  const host = url.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home') ||
    host.endsWith('.lan') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('O webhook não pode apontar para endereço interno/local.');
  }
  if (ipv4Interno(host) || ipv6Interno(host))
    throw new Error('O webhook não pode apontar para IP interno, local ou reservado.');
  // Nome público precisa ter ponto (evita nome de rede interna sem domínio).
  if (!host.includes('.') && !host.includes(':'))
    throw new Error('Informe o domínio público completo do webhook (ex.: https://exemplo.com/hook).');
  url.hash = '';
  return { url: url.toString() };
}

/** Retrato mínimo do pedido p/ webhook/API — lista branca explícita. */
export interface PedidoIntegracao {
  id: number;
  code: string;
  clientName?: string;
  productionStatus?: string | null;
  paymentStatus?: string | null;
  status?: string;
  customStatusId?: number | null;
  totalCents?: number;
  paidCents?: number;
  pendingPaymentCents?: number;
  remainingCents?: number;
  deliveryType?: string;
  dueDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
  items?: { productName?: string; quantity?: number; variationLabel?: string }[];
}

export function pedidoMinimo(pedido: PedidoIntegracao) {
  return {
    id: pedido.id,
    code: pedido.code,
    clientName: pedido.clientName ?? '',
    productionStatus: pedido.productionStatus ?? pedido.status ?? '',
    paymentStatus: pedido.paymentStatus ?? '',
    customStatusId: pedido.customStatusId ?? null,
    totalCents: pedido.totalCents ?? 0,
    paidCents: pedido.paidCents ?? 0,
    pendingPaymentCents: pedido.pendingPaymentCents ?? 0,
    remainingCents: pedido.remainingCents ?? 0,
    deliveryType: pedido.deliveryType ?? '',
    dueDate: pedido.dueDate ?? null,
    createdAt: pedido.createdAt ?? null,
    updatedAt: pedido.updatedAt ?? null,
    items: (pedido.items ?? []).slice(0, 50).map((item) => ({
      productName: item.productName ?? '',
      quantity: item.quantity ?? 0,
      variationLabel: item.variationLabel ?? '',
    })),
  };
}

export function montarPayloadWebhook(
  evento: EventoWebhook,
  eventId: string,
  pedido: PedidoIntegracao,
  extras: Record<string, unknown> = {},
) {
  // Extras também passam por lista branca de chaves simples: nada de
  // objeto livre vindo de fora entrar no payload.
  const permitidos: Record<string, unknown> = {};
  for (const chave of [
    'previousProductionStatus',
    'previousPaymentStatus',
    'paymentId',
    'paymentAmountCents',
    'abandonedAt',
  ]) {
    if (extras[chave] !== undefined) permitidos[chave] = extras[chave];
  }
  return {
    id: eventId,
    type: evento,
    createdAt: new Date().toISOString(),
    data: { order: pedidoMinimo(pedido), ...permitidos },
  };
}
