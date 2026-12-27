import type { Usuario } from '../types';
import { retryAfterMsDe } from '../utils/sininho';
import { podeRepetirLeitura } from '../utils/retryLeitura';
import {
  EVENTO_SESSAO_EXPIRADA,
  EVENTO_TROCA_SENHA_OBRIGATORIA,
  ehSessaoExpirada,
  ehTrocaSenhaObrigatoria,
} from '../utils/sessao-expirada';

/**
 * Cliente HTTP da API REST.
 * - Guarda o token de login e o envia em cada chamada.
 * - Sucesso: envelope { data, meta? } -> devolve data (e meta se pedido).
 * - Erro: { codigo, mensagem, detalhes? } -> lança ApiError com código
 *   estável e mensagem amigável, para a tela mostrar em toast/modal.
 */
const CHAVE_TOKEN = 'cardgraf_token';
const CHAVE_USUARIO = 'cardgraf_usuario';

export class ApiError extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    readonly status: number,
    readonly detalhes?: unknown,
    /** Espera pedida pelo servidor no cabeçalho Retry-After (429/503). */
    readonly retryAfterMs?: number,
  ) {
    super(mensagem);
    this.name = 'ApiError';
  }
}

export function salvarSessao(token: string, user: Usuario) {
  localStorage.setItem(CHAVE_TOKEN, token);
  localStorage.setItem(CHAVE_USUARIO, JSON.stringify(user));
}

export function lerSessao(): { token: string; user: Usuario } | null {
  const token = localStorage.getItem(CHAVE_TOKEN);
  const user = localStorage.getItem(CHAVE_USUARIO);
  if (!token || !user) return null;
  try {
    return { token, user: JSON.parse(user) as Usuario };
  } catch {
    return null;
  }
}

export function sair() {
  localStorage.removeItem(CHAVE_TOKEN);
  localStorage.removeItem(CHAVE_USUARIO);
}

/**
 * Token guardado recusado (401 NAO_AUTENTICADO) = sessão expirada:
 * limpa a sessão e avisa o App uma única vez (depois de limpar não há
 * token, então as chamadas seguintes não repetem o aviso) para ir à
 * tela de login, em vez de empilhar erro vermelho sobre erro vermelho.
 */
function tratarSessaoExpirada(codigo: string | undefined, status: number, tinhaToken: boolean) {
  if (ehTrocaSenhaObrigatoria(codigo, status, tinhaToken)) {
    // Senha temporária: mantém a sessão (o token ainda troca a senha)
    // e avisa o App para mostrar só a tela de troca obrigatória.
    window.dispatchEvent(new CustomEvent(EVENTO_TROCA_SENHA_OBRIGATORIA));
    return;
  }
  if (!ehSessaoExpirada(codigo, status, tinhaToken)) return;
  sair();
  window.dispatchEvent(new CustomEvent(EVENTO_SESSAO_EXPIRADA));
}

async function tratarResposta<T>(resposta: Response, tinhaToken = false): Promise<T> {
  const corpo = (await resposta.json().catch(() => ({}))) as {
    data?: T;
    codigo?: string;
    mensagem?: string;
    detalhes?: unknown;
  };
  if (!resposta.ok) {
    tratarSessaoExpirada(corpo.codigo, resposta.status, tinhaToken);
    throw new ApiError(
      corpo.codigo ?? 'ERRO_INTERNO',
      corpo.mensagem ?? 'Algo deu errado. Tente novamente.',
      resposta.status,
      corpo.detalhes,
      retryAfterMsDe(resposta.headers.get('Retry-After')),
    );
  }
  return corpo.data as T;
}

const TIMEOUT_MS = 15_000;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Chamada à API com timeout e retry seguro:
 * - timeout de 15s (a tela nunca fica "pendurada" para sempre);
 * - GET (leitura) tenta até 3 vezes com espera crescente + jitter em
 *   erro de rede, 429 ou 503 — degradação graciosa com muita gente;
 * - escrita (POST/PATCH/DELETE) NUNCA repete sozinha: repetir poderia
 *   duplicar pedido/pagamento. Quem decide tentar de novo é a pessoa,
 *   vendo o pop-up com o motivo.
 * - `semRetry`: leitura que NÃO repete na hora (poll do sininho,
 *   Passo 10): repetir em 429 só queima a cota gratuita; o erro leva
 *   o Retry-After e quem chamou agenda a próxima tentativa com recuo.
 */
export async function api<T>(
  caminho: string,
  opcoes: RequestInit & { semRetry?: boolean } = {},
): Promise<T> {
  const { semRetry, ...init } = opcoes;
  const metodo = (init.method ?? 'GET').toUpperCase();
  const podeRepetir = podeRepetirLeitura(metodo, semRetry);
  let ultimoErro: unknown;
  for (let tentativa = 0; tentativa < (podeRepetir ? 3 : 1); tentativa++) {
    if (tentativa > 0) await esperar(400 * 2 ** tentativa + Math.random() * 300);
    const sessao = lerSessao();
    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), TIMEOUT_MS);
    try {
      const resposta = await fetch(caminho, {
        ...init,
        signal: controle.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(sessao ? { Authorization: `Bearer ${sessao.token}` } : {}),
          ...(init.headers ?? {}),
        },
      });
      if (podeRepetir && (resposta.status === 429 || resposta.status === 503) && tentativa < 2) {
        ultimoErro = new ApiError(
          'MUITAS_REQUISICOES',
          'O servidor está ocupado. Aguarde alguns segundos e tente de novo.',
          resposta.status,
          undefined,
          retryAfterMsDe(resposta.headers.get('Retry-After')),
        );
        continue;
      }
      return await tratarResposta<T>(resposta, Boolean(sessao));
    } catch (erro) {
      if (erro instanceof ApiError) throw erro;
      ultimoErro = new ApiError(
        'SEM_CONEXAO',
        'Não foi possível falar com o servidor. Confira sua internet e tente de novo.',
        0,
      );
      if (!podeRepetir) throw ultimoErro;
    } finally {
      clearTimeout(relogio);
    }
  }
  throw ultimoErro;
}

/** Envio de arquivo (foto, gabarito, layout, comprovante...). */
export async function apiUpload<T>(caminho: string, formulario: FormData): Promise<T> {
  const sessao = lerSessao();
  let resposta: Response;
  try {
    resposta = await fetch(caminho, {
      method: 'POST',
      body: formulario,
      headers: sessao ? { Authorization: `Bearer ${sessao.token}` } : {},
    });
  } catch {
    throw new ApiError(
      'SEM_CONEXAO',
      'Não foi possível enviar o arquivo. Confira sua internet.',
      0,
    );
  }
  return tratarResposta<T>(resposta, Boolean(sessao));
}

/** Baixa um arquivo protegido (gabarito, anexo do pedido) e abre/salva. */
export async function baixarArquivo(
  caminho: string,
  nomeSugerido: string,
  init: RequestInit = {},
) {
  const sessao = lerSessao();
  const resposta = await fetch(caminho, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(sessao ? { Authorization: `Bearer ${sessao.token}` } : {}),
    },
  }).catch(() => null);
  if (!resposta || !resposta.ok) {
    const corpo = resposta
      ? ((await resposta.json().catch(() => ({}))) as { codigo?: string; mensagem?: string })
      : {};
    tratarSessaoExpirada(corpo.codigo, resposta?.status ?? 0, Boolean(sessao));
    throw new ApiError(
      corpo.codigo ?? 'ARQUIVO_NAO_ENCONTRADO',
      corpo.mensagem ?? 'Não foi possível baixar o arquivo.',
      resposta?.status ?? 0,
    );
  }
  const blob = await resposta.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeSugerido;
  link.click();
  URL.revokeObjectURL(url);
}
