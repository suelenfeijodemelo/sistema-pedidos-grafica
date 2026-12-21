import type { Aparencia, RodapeConfig } from '../types';

/**
 * Ajudantes puros da restauração do Personalizar (Fase 1, Rodada 6).
 *
 * Interruptores de avisos são operação, não visual: restaurar/desfazer
 * no servidor preserva os salvos. Na tela, se a administradora mexeu
 * neles e ainda não salvou, a escolha continua no formulário depois da
 * restauração — nada some em silêncio; ela salva quando quiser.
 */
export function preservarInterruptoresAvisos(
  aparencia: Aparencia,
  formularioAtual: Aparencia,
): Aparencia {
  return {
    ...aparencia,
    notificacoesEmailAtivas: formularioAtual.notificacoesEmailAtivas,
    notificacoesWhatsappAtivas: formularioAtual.notificacoesWhatsappAtivas,
  };
}

/** Retrato do rodapé da prévia (configuração nova + campos legados). */
export interface RodapePreviaAnterior {
  rodape: RodapeConfig;
  corRodape: string;
  rodapeEndereco: string;
  rodapeHorario: string;
  rodapeTextoEntrega: string;
}

const copiarRodape = (rodape: RodapeConfig): RodapeConfig =>
  JSON.parse(JSON.stringify(rodape)) as RodapeConfig;

/**
 * Restaura o rodapé padrão só na prévia e devolve o retrato anterior
 * para o desfazer local. Nada é gravado: quem grava continua sendo o
 * botão “Salvar personalização”.
 */
export function restaurarRodapeNaPrevia(
  form: Aparencia,
  padrao: RodapeConfig,
): {
  form: Aparencia;
  anterior: RodapePreviaAnterior;
} {
  const anterior: RodapePreviaAnterior = {
    rodape: copiarRodape(form.rodape),
    corRodape: form.corRodape,
    rodapeEndereco: form.rodapeEndereco,
    rodapeHorario: form.rodapeHorario,
    rodapeTextoEntrega: form.rodapeTextoEntrega,
  };
  return {
    anterior,
    form: {
      ...form,
      rodape: copiarRodape(padrao),
      corRodape: padrao.corFundo,
      rodapeEndereco: padrao.endereco,
      rodapeHorario: padrao.horario,
      rodapeTextoEntrega: padrao.textoEntrega,
    },
  };
}

/** Volta a prévia do rodapé ao retrato guardado antes da restauração. */
export function desfazerRestauracaoRodapeNaPrevia(
  form: Aparencia,
  anterior: RodapePreviaAnterior,
): Aparencia {
  return {
    ...form,
    rodape: copiarRodape(anterior.rodape),
    corRodape: anterior.corRodape,
    rodapeEndereco: anterior.rodapeEndereco,
    rodapeHorario: anterior.rodapeHorario,
    rodapeTextoEntrega: anterior.rodapeTextoEntrega,
  };
}
