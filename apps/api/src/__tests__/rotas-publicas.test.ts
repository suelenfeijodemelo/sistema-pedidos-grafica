import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { produtoPublicoDto } from '../dto/products.dto';
import { tratarErro } from '../http/responses';
import { autenticacao, ehRotaPublica, type AppEnv } from '../middleware/auth';
import { rateLimit } from '../middleware/rate-limit';
import { rotasConfig } from '../routes/config.routes';
import { rotasOrders } from '../routes/orders.routes';
import { rotasProducts } from '../routes/products.routes';
import { criarToken } from '../security/auth';

/**
 * Visitante sem login só vê a vitrine (boas-vindas/catálogo/aparência/
 * fotos). Concluir pedido e qualquer escrita/dado interno exige login.
 */
const SEGREDO_TESTE = 'segredo-so-de-teste';

const produtoRegistro = {
  id: 1,
  name: 'Sacola kraft',
  category: 'Papel',
  description: 'Sacola de papel kraft',
  basePriceCents: 180,
  sizes: '[]',
  colorOptions: '[]',
  photoKey: 'produtos/1/photo-foto.jpg',
  templateKey: 'produtos/1/template-gab.cdr',
  templateName: 'gab.cdr',
  active: 1,
  simulated: 0,
  productionDays: 7,
  variations: '[]',
  pricingMode: 'unidade',
  pricePerM2Cents: 0,
  supportsCut: 0,
  cutExtraPerM2Cents: 2000,
  createdAt: '2026-12-13',
};

describe('ehRotaPublica — só leitura da vitrine + entrada', () => {
  it('libera catálogo, aparência, fotos e entrada sem login', () => {
    expect(ehRotaPublica('GET', '/api/products')).toBe(true);
    // Balcões ativos do rodapé são vitrine (escrita segue protegida).
    expect(ehRotaPublica('GET', '/api/pickup-points')).toBe(true);
    expect(ehRotaPublica('GET', '/api/appearance')).toBe(true);
    expect(ehRotaPublica('GET', '/api/products/1/photo')).toBe(true);
    expect(ehRotaPublica('GET', '/api/products/1/variations/v1/photo')).toBe(true);
    expect(ehRotaPublica('GET', '/api/health')).toBe(true);
    expect(ehRotaPublica('POST', '/api/auth/login')).toBe(true);
    expect(ehRotaPublica('POST', '/api/auth/register-client')).toBe(true);
    expect(ehRotaPublica('POST', '/api/auth/verify-email')).toBe(true);
    expect(ehRotaPublica('POST', '/api/auth/resend-verification')).toBe(true);
    expect(ehRotaPublica('POST', '/api/auth/forgot-password')).toBe(true);
    expect(ehRotaPublica('POST', '/api/auth/reset-password')).toBe(true);
  });

  it('NÃO libera concluir pedido, escrita nem dados internos', () => {
    expect(ehRotaPublica('POST', '/api/orders')).toBe(false);
    expect(ehRotaPublica('GET', '/api/orders')).toBe(false);
    expect(ehRotaPublica('POST', '/api/products')).toBe(false);
    expect(ehRotaPublica('PATCH', '/api/products/1')).toBe(false);
    expect(ehRotaPublica('DELETE', '/api/products/1')).toBe(false);
    expect(ehRotaPublica('GET', '/api/products/1/template')).toBe(false);
    expect(ehRotaPublica('PUT', '/api/appearance')).toBe(false);
    expect(ehRotaPublica('GET', '/api/statuses')).toBe(false);
    expect(ehRotaPublica('GET', '/api/customers')).toBe(false);
    expect(ehRotaPublica('GET', '/api/cep/50000000')).toBe(false);
    expect(ehRotaPublica('GET', '/api/me')).toBe(false);
    expect(ehRotaPublica('POST', '/api/auth/change-password')).toBe(false);
  });
});

describe('DTO público do produto', () => {
  it('mostra foto/nome/preço/disponibilidade, sem gabarito nem campos internos', () => {
    const dto = produtoPublicoDto(produtoRegistro as never);
    expect(dto).toMatchObject({
      id: 1,
      name: 'Sacola kraft',
      basePriceCents: 180,
      photoUrl: '/api/products/1/photo',
      active: true,
    });
    expect(dto).not.toHaveProperty('hasTemplate');
    expect(dto).not.toHaveProperty('templateName');
    expect(dto).not.toHaveProperty('photoKey');
    expect(dto).not.toHaveProperty('templateKey');
    expect(dto).not.toHaveProperty('simulated');
    expect(dto).not.toHaveProperty('createdAt');
    expect(JSON.stringify(dto)).not.toContain('gab.cdr');
  });
});

/** App mínimo com os middlewares reais + services mockados. */
function montarApp() {
  const criarPedido = vi.fn(async () => ({ id: 99 }));
  const servicos = {
    // Sessão conferida no banco pelo middleware (sv/existência/perfil
    // atual): nos testes, a conta existe e o perfil do banco é o do token.
    auth: { sessaoAtual: vi.fn(async (payload: unknown) => payload) },
    products: {
      listar: vi.fn(async () => [{ id: 1, name: 'Sacola kraft', hasTemplate: true }]),
      listarPublico: vi.fn(async () => [produtoPublicoDto(produtoRegistro as never)]),
    },
    config: { aparencia: vi.fn(async () => ({ corPrimaria: '#ff2e88' })) },
    orders: { criar: criarPedido },
  };
  const app = new Hono<AppEnv>();
  app.use('/api/*', async (c, next) => {
    c.set('servicos', servicos as never);
    await next();
  });
  app.use('/api/*', autenticacao);
  app.use('/api/*', rateLimit);
  app.onError((erro, c) => tratarErro(erro, c));
  app.route('/api', rotasProducts());
  app.route('/api', rotasConfig());
  app.route('/api', rotasOrders());
  const env = { JWT_SECRET: SEGREDO_TESTE } as never;
  return { app, env, criarPedido, servicos };
}

describe('rotas públicas x concluir pedido sem login', () => {
  it('visitante lê catálogo (DTO público) e aparência sem login', async () => {
    const { app, env, servicos } = montarApp();

    const catalogo = await app.request('/api/products', {}, env);
    expect(catalogo.status).toBe(200);
    const corpo = (await catalogo.json()) as { data: { products: Record<string, unknown>[] } };
    expect(corpo.data.products[0]).toMatchObject({ name: 'Sacola kraft' });
    expect(corpo.data.products[0]).not.toHaveProperty('hasTemplate');
    expect(corpo.data.products[0]).not.toHaveProperty('templateName');
    expect(servicos.products.listarPublico).toHaveBeenCalledOnce();
    expect(servicos.products.listar).not.toHaveBeenCalled();

    const aparencia = await app.request('/api/appearance', {}, env);
    expect(aparencia.status).toBe(200);
  });

  it('criar pedido sem login é 401 e nem chama o service', async () => {
    const { app, env, criarPedido } = montarApp();
    const resposta = await app.request(
      '/api/orders',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientName: 'Maria', items: [{ productId: 1, quantity: 10 }] }),
      },
      env,
    );
    expect(resposta.status).toBe(401);
    await expect(resposta.json()).resolves.toMatchObject({ codigo: 'NAO_AUTENTICADO' });
    expect(criarPedido).not.toHaveBeenCalled();
  });

  it('escrita e gabarito sem login também são 401', async () => {
    const { app, env } = montarApp();
    const criarProduto = await app.request(
      '/api/products',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Novo' }),
      },
      env,
    );
    expect(criarProduto.status).toBe(401);

    const gabarito = await app.request('/api/products/1/template', {}, env);
    expect(gabarito.status).toBe(401);
  });

  it('logado, o catálogo continua devolvendo o DTO completo', async () => {
    const { app, env, servicos } = montarApp();
    const token = await criarToken(
      { sub: 1, name: 'Suelen', role: 'admin', canDelete: true },
      SEGREDO_TESTE,
    );
    const resposta = await app.request(
      '/api/products',
      { headers: { Authorization: `Bearer ${token}` } },
      env,
    );
    expect(resposta.status).toBe(200);
    const corpo = (await resposta.json()) as { data: { products: Record<string, unknown>[] } };
    expect(corpo.data.products[0]).toMatchObject({ hasTemplate: true });
    expect(servicos.products.listar).toHaveBeenCalledOnce();
  });

  it('sessão revogada (sv não bate/usuário excluído): 401 no protegido, visitante no público', async () => {
    const { app, env, servicos, criarPedido } = montarApp();
    servicos.auth.sessaoAtual.mockResolvedValue(null as never);
    const token = await criarToken(
      { sub: 1, name: 'Suelen', role: 'admin', canDelete: true, sv: 0 },
      SEGREDO_TESTE,
    );
    const protegido = await app.request(
      '/api/orders',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ clientName: 'Maria', items: [{ productId: 1, quantity: 10 }] }),
      },
      env,
    );
    expect(protegido.status).toBe(401);
    expect(criarPedido).not.toHaveBeenCalled();
    // Na vitrine pública, token revogado só vira visitante (DTO público).
    const catalogo = await app.request(
      '/api/products',
      { headers: { Authorization: `Bearer ${token}` } },
      env,
    );
    expect(catalogo.status).toBe(200);
    const corpo = (await catalogo.json()) as { data: { products: Record<string, unknown>[] } };
    expect(corpo.data.products[0]).not.toHaveProperty('hasTemplate');
  });
});
