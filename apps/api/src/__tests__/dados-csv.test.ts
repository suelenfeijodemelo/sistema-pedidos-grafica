import { describe, expect, it } from 'vitest';
import { celulaCsvSegura, lerCsv, montarCsv } from '../domain/dados';

/** CSV Excel BR + injeção de fórmula (Fase 4, Rodada 4B). */
describe('CSV de dados (4B)', () => {
  it('exporta com BOM, ponto e vírgula, CRLF e fórmula neutralizada', () => {
    const csv = montarCsv(
      ['nome', 'obs'],
      [
        { nome: 'Cartão; visita', obs: '=2+2' },
        { nome: 'Banner', obs: ' @SUM(A1:A2)' },
        { nome: 'Tag', obs: 'linha1\nlinha2' },
      ],
    );
    expect(csv.startsWith('\uFEFFnome;obs\r\n')).toBe(true);
    expect(csv).toContain('"Cartão; visita";\'=2+2');
    expect(csv).toContain("' @SUM(A1:A2)");
    expect(csv).toContain('"linha1\nlinha2"');
    expect(celulaCsvSegura(-50)).toBe('-50'); // número de verdade não é fórmula
    expect(celulaCsvSegura('-50')).toBe("'-50");
  });

  it('lê BOM, aspas e separador; recusa limite e aspas abertas', () => {
    const lido = lerCsv('\uFEFFnome;descricao\r\n"Cartão; visita";"diz ""oi"""\r\n', {
      maxLinhas: 10,
      maxColunas: 5,
      maxCelula: 100,
    });
    expect(lido.linhas[0].valores).toEqual({
      nome: 'Cartão; visita',
      descricao: 'diz "oi"',
    });
    expect(() =>
      lerCsv('a;b\n1;2\n3;4', { maxLinhas: 1, maxColunas: 5, maxCelula: 100 }),
    ).toThrow(/linhas/);
    expect(() =>
      lerCsv('a\n"aberto', { maxLinhas: 10, maxColunas: 5, maxCelula: 100 }),
    ).toThrow(/aspas/);
  });
});
