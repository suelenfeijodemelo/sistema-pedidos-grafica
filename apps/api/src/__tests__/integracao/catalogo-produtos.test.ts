import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — catálogo, produtos e status personalizados (Rodada 2):
 * products.routes.ts + statuses.routes.ts.
 *
 * Esperado vem de AGENTS.md/manual/TESTES.md, não do código atual.
 * Dúvidas já marcadas em docs/TESTES.md §9 (ex.: cliente logado vendo
 * DTO completo de produto; cliente listando status) NÃO são fixadas
 * aqui como certas nem erradas até a Suelen decidir.
 */

// Resposta JSON dinâmica da API, conferida campo a campo nos expects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambienteComEquipe(opcoes?: { semArmazenamento?: boolean }) {
  const amb = criarAmbiente(opcoes);
  const admin = await amb.criarAdmin();
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const designer = await amb.criarPerfil(admin.token, 'designer');
  const cliente = await amb.criarPerfil(admin.token, 'cliente');
  return { amb, admin, atendente, designer, cliente };
}

async function criarProduto(amb: AmbienteTeste, tokenAdmin: string, extras: Dados = {}) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: {
      name: 'Cartão de visita teste',
      category: 'Papelaria',
      description: 'Produto falso de integração',
      basePriceCents: 1000,
      productionDays: 4,
      sizes: [
        { label: 'P', factor: 1 },
        { label: 'M', factor: 1.5 },
      ],
      colorOptions: [
        { colors: 1, factor: 1 },
        { colors: 4, factor: 2 },
      ],
      variations: [{ id: 'fosco', label: 'Laminação fosca', factor: 1.2, productionDays: 6 }],
      ...extras,
    },
  });
  if (r.status !== 201) throw new Error(`criar produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

const foto = { nome: 'foto.png', tipo: 'image/png', conteudo: 'conteudo-falso-da-foto' };

describe('catálogo público e logado (GET /api/products)', () => {
  it('visitante vê DTO público sem gabarito/internos; inativo aparece indisponível; token inválido = visitante', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    await amb.chamarFormulario('POST', `/api/products/${produto.id}/photo`, {
      token: admin.token,
      arquivo: foto,
    });
    await amb.chamarFormulario('POST', `/api/products/${produto.id}/template`, {
      token: admin.token,
      arquivo: { nome: 'gabarito.pdf', tipo: 'application/pdf', conteudo: '%PDF-falso' },
    });
    const inativo = await criarProduto(amb, admin.token, { name: 'Produto inativo teste' });
    await amb.chamar('PATCH', `/api/products/${inativo.id}`, {
      token: admin.token,
      corpo: { active: false },
    });

    for (const token of [undefined, 'token-invalido']) {
      const r = await amb.chamar('GET', '/api/products', { token });
      expect(r.status).toBe(200);
      const lista = dados(r).products as Dados[];
      const achado = lista.find((p) => p.id === produto.id);
      expect(achado).toBeTruthy();
      expect(achado?.photoUrl).toBe(`/api/products/${produto.id}/photo`);
      for (const campo of ['hasTemplate', 'templateName', 'simulated', 'createdAt']) {
        expect(achado, campo).not.toHaveProperty(campo);
      }
      expect(JSON.stringify(lista)).not.toContain('photoKey');
      expect(JSON.stringify(lista)).not.toContain('templateKey');
      expect(achado?.active).toBe(true);
      const achadoInativo = lista.find((p) => p.id === inativo.id);
      expect(achadoInativo).toMatchObject({ name: 'Produto inativo teste', active: false });
      expect(achadoInativo).not.toHaveProperty('hasTemplate');
      expect(achadoInativo).not.toHaveProperty('templateName');
    }
  });

  it('equipe e cliente logados veem ativo e indisponível; sem chaves internas', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const inativo = await criarProduto(amb, admin.token, { name: 'Indisponível logado' });
    await amb.chamar('PATCH', `/api/products/${inativo.id}`, {
      token: admin.token,
      corpo: { active: false },
    });
    for (const pessoa of [admin, atendente, designer]) {
      const r = await amb.chamar('GET', '/api/products', { token: pessoa.token });
      const achado = (dados(r).products as Dados[]).find((p) => p.id === produto.id);
      expect(achado).toMatchObject({ hasTemplate: false, active: true, basePriceCents: 1000 });
      expect(
        (dados(r).products as Dados[]).find((p) => p.id === inativo.id),
      ).toMatchObject({ active: false });
      expect(JSON.stringify(achado)).not.toContain('photoKey');
      expect(JSON.stringify(achado)).not.toContain('templateKey');
    }
    const doCliente = await amb.chamar('GET', '/api/products', { token: cliente.token });
    expect(doCliente.status).toBe(200);
    expect(
      (dados(doCliente).products as Dados[]).find((p) => p.id === inativo.id),
    ).toMatchObject({ active: false });
    expect(JSON.stringify(dados(doCliente).products)).not.toContain('photoKey');
    expect(JSON.stringify(dados(doCliente).products)).not.toContain('templateKey');
  });
});

describe('criar produto (POST /api/products)', () => {
  it('adm cria por unidade e por m² (banner/adesivo com recorte)', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const unidade = await criarProduto(amb, admin.token);
    expect(unidade).toMatchObject({
      pricingMode: 'unidade',
      basePriceCents: 1000,
      productionDays: 4,
      active: true,
    });
    expect(unidade.variations[0]).toMatchObject({ id: 'fosco', factor: 1.2, productionDays: 6 });

    const banner = await criarProduto(amb, admin.token, {
      name: 'Banner teste',
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: false,
    });
    expect(banner).toMatchObject({ pricingMode: 'm2', pricePerM2Cents: 6000, supportsCut: false });

    const adesivo = await criarProduto(amb, admin.token, {
      name: 'Adesivo teste',
      pricingMode: 'm2',
      pricePerM2Cents: 8000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
    });
    expect(adesivo).toMatchObject({
      pricingMode: 'm2',
      pricePerM2Cents: 8000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
    });
  });

  it('só adm cadastra: visitante 401; atendente/designer/cliente 403 sem gravar', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const antes = await amb.consultar('SELECT COUNT(*) AS total FROM products');
    const semLogin = await amb.chamar('POST', '/api/products', { corpo: { name: 'X' } });
    expect(semLogin.status).toBe(401);
    expect(semLogin.corpo.codigo).toBe('NAO_AUTENTICADO');
    for (const pessoa of [atendente, designer, cliente]) {
      const r = await amb.chamar('POST', '/api/products', {
        token: pessoa.token,
        corpo: { name: 'Produto proibido', basePriceCents: 100 },
      });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }
    const depois = await amb.consultar('SELECT COUNT(*) AS total FROM products');
    expect(depois[0].total).toBe(antes[0].total);
    expect(admin.token).toBeTruthy();
  });

  it('dados inválidos = 400; m² sem preço do m² = 422 PRECO_M2_NAO_CONFIGURADO', async () => {
    const { amb, admin } = await ambienteComEquipe();
    for (const corpo of [
      { name: '' },
      { name: 'X', basePriceCents: -1 },
      { name: 'X', basePriceCents: 10.5 },
      { name: 'X', colorOptions: [{ colors: 5, factor: 1 }] },
      { name: 'X', variations: [{ id: 'v', label: '' }] },
      { name: 'X', pricingMode: 'outro' },
    ]) {
      const r = await amb.chamar('POST', '/api/products', { token: admin.token, corpo });
      expect(r.status, JSON.stringify(corpo)).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }
    for (const corpo of [
      { name: 'Banner sem preço', pricingMode: 'm2' },
      { name: 'Banner preço zero', pricingMode: 'm2', pricePerM2Cents: 0 },
    ]) {
      const r = await amb.chamar('POST', '/api/products', { token: admin.token, corpo });
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('PRECO_M2_NAO_CONFIGURADO');
    }
  });
});

describe('editar e excluir produto (PATCH/DELETE /api/products/:id)', () => {
  it('edição parcial preserva preço, variações e foto; desativar marca indisponível e reativar volta', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    await amb.chamarFormulario('POST', `/api/products/${produto.id}/photo`, {
      token: admin.token,
      arquivo: foto,
    });
    const editado = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { name: 'Nome editado' },
    });
    expect(editado.status).toBe(200);
    expect(dados(editado).product).toMatchObject({
      name: 'Nome editado',
      basePriceCents: 1000,
      photoUrl: `/api/products/${produto.id}/photo`,
    });
    expect(dados(editado).product.variations).toHaveLength(1);

    const desativado = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { active: false },
    });
    expect(dados(desativado).product.active).toBe(false);
    const lista = await amb.chamar('GET', '/api/products');
    expect((dados(lista).products as Dados[]).find((p) => p.id === produto.id)).toMatchObject({
      active: false,
    });
    const listaAdmin = await amb.chamar('GET', '/api/products', { token: admin.token });
    expect(
      (dados(listaAdmin).products as Dados[]).find((p) => p.id === produto.id),
    ).toMatchObject({ active: false });
    const reativado = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { active: true },
    });
    expect(dados(reativado).product.active).toBe(true);
  });

  it('virar m² sem preço ou zerar preço do m² = 422, sem alterar o produto', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const unidade = await criarProduto(amb, admin.token);
    const virar = await amb.chamar('PATCH', `/api/products/${unidade.id}`, {
      token: admin.token,
      corpo: { pricingMode: 'm2' },
    });
    expect(virar.status).toBe(422);
    expect(virar.corpo.codigo).toBe('PRECO_M2_NAO_CONFIGURADO');

    const banner = await criarProduto(amb, admin.token, {
      name: 'Banner teste',
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
    });
    const zerar = await amb.chamar('PATCH', `/api/products/${banner.id}`, {
      token: admin.token,
      corpo: { pricePerM2Cents: 0 },
    });
    expect(zerar.status).toBe(422);
    expect(zerar.corpo.codigo).toBe('PRECO_M2_NAO_CONFIGURADO');
    const linhas = await amb.consultar(
      'SELECT pricing_mode, price_per_m2_cents FROM products WHERE id IN (?, ?) ORDER BY id',
      unidade.id,
      banner.id,
    );
    expect(linhas).toEqual([
      { pricing_mode: 'unidade', price_per_m2_cents: 0 },
      { pricing_mode: 'm2', price_per_m2_cents: 6000 },
    ]);
  });

  it('só adm edita/exclui; inexistente = 404; inválido = 400; excluir some do catálogo e da foto', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    await amb.chamarFormulario('POST', `/api/products/${produto.id}/photo`, {
      token: admin.token,
      arquivo: foto,
    });

    expect(
      (await amb.chamar('PATCH', `/api/products/${produto.id}`, { corpo: { name: 'X' } })).status,
    ).toBe(401);
    expect((await amb.chamar('DELETE', `/api/products/${produto.id}`)).status).toBe(401);
    for (const pessoa of [atendente, designer, cliente]) {
      const editar = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
        token: pessoa.token,
        corpo: { name: 'Proibido' },
      });
      expect(editar.status).toBe(403);
      const excluir = await amb.chamar('DELETE', `/api/products/${produto.id}`, {
        token: pessoa.token,
      });
      expect(excluir.status).toBe(403);
      expect(excluir.corpo.codigo).toBe('SEM_PERMISSAO');
    }

    const invalido = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { basePriceCents: -5 },
    });
    expect(invalido.status).toBe(400);
    for (const metodo of ['PATCH', 'DELETE']) {
      const r = await amb.chamar(metodo, '/api/products/999999', {
        token: admin.token,
        corpo: metodo === 'PATCH' ? { name: 'X' } : undefined,
      });
      expect(r.status).toBe(404);
      expect(r.corpo.codigo).toBe('PRODUTO_NAO_ENCONTRADO');
    }

    const excluido = await amb.chamar('DELETE', `/api/products/${produto.id}`, {
      token: admin.token,
    });
    expect(excluido.status).toBe(200);
    const lista = await amb.chamar('GET', '/api/products', { token: admin.token });
    expect((dados(lista).products as Dados[]).some((p) => p.id === produto.id)).toBe(false);
    expect((await amb.chamar('GET', `/api/products/${produto.id}/photo`)).status).toBe(404);
  });
});

describe('foto e gabarito do produto', () => {
  it('adm envia foto; visitante baixa; sem foto/produto = 404; sem arquivo = 400', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    expect((await amb.chamar('GET', `/api/products/${produto.id}/photo`)).status).toBe(404);
    expect((await amb.chamar('GET', '/api/products/999999/photo')).status).toBe(404);

    expect(
      (await amb.chamarFormulario('POST', `/api/products/${produto.id}/photo`, { arquivo: foto }))
        .status,
    ).toBe(401);
    for (const pessoa of [atendente, designer, cliente]) {
      const r = await amb.chamarFormulario('POST', `/api/products/${produto.id}/photo`, {
        token: pessoa.token,
        arquivo: foto,
      });
      expect(r.status).toBe(403);
    }
    const semArquivo = await amb.chamarFormulario('POST', `/api/products/${produto.id}/photo`, {
      token: admin.token,
    });
    expect(semArquivo.status).toBe(400);
    expect(semArquivo.corpo.codigo).toBe('ARQUIVO_AUSENTE');
    const inexistente = await amb.chamarFormulario('POST', '/api/products/999999/photo', {
      token: admin.token,
      arquivo: foto,
    });
    expect(inexistente.status).toBe(404);

    const enviada = await amb.chamarFormulario('POST', `/api/products/${produto.id}/photo`, {
      token: admin.token,
      arquivo: foto,
    });
    expect(enviada.status).toBe(200);
    expect(dados(enviada).product.photoUrl).toBe(`/api/products/${produto.id}/photo`);
    const baixada = await amb.chamar('GET', `/api/products/${produto.id}/photo`);
    expect(baixada.status).toBe(200);
    expect(baixada.texto).toBe(foto.conteudo);
    expect(baixada.cabecalhos.get('content-type')).toContain('image/png');
  });

  it('gabarito CDR/PDF só adm envia e só equipe baixa; cliente 403, visitante 401', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    expect(
      (await amb.chamar('GET', `/api/products/${produto.id}/template`, { token: admin.token }))
        .status,
    ).toBe(404);

    const formatoErrado = await amb.chamarFormulario(
      'POST',
      `/api/products/${produto.id}/template`,
      {
        token: admin.token,
        arquivo: { nome: 'gabarito.txt', tipo: 'text/plain', conteudo: 'x' },
      },
    );
    expect(formatoErrado.status).toBe(400);
    expect(formatoErrado.corpo.codigo).toBe('GABARITO_FORMATO_INVALIDO');

    for (const pessoa of [atendente, designer, cliente]) {
      const r = await amb.chamarFormulario('POST', `/api/products/${produto.id}/template`, {
        token: pessoa.token,
        arquivo: { nome: 'gabarito.pdf', tipo: 'application/pdf', conteudo: '%PDF' },
      });
      expect(r.status).toBe(403);
    }
    const enviado = await amb.chamarFormulario('POST', `/api/products/${produto.id}/template`, {
      token: admin.token,
      arquivo: { nome: 'gabarito.cdr', tipo: 'application/octet-stream', conteudo: 'CDR-falso' },
    });
    expect(enviado.status).toBe(200);
    expect(dados(enviado).product).toMatchObject({
      hasTemplate: true,
      templateName: 'gabarito.cdr',
    });

    expect((await amb.chamar('GET', `/api/products/${produto.id}/template`)).status).toBe(401);
    const doCliente = await amb.chamar('GET', `/api/products/${produto.id}/template`, {
      token: cliente.token,
    });
    expect(doCliente.status).toBe(403);
    expect(doCliente.texto).not.toContain('CDR-falso');
    for (const pessoa of [admin, atendente, designer]) {
      const r = await amb.chamar('GET', `/api/products/${produto.id}/template`, {
        token: pessoa.token,
      });
      expect(r.status).toBe(200);
      expect(r.texto).toBe('CDR-falso');
      expect(r.cabecalhos.get('content-disposition')).toContain('gabarito.cdr');
    }
    expect(
      (await amb.chamar('GET', '/api/products/999999/template', { token: admin.token })).status,
    ).toBe(404);
  });

  it('foto da variação: adm envia, visitante baixa, variação/produto inexistente = 404', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const caminho = `/api/products/${produto.id}/variations/fosco/photo`;
    expect((await amb.chamar('GET', caminho)).status).toBe(404);
    expect((await amb.chamarFormulario('POST', caminho, { arquivo: foto })).status).toBe(401);
    for (const pessoa of [atendente, designer, cliente]) {
      expect(
        (await amb.chamarFormulario('POST', caminho, { token: pessoa.token, arquivo: foto }))
          .status,
      ).toBe(403);
    }
    expect(
      (
        await amb.chamarFormulario(
          'POST',
          `/api/products/${produto.id}/variations/nao-existe/photo`,
          {
            token: admin.token,
            arquivo: foto,
          },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await amb.chamarFormulario('POST', '/api/products/999999/variations/fosco/photo', {
          token: admin.token,
          arquivo: foto,
        })
      ).status,
    ).toBe(404);
    expect((await amb.chamarFormulario('POST', caminho, { token: admin.token })).corpo.codigo).toBe(
      'ARQUIVO_AUSENTE',
    );

    const enviada = await amb.chamarFormulario('POST', caminho, {
      token: admin.token,
      arquivo: foto,
    });
    expect(enviada.status).toBe(200);
    expect(dados(enviada).product.variations[0].photoUrl).toBe(caminho);
    const baixada = await amb.chamar('GET', caminho);
    expect(baixada.status).toBe(200);
    expect(baixada.texto).toBe(foto.conteudo);
    expect(
      (await amb.chamar('GET', `/api/products/${produto.id}/variations/nao-existe/photo`)).status,
    ).toBe(404);
  });

  it('sem armazenamento, enviar foto/gabarito = 503 honesto e produto não quebra', async () => {
    const { amb, admin } = await ambienteComEquipe({ semArmazenamento: true });
    const produto = await criarProduto(amb, admin.token);
    for (const rota of ['photo', 'template']) {
      const r = await amb.chamarFormulario('POST', `/api/products/${produto.id}/${rota}`, {
        token: admin.token,
        arquivo:
          rota === 'photo'
            ? foto
            : { nome: 'gabarito.pdf', tipo: 'application/pdf', conteudo: '%PDF' },
      });
      expect(r.status).toBe(503);
      expect(r.corpo.codigo).toBe('ARMAZENAMENTO_INDISPONIVEL');
    }
    const lista = await amb.chamar('GET', '/api/products', { token: admin.token });
    expect((dados(lista).products as Dados[]).some((p) => p.id === produto.id)).toBe(true);
  });
});

describe('status personalizados', () => {
  it('equipe cria/edita/lista; cliente não cria/edita; inválido = 400; inexistente = 404', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    expect((await amb.chamar('GET', '/api/statuses')).status).toBe(401);
    expect((await amb.chamar('POST', '/api/statuses', { corpo: { name: 'X' } })).status).toBe(401);

    const criado = await amb.chamar('POST', '/api/statuses', {
      token: atendente.token,
      corpo: { name: 'Aguardando material', color: '#ff8800' },
    });
    expect(criado.status).toBe(201);
    const status = dados(criado).status as Dados;
    expect(status).toMatchObject({ name: 'Aguardando material', color: '#ff8800' });

    for (const pessoa of [admin, atendente, designer]) {
      const lista = await amb.chamar('GET', '/api/statuses', { token: pessoa.token });
      expect((dados(lista).statuses as Dados[]).some((s) => s.id === status.id)).toBe(true);
    }
    const editado = await amb.chamar('PATCH', `/api/statuses/${status.id}`, {
      token: designer.token,
      corpo: { name: 'Material recebido', color: '#00aa55' },
    });
    expect(dados(editado).status).toMatchObject({ name: 'Material recebido', color: '#00aa55' });

    const criarCliente = await amb.chamar('POST', '/api/statuses', {
      token: cliente.token,
      corpo: { name: 'Status do cliente' },
    });
    expect(criarCliente.status).toBe(403);
    const editarCliente = await amb.chamar('PATCH', `/api/statuses/${status.id}`, {
      token: cliente.token,
      corpo: { name: 'Proibido' },
    });
    expect(editarCliente.status).toBe(403);

    for (const corpo of [{ name: '' }, { name: 'X', color: 'vermelho' }, {}]) {
      const r = await amb.chamar('POST', '/api/statuses', { token: admin.token, corpo });
      expect(r.status).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }
    const patchInvalido = await amb.chamar('PATCH', `/api/statuses/${status.id}`, {
      token: admin.token,
      corpo: { color: 'azul' },
    });
    expect(patchInvalido.status).toBe(400);
    const inexistente = await amb.chamar('PATCH', '/api/statuses/999999', {
      token: admin.token,
      corpo: { name: 'X' },
    });
    expect(inexistente.status).toBe(404);
    expect(inexistente.corpo.codigo).toBe('STATUS_NAO_ENCONTRADO');
  });

  it('só adm exclui status; pedidos nele voltam para orcamento_enviado', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const criadoStatus = await amb.chamar('POST', '/api/statuses', {
      token: admin.token,
      corpo: { name: 'Em conferência' },
    });
    const status = dados(criadoStatus).status as Dados;
    const pedidoCriado = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'Cliente Balcão',
        whatsapp: '(81) 99999-0000',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
      },
    });
    expect(pedidoCriado.status).toBe(201);
    const pedido = dados(pedidoCriado).order as Dados;
    const comStatus = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: `custom:${status.id}` },
    });
    expect(dados(comStatus).order).toMatchObject({ customStatusId: status.id });

    expect((await amb.chamar('DELETE', `/api/statuses/${status.id}`)).status).toBe(401);
    for (const pessoa of [atendente, designer, cliente]) {
      const r = await amb.chamar('DELETE', `/api/statuses/${status.id}`, { token: pessoa.token });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }
    expect(
      (await amb.chamar('DELETE', '/api/statuses/999999', { token: admin.token })).status,
    ).toBe(404);

    const excluido = await amb.chamar('DELETE', `/api/statuses/${status.id}`, {
      token: admin.token,
    });
    expect(excluido.status).toBe(200);
    const depois = await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: admin.token });
    expect(dados(depois).order).toMatchObject({
      status: 'orcamento_enviado',
      customStatusId: null,
      effectiveStatus: 'orcamento_enviado',
    });
  });
});
