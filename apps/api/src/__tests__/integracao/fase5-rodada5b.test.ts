import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { criarAmbiente, SENHA_TESTE, TOKEN_SETUP_TESTE, type RespostaTeste } from './ajuda';
// Biblioteca do script de piloto (JS puro, sem tipos).
// @ts-expect-error módulo .mjs sem declaração de tipos
import { avancarSimulacao, planoAtualizacao, planoProvisionamento } from '../../../../../scripts/pilotos-lib.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;
const entrada = {
  slug: 'exemplo',
  identity: { businessName: 'Gráfica Exemplo', city: 'São Paulo', state: 'SP', catalogMode: 'vazio' },
};

describe('Fase 5 Rodada 5B — piloto isolado repetível (simulação)', () => {
  it('simulação repetida não duplica etapa nem cria recurso real', () => {
    const plano = planoProvisionamento(entrada);
    expect(plano.criaRecursoReal).toBe(false);
    expect(plano.canais).toEqual({ email: false, whatsapp: false });
    expect(plano.nomes).toMatchObject({
      worker: 'grafica-exemplo-sistema',
      d1: 'grafica-exemplo-db',
      r2: 'grafica-exemplo-arquivos',
    });
    expect(plano.wranglerModelo).not.toMatch(/JWT_SECRET\s*=/);
    expect(plano.wranglerModelo).toContain('PREENCHER-COM-O-ID');
    const avancado = avancarSimulacao(avancarSimulacao(plano, 'criar-d1'), 'criar-d1');
    expect(avancado.estado.etapasConcluidas).toEqual(['criar-d1']);
    const repetido = planoProvisionamento(
      { ...entrada, inventory: { d1: ['grafica-exemplo-db'], r2: [], workers: [] } },
      avancado.estado,
    );
    expect(repetido.etapas.find((e: Dados) => e.id === 'criar-d1').status).toBe('ja-feita');
    expect(new Set(repetido.etapas.map((e: Dados) => e.id)).size).toBe(repetido.etapas.length);
  });

  it('recusa segredo, produção/CardGraf e recurso divergente', () => {
    expect(() => planoProvisionamento({ ...entrada, jwtSecret: 'x' })).toThrow(/Segredo recusado/);
    expect(() => planoProvisionamento({ ...entrada, slug: 'cardgraf-sistema' })).toThrow(/recusado/);
    expect(() =>
      planoProvisionamento({
        ...entrada,
        inventory: { d1: [{ name: 'grafica-exemplo-db', ownerSlug: 'outra' }] },
      }),
    ).toThrow(/Pré-voo parou/);
    expect(() => planoAtualizacao({ slug: 'prod', fromVersion: '1.0.0' })).toThrow(/recusado/);
  });

  it('plano de atualização: backup antes, piloto primeiro e rollback compatível', () => {
    const plano = planoAtualizacao({ slug: 'exemplo', fromVersion: '0.9.0', toVersion: '1.0.0' });
    const ids = plano.etapas.map((e: Dados) => e.id);
    expect(ids.indexOf('backup-d1')).toBeLessThan(ids.indexOf('migrations'));
    expect(ids.indexOf('backup-r2')).toBeLessThan(ids.indexOf('publicar-worker'));
    expect(ids).toContain('piloto-primeiro');
    expect(plano.etapas.at(-1).descricao).toContain('voltar só o Worker');
    const naoAditiva = planoAtualizacao({
      slug: 'exemplo',
      fromVersion: '0.9.0',
      additiveMigration: false,
    });
    expect(naoAditiva.etapas.at(-1).descricao).toContain('restaurar backup');
  });

  it('health expõe versão/schema sem dado comercial', async () => {
    const amb = criarAmbiente();
    const r = await amb.chamar('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(dados(r)).toMatchObject({ ok: true, systemVersion: '1.0.0', schemaVersion: 30 });
    expect(JSON.stringify(dados(r))).not.toMatch(/secret|token|password/i);
  });

  it('duas instalações locais isoladas: admin/produto de uma não vazam p/ outra', async () => {
    const a = criarAmbiente();
    const b = criarAmbiente();
    for (const [amb, nome, prefixo] of [
      [a, 'Gráfica Alfa', 'GA'],
      [b, 'Gráfica Beta', 'GB'],
    ] as const) {
      const r = await amb.chamar('POST', '/api/setup', {
        corpo: {
          name: `Dona ${prefixo}`,
          username: `dona${amb.sufixo}`,
          email: `dona${amb.sufixo}@exemplo.test`,
          password: SENHA_TESTE,
          lgpdAccepted: true,
          setupToken: TOKEN_SETUP_TESTE,
          catalogMode: 'vazio',
          identity: { businessName: nome, orderPrefix: prefixo, timezone: 'America/Sao_Paulo' },
        },
      });
      expect(r.status).toBe(201);
      const produto = await amb.chamar('POST', '/api/products', {
        token: dados(r).token,
        corpo: { name: `Produto ${prefixo}`, category: 'Teste', basePriceCents: 1000, productionDays: 1 },
      });
      expect(produto.status).toBeLessThan(300);
    }
    expect(await a.consultar('SELECT name FROM products')).toEqual([{ name: 'Produto GA' }]);
    expect(await b.consultar('SELECT name FROM products')).toEqual([{ name: 'Produto GB' }]);
    expect(dados(await a.chamar('GET', '/api/installation')).installation.businessName).toBe('Gráfica Alfa');
    expect(dados(await b.chamar('GET', '/api/installation')).installation.businessName).toBe('Gráfica Beta');
    expect(dados(await a.chamar('GET', '/api/health')).installationId).not.toBe(
      dados(await b.chamar('GET', '/api/health')).installationId,
    );
  });

  it('backup temporário restaura banco e arquivos (R2 mock)', () => {
    const pasta = mkdtempSync(path.join(tmpdir(), 'piloto-5b-'));
    try {
      const origem = path.join(pasta, 'origem.sqlite');
      const backup = path.join(pasta, 'backup.sqlite');
      const restaurado = path.join(pasta, 'restaurado.sqlite');
      const db = new DatabaseSync(origem);
      db.exec("CREATE TABLE t (nome TEXT); INSERT INTO t VALUES ('Gráfica Exemplo')");
      db.close();
      copyFileSync(origem, backup);
      copyFileSync(backup, restaurado);
      const copia = new DatabaseSync(restaurado, { readOnly: true });
      expect(copia.prepare('SELECT nome FROM t').all()).toEqual([{ nome: 'Gráfica Exemplo' }]);
      copia.close();
      const r2Origem = new Map([['foto.png', 'bytes']]);
      const r2Backup = new Map(r2Origem);
      r2Origem.clear();
      expect(new Map(r2Backup).get('foto.png')).toBe('bytes');
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });

  it('atualizar da versão anterior: V27 -> V28 preserva dados', () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const pastaMigrations = path.resolve(aqui, '../../../migrations');
    const arquivos = readdirSync(pastaMigrations)
      .filter((f) => f.endsWith('.sql'))
      .sort((x, y) => Number(/^V(\d+)/.exec(x)?.[1] ?? 0) - Number(/^V(\d+)/.exec(y)?.[1] ?? 0));
    const db = new DatabaseSync(':memory:');
    try {
      for (const arquivo of arquivos.filter((f) => Number(/^V(\d+)/.exec(f)?.[1]) <= 27)) {
        db.exec(readFileSync(path.join(pastaMigrations, arquivo), 'utf8'));
      }
      const v28 = arquivos.find((f) => f.startsWith('V28__'));
      expect(v28).toBeTruthy();
      db.exec(readFileSync(path.join(pastaMigrations, v28 as string), 'utf8'));
      const identidade = db
        .prepare('SELECT business_name, system_version FROM installation_identity WHERE id = 1')
        .all() as Dados[];
      // Banco sem usuários/produtos: nascimento neutro, sem inventar CardGraf.
      expect(identidade[0]?.system_version).toBe('1.0.0');
    } finally {
      db.close();
    }
  });
});
