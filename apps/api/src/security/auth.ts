/**
 * auth.ts — senhas e tokens de login.
 *
 * - Senha: nunca guardamos a senha em si, só um "hash" dela (PBKDF2 com
 *   salt aleatório). Mesmo que alguém veja o banco, não descobre a senha.
 * - Token: depois do login, o servidor entrega um token assinado (JWT).
 *   O navegador guarda esse token e o envia em cada chamada à API.
 *   A assinatura usa o segredo JWT_SECRET (variável de ambiente).
 *
 * Usamos a Web Crypto API, que existe tanto no Node moderno quanto no
 * Cloudflare Workers — por isso o mesmo código roda nos dois lugares.
 */

const encoder = new TextEncoder();

function bytesParaBase64Url(bytes: Uint8Array): string {
  let binario = '';
  bytes.forEach((b) => (binario += String.fromCharCode(b)));
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlParaBytes(texto: string): Uint8Array {
  const base64 = texto.replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

/** Gera o hash da senha para guardar no banco. Formato: pbkdf2$salt$hash */
export async function hashSenha(senha: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey('raw', encoder.encode(senha), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    chave,
    256,
  );
  return `pbkdf2$${bytesParaBase64Url(salt)}$${bytesParaBase64Url(new Uint8Array(bits))}`;
}

/** Confere se a senha digitada bate com o hash guardado. */
export async function conferirSenha(senha: string, guardado: string): Promise<boolean> {
  const partes = guardado.split('$');
  if (partes.length !== 3) return false;
  const salt = base64UrlParaBytes(partes[1]);
  const chave = await crypto.subtle.importKey('raw', encoder.encode(senha), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    chave,
    256,
  );
  return bytesParaBase64Url(new Uint8Array(bits)) === partes[2];
}

export interface TokenPayload {
  sub: number; // id do usuário
  name: string;
  role: 'admin' | 'atendente' | 'designer' | 'cliente';
  canDelete: boolean;
  /**
   * Versão da sessão (users.session_version). Trocar/redefinir a senha
   * incrementa a versão no banco e os tokens antigos param de valer.
   * Token emitido antes desta regra não tem `sv` e vale 0 — igual às
   * contas existentes (session_version=0), então ninguém é deslogado.
   */
  sv?: number;
  exp: number; // validade (segundos desde 1970)
}

async function chaveAssinatura(segredo: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** Cria o token de login (válido por 7 dias). */
export async function criarToken(
  payload: Omit<TokenPayload, 'exp'>,
  segredo: string,
): Promise<string> {
  const cabecalho = bytesParaBase64Url(
    encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })),
  );
  const corpo = bytesParaBase64Url(
    encoder.encode(
      JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600 }),
    ),
  );
  const assinatura = await crypto.subtle.sign(
    'HMAC',
    await chaveAssinatura(segredo),
    encoder.encode(`${cabecalho}.${corpo}`),
  );
  return `${cabecalho}.${corpo}.${bytesParaBase64Url(new Uint8Array(assinatura))}`;
}

/** Valida o token e devolve os dados do usuário, ou null se for inválido. */
export async function validarToken(token: string, segredo: string): Promise<TokenPayload | null> {
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const valido = await crypto.subtle.verify(
    'HMAC',
    await chaveAssinatura(segredo),
    base64UrlParaBytes(partes[2]),
    encoder.encode(`${partes[0]}.${partes[1]}`),
  );
  if (!valido) return null;
  try {
    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlParaBytes(partes[1])),
    ) as TokenPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    // Token antigo sem `sv` vale 0 (contas existentes têm session_version=0).
    return { ...payload, sv: typeof payload.sv === 'number' ? payload.sv : 0 };
  } catch {
    return null;
  }
}

/** Código numérico de 6 dígitos (verificação de e-mail / recuperação). */
export function gerarCodigo6Digitos(): string {
  // Rejeição de viés: descarta valores que enviesariam o resto por 1e6.
  const limite = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const sorteio = new Uint32Array(1);
  do {
    crypto.getRandomValues(sorteio);
  } while (sorteio[0] >= limite);
  return String(sorteio[0] % 1_000_000).padStart(6, '0');
}

/**
 * Hash do código de 6 dígitos para guardar no banco: HMAC-SHA256 com o
 * JWT_SECRET como chave, amarrado ao usuário e à finalidade ('verificar'
 * 'reset' ou 'trocar-email') — um código de verificação não serve para resetar a senha
 * nem para outra conta, e vazar o banco não revela o código (sem a chave
 * não dá para testar os 1 milhão de combinações offline).
 */
export async function hashCodigo(
  codigo: string,
  segredo: string,
  usuarioId: number,
  finalidade: 'verificar' | 'reset' | 'trocar-email',
): Promise<string> {
  const assinatura = await crypto.subtle.sign(
    'HMAC',
    await chaveAssinatura(segredo),
    encoder.encode(`codigo:${finalidade}:${usuarioId}:${codigo}`),
  );
  return bytesParaBase64Url(new Uint8Array(assinatura));
}

/** Confere o código digitado contra o hash guardado (comparação em tempo constante). */
export async function conferirCodigo(
  codigo: string,
  guardado: string | null,
  segredo: string,
  usuarioId: number,
  finalidade: 'verificar' | 'reset' | 'trocar-email',
): Promise<boolean> {
  if (!guardado) return false;
  const calculado = await hashCodigo(codigo, segredo, usuarioId, finalidade);
  if (calculado.length !== guardado.length) return false;
  let diferenca = 0;
  for (let i = 0; i < calculado.length; i++) {
    diferenca |= calculado.charCodeAt(i) ^ guardado.charCodeAt(i);
  }
  return diferenca === 0;
}
