import { describe, expect, it } from 'vitest';
import {
  motivoAmigavelEmailRecibo,
  textoResultadoReenvioRecibo,
} from '@cardgraf/regras/recibo';

/** Correção 27/12/2026: toast do recibo sem [object Object]/código. */
describe('mensagem do e-mail do recibo', () => {
  it('traduz SEM_CONTA_CLIENTE e formata destino como texto', () => {
    const texto = textoResultadoReenvioRecibo('nao_enviado', null, 'SEM_CONTA_CLIENTE');
    expect(texto).toContain('não tem conta vinculada');
    expect(texto).not.toContain('SEM_CONTA_CLIENTE');
    expect(texto).not.toContain('[object Object]');
    expect(motivoAmigavelEmailRecibo('EMAIL_NAO_CONFIGURADO')).toContain('não está configurado');
    expect(textoResultadoReenvioRecibo('enviado', 'cliente@teste.local', null)).toBe(
      'Reenvio do recibo por e-mail: enviado para cliente@teste.local.',
    );
  });
});
