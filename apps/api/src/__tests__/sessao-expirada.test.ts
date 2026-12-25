import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  adicionarToastSemDuplicar,
  ehSessaoExpirada,
} from '../../../web/src/utils/sessao-expirada';
import { calcularPainelMenuMobile } from '../../../web/src/utils/menu-mobile';

// Raiz do repositório (sem a classe URL: conflita nos tipos do projeto).
const raiz = `${decodeURIComponent(import.meta.url.replace('file://', '')).split('/apps/api/src/__tests__/')[0]}/`;
const ler = (caminho: string): string => readFileSync(`${raiz}${caminho}`, 'utf8');

/**
 * Regressão do print da Suelen (22/12/2026): no celular, sessão
 * expirada empilhava avisos vermelhos NAO_AUTENTICADO cobrindo a tela
 * e o menu não mostrava saída alcançável.
 */
describe('sessão expirada não empilha aviso nem prende a pessoa', () => {
  it('401 NAO_AUTENTICADO com token guardado é sessão expirada', () => {
    expect(ehSessaoExpirada('NAO_AUTENTICADO', 401, true)).toBe(true);
  });

  it('visitante sem token e senha errada não são expiração', () => {
    expect(ehSessaoExpirada('NAO_AUTENTICADO', 401, false)).toBe(false);
    expect(ehSessaoExpirada('CREDENCIAIS_INVALIDAS', 401, true)).toBe(false);
    expect(ehSessaoExpirada('SEM_PERMISSAO', 403, true)).toBe(false);
  });

  it('aviso idêntico repetido entra uma vez só e a pilha tem teto', () => {
    const aviso = {
      titulo: 'Não foi possível carregar produtos e status',
      mensagem: 'Faça login para continuar.',
      codigo: 'NAO_AUTENTICADO',
    };
    let pilha: { titulo: string; mensagem: string; codigo?: string }[] = adicionarToastSemDuplicar(
      [],
      aviso,
    );
    for (let i = 0; i < 10; i++) pilha = adicionarToastSemDuplicar(pilha, aviso);
    expect(pilha).toHaveLength(1);
    for (let i = 0; i < 6; i++) {
      pilha = adicionarToastSemDuplicar(pilha, { titulo: `Aviso ${i}`, mensagem: 'x' });
    }
    expect(pilha.length).toBeLessThanOrEqual(3);
  });

  // Reteste da Suelen (22/12/2026, print das 21:11): o Sair "sticky"
  // continuou fora da vista. A checagem anterior só procurava a
  // palavra sticky no CSS — não media a viewport. O painel abria
  // abaixo de um topo alto com teto de 100dvh - 7rem, então o fim
  // dele (e o Sair) nascia abaixo da tela. Agora a regressão mede a
  // geometria com menu mais alto que a viewport.
  it('painel do menu cabe na viewport mesmo abaixo de topo alto', () => {
    // Print dela: viewport de celular ~740px, topo (perfil + busca +
    // categorias) terminando por volta de 300px, lista da equipe com
    // 10 itens de 44px + respiros = bem mais que o espaço restante.
    const alturaViewport = 740;
    const painel = calcularPainelMenuMobile(300, alturaViewport);
    expect(painel.topo).toBeGreaterThanOrEqual(300);
    expect(painel.topo + painel.alturaMaxima).toBeLessThanOrEqual(alturaViewport);
    // Sobra espaço para itens rolando + rodapé do Sair (44px).
    expect(painel.alturaMaxima).toBeGreaterThan(44);
  });

  it('painel sobrepõe em vez de nascer fora da tela (celular deitado)', () => {
    const painel = calcularPainelMenuMobile(380, 400);
    expect(painel.topo + painel.alturaMaxima).toBeLessThanOrEqual(400);
    expect(painel.alturaMaxima).toBeGreaterThanOrEqual(160);
  });

  it('Sair fica fora da área que rola, no rodapé do painel medido', () => {
    const menu = ler('apps/web/src/components/MenuNavegacao.tsx');
    const css = ler('apps/web/src/index.css');
    // Estrutura: itens roláveis separados; Sair renderizado depois,
    // fora de .cg-nav-itens.
    expect(menu).toContain('cg-nav-itens');
    expect(menu.indexOf('cg-nav-sair')).toBeGreaterThan(menu.indexOf('cg-nav-itens'));
    expect(menu).toContain('calcularPainelMenuMobile');
    // Painel fixo na viewport com rolagem só nos itens; nada de
    // sticky no fim da lista (foi o que falhou no aparelho).
    expect(css).toMatch(/\.cg-nav-principal\.cg-nav-aberta\s*\{[^}]*position:\s*fixed/);
    expect(css).toMatch(/\.cg-nav-itens\s*\{[^}]*overflow-y:\s*auto/);
    expect(css).not.toMatch(/\.cg-nav-sair\s*\{[^}]*position:\s*sticky/);
  });

  it('App ouve a expiração e leva à tela de login', () => {
    const app = ler('apps/web/src/App.tsx');
    expect(app).toContain('EVENTO_SESSAO_EXPIRADA');
    expect(app).toContain("setTelaVisitante('login')");
  });
});
