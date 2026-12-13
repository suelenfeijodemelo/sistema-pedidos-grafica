#!/usr/bin/env node
/**
 * Teste de carga local: 10/20/50/100 usuários simultâneos.
 *
 * Uso:
 *   1. Suba o sistema local:  JWT_SECRET=teste npm run dev:local
 *   2. Rode:                  npm run test:carga
 *      (ou BASE_URL=http://localhost:8787 node scripts/carga.mjs 10,50)
 *
 * Cada "usuário" faz login, abre o catálogo, lista pedidos, consulta o
 * sininho e cria 1 pedido — tudo ao mesmo tempo dentro do nível.
 * Relatório: requisições, erros, p50/p95 e tempo total por nível.
 *
 * Honestidade: isto mede o servidor LOCAL (Node + SQLite). Na Cloudflare
 * gratuita o teto é outro: 100 mil requisições/dia no Worker, D1 com
 * 5 milhões de linhas lidas e 100 mil escritas por dia. Ver manual.
 */
const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const niveis = (process.argv[2] ?? '10,20,50,100').split(',').map(Number);
const senha = 'carga-teste-123';

async function chamar(caminho, opcoes = {}, token) {
  const inicio = performance.now();
  try {
    const resposta = await fetch(`${BASE}${caminho}`, {
      ...opcoes,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const corpo = await resposta.json().catch(() => ({}));
    return { ok: resposta.ok, status: resposta.status, corpo, ms: performance.now() - inicio };
  } catch (erro) {
    return { ok: false, status: 0, corpo: { erro: String(erro) }, ms: performance.now() - inicio };
  }
}

function percentil(valores, p) {
  if (!valores.length) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.min(ordenados.length - 1, Math.floor((p / 100) * ordenados.length))];
}

async function prepararAdmin() {
  const status = await chamar('/api/setup/status');
  if (status.corpo?.data?.needsAdmin) {
    const r = await chamar('/api/setup', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Admin Carga',
        username: 'admin-carga',
        password: senha,
        lgpdAccepted: true,
      }),
    });
    if (!r.ok) throw new Error(`setup falhou: ${r.status} ${JSON.stringify(r.corpo)}`);
    return r.corpo.data.token;
  }
  const r = await chamar('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin-carga', password: senha }),
  });
  if (!r.ok) {
    throw new Error(
      'Admin já existe mas não é o de carga. Rode contra um banco local novo/vazio.',
    );
  }
  return r.corpo.data.token;
}

async function usuarioSimulado(indice, produtoId, metricas, username) {
  const registrar = (r) => {
    metricas.tempos.push(r.ms);
    metricas.total += 1;
    if (!r.ok) {
      metricas.erros += 1;
      metricas.statusErros[r.status] = (metricas.statusErros[r.status] ?? 0) + 1;
    }
    return r;
  };
  const login = registrar(
    await chamar('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password: senha }),
    }),
  );
  const token = login.corpo?.data?.token;
  if (!token) return;
  registrar(await chamar('/api/products', {}, token));
  registrar(await chamar('/api/orders?page=1&limit=50', {}, token));
  registrar(await chamar('/api/notifications/unread-count', {}, token));
  registrar(
    await chamar(
      '/api/orders',
      {
        method: 'POST',
        body: JSON.stringify({
          clientName: `Cliente Carga ${indice}`,
          whatsapp: '81999990000',
          address: 'Rua do Teste, Recife',
          document: '',
          paymentMethod: 'Pix',
          items: [{ productId: produtoId, size: 'M', colors: 1, quantity: 10 }],
          depositPercent: 50,
          paidOption: 'pago_50',
          deliveryType: 'entrega',
          notes: 'Pedido do teste de carga',
        }),
      },
      token,
    ),
  );
}

const tokenAdmin = await prepararAdmin();
const catalogo = await chamar('/api/products', {}, tokenAdmin);
const produto = catalogo.corpo?.data?.products?.find((p) => p.pricingMode !== 'm2');
if (!produto) throw new Error('Catálogo vazio: não achei produto para o teste de carga.');

// Usuários distintos (como na vida real: 100 pessoas = 100 logins).
const maxNivel = Math.max(...niveis);
console.log(`Criando ${maxNivel} usuários de carga...`);
for (let inicio = 0; inicio < maxNivel; inicio += 10) {
  await Promise.all(
    Array.from({ length: Math.min(10, maxNivel - inicio) }, (_, k) =>
      chamar(
        '/api/users',
        {
          method: 'POST',
          body: JSON.stringify({
            name: `Carga ${inicio + k}`,
            username: `carga-${inicio + k}`,
            password: senha,
            role: 'atendente',
            canDelete: false,
          }),
        },
        tokenAdmin,
      ),
    ),
  );
}
console.log(`Teste de carga contra ${BASE} (produto ${produto.id} - ${produto.name})`);
for (const nivel of niveis) {
  const metricas = { tempos: [], total: 0, erros: 0, statusErros: {} };
  const inicio = performance.now();
  await Promise.all(
    Array.from({ length: nivel }, (_, i) => usuarioSimulado(i, produto.id, metricas, `carga-${i}`)),
  );
  const segundos = ((performance.now() - inicio) / 1000).toFixed(1);
  console.log(
    `${String(nivel).padStart(3)} usuários simultâneos: ${metricas.total} requisições, ` +
      `${metricas.erros} erros ${JSON.stringify(metricas.statusErros)}, ` +
      `p50 ${percentil(metricas.tempos, 50).toFixed(0)}ms, ` +
      `p95 ${percentil(metricas.tempos, 95).toFixed(0)}ms, total ${segundos}s`,
  );
}
