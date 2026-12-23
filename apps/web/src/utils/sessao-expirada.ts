/**
 * Sessão expirada (22/12/2026, print da Suelen no celular): o token
 * guardado no aparelho vence, mas a tela continuava "logada" e cada
 * chamada à API virava um aviso vermelho novo, empilhado, cobrindo a
 * tela — sem caminho de saída no menu. Regras puras da correção:
 * - 401 NAO_AUTENTICADO com token guardado = sessão expirada: limpa a
 *   sessão uma vez e avisa o App para ir à tela de login;
 * - sem token (visitante) ou outro código (ex.: senha errada no login)
 *   não é expiração e segue o fluxo normal de erro;
 * - toast idêntico não duplica e a pilha tem teto, para nenhum erro
 *   repetido cobrir a tela de novo.
 */
export const EVENTO_SESSAO_EXPIRADA = 'cardgraf:sessao-expirada';

export function ehSessaoExpirada(
  codigo: string | undefined,
  status: number,
  tinhaToken: boolean,
): boolean {
  return tinhaToken && status === 401 && codigo === 'NAO_AUTENTICADO';
}

export interface ToastComparavel {
  titulo: string;
  mensagem: string;
  codigo?: string;
}

/** Adiciona sem duplicar aviso idêntico e mantendo no máximo `maximo`. */
export function adicionarToastSemDuplicar<T extends ToastComparavel>(
  atuais: T[],
  novo: T,
  maximo = 3,
): T[] {
  const jaExiste = atuais.some(
    (t) => t.titulo === novo.titulo && t.mensagem === novo.mensagem && t.codigo === novo.codigo,
  );
  if (jaExiste) return atuais;
  return [...atuais, novo].slice(-maximo);
}
