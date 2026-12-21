import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Passo 10, Rodada B (manual §45): assets da tela servidos na borda,
 * sem gastar invocação do Worker.
 *
 * O risco é a regressão do manual §20: asset com Content-Type errado
 * (application/octet-stream) faz o navegador BAIXAR o site. Antes o
 * Worker corrigia o tipo porque rodava antes de tudo
 * (`run_worker_first = true`); agora ele só roda em /api/* e quem
 * protege a tela é a borda + o arquivo `_headers`. Estes testes são
 * a guarda da configuração: se alguém voltar o Worker para tudo,
 * tirar /api/* da lista, pôr cache imutável no index ou perder o
 * nosniff, o teste quebra antes de publicar. O comportamento de
 * verdade (Content-Type/cache no ar) quem prova é o curl -I e a
 * fumaça no dev depois de publicar — configuração não se prova no
 * SQLite local.
 */
// Raiz do repositório a partir deste arquivo (sem a classe URL, que
// nos tipos do Workers conflita com a do Node neste projeto).
const raiz = `${decodeURIComponent(import.meta.url.replace('file://', '')).split('/apps/api/src/__tests__/')[0]}/`;
const ler = (caminho: string): string => readFileSync(`${raiz}${caminho}`, 'utf8');
const lerBinario = (caminho: string): Buffer => readFileSync(`${raiz}${caminho}`);

const wrangler = ler('apps/api/wrangler.toml');
const headers = ler('apps/web/public/_headers');

/** Blocos do _headers: padrão de URL -> cabeçalhos (nome minúsculo). */
function blocosHeaders(texto: string): Map<string, Map<string, string>> {
  const blocos = new Map<string, Map<string, string>>();
  let atual: Map<string, string> | null = null;
  for (const linha of texto.split('\n')) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    if (!/^\s/.test(linha)) {
      atual = new Map();
      blocos.set(limpa, atual);
    } else if (atual) {
      const corte = limpa.indexOf(':');
      atual.set(limpa.slice(0, corte).trim().toLowerCase(), limpa.slice(corte + 1).trim());
    }
  }
  return blocos;
}

describe('run_worker_first restrito a /api/* (wrangler.toml)', () => {
  it('produção e dev: Worker antes dos assets só nas rotas da API', () => {
    const ocorrencias = [...wrangler.matchAll(/run_worker_first\s*=\s*(.+)/g)].map((m) =>
      m[1].trim(),
    );
    // Uma no [assets] de produção e uma no [env.dev.assets].
    expect(ocorrencias).toEqual(['["/api/*"]', '["/api/*"]']);
  });

  it('sem /api/* o fallback da SPA devolveria index.html para a API', () => {
    // A lista precisa cobrir a API inteira: toda rota do app.ts é /api/*.
    const app = ler('apps/api/src/app.ts');
    expect(app).toContain("app.all('/api/*'");
    expect(wrangler).toContain('run_worker_first = ["/api/*"]');
    expect(wrangler).not.toContain('run_worker_first = true');
  });

  it('fallback da SPA e binding ASSETS continuam nos dois ambientes', () => {
    expect(wrangler.match(/not_found_handling = "single-page-application"/g)).toHaveLength(2);
    expect(wrangler.match(/binding = "ASSETS"/g)).toHaveLength(2);
    expect(wrangler.match(/directory = "\.\.\/web\/dist"/g)).toHaveLength(2);
  });

  it('dev continua isolado: banco/bucket próprios, Cron e logs preservados', () => {
    expect(wrangler).toContain('database_name = "cardgraf-db-dev"');
    expect(wrangler).toContain('bucket_name = "cardgraf-arquivos-dev"');
    expect(wrangler).toContain('name = "cardgraf-sistema-dev"');
    // Cron de 30 min nos dois ambientes (Passo 9 + atrasados da Rodada A).
    expect(wrangler.match(/crons = \["\*\/30 \* \* \* \*"\]/g)).toHaveLength(2);
    // Logs só no dev, para medir (Passo 10).
    expect(wrangler).toContain('[env.dev.observability]');
    const secaoDev = wrangler.slice(wrangler.indexOf('[env.dev.vars]'));
    // Sem provedor de e-mail nem WAHA de verdade no dev (só comentário).
    expect(secaoDev).not.toMatch(/^EMAIL_PROVIDER\s*=/m);
    expect(secaoDev).not.toMatch(/^WAHA_BASE_URL\s*=/m);
  });
});

describe('_headers da borda (apps/web/public/_headers)', () => {
  const blocos = blocosHeaders(headers);

  it('nosniff em tudo: navegador não adivinha o tipo (regressão §20)', () => {
    expect(blocos.get('/*')?.get('x-content-type-options')).toBe('nosniff');
  });

  it('cache imutável de 1 ano só em /assets/* (nome com hash)', () => {
    expect(blocos.get('/assets/*')?.get('cache-control')).toBe(
      'public, max-age=31536000, immutable',
    );
    for (const [padrao, cabecalhos] of blocos) {
      if (padrao === '/assets/*') continue;
      expect(cabecalhos.get('cache-control') ?? '').not.toContain('immutable');
    }
  });

  it('index revalida a cada abertura: não fica preso em cache velho', () => {
    for (const padrao of ['/', '/index.html']) {
      const cache = blocos.get(padrao)?.get('cache-control') ?? '';
      expect(cache).toContain('max-age=0');
      expect(cache).toContain('must-revalidate');
    }
  });

  it('sem Cache-Control no /* (duas regras no mesmo arquivo se somam)', () => {
    // Se /* e /assets/* definissem Cache-Control, a Cloudflare junta
    // os valores com vírgula e o asset fica com dois max-age.
    expect(blocos.get('/*')?.has('cache-control')).toBe(false);
  });

  it('nenhuma regra mexe em /api/*: resposta da API é do Worker', () => {
    for (const padrao of blocos.keys()) {
      expect(padrao.startsWith('/api')).toBe(false);
    }
  });
});

describe('segunda camada continua no código', () => {
  it('static-assets.ts segue corrigindo o Content-Type pela extensão', () => {
    const fonte = ler('apps/api/src/http/static-assets.ts');
    expect(fonte).toContain('servirFrontend');
    expect(fonte).toContain("'text/html; charset=utf-8'");
    expect(fonte).toContain("'text/javascript; charset=utf-8'");
    expect(fonte).toContain("'text/css; charset=utf-8'");
  });
});


describe('favicon CG e identidade da aba (Fase 1, Rodada 4)', () => {
  it('index referencia SVG, PNGs, apple-touch, manifest e theme-color', () => {
    const index = ler('apps/web/index.html');
    for (const trecho of [
      'rel="icon" href="/favicon.svg" type="image/svg+xml"',
      'href="/favicon-32.png" sizes="32x32"',
      'href="/favicon-16.png" sizes="16x16"',
      'rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180"',
      'rel="manifest" href="/site.webmanifest"',
      'name="theme-color" content="#111111"',
      'name="application-name" content="CardGraf SG"',
    ]) {
      expect(index).toContain(trecho);
    }
  });

  it('SVG é o símbolo CG aprovado, com as cores da marca', () => {
    const svg = ler('apps/web/public/favicon.svg');
    expect(svg).toContain('>CG</text>');
    expect(svg).toContain('#111111');
    expect(svg).toContain('#ff2e88');
    expect(svg).toContain('#ffc400');
    expect(svg).toContain('#00a8e8');
  });

  it('PNGs existem nos tamanhos declarados', () => {
    const esperado: Record<string, number> = {
      'favicon-16.png': 16,
      'favicon-32.png': 32,
      'apple-touch-icon.png': 180,
      'icon-192.png': 192,
      'icon-512.png': 512,
    };
    for (const [arquivo, tamanho] of Object.entries(esperado)) {
      const png = lerBinario(`apps/web/public/${arquivo}`);
      // Assinatura PNG + largura/altura no IHDR (bytes 16..24).
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(png.readUInt32BE(16)).toBe(tamanho);
      expect(png.readUInt32BE(20)).toBe(tamanho);
    }
  });

  it('manifest nomeia o site e aponta os ícones grandes', () => {
    const manifest = JSON.parse(ler('apps/web/public/site.webmanifest')) as {
      name: string;
      short_name: string;
      theme_color: string;
      icons: { src: string; sizes: string; type: string }[];
    };
    expect(manifest.name).toContain('CardGraf SG');
    expect(manifest.short_name).toBe('CardGraf SG');
    expect(manifest.theme_color).toBe('#111111');
    expect(manifest.icons).toEqual([
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ]);
  });

  it('cache de 1 dia nos ícones/manifest, sem immutable', () => {
    const blocos = blocosHeaders(headers);
    for (const padrao of [
      '/favicon.svg',
      '/favicon-16.png',
      '/favicon-32.png',
      '/apple-touch-icon.png',
      '/icon-192.png',
      '/icon-512.png',
      '/site.webmanifest',
    ]) {
      expect(blocos.get(padrao)?.get('cache-control')).toBe('public, max-age=86400');
    }
  });
});
