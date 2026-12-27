import { describe, expect, it } from 'vitest';
import { criarAmbiente, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 4, Rodada 4B (manual §67): exportar produtos
 * CSV/JSON, pedidos/clientes CSV com período/colunas e registro;
 * importar só produtos com prévia, novo inativo, duplicidade e
 * preço sobrescrito protegidos. Permissões dados.* nascem só da
 * administradora; perfil personalizado sem elas recebe 403.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambienteBase() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const cliente = await amb.criarPerfil(admin.token, 'cliente', {
    whatsapp: '(81) 97777-4004',
  });
  const acabamento = dados(
    await amb.chamar('POST', '/api/finishes', {
      token: admin.token,
      corpo: { name: 'Ilhós 4B', priceCents: 50, pricingMode: 'unidade' },
    }),
  ).finish as Dados;
  const produto = dados(
    await amb.chamar('POST', '/api/products', {
      token: admin.token,
      corpo: {
        name: '=Produto Fórmula 4B',
        category: 'Papelaria',
        description: 'Descrição; com separador',
        basePriceCents: 10000,
        artFeeCents: 0,
        productionDays: 3,
        variations: [{ id: 'v1', label: 'Variação 1', factor: 1.5, productionDays: 4 }],
        priceTiers: [
          { variationId: '', minQuantity: 100, discountPercentX100: 500, active: true },
        ],
        finishes: [{ finishId: acabamento.id, variationId: '', priceOverrideCents: 75 }],
      },
    }),
  ).product as Dados;
  return { amb, admin, atendente, cliente, acabamento, produto };
}

describe('exportação de dados (4B)', () => {
  it('produtos CSV/JSON conferem com o banco, sem chave interna e com registro', async () => {
    const { amb, admin, atendente, cliente, produto } = await ambienteBase();

    // Sem login 401; atendente/cliente 403 (permissão nasce só da adm).
    expect((await amb.chamar('GET', '/api/data/exports/products?format=csv')).status).toBe(401);
    for (const pessoa of [atendente, cliente]) {
      expect(
        (await amb.chamar('GET', '/api/data/exports/products?format=json', { token: pessoa.token }))
          .status,
      ).toBe(403);
      expect(
        (await amb.chamar('GET', '/api/data/exports/orders', { token: pessoa.token })).status,
      ).toBe(403);
      expect(
        (await amb.chamar('GET', '/api/data/exports/customers', { token: pessoa.token })).status,
      ).toBe(403);
      expect((await amb.chamar('GET', '/api/data/history', { token: pessoa.token })).status).toBe(403);
    }

    const csv = await amb.chamar('GET', '/api/data/exports/products?format=csv', {
      token: admin.token,
    });
    expect(csv.status).toBe(200);
    expect(csv.cabecalhos.get('content-type')).toContain('text/csv');
    expect(csv.cabecalhos.get('content-disposition')).toContain('attachment');
    expect(csv.cabecalhos.get('cache-control')).toContain('no-store');
    // Response.text() consome o BOM na decodificação; o BOM em si é
    // provado no unitário dados-csv.test.ts (montarCsv).
    expect(csv.texto.startsWith('id;nome;categoria')).toBe(true);
    // Nome que viraria fórmula sai neutralizado; preço/arte/faixa no arquivo.
    expect(csv.texto).toContain("'=Produto Fórmula 4B");
    expect(csv.texto).toContain('10000');
    expect(csv.texto).toContain('discountPercentX100');
    expect(csv.texto).not.toContain('photoKey');

    const json = await amb.chamar('GET', '/api/data/exports/products?format=json', {
      token: admin.token,
    });
    const exportado = JSON.parse(json.texto) as Dados;
    const linha = (exportado.products as Dados[]).find((p) => p.id === produto.id) as Dados;
    const banco = (await amb.consultar('SELECT * FROM products WHERE id = ?', produto.id))[0];
    expect(linha).toMatchObject({
      name: banco.name,
      basePriceCents: banco.base_price_cents,
      artFeeCents: 0,
      productionDays: 3,
      active: true,
    });
    expect(linha.priceTiers[0]).toMatchObject({ minQuantity: 100, discountPercentX100: 500 });
    expect(linha.finishes[0]).toMatchObject({ finishName: 'Ilhós 4B', priceOverrideCents: 75 });
    expect(linha.variations[0]).toMatchObject({ id: 'v1', factor: 1.5 });

    const historico = dados(
      await amb.chamar('GET', '/api/data/history', { token: admin.token }),
    ).history as Dados[];
    expect(historico).toHaveLength(2);
    expect(historico[0]).toMatchObject({
      direction: 'exportacao',
      entity: 'produtos',
      actorName: 'Administradora Teste',
    });
    // Conteúdo não fica guardado no registro.
    const registro = (await amb.consultar('SELECT * FROM data_transfer_log'))[0];
    expect(JSON.stringify(registro)).not.toContain('Produto Fórmula');
  });

  it('pedidos/clientes respeitam período e colunas; coluna inválida nomeia o erro', async () => {
    const { amb, admin, produto, cliente } = await ambienteBase();
    const pedido = await amb.chamar('POST', '/api/orders', {
      token: admin.token,
      corpo: {
        clientName: 'Cliente Exportação',
        whatsapp: '(81) 96666-4004',
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(pedido.status).toBe(201);
    const hoje = new Date().toISOString().slice(0, 10);

    const pedidos = await amb.chamar(
      'GET',
      `/api/data/exports/orders?from=${hoje}&to=${hoje}&columns=codigo,cliente,total_centavos`,
      { token: admin.token },
    );
    expect(pedidos.status).toBe(200);
    expect(pedidos.texto).toContain('codigo;cliente;total_centavos');
    expect(pedidos.texto).toContain('Cliente Exportação');
    expect(pedidos.texto).not.toContain('whatsapp');

    const foraDoPeriodo = await amb.chamar(
      'GET',
      '/api/data/exports/orders?from=2000-01-01&to=2000-01-02',
      { token: admin.token },
    );
    expect(foraDoPeriodo.texto).not.toContain('Cliente Exportação');

    const clientes = await amb.chamar(
      'GET',
      '/api/data/exports/customers?columns=nome,email,whatsapp',
      { token: admin.token },
    );
    expect(clientes.status).toBe(200);
    expect(clientes.texto).toContain(cliente.email);
    expect(clientes.texto).toContain('Cliente Exportação');

    const invalida = await amb.chamar('GET', '/api/data/exports/orders?columns=senha', {
      token: admin.token,
    });
    expect(invalida.status).toBe(400);
    expect(invalida.corpo.mensagem).toContain('senha');
    const invertido = await amb.chamar(
      'GET',
      '/api/data/exports/customers?from=2026-12-31&to=2026-01-01',
      { token: admin.token },
    );
    expect(invertido.status).toBe(400);
  });

  it('perfil personalizado sem dados.* recebe 403; com a permissão delegada exporta', async () => {
    const { amb, admin, atendente } = await ambienteBase();
    const perfil = dados(
      await amb.chamar('POST', '/api/access-profiles', {
        token: admin.token,
        corpo: { name: 'Sem dados', cloneFromId: 2 },
      }),
    ).profile as Dados;
    expect(perfil.permissions).not.toContain('dados.exportar');
    await amb.chamar('PATCH', `/api/users/${atendente.user.id}`, {
      token: admin.token,
      corpo: { accessProfileId: perfil.id },
    });
    expect(
      (await amb.chamar('GET', '/api/data/exports/products?format=csv', { token: atendente.token }))
        .status,
    ).toBe(403);
    await amb.chamar('PATCH', `/api/access-profiles/${perfil.id}`, {
      token: admin.token,
      corpo: { permissions: [...perfil.permissions, 'dados.exportar'] },
    });
    expect(
      (await amb.chamar('GET', '/api/data/exports/products?format=csv', { token: atendente.token }))
        .status,
    ).toBe(200);
  });
});

describe('importação de produtos (4B)', () => {
  it('prévia não grava; confirmar cria inativo e atualiza sem trocar ativo', async () => {
    const { amb, admin, atendente, produto } = await ambienteBase();
    const arquivo = JSON.stringify({
      products: [
        { name: 'Produto Novo 4B', category: 'Novos', basePriceCents: 5000, active: true },
        { id: produto.id, name: produto.name, category: produto.category, description: 'Atualizada 4B' },
      ],
    });
    expect(
      (
        await amb.chamar('POST', '/api/data/imports/products/preview', {
          token: atendente.token,
          corpo: { format: 'json', fileName: 'produtos.json', content: arquivo },
        })
      ).status,
    ).toBe(403);

    const previa = dados(
      await amb.chamar('POST', '/api/data/imports/products/preview', {
        token: admin.token,
        corpo: { format: 'json', fileName: 'produtos.json', content: arquivo },
      }),
    ).preview as Dados;
    expect(previa).toMatchObject({ total: 2, criar: 1, atualizar: 1, recusar: 0, mudamPreco: 0 });
    // Prévia não grava nada.
    expect(
      await amb.consultar('SELECT id FROM products WHERE name = ?', 'Produto Novo 4B'),
    ).toHaveLength(0);

    const confirmado = dados(
      await amb.chamar('POST', '/api/data/imports/products/confirm', {
        token: admin.token,
        corpo: {
          format: 'json',
          fileName: 'produtos.json',
          content: arquivo,
          previewHash: previa.previewHash,
          confirmPriceChanges: false,
        },
      }),
    ).result as Dados;
    expect(confirmado).toMatchObject({ criados: 1, atualizados: 1, recusados: 0 });
    const novo = (await amb.consultar('SELECT * FROM products WHERE name = ?', 'Produto Novo 4B'))[0];
    expect(novo.active).toBe(0); // nasce inativo mesmo com active:true no arquivo
    const atualizado = (await amb.consultar('SELECT * FROM products WHERE id = ?', produto.id))[0];
    expect(atualizado.description).toBe('Atualizada 4B');
    expect(atualizado.active).toBe(1);
    const historico = dados(
      await amb.chamar('GET', '/api/data/history', { token: admin.token }),
    ).history as Dados[];
    expect(historico[0]).toMatchObject({ direction: 'importacao', createdCount: 1, updatedCount: 1 });
  });

  it('recusa duplicado/errado nomeando linha e campo; nada grava com recusa', async () => {
    const { amb, admin } = await ambienteBase();
    const csv = [
      'nome;categoria;preco_base_centavos',
      'Duplicado 4B;Teste;1000',
      'Duplicado 4B;Teste;2000',
      ';Teste;1000',
      'Preço Errado;Teste;-5',
    ].join('\n');
    const previa = dados(
      await amb.chamar('POST', '/api/data/imports/products/preview', {
        token: admin.token,
        corpo: { format: 'csv', fileName: 'produtos.csv', content: csv },
      }),
    ).preview as Dados;
    expect(previa.recusar).toBeGreaterThanOrEqual(3);
    const motivos = (previa.itens as Dados[]).flatMap((i) => i.motivos as string[]).join(' ');
    expect(motivos).toContain('repetido no arquivo');
    expect(motivos).toContain('nome');

    const confirmar = await amb.chamar('POST', '/api/data/imports/products/confirm', {
      token: admin.token,
      corpo: {
        format: 'csv',
        fileName: 'produtos.csv',
        content: csv,
        previewHash: previa.previewHash,
        confirmPriceChanges: true,
      },
    });
    expect(confirmar.status).toBe(422);
    expect(confirmar.corpo.codigo).toBe('IMPORTACAO_COM_RECUSAS');
    expect(
      await amb.consultar('SELECT id FROM products WHERE name = ?', 'Duplicado 4B'),
    ).toHaveLength(0);

    // Arquivo trocado depois da prévia não confirma.
    const trocado = await amb.chamar('POST', '/api/data/imports/products/confirm', {
      token: admin.token,
      corpo: {
        format: 'csv',
        fileName: 'produtos.csv',
        content: 'nome;preco_base_centavos\nOutro;100',
        previewHash: previa.previewHash,
        confirmPriceChanges: true,
      },
    });
    expect(trocado.status).toBe(409);
    expect(trocado.corpo.codigo).toBe('IMPORTACAO_PREVIA_DIFERENTE');
  });

  it('sobrescrever preço exige confirmação explícita separada', async () => {
    const { amb, admin, produto } = await ambienteBase();
    const arquivo = JSON.stringify([
      { id: produto.id, name: produto.name, category: produto.category, basePriceCents: 12000 },
    ]);
    const previa = dados(
      await amb.chamar('POST', '/api/data/imports/products/preview', {
        token: admin.token,
        corpo: { format: 'json', fileName: 'preco.json', content: arquivo },
      }),
    ).preview as Dados;
    expect(previa).toMatchObject({ atualizar: 1, mudamPreco: 1 });

    const semConfirmar = await amb.chamar('POST', '/api/data/imports/products/confirm', {
      token: admin.token,
      corpo: {
        format: 'json',
        fileName: 'preco.json',
        content: arquivo,
        previewHash: previa.previewHash,
        confirmPriceChanges: false,
      },
    });
    expect(semConfirmar.status).toBe(409);
    expect(semConfirmar.corpo.codigo).toBe('IMPORTACAO_CONFIRMAR_PRECO');
    expect(
      (await amb.consultar('SELECT base_price_cents FROM products WHERE id = ?', produto.id))[0]
        .base_price_cents,
    ).toBe(10000);

    const confirmado = await amb.chamar('POST', '/api/data/imports/products/confirm', {
      token: admin.token,
      corpo: {
        format: 'json',
        fileName: 'preco.json',
        content: arquivo,
        previewHash: previa.previewHash,
        confirmPriceChanges: true,
      },
    });
    expect(confirmado.status).toBe(200);
    expect(
      (await amb.consultar('SELECT base_price_cents FROM products WHERE id = ?', produto.id))[0]
        .base_price_cents,
    ).toBe(12000);
  });

  it('roundtrip: exportar JSON e importar de volta atualiza sem mudar preço', async () => {
    const { amb, admin } = await ambienteBase();
    const exportado = await amb.chamar('GET', '/api/data/exports/products?format=json', {
      token: admin.token,
    });
    const previa = dados(
      await amb.chamar('POST', '/api/data/imports/products/preview', {
        token: admin.token,
        corpo: { format: 'json', fileName: 'volta.json', content: exportado.texto },
      }),
    ).preview as Dados;
    expect(previa.recusar).toBe(0);
    expect(previa.criar).toBe(0);
    expect(previa.mudamPreco).toBe(0);
  });
});
