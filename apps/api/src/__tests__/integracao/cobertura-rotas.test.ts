import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { caminhoConcreto, TODAS_ROTAS_API } from './rotas';
import { criarAmbiente } from './ajuda';

/**
 * Cobertura de rotas (pedido da Suelen): se existir rota da API sem
 * teste de integração, este arquivo FALHA.
 *
 * Como funciona: lê o código das rotas (routes/*.ts + health no app.ts),
 * monta a lista real de método+rota e compara com o inventário
 * `rotas.ts`. Rota nova que não entrar no inventário (e, portanto, na
 * varredura abaixo e no docs/TESTES.md) quebra o teste — de propósito.
 */
const aqui = path.dirname(fileURLToPath(import.meta.url));
const pastaSrc = path.resolve(aqui, '../..');

function rotasDoCodigo(): string[] {
  const achadas = new Set<string>();
  const arquivos = [
    ...readdirSync(path.join(pastaSrc, 'routes'))
      .filter((f) => f.endsWith('.routes.ts'))
      .map((f) => path.join(pastaSrc, 'routes', f)),
    path.join(pastaSrc, 'app.ts'),
  ];
  for (const arquivo of arquivos) {
    const texto = readFileSync(arquivo, 'utf8');
    for (const m of texto.matchAll(/\bapp\.(get|post|put|patch|delete)\(\s*'([^']+)'/g)) {
      const metodo = m[1].toUpperCase();
      const caminho = m[2];
      // routes/*.ts são montadas em /api; no app.ts o caminho já vem completo.
      achadas.add(`${metodo} ${caminho.startsWith('/api/') ? caminho : `/api${caminho}`}`);
    }
  }
  return [...achadas].sort();
}

describe('cobertura de rotas da API', () => {
  it('toda rota do código está no inventário de testes (e vice-versa)', () => {
    const doCodigo = rotasDoCodigo();
    const doInventario = TODAS_ROTAS_API.map((r) => `${r.metodo} ${r.rota}`).sort();
    expect(new Set(doInventario).size).toBe(doInventario.length); // sem duplicar
    expect(doInventario).toEqual(doCodigo);
  });

  it('docs/TESTES.md lista todas as rotas do inventário', () => {
    const doc = readFileSync(path.resolve(pastaSrc, '../../../docs/TESTES.md'), 'utf8');
    const faltando = TODAS_ROTAS_API.filter((r) => !doc.includes(r.rota)).map(
      (r) => `${r.metodo} ${r.rota}`,
    );
    expect(faltando).toEqual([]);
  });
});

describe('varredura sem login — todas as rotas', () => {
  it('rota protegida sem login responde 401 NAO_AUTENTICADO; pública não barra', async () => {
    const amb = criarAmbiente();
    const problemas: string[] = [];
    for (const rota of TODAS_ROTAS_API) {
      const r = await amb.chamar(rota.metodo, caminhoConcreto(rota.rota), {
        corpo: rota.metodo === 'GET' || rota.metodo === 'DELETE' ? undefined : {},
      });
      if (rota.chaveApi) {
        if (r.status !== 401 || r.corpo.codigo !== 'CHAVE_API_INVALIDA') {
          problemas.push(
            `${rota.metodo} ${rota.rota}: sem chave deveria ser 401 CHAVE_API_INVALIDA, foi ${r.status} ${r.corpo.codigo ?? ''}`,
          );
        }
      } else if (rota.publica) {
        if (r.status === 401) {
          problemas.push(`${rota.metodo} ${rota.rota}: pública, mas respondeu 401`);
        }
      } else if (r.status !== 401 || r.corpo.codigo !== 'NAO_AUTENTICADO') {
        problemas.push(
          `${rota.metodo} ${rota.rota}: sem login deveria ser 401 NAO_AUTENTICADO, foi ${r.status} ${r.corpo.codigo ?? r.texto.slice(0, 80)}`,
        );
      }
    }
    expect(problemas).toEqual([]);
  });

  it('token inválido não abre rota protegida', async () => {
    const amb = criarAmbiente();
    const r = await amb.chamar('GET', '/api/me', { token: 'token-invalido' });
    expect(r.status).toBe(401);
    expect(r.corpo.codigo).toBe('NAO_AUTENTICADO');
  });
});
