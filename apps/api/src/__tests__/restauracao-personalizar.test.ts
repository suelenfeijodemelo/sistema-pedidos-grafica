import { describe, expect, it, vi } from 'vitest';
import type { Aparencia, RodapeConfig } from '../../../web/src/types';
import { criarAcoesConfirmacao } from '../../../web/src/utils/confirmacao';
import {
  desfazerRestauracaoRodapeNaPrevia,
  preservarInterruptoresAvisos,
  restaurarRodapeNaPrevia,
} from '../../../web/src/utils/restauracao-personalizar';

/**
 * Fase 1, Rodada 6 (manual §56), lado da tela: cancelar a confirmação
 * não aplica nada, interruptor de aviso não salvo não some na
 * restauração e o rodapé restaurado na prévia pode ser desfeito antes
 * de salvar. A regra do servidor está em integracao/fase1-rodada6.
 */

function rodape(nomeMarca: string, endereco: string): RodapeConfig {
  return {
    nomeMarca,
    endereco,
    horario: '',
    textoEntrega: '',
    corFundo: '#111111',
    linksInstitucional: [],
    linksMinhaConta: [],
    formasPagamento: [],
  } as unknown as RodapeConfig;
}

function aparenciaBase(): Aparencia {
  const rodapeAtual = rodape('Marca da tela', 'Rua da Tela, 6');
  return {
    rodape: rodapeAtual,
    corRodape: rodapeAtual.corFundo,
    rodapeEndereco: rodapeAtual.endereco,
    rodapeHorario: rodapeAtual.horario,
    rodapeTextoEntrega: rodapeAtual.textoEntrega,
    notificacoesEmailAtivas: true,
    notificacoesWhatsappAtivas: false,
  } as Aparencia;
}

describe('confirmação da restauração (tela)', () => {
  it('cancelar, Escape e clique fora não confirmam; confirmar confirma uma vez', () => {
    const aoCancelar = vi.fn();
    const aoConfirmar = vi.fn();
    const acoes = criarAcoesConfirmacao({ aoCancelar, aoConfirmar });

    acoes.cancelar();
    expect(aoCancelar).toHaveBeenCalledTimes(1);
    expect(aoConfirmar).not.toHaveBeenCalled();

    const prevenir = vi.fn();
    expect(acoes.tecla('Escape', prevenir)).toBe(true);
    expect(prevenir).toHaveBeenCalled();
    expect(aoCancelar).toHaveBeenCalledTimes(2);
    expect(aoConfirmar).not.toHaveBeenCalled();
    expect(acoes.tecla('Enter', prevenir)).toBe(false);

    const fundo = {};
    acoes.cliqueFundo(fundo, fundo);
    expect(aoCancelar).toHaveBeenCalledTimes(3);
    acoes.cliqueFundo({}, fundo);
    expect(aoCancelar).toHaveBeenCalledTimes(3);
    expect(aoConfirmar).not.toHaveBeenCalled();

    acoes.confirmar();
    expect(aoConfirmar).toHaveBeenCalledTimes(1);
  });

  it('processando bloqueia cancelar e confirmar', () => {
    const aoCancelar = vi.fn();
    const aoConfirmar = vi.fn();
    const acoes = criarAcoesConfirmacao({ processando: true, aoCancelar, aoConfirmar });
    acoes.cancelar();
    acoes.confirmar();
    expect(acoes.tecla('Escape', vi.fn())).toBe(false);
    const fundo = {};
    acoes.cliqueFundo(fundo, fundo);
    expect(aoCancelar).not.toHaveBeenCalled();
    expect(aoConfirmar).not.toHaveBeenCalled();
  });
});

describe('prévia do Personalizar (Rodada 6)', () => {
  it('interruptor de aviso mexido e não salvo continua na tela', () => {
    const aplicada = {
      ...aparenciaBase(),
      notificacoesEmailAtivas: false,
      notificacoesWhatsappAtivas: true,
    };
    const formulario = aparenciaBase();
    expect(preservarInterruptoresAvisos(aplicada, formulario)).toMatchObject({
      notificacoesEmailAtivas: true,
      notificacoesWhatsappAtivas: false,
    });
  });

  it('rodapé restaura só na prévia e o desfazer local volta exato', () => {
    const form = aparenciaBase();
    const padrao = rodape('CardGraf SG', '');
    const { form: restaurado, anterior } = restaurarRodapeNaPrevia(form, padrao);
    expect(restaurado.rodape.nomeMarca).toBe('CardGraf SG');
    expect(restaurado.rodapeEndereco).toBe('');
    // Formulário original não é mutado pela restauração da prévia.
    expect(form.rodape.nomeMarca).toBe('Marca da tela');

    const editadoDepois = {
      ...restaurado,
      rodape: { ...restaurado.rodape, nomeMarca: 'Editado depois' },
    };
    const desfeito = desfazerRestauracaoRodapeNaPrevia(editadoDepois, anterior);
    expect(desfeito.rodape).toEqual(form.rodape);
    expect(desfeito.rodapeEndereco).toBe('Rua da Tela, 6');
  });
});
