import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  adicionarToastSemDuplicar,
  ehSessaoExpirada,
} from '../../../web/src/utils/sessao-expirada';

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

  it('menu do celular mantém o Sair visível (fixo no fim do painel)', () => {
    const menu = ler('apps/web/src/components/MenuNavegacao.tsx');
    const css = ler('apps/web/src/index.css');
    expect(menu).toContain("item.chave === 'sair'");
    expect(css).toContain('.cg-nav-sair');
    expect(css).toMatch(/\.cg-nav-sair\s*\{[^}]*position:\s*sticky/);
  });

  it('App ouve a expiração e leva à tela de login', () => {
    const app = ler('apps/web/src/App.tsx');
    expect(app).toContain('EVENTO_SESSAO_EXPIRADA');
    expect(app).toContain("setTelaVisitante('login')");
  });
});
