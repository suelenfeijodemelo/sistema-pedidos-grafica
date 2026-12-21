/**
 * Regras puras do modal de confirmação: cancelar nunca confirma e,
 * enquanto processa, nenhuma ação sai. O componente visual
 * (`ModalConfirmacao`) só liga estas ações aos botões/teclas.
 */
export interface AcoesConfirmacao {
  cancelar: () => void;
  confirmar: () => void;
  /** Escape cancela; devolve true quando a tecla foi tratada. */
  tecla: (key: string, prevenirPadrao: () => void) => boolean;
  /** Clique no fundo (fora do painel) cancela; clique dentro, não. */
  cliqueFundo: (alvo: unknown, fundo: unknown) => void;
}

export function criarAcoesConfirmacao(opcoes: {
  processando?: boolean;
  aoCancelar: () => void;
  aoConfirmar: () => void;
}): AcoesConfirmacao {
  const cancelar = () => {
    if (!opcoes.processando) opcoes.aoCancelar();
  };
  return {
    cancelar,
    confirmar: () => {
      if (!opcoes.processando) opcoes.aoConfirmar();
    },
    tecla: (key, prevenirPadrao) => {
      if (key !== 'Escape' || opcoes.processando) return false;
      prevenirPadrao();
      cancelar();
      return true;
    },
    cliqueFundo: (alvo, fundo) => {
      if (alvo === fundo) cancelar();
    },
  };
}
