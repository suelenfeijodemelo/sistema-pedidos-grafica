import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';
import {
  gerarPdfOrcamento,
  linhasOrcamentoPdf,
  mensagemPedidoRegistrado,
  type PedidoExterno,
} from '../../domain/notificacoes-externas';

/**
 * Fase 1, Rodada 8B — acabamentos (decisões 6A/7A/8A), integração com
 * Hono + SQLite reais: cadastro só da administradora (preço obrigatório,
 * zero só explícito), vínculos por produto/variação, quatro cobranças
 * (linha/unidade/m²/pedido), quantidade própria, maior prazo, fora de
 * faixa/desconto geral, obrigatório/grupo única, retrato imutável e
 * pedido antigo sem retrato. Esperado vem das decisões, não do código.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;
// Moeda pt-BR usa espaço não-quebrável (U+00A0); normaliza p/ comparar.
const normalizar = (texto: string) => texto.replace(/\u00a0/g, ' ');

async function criarAcabamento(
  amb: AmbienteTeste,
  token: string,
  nome: string,
  extras: Dados = {},
): Promise<Dados> {
  const r = await amb.chamar('POST', '/api/finishes', {
    token,
    corpo: { name: nome, pricingMode: 'linha', priceCents: 1000, ...extras },
  });
  if (r.status !== 201) throw new Error(`criar acabamento falhou: ${r.status} ${r.texto}`);
  return dados(r).finish as Dados;
}

async function criarProduto(
  amb: AmbienteTeste,
  token: string,
  nome: string,
  extras: Dados = {},
): Promise<Dados> {
  const r = await amb.chamar('POST', '/api/products', {
    token,
    corpo: {
      name: nome,
      category: 'Papelaria',
      basePriceCents: 10000,
      productionDays: 4,
      ...extras,
    },
  });
  if (r.status !== 201) throw new Error(`criar produto falhou: ${r.status} ${r.texto}`);
  return dados(r).product as Dados;
}

function tentarPedido(amb: AmbienteTeste, token: string, items: Dados[]) {
  return amb.chamar('POST', '/api/orders', {
    token,
    corpo: { items, paidOption: 'pago_50', artOption: 'enviar' },
  });
}

async function pedido(amb: AmbienteTeste, token: string, items: Dados[]): Promise<Dados> {
  const r = await tentarPedido(amb, token, items);
  if (r.status !== 201) throw new Error(`criar pedido falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

async function contar(amb: AmbienteTeste, tabela: string): Promise<number> {
  const linhas = await amb.consultar(`SELECT COUNT(*) AS total FROM ${tabela}`);
  return Number(linhas[0]?.total ?? 0);
}

const foto = { nome: 'acabamento.png', tipo: 'image/png', conteudo: 'conteudo-falso-da-foto' };

describe('Fase 1 Rodada 8B — cadastro de acabamentos', () => {
  it('só administradora lista/cria/edita/exclui/foto; visitante 401 e demais 403', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');

    // Estrutura nasce vazia (decisão 6A): nenhum acabamento semeado.
    expect(
      dados(await amb.chamar('GET', '/api/finishes', { token: admin.token })).finishes,
    ).toEqual([]);

    const criado = await criarAcabamento(amb, admin.token, 'Ilhós', {
      pricingMode: 'unidade',
      priceCents: 50,
      additionalDays: 1,
      quantityEnabled: true,
      minQuantityPerUnit: 2,
      maxQuantityPerUnit: 6,
      defaultQuantityPerUnit: 4,
    });
    expect(criado).toMatchObject({
      name: 'Ilhós',
      pricingMode: 'unidade',
      priceCents: 50,
      additionalDays: 1,
      quantityEnabled: true,
      minQuantityPerUnit: 2,
      maxQuantityPerUnit: 6,
      defaultQuantityPerUnit: 4,
      active: true,
      photoUrl: null,
    });
    expect(criado).not.toHaveProperty('photoKey');

    // Visitante: tudo 401, menos baixar a foto (pública, ainda sem foto = 404).
    for (const [metodo, caminho, corpo] of [
      ['GET', '/api/finishes', undefined],
      ['POST', '/api/finishes', { name: 'X', priceCents: 1 }],
      ['PATCH', `/api/finishes/${criado.id}`, { priceCents: 1 }],
      ['DELETE', `/api/finishes/${criado.id}`, undefined],
    ] as const) {
      const r = await amb.chamar(metodo, caminho, { corpo });
      expect(r.status, `${metodo} ${caminho}`).toBe(401);
      expect(r.corpo.codigo).toBe('NAO_AUTENTICADO');
    }
    expect(
      (await amb.chamarFormulario('POST', `/api/finishes/${criado.id}/photo`, { arquivo: foto }))
        .status,
    ).toBe(401);
    expect((await amb.chamar('GET', `/api/finishes/${criado.id}/photo`)).status).toBe(404);

    // Cliente/atendente/designer: 403 em tudo que é cadastro/foto.
    for (const pessoa of [cliente, atendente, designer]) {
      for (const [metodo, caminho, corpo] of [
        ['GET', '/api/finishes', undefined],
        ['POST', '/api/finishes', { name: 'X', priceCents: 1 }],
        ['PATCH', `/api/finishes/${criado.id}`, { priceCents: 1 }],
        ['DELETE', `/api/finishes/${criado.id}`, undefined],
      ] as const) {
        const r = await amb.chamar(metodo, caminho, { token: pessoa.token, corpo });
        expect(r.status, `${metodo} ${caminho}`).toBe(403);
        expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
      }
      const rFoto = await amb.chamarFormulario('POST', `/api/finishes/${criado.id}/photo`, {
        token: pessoa.token,
        arquivo: foto,
      });
      expect(rFoto.status).toBe(403);
    }
    // Nada foi criado/alterado pelas tentativas recusadas.
    const lista = dados(await amb.chamar('GET', '/api/finishes', { token: admin.token })).finishes;
    expect(lista).toHaveLength(1);
    expect(lista[0].priceCents).toBe(50);

    // Adm edita, envia foto (visitante baixa) e exclui = desativa.
    const editado = await amb.chamar('PATCH', `/api/finishes/${criado.id}`, {
      token: admin.token,
      corpo: { priceCents: 60, additionalDays: 2 },
    });
    expect(editado.status).toBe(200);
    expect(dados(editado).finish).toMatchObject({ priceCents: 60, additionalDays: 2 });

    const semArquivo = await amb.chamarFormulario('POST', `/api/finishes/${criado.id}/photo`, {
      token: admin.token,
    });
    expect(semArquivo.status).toBe(400);
    expect(semArquivo.corpo.codigo).toBe('ARQUIVO_AUSENTE');
    expect(
      (
        await amb.chamarFormulario('POST', '/api/finishes/999999/photo', {
          token: admin.token,
          arquivo: foto,
        })
      ).status,
    ).toBe(404);

    const comFoto = await amb.chamarFormulario('POST', `/api/finishes/${criado.id}/photo`, {
      token: admin.token,
      arquivo: foto,
    });
    expect(comFoto.status).toBe(200);
    expect(dados(comFoto).finish.photoUrl).toBe(`/api/finishes/${criado.id}/photo`);
    expect(JSON.stringify(dados(comFoto))).not.toContain('photoKey');
    const baixada = await amb.chamar('GET', `/api/finishes/${criado.id}/photo`);
    expect(baixada.status).toBe(200);
    expect(baixada.texto).toBe(foto.conteudo);
    expect(baixada.cabecalhos.get('content-type')).toContain('image/png');

    const excluido = await amb.chamar('DELETE', `/api/finishes/${criado.id}`, {
      token: admin.token,
    });
    expect(excluido.status).toBe(200);
    expect(dados(excluido).finish.active).toBe(false);
    // Idempotente e continua no cadastro da adm (inativo), sem sumir.
    expect(
      dados(await amb.chamar('DELETE', `/api/finishes/${criado.id}`, { token: admin.token })).finish
        .active,
    ).toBe(false);
    expect(
      dados(await amb.chamar('GET', '/api/finishes', { token: admin.token })).finishes,
    ).toHaveLength(1);
    // Inexistente: 404 nomeado em editar/excluir.
    for (const metodo of ['PATCH', 'DELETE'] as const) {
      const r = await amb.chamar(metodo, '/api/finishes/999999', {
        token: admin.token,
        corpo: metodo === 'PATCH' ? { priceCents: 1 } : undefined,
      });
      expect(r.status).toBe(404);
      expect(r.corpo.codigo).toBe('ACABAMENTO_NAO_ENCONTRADO');
    }
  });

  it('preço obrigatório na criação; zero só explícito; quantidade coerente', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();

    const semPreco = await amb.chamar('POST', '/api/finishes', {
      token: admin.token,
      corpo: { name: 'Sem preço', pricingMode: 'linha' },
    });
    expect(semPreco.status).toBe(400);
    expect(semPreco.corpo.mensagem).toContain('priceCents');
    const negativo = await amb.chamar('POST', '/api/finishes', {
      token: admin.token,
      corpo: { name: 'Negativo', priceCents: -1 },
    });
    expect(negativo.status).toBe(400);
    expect(negativo.corpo.mensagem).toContain('preço');
    const modoErrado = await amb.chamar('POST', '/api/finishes', {
      token: admin.token,
      corpo: { name: 'Modo', priceCents: 100, pricingMode: 'caixa' },
    });
    expect(modoErrado.status).toBe(400);
    expect(modoErrado.corpo.mensagem).toContain('cobrança');
    expect(await contar(amb, 'finishes')).toBe(0);

    const gratis = await criarAcabamento(amb, admin.token, 'Corte reto', { priceCents: 0 });
    expect(gratis.priceCents).toBe(0);

    // Quantidade ligada sem mínimo/padrão: nasce 1/1, máximo sem teto.
    const comQuantidade = await criarAcabamento(amb, admin.token, 'Furo', {
      quantityEnabled: true,
    });
    expect(comQuantidade).toMatchObject({
      quantityEnabled: true,
      minQuantityPerUnit: 1,
      defaultQuantityPerUnit: 1,
      maxQuantityPerUnit: null,
    });
    // Máximo menor que mínimo e padrão fora da faixa: 422 nomeando campo.
    for (const corpo of [
      { quantityEnabled: true, minQuantityPerUnit: 5, maxQuantityPerUnit: 2 },
      { quantityEnabled: true, minQuantityPerUnit: 2, defaultQuantityPerUnit: 1 },
      { quantityEnabled: true, maxQuantityPerUnit: 3, defaultQuantityPerUnit: 4 },
    ]) {
      const r = await amb.chamar('POST', '/api/finishes', {
        token: admin.token,
        corpo: { name: 'Incoerente', priceCents: 100, ...corpo },
      });
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('ACABAMENTO_QUANTIDADE_INVALIDA');
      expect(r.corpo.mensagem).toContain('QuantityPerUnit');
    }
    expect(await contar(amb, 'finishes')).toBe(2);
  });
});

describe('Fase 1 Rodada 8B — vínculos produto/variação', () => {
  it('variação substitui produto; inativos só a adm vê; lista substitui vínculos', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const ilhos = await criarAcabamento(amb, admin.token, 'Ilhós', {
      pricingMode: 'unidade',
      priceCents: 50,
    });
    const verniz = await criarAcabamento(amb, admin.token, 'Verniz', { priceCents: 900 });
    const inativo = await criarAcabamento(amb, admin.token, 'Suspenso', {
      priceCents: 100,
      active: false,
    });
    const produto = await criarProduto(amb, admin.token, 'Sacola vínculos', {
      variations: [
        { id: 'kraft', label: 'Kraft', factor: 1, productionDays: 6 },
        { id: 'branco', label: 'Branco', factor: 1, productionDays: 4 },
      ],
      finishes: [
        { finishId: ilhos.id, priceOverrideCents: 80 },
        // Mesmo acabamento na variação kraft: grátis explícito, substitui.
        { finishId: ilhos.id, variationId: 'kraft', priceOverrideCents: 0 },
        { finishId: verniz.id, active: false },
        { finishId: inativo.id },
      ],
    });
    expect(produto.finishes).toHaveLength(4);

    const doCatalogo = async (token?: string) =>
      dados(await amb.chamar('GET', '/api/products', { token })).products.find(
        (p: Dados) => p.id === produto.id,
      );
    // Visitante/cliente/atendente/designer: só vínculo ativo + acabamento ativo.
    for (const token of [undefined, cliente.token, atendente.token, designer.token]) {
      const publico = await doCatalogo(token);
      expect(publico.finishes.map((v: Dados) => [v.finishId, v.variationId, v.priceCents])).toEqual(
        [
          [ilhos.id, '', 80],
          [ilhos.id, 'kraft', 0],
        ],
      );
      expect(JSON.stringify(publico)).not.toContain('photoKey');
    }
    // Adm vê todos, inclusive inativos, p/ editar.
    const daAdm = await doCatalogo(admin.token);
    expect(daAdm.finishes).toHaveLength(4);
    expect(daAdm.finishes.some((v: Dados) => v.finishId === verniz.id && !v.active)).toBe(true);
    expect(daAdm.finishes.some((v: Dados) => v.finishId === inativo.id && !v.finish.active)).toBe(
      true,
    );

    // Pedido na variação kraft cobra o vínculo dela (0), não o do produto.
    const ordemKraft = await pedido(amb, cliente.token, [
      {
        productId: produto.id,
        quantity: 10,
        variationId: 'kraft',
        finishes: [{ finishId: ilhos.id }],
      },
    ]);
    expect(ordemKraft.finishesTotalCents).toBe(0);
    expect(ordemKraft.items[0].finishes[0]).toMatchObject({
      finishId: ilhos.id,
      priceCents: 0,
      totalCents: 0,
    });
    // Sem variação (ou branco): vale o vínculo do produto inteiro (80/peça).
    const ordemBranco = await pedido(amb, cliente.token, [
      {
        productId: produto.id,
        quantity: 10,
        variationId: 'branco',
        finishes: [{ finishId: ilhos.id }],
      },
    ]);
    expect(ordemBranco.finishesTotalCents).toBe(800);
    expect(ordemBranco.items[0].finishes[0].priceCents).toBe(80);

    // Editar sem `finishes` não mexe nos vínculos; com lista, substitui.
    await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { name: 'Sacola vínculos editada' },
    });
    expect((await doCatalogo(admin.token)).finishes).toHaveLength(4);
    const substituido = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { finishes: [{ finishId: verniz.id }] },
    });
    expect(substituido.status).toBe(200);
    expect(dados(substituido).product.finishes.map((v: Dados) => v.finishId)).toEqual([verniz.id]);
    expect((await doCatalogo()).finishes.map((v: Dados) => v.finishId)).toEqual([verniz.id]);
    // Lista vazia limpa os vínculos.
    await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { finishes: [] },
    });
    expect((await doCatalogo(admin.token)).finishes).toEqual([]);
  });

  it('vínculo inválido recusa antes de gravar (inexistente, variação, duplicado)', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const ilhos = await criarAcabamento(amb, admin.token, 'Ilhós', { priceCents: 50 });
    const produto = await criarProduto(amb, admin.token, 'Produto base', {
      finishes: [{ finishId: ilhos.id }],
    });
    const produtosAntes = await contar(amb, 'products');

    const casos: Dados[] = [
      { finishes: [{ finishId: 999999 }] },
      { finishes: [{ finishId: ilhos.id, variationId: 'nao-existe' }] },
      { finishes: [{ finishId: ilhos.id }, { finishId: ilhos.id }] },
    ];
    for (const corpo of casos) {
      const r = await amb.chamar('PATCH', `/api/products/${produto.id}`, {
        token: admin.token,
        corpo,
      });
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('ACABAMENTO_INVALIDO');
      // Criar produto com vínculo inválido também não grava o produto.
      const criacao = await amb.chamar('POST', '/api/products', {
        token: admin.token,
        corpo: { name: 'Não grava', basePriceCents: 1000, ...corpo },
      });
      expect(criacao.status).toBe(422);
    }
    expect(await contar(amb, 'products')).toBe(produtosAntes);
    // Vínculo original intacto após as recusas.
    const relido = dados(
      await amb.chamar('GET', '/api/products', { token: admin.token }),
    ).products.find((p: Dados) => p.id === produto.id);
    expect(relido.finishes.map((v: Dados) => v.finishId)).toEqual([ilhos.id]);
  });
});

describe('Fase 1 Rodada 8B — cobrança no pedido', () => {
  it('linha e unidade com quantidade própria/padrão; prazo é o maior adicional', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const lamina = await criarAcabamento(amb, admin.token, 'Laminação', {
      pricingMode: 'linha',
      priceCents: 1500,
      additionalDays: 2,
      quantityEnabled: true,
      minQuantityPerUnit: 1,
      maxQuantityPerUnit: 5,
      defaultQuantityPerUnit: 1,
    });
    const ilhos = await criarAcabamento(amb, admin.token, 'Ilhós', {
      pricingMode: 'unidade',
      priceCents: 50,
      additionalDays: 5,
      quantityEnabled: true,
      minQuantityPerUnit: 2,
      maxQuantityPerUnit: 6,
      defaultQuantityPerUnit: 4,
    });
    const produto = await criarProduto(amb, admin.token, 'Sacola cobrança', {
      finishes: [{ finishId: lamina.id }, { finishId: ilhos.id }],
    });

    const ordem = await pedido(amb, cliente.token, [
      {
        productId: produto.id,
        quantity: 100,
        finishes: [{ finishId: lamina.id, quantityPerUnit: 3 }, { finishId: ilhos.id }],
      },
    ]);
    // Linha: 1500 × 3 da linha (peças não multiplicam). Unidade:
    // 50 × 100 peças × 4 (padrão cadastrado) = 20.000.
    expect(ordem.items[0].finishes).toMatchObject([
      {
        finishId: lamina.id,
        name: 'Laminação',
        pricingMode: 'linha',
        priceCents: 1500,
        quantityPerUnit: 3,
        totalQuantity: 3,
        totalCents: 4500,
        additionalDays: 2,
        chargedOnce: false,
      },
      {
        finishId: ilhos.id,
        name: 'Ilhós',
        pricingMode: 'unidade',
        priceCents: 50,
        quantityPerUnit: 4,
        totalQuantity: 400,
        totalCents: 20000,
        additionalDays: 5,
        chargedOnce: false,
      },
    ]);
    expect(ordem.items[0].finishesTotalCents).toBe(24500);
    expect(ordem.finishesTotalCents).toBe(24500);
    // Prazo do item/pedido: 4 + maior(2, 5) = 9, nunca 4 + 2 + 5.
    expect(ordem.items[0].productionDays).toBe(9);
    expect(ordem.productionDays).toBe(9);
    // Total: subtotal 1.000.000 − geral 50.000 + acabamentos 24.500.
    expect(ordem).toMatchObject({
      subtotalCents: 1000000,
      globalDiscountCents: 50000,
      totalCents: 974500,
    });
    // O total do item continua só a base (acabamento é linha separada).
    expect(ordem.items[0].totalCents).toBe(1000000);
  });

  it('m² cobra área cobrada exata, com recorte e área mínima juntos', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const protecao = await criarAcabamento(amb, admin.token, 'Proteção UV', {
      pricingMode: 'm2',
      priceCents: 7777,
      additionalDays: 3,
    });
    const adesivo = await criarProduto(amb, admin.token, 'Adesivo exato', {
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
      finishes: [{ finishId: protecao.id }],
    });
    // 0,101 × 0,154 m = 15.554 mm²/peça exatos; retrato ×10.000
    // arredondaria p/ 156/peça. 7777/m² × área exata × 7 = 847
    // (pela área arredondada seria 849). Recorte entra na base.
    const ordem = await pedido(amb, cliente.token, [
      {
        productId: adesivo.id,
        quantity: 7,
        widthMeters: 0.101,
        heightMeters: 0.154,
        cutOption: 'com_recorte',
        finishes: [{ finishId: protecao.id }],
      },
    ]);
    expect(ordem.items[0].cutOption).toBe('com_recorte');
    expect(ordem.items[0].finishes[0]).toMatchObject({
      pricingMode: 'm2',
      priceCents: 7777,
      totalQuantity: 7,
      // Área cobrada total gravada ×10.000: 15.554 × 7 / 100 = 1089.
      chargedAreaM2X10000: 1089,
      totalCents: 847,
      additionalDays: 3,
    });
    expect(ordem.finishesTotalCents).toBe(847);
    expect(ordem.items[0].productionDays).toBe(7);

    // Área mínima: peça 0,10 × 0,10 cobra 0,50 m² na base (com recorte)
    // e o acabamento por m² usa a mesma área cobrada.
    const minimo = await criarProduto(amb, admin.token, 'Adesivo mínimo', {
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
      minAreaM2X10000: 5000,
      finishes: [{ finishId: protecao.id, priceOverrideCents: 3000 }],
    });
    const ordemMinimo = await pedido(amb, cliente.token, [
      {
        productId: minimo.id,
        quantity: 2,
        widthMeters: 0.1,
        heightMeters: 0.1,
        cutOption: 'com_recorte',
        finishes: [{ finishId: protecao.id }],
      },
    ]);
    expect(ordemMinimo.items[0]).toMatchObject({
      areaM2: 0.01,
      chargedAreaM2: 0.5,
      baseUnitPriceCents: 4000,
      totalCents: 8000,
      finishesTotalCents: 3000,
    });
    expect(ordemMinimo.items[0].finishes[0]).toMatchObject({
      priceCents: 3000,
      chargedAreaM2X10000: 10000,
      totalCents: 3000,
    });
    expect(ordemMinimo.totalCents).toBe(11000);
  });

  it('pedido repetido em linhas cobra uma vez, maior preço, chargedOnce só nela', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const prova = await criarAcabamento(amb, admin.token, 'Prova física', {
      pricingMode: 'pedido',
      priceCents: 1000,
      additionalDays: 2,
    });
    const a = await criarProduto(amb, admin.token, 'Produto A', {
      finishes: [{ finishId: prova.id }],
    });
    const b = await criarProduto(amb, admin.token, 'Produto B', {
      finishes: [{ finishId: prova.id, priceOverrideCents: 2500 }],
    });
    const ordem = await pedido(amb, cliente.token, [
      { productId: a.id, quantity: 10, finishes: [{ finishId: prova.id }] },
      { productId: b.id, quantity: 10, finishes: [{ finishId: prova.id }] },
      { productId: b.id, quantity: 5, finishes: [{ finishId: prova.id }] },
    ]);
    expect(ordem.finishesTotalCents).toBe(2500);
    expect(ordem.items.map((i: Dados) => i.finishes[0].priceCents)).toEqual([1000, 2500, 2500]);
    expect(ordem.items.map((i: Dados) => i.finishes[0].totalCents)).toEqual([0, 2500, 0]);
    expect(ordem.items.map((i: Dados) => i.finishes[0].chargedOnce)).toEqual([false, true, false]);
    expect(ordem.items.map((i: Dados) => i.finishesTotalCents)).toEqual([0, 2500, 0]);
    // Prazo adicional vale em cada linha que escolheu, mesmo sem cobrar.
    expect(ordem.items.map((i: Dados) => i.productionDays)).toEqual([6, 6, 6]);
  });

  it('faixa por quantidade e desconto geral não abatem o acabamento', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const lamina = await criarAcabamento(amb, admin.token, 'Laminação', {
      pricingMode: 'linha',
      priceCents: 10000,
    });
    const comFaixa = await criarProduto(amb, admin.token, 'Com faixa', {
      priceTiers: [{ minQuantity: 100, discountPercentX100: 1000 }],
      finishes: [{ finishId: lamina.id }],
    });
    const ordemFaixa = await pedido(amb, cliente.token, [
      { productId: comFaixa.id, quantity: 100, finishes: [{ finishId: lamina.id }] },
    ]);
    expect(ordemFaixa).toMatchObject({
      subtotalCents: 1000000,
      tierDiscountCents: 100000,
      globalDiscountCents: 0,
      finishesTotalCents: 10000,
      totalCents: 910000,
    });

    const semFaixa = await criarProduto(amb, admin.token, 'Sem faixa', {
      finishes: [{ finishId: lamina.id }],
    });
    const ordemGeral = await pedido(amb, cliente.token, [
      { productId: semFaixa.id, quantity: 100, finishes: [{ finishId: lamina.id }] },
    ]);
    // Geral de 5% só sobre a base; acabamento inteiro por cima.
    expect(ordemGeral).toMatchObject({
      subtotalCents: 1000000,
      tierDiscountCents: 0,
      globalDiscountCents: 50000,
      finishesTotalCents: 10000,
      totalCents: 960000,
    });
  });
});

describe('Fase 1 Rodada 8B — obrigatório, grupo única e recusas sem gravar', () => {
  it('obrigatório múltipla e grupo única (obrigatório e opcional)', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const furo = await criarAcabamento(amb, admin.token, 'Furo', { priceCents: 300 });
    const fosco = await criarAcabamento(amb, admin.token, 'Fosco', { priceCents: 500 });
    const brilho = await criarAcabamento(amb, admin.token, 'Brilho', { priceCents: 600 });
    const produto = await criarProduto(amb, admin.token, 'Cartão obrigatório', {
      finishes: [
        { finishId: furo.id, required: true },
        { finishId: fosco.id, required: true, selectionMode: 'unica', groupKey: 'laminacao' },
        { finishId: brilho.id, required: true, selectionMode: 'unica', groupKey: 'laminacao' },
      ],
    });
    const tentar = (finishes?: Dados[]) =>
      tentarPedido(amb, cliente.token, [
        { productId: produto.id, quantity: 10, ...(finishes ? { finishes } : {}) },
      ]);

    let r = await tentar();
    expect(r.status).toBe(422);
    expect(r.corpo.codigo).toBe('ACABAMENTO_OBRIGATORIO');
    r = await tentar([{ finishId: furo.id }]);
    expect(r.status).toBe(422);
    expect(r.corpo.codigo).toBe('ACABAMENTO_OBRIGATORIO');
    expect(r.corpo.mensagem).toContain('laminacao');
    r = await tentar([{ finishId: fosco.id }]);
    expect(r.status).toBe(422);
    expect(r.corpo.codigo).toBe('ACABAMENTO_OBRIGATORIO');
    expect(r.corpo.mensagem).toContain('Furo');
    r = await tentar([{ finishId: furo.id }, { finishId: fosco.id }, { finishId: brilho.id }]);
    expect(r.status).toBe(422);
    expect(r.corpo.codigo).toBe('ACABAMENTO_SELECAO_INVALIDA');
    expect(await contar(amb, 'orders')).toBe(0);

    const ordem = await pedido(amb, cliente.token, [
      {
        productId: produto.id,
        quantity: 10,
        finishes: [{ finishId: furo.id }, { finishId: brilho.id }],
      },
    ]);
    expect(ordem.finishesTotalCents).toBe(900);

    // Grupo única opcional: nenhum é aceito, dois não.
    const opcional = await criarProduto(amb, admin.token, 'Cartão opcional', {
      finishes: [
        { finishId: fosco.id, selectionMode: 'unica', groupKey: 'laminacao' },
        { finishId: brilho.id, selectionMode: 'unica', groupKey: 'laminacao' },
      ],
    });
    const semEscolha = await pedido(amb, cliente.token, [{ productId: opcional.id, quantity: 10 }]);
    expect(semEscolha.finishesTotalCents).toBe(0);
    expect(semEscolha.items[0].finishes).toEqual([]);
    const dois = await tentarPedido(amb, cliente.token, [
      {
        productId: opcional.id,
        quantity: 10,
        finishes: [{ finishId: fosco.id }, { finishId: brilho.id }],
      },
    ]);
    expect(dois.status).toBe(422);
    expect(dois.corpo.codigo).toBe('ACABAMENTO_SELECAO_INVALIDA');
  });

  it('duplicado, outro produto, inativo e quantidade fora recusam sem gravar', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const ilhos = await criarAcabamento(amb, admin.token, 'Ilhós', {
      pricingMode: 'unidade',
      priceCents: 50,
      quantityEnabled: true,
      minQuantityPerUnit: 2,
      maxQuantityPerUnit: 6,
      defaultQuantityPerUnit: 4,
    });
    const simples = await criarAcabamento(amb, admin.token, 'Simples', { priceCents: 300 });
    const suspenso = await criarAcabamento(amb, admin.token, 'Suspenso', {
      priceCents: 100,
      active: false,
    });
    const porM2 = await criarAcabamento(amb, admin.token, 'Por m²', {
      pricingMode: 'm2',
      priceCents: 3000,
    });
    const produto = await criarProduto(amb, admin.token, 'Produto recusas', {
      variations: [{ id: 'kraft', label: 'Kraft', factor: 1, productionDays: 6 }],
      finishes: [
        { finishId: ilhos.id },
        { finishId: simples.id },
        { finishId: suspenso.id },
        { finishId: porM2.id },
        // Só na variação kraft: fora dela não é oferecido.
        { finishId: simples.id, variationId: 'kraft', priceOverrideCents: 0 },
      ],
    });
    const outro = await criarProduto(amb, admin.token, 'Outro produto');
    const soDoOutro = await criarAcabamento(amb, admin.token, 'Só do outro', { priceCents: 100 });
    await amb.chamar('PATCH', `/api/products/${outro.id}`, {
      token: admin.token,
      corpo: { finishes: [{ finishId: soDoOutro.id }] },
    });
    // Vínculo inativo também recusa.
    const verniz = await criarAcabamento(amb, admin.token, 'Verniz', { priceCents: 900 });
    await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: {
        finishes: [
          { finishId: ilhos.id },
          { finishId: simples.id },
          { finishId: suspenso.id },
          { finishId: porM2.id },
          { finishId: verniz.id, active: false },
        ],
      },
    });

    const casos: { finishes: Dados[]; codigo: string }[] = [
      {
        finishes: [{ finishId: ilhos.id }, { finishId: ilhos.id }],
        codigo: 'ACABAMENTO_DUPLICADO',
      },
      { finishes: [{ finishId: soDoOutro.id }], codigo: 'ACABAMENTO_INDISPONIVEL' },
      { finishes: [{ finishId: 999999 }], codigo: 'ACABAMENTO_INDISPONIVEL' },
      { finishes: [{ finishId: suspenso.id }], codigo: 'ACABAMENTO_INDISPONIVEL' },
      { finishes: [{ finishId: verniz.id }], codigo: 'ACABAMENTO_INDISPONIVEL' },
      {
        finishes: [{ finishId: ilhos.id, quantityPerUnit: 1 }],
        codigo: 'ACABAMENTO_QUANTIDADE_INVALIDA',
      },
      {
        finishes: [{ finishId: ilhos.id, quantityPerUnit: 7 }],
        codigo: 'ACABAMENTO_QUANTIDADE_INVALIDA',
      },
      // Sem quantidade própria cadastrada, quantityPerUnit ≠ 1 recusa.
      {
        finishes: [{ finishId: simples.id, quantityPerUnit: 2 }],
        codigo: 'ACABAMENTO_QUANTIDADE_INVALIDA',
      },
      // Acabamento por m² em produto por unidade recusa nomeando o modo.
      { finishes: [{ finishId: porM2.id }], codigo: 'ACABAMENTO_INVALIDO' },
    ];
    for (const caso of casos) {
      const r = await tentarPedido(amb, cliente.token, [
        { productId: produto.id, quantity: 10, finishes: caso.finishes },
      ]);
      expect(r.status, JSON.stringify(caso)).toBe(422);
      expect(r.corpo.codigo).toBe(caso.codigo);
      expect(r.corpo.mensagem).toContain('acabamento');
    }
    // Nada gravado: nem pedido, nem retrato, nem pagamento.
    expect(await contar(amb, 'orders')).toBe(0);
    expect(await contar(amb, 'order_items')).toBe(0);
    expect(await contar(amb, 'order_item_finishes')).toBe(0);
    expect(await contar(amb, 'payments')).toBe(0);

    // E o caminho válido continua funcionando depois das recusas.
    const ordem = await pedido(amb, cliente.token, [
      {
        productId: produto.id,
        quantity: 10,
        finishes: [{ finishId: ilhos.id, quantityPerUnit: 6 }, { finishId: simples.id }],
      },
    ]);
    expect(ordem.finishesTotalCents).toBe(50 * 10 * 6 + 300);
  });
});

describe('Fase 1 Rodada 8B — retrato imutável e pedido antigo', () => {
  it('mudar/desativar cadastro e vínculo não muda o pedido; orçamento mostra o retrato', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const protecao = await criarAcabamento(amb, admin.token, 'Proteção UV', {
      pricingMode: 'm2',
      priceCents: 3000,
      additionalDays: 3,
    });
    const prova = await criarAcabamento(amb, admin.token, 'Prova física', {
      pricingMode: 'pedido',
      priceCents: 2500,
      additionalDays: 2,
    });
    const adesivo = await criarProduto(amb, admin.token, 'Adesivo retrato', {
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
      minAreaM2X10000: 5000,
      finishes: [{ finishId: protecao.id }, { finishId: prova.id }],
    });
    const ordem = await pedido(amb, cliente.token, [
      {
        productId: adesivo.id,
        quantity: 2,
        widthMeters: 0.1,
        heightMeters: 0.1,
        cutOption: 'com_recorte',
        finishes: [{ finishId: protecao.id }, { finishId: prova.id }],
      },
    ]);
    expect(ordem.finishesTotalCents).toBe(5500);
    expect(ordem.totalCents).toBe(13500);
    const retratoAntes = ordem.items[0].finishes;

    // Painel muda nome/preço/prazo, desativa um, exclui (desativa) o
    // outro e remove os vínculos do produto.
    await amb.chamar('PATCH', `/api/finishes/${protecao.id}`, {
      token: admin.token,
      corpo: { name: 'Proteção nova', priceCents: 9999, additionalDays: 9, active: false },
    });
    await amb.chamar('DELETE', `/api/finishes/${prova.id}`, { token: admin.token });
    await amb.chamar('PATCH', `/api/products/${adesivo.id}`, {
      token: admin.token,
      corpo: { finishes: [] },
    });

    const relido = dados(
      await amb.chamar('GET', `/api/orders/${ordem.id}`, { token: admin.token }),
    ).order;
    expect(relido.finishesTotalCents).toBe(5500);
    expect(relido.totalCents).toBe(13500);
    expect(relido.items[0].finishes).toEqual(retratoAntes);
    expect(
      relido.items[0].finishes.map((f: Dados) => [f.name, f.priceCents, f.totalCents]),
    ).toEqual([
      ['Proteção UV', 3000, 3000],
      ['Prova física', 2500, 2500],
    ]);
    expect(relido.items[0].productionDays).toBe(7);

    // Orçamento externo/PDF/WhatsApp saem do retrato, recorte junto.
    const externo = relido as PedidoExterno;
    const mensagem = mensagemPedidoRegistrado(externo);
    expect(mensagem.texto).toContain('Adesivo retrato (com recorte)');
    expect(normalizar(mensagem.texto)).toContain(
      'Acabamento: Proteção UV — R$ 30,00/m² x 1,00 m² cobrados = R$ 30,00 (+3 dias no prazo)',
    );
    expect(normalizar(mensagem.texto)).toContain('Acabamentos (total): R$ 55,00');
    expect(normalizar(mensagem.whatsapp)).toContain('Acabamento: Prova física');
    expect(normalizar(mensagem.whatsapp)).toContain('Acabamentos (total): R$ 55,00');
    expect(normalizar(linhasOrcamentoPdf(externo).join('\n'))).toContain(
      'Acabamentos (total): R$ 55,00',
    );
    const pdf = Buffer.from(gerarPdfOrcamento(externo)).toString('latin1');
    expect(pdf).toContain('Acabamentos \\(total\\)');

    // Pedido novo não consegue mais escolher os desativados/removidos.
    const recusado = await tentarPedido(amb, cliente.token, [
      {
        productId: adesivo.id,
        quantity: 1,
        widthMeters: 0.1,
        heightMeters: 0.1,
        finishes: [{ finishId: protecao.id }],
      },
    ]);
    expect(recusado.status).toBe(422);
    expect(recusado.corpo.codigo).toBe('ACABAMENTO_INDISPONIVEL');
  });

  it('pedido antigo sem retrato mantém total e não ganha linha de acabamento', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token, 'Produto antigo');
    const ordem = await pedido(amb, cliente.token, [{ productId: produto.id, quantity: 100 }]);
    expect(ordem).toMatchObject({
      subtotalCents: 1000000,
      globalDiscountCents: 50000,
      finishesTotalCents: 0,
      totalCents: 950000,
    });
    expect(ordem.items[0].finishes).toEqual([]);
    expect(ordem.items[0].finishesTotalCents).toBe(0);

    // Simula o pedido de antes da V20: sem retrato e totais zerados
    // (a migration nasce com default 0, sem tocar nos antigos).
    await amb.consultar('DELETE FROM order_item_finishes WHERE order_id = ?', ordem.id);
    await amb.consultar('UPDATE orders SET finishes_total_cents = 0 WHERE id = ?', ordem.id);
    await amb.consultar(
      'UPDATE order_items SET finishes_total_cents = 0 WHERE order_id = ?',
      ordem.id,
    );
    const relido = dados(
      await amb.chamar('GET', `/api/orders/${ordem.id}`, { token: admin.token }),
    ).order;
    expect(relido).toMatchObject({ finishesTotalCents: 0, totalCents: 950000 });
    expect(relido.items[0].finishes).toEqual([]);
    const externo = relido as PedidoExterno;
    expect(mensagemPedidoRegistrado(externo).texto).not.toContain('Acabamento');
    expect(mensagemPedidoRegistrado(externo).whatsapp).not.toContain('Acabamento');
    expect(linhasOrcamentoPdf(externo).join('\n')).not.toContain('Acabamento');
  });
});
