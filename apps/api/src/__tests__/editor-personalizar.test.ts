import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { alteracoesPorAreaAparencia } from '@cardgraf/regras/aparencia-editor';
import { calcularLayoutEditorPersonalizar } from '../../../web/src/utils/editor-personalizar';

/**
 * Editor visual (4A): áreas alteradas compartilhadas tela×servidor e
 * geometria real do layout (prévia + painel) no celular e no desktop.
 * Medir a geometria, não procurar palavra no CSS (lição do menu mobile).
 */
describe('alterações por área do editor visual', () => {
  const publicada = {
    aviso: '',
    corMenu: '#111111',
    corTopo: '#111111',
    logoUrl: '/api/appearance/images/logo?v=abc123',
    bannerTitulo: 'Banner',
    bannerTexto: '',
    bannerImagemUrl: '',
    bannerAnimacao: 'deslizar',
    bannerAlturaPx: 0,
    bannerLarguraPercentual: 100,
    corBanner: '#111111',
    vitrine: { faixaMensagens: ['Oi'] },
    corPrimaria: '#ff2e88',
    rodape: { nomeMarca: 'CardGraf SG' },
  };

  it('marca só as áreas que mudaram', () => {
    const alteracoes = alteracoesPorAreaAparencia(publicada, {
      ...publicada,
      aviso: 'Promoção',
      rodape: { nomeMarca: 'Outra marca' },
    });
    expect(alteracoes.filter((item) => item.alterada).map((item) => item.area)).toEqual([
      'topo',
      'rodape',
    ]);
  });

  it('URL de prévia do rascunho equivale à pública da mesma versão', () => {
    const alteracoes = alteracoesPorAreaAparencia(publicada, {
      ...publicada,
      logoUrl: `/api/appearance/draft/images/logo?v=abc123&preview=${'a'.repeat(32)}`,
    });
    expect(alteracoes.find((item) => item.area === 'logo')?.alterada).toBe(false);
  });
});

describe('geometria do editor visual', () => {
  it('celular: painel abaixo da prévia, largura total, sem passar da tela', () => {
    for (const largura of [320, 360, 390, 430, 768]) {
      const layout = calcularLayoutEditorPersonalizar(largura, 740);
      expect(layout.modo).toBe('abaixo');
      expect(layout.larguraPreviaPx).toBeLessThanOrEqual(largura);
      expect(layout.larguraPainelPx).toBeLessThanOrEqual(largura);
    }
  });

  it('desktop: prévia + painel lado a lado cabem na largura e na viewport', () => {
    for (const largura of [1024, 1280, 1600, 1920]) {
      const layout = calcularLayoutEditorPersonalizar(largura, 900);
      expect(layout.modo).toBe('lado');
      expect(layout.larguraPreviaPx + 16 + layout.larguraPainelPx).toBeLessThanOrEqual(largura);
      expect(layout.larguraPainelPx).toBeGreaterThanOrEqual(320);
      expect(layout.alturaMaximaPainelPx).not.toBeNull();
      expect(layout.alturaMaximaPainelPx as number).toBeLessThanOrEqual(900);
    }
  });

  it('prévia clicável tem alvo de 44px, teclado e destaque na tela', () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const tela = readFileSync(path.resolve(aqui, '../../../web/src/pages/Personalizar.tsx'), 'utf8');
    expect(tela).toContain('data-area-editor');
    expect(tela).toContain('aria-pressed={selecionada}');
    expect(tela).toContain("e.key === 'Enter' || e.key === ' '");
    expect(tela).toContain('min-h-11');
    expect(tela).toContain('lg:grid-cols-[minmax(0,1fr)_420px]');
    expect(tela).toContain('Salvar rascunho');
    expect(tela).toContain('Publicar personalização');
    expect(tela).toContain('Histórico de versões');
  });
});
