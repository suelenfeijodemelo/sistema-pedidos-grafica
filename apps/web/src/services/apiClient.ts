import type { Usuario } from '../types';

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

async function tratarResposta<T>(resposta: Response): Promise<T> {
  const corpo = (await resposta.json().catch(() => ({}))) as {
    data?: T;
    codigo?: string;
    mensagem?: string;
    detalhes?: unknown;
  };
  if (!resposta.ok) {
    throw new ApiError(
      corpo.codigo ?? 'ERRO_INTERNO',
      corpo.mensagem ?? 'Algo deu errado. Tente novamente.',
      resposta.status,
      corpo.detalhes,
    );
  }
  return corpo.data as T;
}

export async function api<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  const sessao = lerSessao();
  let resposta: Response;
  try {
    resposta = await fetch(caminho, {
      ...opcoes,
      headers: {
        'Content-Type': 'application/json',
        ...(sessao ? { Authorization: `Bearer ${sessao.token}` } : {}),
        ...(opcoes.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      'SEM_CONEXAO',
      'Não foi possível falar com o servidor. Confira sua internet e tente de novo.',
      0,
    );
  }
  return tratarResposta<T>(resposta);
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
  return tratarResposta<T>(resposta);
}

/** Baixa um arquivo protegido (gabarito, anexo do pedido) e abre/salva. */
export async function baixarArquivo(caminho: string, nomeSugerido: string) {
  const sessao = lerSessao();
  const resposta = await fetch(caminho, {
    headers: sessao ? { Authorization: `Bearer ${sessao.token}` } : {},
  }).catch(() => null);
  if (!resposta || !resposta.ok) {
    const corpo = resposta
      ? ((await resposta.json().catch(() => ({}))) as { codigo?: string; mensagem?: string })
      : {};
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
