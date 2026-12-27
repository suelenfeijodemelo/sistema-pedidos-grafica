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

/**
 * Hash de senha VERSIONADO (Passo 10, Rodada D; manual §45).
 *
 * Formato novo: `pbkdf2-sha256$v1$<iterações>$<salt>$<hash>` — o próprio
 * texto guardado diz algoritmo, versão e custo, então dá para ajustar o
 * PBKDF2 no futuro sem quebrar senhas existentes: quem tem formato/custo
 * antigo continua entrando e o hash é regravado no formato atual, de
 * forma transparente, no login bem-sucedido (ver `hashPrecisaAtualizar`
 * e o login em services/auth.service.ts).
 *
 * Formato antigo (antes da Rodada D): `pbkdf2$<salt>$<hash>`, sempre com
 * 100 mil iterações implícitas. Continua sendo aceito na conferência.
 *
 * Custo alvo mantido em 100 mil iterações de propósito: a medição do
 * §45 mostrou CPU do login p50 de 39,7 ms (teto gratuito de 10 ms), mas
 * enfraquecer a senha só para caber na cota trocaria segurança por cota
 * — a Rodada D ataca o abuso com atraso progressivo por conta/IP, e o
 * formato versionado deixa o caminho pronto para SUBIR o custo quando o
 * plano/CPU permitir, sem nova migração de senhas.
 */
export const ITERACOES_PBKDF2_ALVO = 100_000;
/** Teto de sanidade ao ler hash guardado (nunca derivar custo absurdo). */
const ITERACOES_PBKDF2_MAXIMAS = 2_000_000;
const ITERACOES_FORMATO_ANTIGO = 100_000;

interface HashSenhaAnalisado {
  iteracoes: number;
  salt: Uint8Array;
  hashEsperado: string;
  /** true = formato antigo ou custo abaixo do alvo: regravar no login. */
  precisaAtualizar: boolean;
}

function analisarHashSenha(guardado: string): HashSenhaAnalisado | null {
  const partes = guardado.split('$');
  try {
    if (partes.length === 3 && partes[0] === 'pbkdf2') {
      // Formato antigo, sem versão nem nº de iterações no texto.
      return {
        iteracoes: ITERACOES_FORMATO_ANTIGO,
        salt: base64UrlParaBytes(partes[1]),
        hashEsperado: partes[2],
        precisaAtualizar: true,
      };
    }
    if (partes.length === 5 && partes[0] === 'pbkdf2-sha256' && partes[1] === 'v1') {
      const iteracoes = Number(partes[2]);
      if (
        !Number.isInteger(iteracoes) ||
        iteracoes < 1_000 ||
        iteracoes > ITERACOES_PBKDF2_MAXIMAS
      ) {
        return null;
      }
      return {
        iteracoes,
        salt: base64UrlParaBytes(partes[3]),
        hashEsperado: partes[4],
        // Custo acima do alvo nunca é rebaixado: só atualiza quem está
        // abaixo (ou no formato antigo, tratado acima).
        precisaAtualizar: iteracoes < ITERACOES_PBKDF2_ALVO,
      };
    }
  } catch {
    return null;
  }
  return null;
}

/** true se o hash guardado deve ser regravado no formato/custo atual. */
export function hashPrecisaAtualizar(guardado: string): boolean {
  return analisarHashSenha(guardado)?.precisaAtualizar ?? false;
}

async function derivarPbkdf2(senha: string, salt: Uint8Array, iteracoes: number): Promise<string> {
  const chave = await crypto.subtle.importKey('raw', encoder.encode(senha), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: iteracoes, hash: 'SHA-256' },
    chave,
    256,
  );
  return bytesParaBase64Url(new Uint8Array(bits));
}

/** Gera o hash da senha para guardar no banco (formato versionado). */
export async function hashSenha(senha: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivarPbkdf2(senha, salt, ITERACOES_PBKDF2_ALVO);
  return `pbkdf2-sha256$v1$${ITERACOES_PBKDF2_ALVO}$${bytesParaBase64Url(salt)}$${hash}`;
}

/**
 * Confere se a senha digitada bate com o hash guardado (formato novo ou
 * antigo). Comparação em tempo constante; formato desconhecido = false.
 */
export async function conferirSenha(senha: string, guardado: string): Promise<boolean> {
  const analisado = analisarHashSenha(guardado);
  if (!analisado || analisado.salt.length < 8) return false;
  const calculado = await derivarPbkdf2(senha, analisado.salt, analisado.iteracoes);
  if (calculado.length !== analisado.hashEsperado.length) return false;
  let diferenca = 0;
  for (let i = 0; i < calculado.length; i++) {
    diferenca |= calculado.charCodeAt(i) ^ analisado.hashEsperado.charCodeAt(i);
  }
  return diferenca === 0;
}

/**
 * Hash (HMAC) de identificador/IP para a chave do contador de tentativas
 * de login: o banco guarda só o hash, nunca o e-mail/usuário digitado
 * nem o IP em claro (LGPD e higiene). Amarrado à finalidade para um
 * balde não colidir com outro.
 */
export async function hashBaldeLogin(
  valor: string,
  segredo: string,
  finalidade: 'identificador' | 'ip',
): Promise<string> {
  const assinatura = await crypto.subtle.sign(
    'HMAC',
    await chaveAssinatura(segredo),
    encoder.encode(`login:${finalidade}:${valor}`),
  );
  return bytesParaBase64Url(new Uint8Array(assinatura));
}

import type { PermissaoChave } from '@cardgraf/regras/permissoes';

export interface TokenPayload {
  sub: number; // id do usuário
  name: string;
  role: 'admin' | 'atendente' | 'designer' | 'cliente';
  canDelete: boolean;
  /** Permissões efetivas relidas do banco a cada requisição (V22). */
  permissions?: PermissaoChave[];
  accessProfileId?: number | null;
  accessProfileName?: string | null;
  isPrimaryAdmin?: boolean;
  /**
   * Senha temporária (V23): relido do banco a cada requisição; com
   * true, o middleware só libera GET /api/me e a troca de senha.
   */
  mustChangePassword?: boolean;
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
