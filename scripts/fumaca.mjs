#!/usr/bin/env node
/**
 * Teste de fumaça do ambiente DEV (pedido da Suelen, Rodada 3).
 *
 * Uso:
 *   npm run test:fumaca
 *   FUMACA_BASE_URL=http://localhost:8787 npm run test:fumaca
 *
 * O que ele faz: poucas requisições de LEITURA no link do dev depois de
 * cada publicação — página inicial e assets com Content-Type certo
 * (o erro do manual §20 era o navegador baixar o site), cache da
 * borda (Passo 10, Rodada B: /assets/* imutável, index revalidando,
 * nosniff), navegação SPA em rota profunda, saúde da API, vitrine
 * pública (aparência/produtos/pontos), imagens de aparência do R2
 * (200 + tipo de imagem), canais de código desligados
 * e rota protegida barrando visitante.
 *
 * O que ele NÃO faz: não cria dado nenhum (nem falso), não faz login,
 * não envia e-mail/WhatsApp e NUNCA roda contra produção — se o
 * endereço for o de produção, ele recusa antes de qualquer requisição.
 * Fumaça prova que o link publicado responde e serve a tela; regra de
 * negócio quem prova é `npm run test:integracao` (SQLite real, local).
 */
const BASE = (
  process.env.FUMACA_BASE_URL ?? 'https://cardgraf-sistema-dev.cardgraf-sg.workers.dev'
).replace(/\/$/, '');
const HOST_PRODUCAO = 'cardgraf-sistema.cardgraf-sg.workers.dev';
const TIMEOUT_MS = 10_000;

let urlBase;
try {
  urlBase = new URL(BASE);
} catch {
  console.error(`FUMACA_BASE_URL inválida: ${BASE}`);
  process.exit(2);
}
if (urlBase.hostname === HOST_PRODUCAO) {
  console.error(
    'Recusado: o teste de fumaça é só do ambiente dev, nunca de produção ' +
      `(${HOST_PRODUCAO}). Produção só com PUBLICAR (docs/REGRAS.md regra 6).`,
  );
  process.exit(2);
}

let falhas = 0;
function conferir(nome, ok, detalhe = '') {
  console.log(`${ok ? '✓' : '✗'} ${nome}${detalhe ? ` — ${detalhe}` : ''}`);
  if (!ok) falhas += 1;
}

async function buscar(caminho) {
  const inicio = performance.now();
  const resposta = await fetch(`${BASE}${caminho}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: 'text/html,application/json' },
  });
  const texto = await resposta.text();
  return {
    status: resposta.status,
    tipo: resposta.headers.get('content-type') ?? '',
    cache: resposta.headers.get('cache-control') ?? '',
    nosniff: resposta.headers.get('x-content-type-options') ?? '',
    texto,
    ms: Math.round(performance.now() - inicio),
  };
}

async function buscarJson(caminho) {
  const r = await buscar(caminho);
  let corpo = {};
  try {
    corpo = JSON.parse(r.texto);
  } catch {
    corpo = {};
  }
  return { ...r, corpo };
}

console.log(`Teste de fumaça (só leitura) em ${BASE}\n`);

try {
  // 1. Página inicial como HTML (não download) + assets com tipo certo.
  const inicio = await buscar('/');
  conferir(
    'GET / responde HTML',
    inicio.status === 200 && inicio.tipo.includes('text/html'),
    `${inicio.status} ${inicio.tipo} ${inicio.ms}ms`,
  );
  // Rodada B: index sem hash não pode ficar preso em cache velho e
  // a borda manda nosniff (navegador não adivinha o tipo — §20).
  conferir(
    'GET / revalida (sem cache imutável) e com nosniff',
    !inicio.cache.includes('immutable') &&
      (inicio.cache.includes('max-age=0') || inicio.cache.includes('no-cache')) &&
      inicio.nosniff === 'nosniff',
    `cache=${inicio.cache || '(sem)'} nosniff=${inicio.nosniff || '(sem)'}`,
  );
  const assets = [...inicio.texto.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  conferir('página inicial referencia JS/CSS', assets.length > 0, `${assets.length} asset(s)`);
  for (const asset of assets.slice(0, 4)) {
    const caminho = asset.startsWith('http') ? new URL(asset).pathname : asset;
    const r = await buscar(caminho.startsWith('/') ? caminho : `/${caminho}`);
    const esperado = caminho.endsWith('.js') ? 'javascript' : 'text/css';
    conferir(
      `GET ${caminho} com Content-Type certo`,
      r.status === 200 && r.tipo.includes(esperado) && !r.tipo.includes('octet-stream'),
      `${r.status} ${r.tipo}`,
    );
    // Rodada B: asset com hash no nome fica 1 ano no cache (immutable)
    // e também sai com nosniff da borda.
    conferir(
      `GET ${caminho} com cache imutável e nosniff`,
      r.cache.includes('immutable') &&
        r.cache.includes('max-age=31536000') &&
        r.nosniff === 'nosniff',
      `cache=${r.cache || '(sem)'} nosniff=${r.nosniff || '(sem)'}`,
    );
  }

  // 1a. Ícone/manifest dinâmicos da identidade (Fase 5, Rodada 5A):
  // index referencia a API e ela serve SVG/manifest com tipo certo
  // e cache de 1 dia; estáticos neutros seguem na borda com nosniff.
  conferir(
    'página inicial referencia ícone e manifest da instalação',
    inicio.texto.includes('/api/installation/icon.svg') &&
      inicio.texto.includes('/api/installation/manifest.webmanifest') &&
      inicio.texto.includes('name="theme-color"'),
  );
  for (const [caminho, tipoEsperado] of [
    ['/favicon.svg', 'image/svg+xml'],
    ['/api/installation/icon.svg', 'image/svg+xml'],
    ['/api/installation/manifest.webmanifest', 'application/manifest+json'],
    ['/site.webmanifest', 'application/manifest+json'],
  ]) {
    const r = await buscar(caminho);
    conferir(
      `GET ${caminho} com tipo/cache/nosniff certos`,
      r.status === 200 &&
        r.tipo.includes(tipoEsperado) &&
        r.cache.includes('max-age=86400') &&
        !r.cache.includes('immutable') &&
        r.nosniff === 'nosniff',
      `${r.status} ${r.tipo} cache=${r.cache || '(sem)'}`,
    );
  }

  // 1b. Navegação SPA: rota profunda serve o index (não 404/download).
  const profunda = await buscar('/pedidos/rota-profunda-da-fumaca');
  conferir(
    'GET rota profunda da SPA serve o index.html',
    profunda.status === 200 && profunda.tipo.includes('text/html'),
    `${profunda.status} ${profunda.tipo}`,
  );

  // 2. Saúde e vitrine pública da API.
  const saude = await buscarJson('/api/health');
  conferir(
    'GET /api/health ok com versão/schema e heartbeat do central desligado (5B/5D)',
    saude.status === 200 &&
      saude.corpo?.data?.ok === true &&
      typeof saude.corpo?.data?.systemVersion === 'string' &&
      typeof saude.corpo?.data?.schemaVersion === 'number' &&
      saude.corpo?.data?.centralHeartbeatEnabled === false,
    `${saude.status} versao=${saude.corpo?.data?.systemVersion} schema=${saude.corpo?.data?.schemaVersion} ${saude.ms}ms`,
  );
  const aparencia = await buscarJson('/api/appearance');
  conferir(
    'GET /api/appearance (vitrine pública)',
    aparencia.status === 200 && Boolean(aparencia.corpo?.data?.appearance),
    `${aparencia.status}`,
  );
  // Rodada C (manual §45): imagens de aparência servidas pelo sistema
  // (logo/banner/vitrine, arquivo no R2) respondem 200 com tipo de
  // imagem — nunca download nem JSON de erro na vitrine.
  const aparenciaDados = aparencia.corpo?.data?.appearance ?? {};
  const urlsImagens = [
    aparenciaDados.logoUrl,
    aparenciaDados.bannerImagemUrl,
    ...(aparenciaDados.vitrine?.banners ?? []).map((b) => b.imagemUrl),
    ...(aparenciaDados.vitrine?.categorias ?? []).map((c) => c.imagemUrl),
  ].filter((u) => typeof u === 'string' && u.startsWith('/api/appearance/images/'));
  for (const urlImagem of [...new Set(urlsImagens)].slice(0, 8)) {
    const img = await buscar(urlImagem);
    conferir(
      `GET ${urlImagem} serve imagem`,
      img.status === 200 && img.tipo.startsWith('image/') && img.nosniff === 'nosniff',
      `${img.status} ${img.tipo}`,
    );
  }
  const produtos = await buscarJson('/api/products');
  conferir(
    'GET /api/products (catálogo público)',
    produtos.status === 200 && Array.isArray(produtos.corpo?.data?.products),
    `${produtos.status} ${produtos.corpo?.data?.products?.length ?? '?'} produto(s)`,
  );
  const pontos = await buscarJson('/api/pickup-points');
  conferir(
    'GET /api/pickup-points (balcões ativos)',
    pontos.status === 200 && Array.isArray(pontos.corpo?.data?.pickupPoints),
    `${pontos.status}`,
  );

  // 3. Dev sem e-mail/WhatsApp reais: canais de código desligados.
  const canais = await buscarJson('/api/auth/canais-codigo');
  const dadosCanais = canais.corpo?.data?.canaisCodigo ?? {};
  conferir(
    'canais de código desligados no dev (sem e-mail/WhatsApp reais)',
    canais.status === 200 && dadosCanais.email === false && dadosCanais.whatsapp === false,
    JSON.stringify(dadosCanais),
  );

  // 4. Rota protegida continua barrando visitante.
  // Rodada B: /api/* continua no Worker — rota de API inexistente
  // responde JSON (401 sem login ou 404), nunca o index.html da SPA.
  const apiInexistente = await buscar('/api/rota-inexistente-da-fumaca');
  conferir(
    'GET /api/* inexistente responde JSON do Worker (não index.html)',
    (apiInexistente.status === 401 || apiInexistente.status === 404) &&
      apiInexistente.tipo.includes('application/json'),
    `${apiInexistente.status} ${apiInexistente.tipo}`,
  );
  const protegido = await buscarJson('/api/orders');
  conferir(
    'GET /api/orders sem login é 401',
    protegido.status === 401 && protegido.corpo?.codigo === 'NAO_AUTENTICADO',
    `${protegido.status} ${protegido.corpo?.codigo ?? ''}`,
  );
} catch (erro) {
  conferir('alcançar o ambiente dev', false, String(erro?.message ?? erro));
}

console.log(
  falhas === 0
    ? '\nFumaça verde: o link do dev responde e serve a tela.'
    : `\nFumaça com ${falhas} falha(s): conferir a publicação do dev antes de testar na tela.`,
);
process.exit(falhas === 0 ? 0 : 1);
