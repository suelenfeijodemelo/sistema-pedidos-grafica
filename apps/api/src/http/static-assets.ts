/**
 * Content-Type dos arquivos do frontend (binding ASSETS).
 *
 * Erro real (13/12/2026): em produção os assets foram servidos como
 * `application/octet-stream` — inclusive o index.html — e o navegador
 * BAIXAVA um arquivo ao abrir o link, em vez de mostrar o site.
 * Para não depender de como os arquivos foram enviados no deploy,
 * o Worker define o Content-Type pela extensão do caminho. Rotas da
 * SPA sem extensão (/, /pedidos...) caem no index.html: text/html.
 *
 * Passo 10, Rodada B (manual §45): na Cloudflare o Worker só roda
 * antes dos assets em /api/* (`run_worker_first = ["/api/*"]` no
 * wrangler.toml) — index/JS/CSS são servidos na borda, com o tipo
 * certo e os cabeçalhos de `apps/web/public/_headers` (nosniff em
 * tudo, cache imutável de 1 ano só em /assets/* com hash e
 * revalidação do index). Esta correção continua como segunda
 * camada: vale no servidor local e em qualquer requisição de tela
 * que chegue ao Worker. Não remover nenhuma das camadas sem
 * conferir Content-Type/cache no dev (curl -I em /, JS e CSS).
 */
const TIPOS_POR_EXTENSAO: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
};

/** Content-Type esperado para o caminho; null = manter o que veio. */
export function tipoConteudoPorCaminho(caminho: string): string | null {
  const ultimoSegmento = caminho.split('/').pop() ?? '';
  const ponto = ultimoSegmento.lastIndexOf('.');
  // Sem extensão é rota da SPA servida pelo index.html (not_found_handling).
  if (ponto <= 0) return TIPOS_POR_EXTENSAO.html;
  return TIPOS_POR_EXTENSAO[ultimoSegmento.slice(ponto + 1).toLowerCase()] ?? null;
}

/**
 * Serve o frontend pelo binding ASSETS corrigindo o Content-Type.
 * Só mexe em respostas de sucesso; erro (404 de asset) passa como veio.
 */
export async function servirFrontend(assets: Fetcher, requisicao: Request): Promise<Response> {
  const resposta = await assets.fetch(requisicao);
  if (!resposta.ok) return resposta;
  const tipo = tipoConteudoPorCaminho(new URL(requisicao.url).pathname);
  if (!tipo || resposta.headers.get('content-type') === tipo) return resposta;
  const cabecalhos = new Headers(resposta.headers);
  cabecalhos.set('content-type', tipo);
  // Sem isto, alguns navegadores "adivinham" o tipo e voltam a baixar.
  cabecalhos.set('x-content-type-options', 'nosniff');
  return new Response(resposta.body, {
    status: resposta.status,
    statusText: resposta.statusText,
    headers: cabecalhos,
  });
}
