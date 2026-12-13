import { describe, expect, it } from 'vitest';
import { servirFrontend, tipoConteudoPorCaminho } from '../http/static-assets';

/**
 * Regressão do erro real de 13/12/2026: produção servia o frontend como
 * application/octet-stream e o navegador baixava um arquivo ao abrir o
 * link. O Worker precisa definir o Content-Type pela extensão.
 */
describe('tipoConteudoPorCaminho', () => {
  it('rota da SPA sem extensão é o index.html', () => {
    expect(tipoConteudoPorCaminho('/')).toBe('text/html; charset=utf-8');
    expect(tipoConteudoPorCaminho('/pedidos')).toBe('text/html; charset=utf-8');
    expect(tipoConteudoPorCaminho('/index.html')).toBe('text/html; charset=utf-8');
  });

  it('JS e CSS do build do Vite', () => {
    expect(tipoConteudoPorCaminho('/assets/index-Dz1S6oRg.js')).toBe(
      'text/javascript; charset=utf-8',
    );
    expect(tipoConteudoPorCaminho('/assets/index-BRJjrifT.css')).toBe(
      'text/css; charset=utf-8',
    );
  });

  it('imagens, fontes e demais assets', () => {
    expect(tipoConteudoPorCaminho('/logo.svg')).toBe('image/svg+xml');
    expect(tipoConteudoPorCaminho('/foto.JPG')).toBe('image/jpeg');
    expect(tipoConteudoPorCaminho('/fonte.woff2')).toBe('font/woff2');
    expect(tipoConteudoPorCaminho('/favicon.ico')).toBe('image/x-icon');
  });

  it('extensão desconhecida mantém o tipo que veio', () => {
    expect(tipoConteudoPorCaminho('/arquivo.cdr')).toBeNull();
  });
});

describe('servirFrontend', () => {
  const assetsOctetStream = {
    fetch: async () =>
      new Response('<html></html>', {
        headers: { 'content-type': 'application/octet-stream', etag: '"abc"' },
      }),
  } as unknown as Fetcher;

  it('corrige octet-stream do index para text/html', async () => {
    const resposta = await servirFrontend(
      assetsOctetStream,
      new Request('https://exemplo.workers.dev/'),
    );
    expect(resposta.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(resposta.headers.get('x-content-type-options')).toBe('nosniff');
    expect(resposta.headers.get('etag')).toBe('"abc"');
    expect(await resposta.text()).toBe('<html></html>');
  });

  it('corrige JS e CSS', async () => {
    const js = await servirFrontend(
      assetsOctetStream,
      new Request('https://exemplo.workers.dev/assets/index-abc.js'),
    );
    expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    const css = await servirFrontend(
      assetsOctetStream,
      new Request('https://exemplo.workers.dev/assets/index-abc.css'),
    );
    expect(css.headers.get('content-type')).toBe('text/css; charset=utf-8');
  });

  it('resposta de erro passa sem alteração', async () => {
    const assets404 = {
      fetch: async () =>
        new Response('não achei', {
          status: 404,
          headers: { 'content-type': 'application/octet-stream' },
        }),
    } as unknown as Fetcher;
    const resposta = await servirFrontend(
      assets404,
      new Request('https://exemplo.workers.dev/assets/sumiu.js'),
    );
    expect(resposta.status).toBe(404);
    expect(resposta.headers.get('content-type')).toBe('application/octet-stream');
  });
});
