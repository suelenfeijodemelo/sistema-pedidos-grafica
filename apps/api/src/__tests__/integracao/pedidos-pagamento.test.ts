import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — pedidos, pagamento, arte, anexos e exclusão (Rodada 2):
 * orders.routes.ts (14 rotas).
 *
 * Esperado vem de AGENTS.md/manual/TESTES.md. Divergência conhecida
 * fica `it.fails` e listada em docs/TESTES.md §8. Dúvidas do §9
 * (cliente contratar arte em pedido já criado; cliente ver status do
 * armazenamento) não são fixadas aqui até a Suelen decidir.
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
  const outroCliente = await amb.criarPerfil(admin.token, 'cliente');
  return { amb, admin, atendente, designer, cliente, outroCliente };
}

async function criarProduto(amb: AmbienteTeste, tokenAdmin: string, extras: Dados = {}) {
  const r = await amb.chamar('POST', '/api/products', {
    token: tokenAdmin,
    corpo: {
      name: 'Produto pedido teste',
      category: 'Teste',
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

let contadorPedidoBalcao = 0;
async function criarPedido(
  amb: AmbienteTeste,
  token: string,
  produtoId: number,
  extras: Dados = {},
) {
  contadorPedidoBalcao += 1;
  const r = await amb.chamar('POST', '/api/orders', {
    token,
    corpo: {
      clientName: 'Cliente Balcão',
      // Número único por pedido de balcão: reusar o mesmo WhatsApp com
      // nome diferente é duplicidade recusada (Rodada 2).
      whatsapp: `(81) 97777-${String(1000 + contadorPedidoBalcao)}`,
      items: [{ productId: produtoId, quantity: 1 }],
      paidOption: 'pago_50',
      ...extras,
    },
  });
  if (r.status !== 201) throw new Error(`criar pedido falhou: ${r.status} ${r.texto}`);
  return dados(r).order as Dados;
}

const arquivo = (nome = 'layout.pdf') => ({
  nome,
  tipo: 'application/pdf',
  conteudo: `conteudo-${nome}`,
});

describe('registrar pedido e pagamento (POST /api/orders)', () => {
  it('cliente informa 50% enviando arte: fica pendente até a equipe confirmar', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const r = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: {
        clientName: 'Nome Tentando Trocar',
        items: [
          {
            productId: produto.id,
            size: 'M',
            colors: 4,
            variationId: 'fosco',
            quantity: 2,
          },
        ],
        paidOption: 'pago_50',
        entry1AmountCents: 1, // divergente: opção travada ignora manual
        entry2AmountCents: 1,
        artOption: 'enviar',
        dueDate: '2030-01-01', // cliente não escolhe prazo
      },
    });
    expect(r.status).toBe(201);
    const pedido = dados(r).order as Dados;
    // 1000 × 1,5 (M) × 2 (4 cores) × 1,2 (variação) = 3600; × 2 = 7200.
    expect(pedido).toMatchObject({
      status: 'pagamento_pendente_aprovacao',
      paymentStatus: 'pagamento_pendente_aprovacao',
      paidCents: 0,
      pendingPaymentCents: 3600,
      subtotalCents: 7200,
      discountCents: 0,
      totalCents: 7200,
      entry1AmountCents: 3600,
      entry2AmountCents: 0,
      remainingCents: 7200,
      artFeeCents: 0,
      dueDate: null,
      deadlineState: 'aguardando_aprovacao_arte',
      paymentConfirmed: false,
      attendantId: null,
      productionDays: 6,
    });
    expect(pedido.clientName).not.toBe('Nome Tentando Trocar');
    expect(pedido.items[0]).toMatchObject({ unitPriceCents: 3600, totalCents: 7200 });
    expect(pedido.flow.steps).toHaveLength(9);
    expect(pedido.flow.currentStep).toBe(0);
    expect(JSON.stringify(pedido)).not.toContain('r2Key');
  });

  it('cliente contratando arte e pagando tudo nasce em verificação, com arte somada', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, {
      clientName: undefined,
      paidOption: 'pago',
      artOption: 'contratar',
    });
    expect(pedido).toMatchObject({
      status: 'pedido_em_verificacao',
      totalCents: 5000, // 1000 do produto + 4000 da criação de arte
      artFeeCents: 4000,
      entry1AmountCents: 5000,
      entry2AmountCents: 0,
      paidCents: 0,
      pendingPaymentCents: 5000,
      remainingCents: 5000,
      dueDate: null,
    });
    expect(pedido.flow.comCriacaoArte).toBe(true);
    expect(pedido.flow.steps).toHaveLength(12);
    expect(pedido.flow.currentStep).toBe(3);
    expect(pedido.artApprovalDueDate).toBeTruthy();
    expect(pedido.designerContactDueDate).toBeTruthy();
  });

  it('cliente: sem arte, valor manual e "a combinar" são recusados; visitante é 401', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const base = { items: [{ productId: produto.id, quantity: 1 }] };

    const visitante = await amb.chamar('POST', '/api/orders', {
      corpo: { ...base, paidOption: 'pago_50', artOption: 'enviar' },
    });
    expect(visitante.status).toBe(401);

    const semArte = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: { ...base, paidOption: 'pago_50' },
    });
    expect(semArte.status).toBe(422);
    expect(semArte.corpo.codigo).toBe('ARTE_OPCAO_OBRIGATORIA');

    for (const corpo of [
      { ...base, paidOption: 'manual', artOption: 'enviar' },
      { ...base, entry1AmountCents: 500, artOption: 'enviar' },
      { ...base, entry2AmountCents: 500, artOption: 'enviar' },
    ]) {
      const r = await amb.chamar('POST', '/api/orders', { token: cliente.token, corpo });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('VALOR_MANUAL_SOMENTE_EQUIPE');
    }

    const aCombinar = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: { ...base, paidOption: 'pago_50', artOption: 'enviar', entry1Method: 'a combinar' },
    });
    expect(aCombinar.status).toBe(400);
    const linhas = await amb.consultar('SELECT COUNT(*) AS total FROM orders');
    expect(linhas[0].total).toBe(0);
  });

  // Decisão da Suelen (14/12/2026, docs/REGRAS.md regra 18): valor
  // manual zerado ou parcial abaixo de 50% nasce em "pagamento
  // pendente de aprovação" (erro conhecido nº 10, corrigido na
  // Rodada 4 de correções).
  it('equipe: manual zerado/abaixo de 50% confirmado nasce pendente; entradas somam como pagamento', async () => {
    const { amb, admin, atendente, designer } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token, { basePriceCents: 10000 });

    const zerado = await criarPedido(amb, atendente.token, produto.id, {
      paidOption: 'manual',
      entry1AmountCents: 0,
      entry2AmountCents: 0,
    });
    expect(zerado).toMatchObject({
      status: 'pagamento_pendente_aprovacao',
      entry1AmountCents: 0,
      entry2AmountCents: 0,
      remainingCents: 10000,
      paymentConfirmed: false,
    });

    const parcial = await criarPedido(amb, designer.token, produto.id, {
      clientName: 'Cliente Parcial',
      paidOption: '',
      entry1AmountCents: 3000,
      entry2AmountCents: 7000,
    });
    // As duas entradas digitadas pela equipe são pagamentos
    // confirmados (30 + 70 = total): pago, falta R$ 0,00.
    expect(parcial).toMatchObject({
      status: 'pago',
      paymentStatus: 'pago',
      entry1AmountCents: 3000,
      entry2AmountCents: 7000,
      paidCents: 10000,
      remainingCents: 0,
    });
    const abaixoDoSinal = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cliente Abaixo do Sinal',
      paidOption: '',
      entry1AmountCents: 3000,
      entry2AmountCents: 1000,
    });
    expect(abaixoDoSinal).toMatchObject({
      status: 'pagamento_pendente_aprovacao',
      paidCents: 4000,
      remainingCents: 6000,
    });
  });

  it('equipe: manual 50%, pago, parcela única e cartão com juros', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token, { basePriceCents: 10000 });

    const manualMetade = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cliente Manual Metade',
      paidOption: '',
      entry1AmountCents: 5000,
      entry2AmountCents: 0,
    });
    expect(manualMetade).toMatchObject({
      status: 'pedido_em_verificacao',
      remainingCents: 5000,
      paymentConfirmed: true, // equipe registrou com sinal mínimo
    });

    const pago50 = await criarPedido(amb, admin.token, produto.id, {
      clientName: 'Cliente Pago 50',
      paidOption: 'pago_50',
    });
    expect(pago50).toMatchObject({
      status: 'pago_50',
      entry1AmountCents: 5000,
      entry2AmountCents: 0,
      remainingCents: 5000,
    });

    const unico = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cliente Único',
      paidOption: 'pago_50',
      singlePayment: true,
    });
    expect(unico).toMatchObject({
      status: 'pago',
      paidOption: 'pago',
      entry1AmountCents: 10000,
      entry2AmountCents: 0,
      remainingCents: 0,
    });

    const cartao = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cliente Cartão',
      paidOption: '',
      entry1AmountCents: 5000,
      entry1Method: 'Cartão de crédito',
      entry1Installments: 3,
      entry2AmountCents: 0,
    });
    expect(cartao.entry1InterestCents).toBe(301); // 2,99% a.m. em 3x sobre 5000
    expect(cartao.amountDueCents).toBe(10301);
    expect(cartao.remainingCents).toBe(5000);
  });

  it('desconto por quantidade e vários itens são calculados no servidor', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const outro = await criarProduto(amb, admin.token, {
      name: 'Outro produto',
      basePriceCents: 500,
      variations: [],
    });
    const pedido = await criarPedido(amb, atendente.token, produto.id, {
      items: [
        { productId: produto.id, quantity: 100 },
        { productId: outro.id, quantity: 2 },
      ],
      paidOption: 'pago',
    });
    // Subtotal 101000; 102 itens = 5% de desconto (5050).
    expect(pedido).toMatchObject({
      subtotalCents: 101000,
      discountCents: 5050,
      totalCents: 95950,
      entry1AmountCents: 95950,
      remainingCents: 0,
    });
    expect(pedido.items).toHaveLength(2);
  });

  it('banner/adesivo por m²: área, snapshot, recorte por m² e erros de medidas/recorte', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const banner = await criarProduto(amb, admin.token, {
      name: 'Banner teste',
      pricingMode: 'm2',
      pricePerM2Cents: 6000,
      supportsCut: false,
      variations: [],
    });
    const adesivo = await criarProduto(amb, admin.token, {
      name: 'Adesivo teste',
      pricingMode: 'm2',
      pricePerM2Cents: 8000,
      supportsCut: true,
      cutExtraPerM2Cents: 2000,
      variations: [],
    });

    const pedidoBanner = await criarPedido(amb, atendente.token, banner.id, {
      items: [{ productId: banner.id, quantity: 2, widthMeters: 1.2, heightMeters: 0.8 }],
      paidOption: 'pago',
    });
    expect(pedidoBanner.totalCents).toBe(11520); // 0,96 m² × 6000 × 2
    expect(pedidoBanner.items[0]).toMatchObject({
      unitPriceCents: 5760,
      widthMeters: 1.2,
      heightMeters: 0.8,
      areaM2: 0.96,
      pricePerM2Cents: 6000,
      cutOption: '',
    });

    const semRecorte = await criarPedido(amb, atendente.token, adesivo.id, {
      clientName: 'Adesivo sem recorte',
      items: [
        {
          productId: adesivo.id,
          quantity: 1,
          widthMeters: 1,
          heightMeters: 0.5,
          cutOption: 'sem_recorte',
        },
      ],
      paidOption: 'pago',
    });
    expect(semRecorte.totalCents).toBe(4000);
    const comRecorte = await criarPedido(amb, atendente.token, adesivo.id, {
      clientName: 'Adesivo com recorte',
      items: [
        {
          productId: adesivo.id,
          quantity: 1,
          widthMeters: 1,
          heightMeters: 0.5,
          cutOption: 'com_recorte',
        },
      ],
      paidOption: 'pago',
    });
    expect(comRecorte.totalCents).toBe(5000); // (8000 + 2000) × 0,50 m²
    expect(comRecorte.items[0]).toMatchObject({
      cutOption: 'com_recorte',
      cutExtraPerM2Cents: 2000,
    });

    const semMedidas = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'X',
        items: [{ productId: banner.id, quantity: 1 }],
        paidOption: 'pago',
      },
    });
    expect(semMedidas.status).toBe(422);
    expect(semMedidas.corpo.codigo).toBe('MEDIDAS_OBRIGATORIAS');

    const recorteIndisponivel = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'X',
        items: [
          {
            productId: banner.id,
            quantity: 1,
            widthMeters: 1,
            heightMeters: 1,
            cutOption: 'com_recorte',
          },
        ],
        paidOption: 'pago',
      },
    });
    expect(recorteIndisponivel.status).toBe(422);
    expect(recorteIndisponivel.corpo.codigo).toBe('RECORTE_NAO_DISPONIVEL');

    // Preço do m² zerado depois do cadastro (dado antigo): pedido não sai de graça.
    amb.db.executarScript(`UPDATE products SET price_per_m2_cents = 0 WHERE id = ${banner.id}`);
    const semPreco = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'X',
        items: [{ productId: banner.id, quantity: 1, widthMeters: 1, heightMeters: 1 }],
        paidOption: 'pago',
      },
    });
    expect(semPreco.status).toBe(422);
    expect(semPreco.corpo.codigo).toBe('PRECO_M2_NAO_CONFIGURADO');
  });

  it('total zero não registra em nenhum perfil; inválidos e inexistentes têm erro nomeado', async () => {
    const { amb, admin, atendente, cliente } = await ambienteComEquipe();
    const gratis = await criarProduto(amb, admin.token, { name: 'Sem preço', basePriceCents: 0 });
    const produto = await criarProduto(amb, admin.token);

    for (const [token, extras] of [
      [atendente.token, { clientName: 'Balcão', whatsapp: '(81) 99999-0000' }],
      [cliente.token, { artOption: 'enviar' }],
    ] as const) {
      const r = await amb.chamar('POST', '/api/orders', {
        token,
        corpo: { items: [{ productId: gratis.id, quantity: 1 }], paidOption: 'pago', ...extras },
      });
      expect(r.status).toBe(422);
      expect(r.corpo.codigo).toBe('PEDIDO_VALOR_INVALIDO');
    }

    for (const corpo of [
      { clientName: 'X', items: [] },
      { clientName: 'X', items: [{ productId: produto.id, quantity: 0 }] },
      { clientName: 'X', items: [{ productId: produto.id, quantity: 1 }], cep: '123' },
      { clientName: 'X', items: [{ productId: produto.id, quantity: 1 }], paidOption: 'outro' },
    ]) {
      const r = await amb.chamar('POST', '/api/orders', { token: atendente.token, corpo });
      expect(r.status, JSON.stringify(corpo)).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }

    const produtoInexistente = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: { clientName: 'X', items: [{ productId: 999999, quantity: 1 }] },
    });
    expect(produtoInexistente.status).toBe(400);
    expect(produtoInexistente.corpo.mensagem).toContain('não encontrado');

    const clienteInexistente = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: { customerId: 999999, items: [{ productId: produto.id, quantity: 1 }] },
    });
    expect(clienteInexistente.status).toBe(404);
    expect(clienteInexistente.corpo.codigo).toBe('CLIENTE_NAO_ENCONTRADO');

    const retiradaInvalida = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        clientName: 'X',
        whatsapp: '(81) 99999-0000',
        items: [{ productId: produto.id, quantity: 1 }],
        deliveryType: 'retirada',
        pickupPointId: 999999,
      },
    });
    expect(retiradaInvalida.status).toBe(422);
    expect(retiradaInvalida.corpo.codigo).toBe('PONTO_RETIRADA_INVALIDO');
  });

  it('cliente arquivado não recebe pedido novo da equipe', async () => {
    const { amb, admin, atendente, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });
    expect(pedido.customerId).toBeTruthy();
    const excluido = await amb.chamar('DELETE', `/api/users/${cliente.user.id}`, {
      token: admin.token,
    });
    expect(excluido.status).toBe(200);
    const r = await amb.chamar('POST', '/api/orders', {
      token: atendente.token,
      corpo: {
        customerId: pedido.customerId,
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
      },
    });
    expect(r.status).toBe(422);
    expect(r.corpo.codigo).toBe('CLIENTE_ARQUIVADO');
  });

  // Corrigido na Rodada 2 de correções (erro conhecido nº 4).
  it('produto inativo não pode ser pedido pela API', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    await amb.chamar('PATCH', `/api/products/${produto.id}`, {
      token: admin.token,
      corpo: { active: false },
    });
    const r = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: {
        items: [{ productId: produto.id, quantity: 1 }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(r.status).toBe(422);
    expect(r.corpo.codigo).toBe('PRODUTO_INATIVO');
    const linhas = await amb.consultar('SELECT COUNT(*) AS total FROM orders');
    expect(linhas[0].total).toBe(0);
  });

  // Corrigido na Rodada 2 de correções (erro conhecido nº 5).
  it('tamanho/cores/variação fora das opções do produto são recusados', async () => {
    const { amb, admin, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    for (const item of [
      { productId: produto.id, quantity: 1, size: 'XG-inexistente' },
      { productId: produto.id, quantity: 1, colors: 3 }, // só 1 e 4 cadastrados
      { productId: produto.id, quantity: 1, variationId: 'inexistente' },
      { productId: produto.id, quantity: 1, variationLabel: 'Inexistente' },
    ]) {
      const r = await amb.chamar('POST', '/api/orders', {
        token: cliente.token,
        corpo: { items: [item], paidOption: 'pago_50', artOption: 'enviar' },
      });
      expect(r.status, JSON.stringify(item)).toBe(422);
      expect(r.corpo.codigo).toBe('OPCAO_PRODUTO_INVALIDA');
    }
    const linhas = await amb.consultar('SELECT COUNT(*) AS total FROM orders');
    expect(linhas[0].total).toBe(0);
    // Opção válida segue calculando igual: 1000 × 1,5 (M) × 2 (4 cores)
    // × 1,2 (variação fosca) = 3600.
    const valido = await amb.chamar('POST', '/api/orders', {
      token: cliente.token,
      corpo: {
        items: [{ productId: produto.id, quantity: 1, size: 'M', colors: 4, variationId: 'fosco' }],
        paidOption: 'pago_50',
        artOption: 'enviar',
      },
    });
    expect(valido.status).toBe(201);
    expect(dados(valido).order.totalCents).toBe(3600);
  });
});

describe('listar e ver pedido (GET /api/orders e /api/orders/:id)', () => {
  it('cliente só vê os próprios, mesmo filtrando por outro; equipe filtra e pagina', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const doCliente = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });
    const doOutro = await criarPedido(amb, outroCliente.token, produto.id, { artOption: 'enviar' });
    const balcao = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Zuleica Balcão',
    });

    expect((await amb.chamar('GET', '/api/orders')).status).toBe(401);
    const listaCliente = await amb.chamar(
      'GET',
      `/api/orders?clientUserId=${outroCliente.user.id}&customerId=${doOutro.customerId}`,
      { token: cliente.token },
    );
    expect(listaCliente.status).toBe(200);
    expect((dados(listaCliente).orders as Dados[]).map((p) => p.id)).toEqual([doCliente.id]);
    expect(JSON.stringify(dados(listaCliente))).not.toContain(doOutro.code);

    for (const pessoa of [admin, atendente, designer]) {
      const lista = await amb.chamar('GET', '/api/orders?limit=2&page=1', { token: pessoa.token });
      expect(lista.status).toBe(200);
      expect(dados(lista).orders).toHaveLength(2);
      expect((lista.corpo as Dados).meta).toMatchObject({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
    }
    const porCliente = await amb.chamar('GET', `/api/orders?clientUserId=${cliente.user.id}`, {
      token: atendente.token,
    });
    expect((dados(porCliente).orders as Dados[]).map((p) => p.id)).toEqual([doCliente.id]);
    const porFicha = await amb.chamar('GET', `/api/orders?customerId=${balcao.customerId}`, {
      token: designer.token,
    });
    expect((dados(porFicha).orders as Dados[]).map((p) => p.id)).toEqual([balcao.id]);
    const busca = await amb.chamar('GET', '/api/orders?busca=Zuleica', { token: admin.token });
    expect((dados(busca).orders as Dados[]).map((p) => p.id)).toEqual([balcao.id]);
    const porStatus = await amb.chamar('GET', '/api/orders?status=pago_50', {
      token: admin.token,
    });
    // Só o balcão (equipe) nasce pago 50% confirmado; os dois
    // clientes informaram e aguardam confirmação.
    expect((dados(porStatus).orders as Dados[]).length).toBe(1);
    const nomeAsc = await amb.chamar('GET', '/api/orders?ordenar=nome_asc', {
      token: admin.token,
    });
    const nomes = (dados(nomeAsc).orders as Dados[]).map((p) => p.clientName);
    expect(nomes).toEqual([...nomes].sort((a, b) => a.localeCompare(b)));

    for (const query of ['ordenar=errado', 'limit=0', 'limit=101', 'page=0', 'customerId=abc']) {
      const r = await amb.chamar('GET', `/api/orders?${query}`, { token: admin.token });
      expect(r.status, query).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }
  });

  it('detalhe: equipe e dono veem; outro cliente 403 sem vazar; inexistente 404', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });

    expect((await amb.chamar('GET', `/api/orders/${pedido.id}`)).status).toBe(401);
    for (const pessoa of [admin, atendente, designer, cliente]) {
      const r = await amb.chamar('GET', `/api/orders/${pedido.id}`, { token: pessoa.token });
      expect(r.status).toBe(200);
      expect(dados(r).order.id).toBe(pedido.id);
    }
    const alheio = await amb.chamar('GET', `/api/orders/${pedido.id}`, {
      token: outroCliente.token,
    });
    expect(alheio.status).toBe(403);
    expect(alheio.texto).not.toContain(pedido.code);
    expect(alheio.texto).not.toContain(pedido.clientName);
    const inexistente = await amb.chamar('GET', '/api/orders/999999', { token: admin.token });
    expect(inexistente.status).toBe(404);
    expect(inexistente.corpo.codigo).toBe('PEDIDO_NAO_ENCONTRADO');
  });
});

describe('atualizar pedido (PATCH /api/orders/:id)', () => {
  it('equipe atualiza entrega/endereço/observações; cliente não atualiza nem o próprio', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });

    expect(
      (await amb.chamar('PATCH', `/api/orders/${pedido.id}`, { corpo: { notes: 'x' } })).status,
    ).toBe(401);
    for (const pessoa of [cliente, outroCliente]) {
      const r = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
        token: pessoa.token,
        corpo: { notes: 'proibido' },
      });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }
    const atualizado = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: designer.token,
      corpo: {
        notes: 'Entregar à tarde',
        address: 'Rua Teste, 123',
        cep: '50000000',
        addressNumber: '123',
        addressReference: 'Perto da praça',
        whatsapp: '(81) 98888-0000',
      },
    });
    expect(atualizado.status).toBe(200);
    expect(dados(atualizado).order).toMatchObject({
      notes: 'Entregar à tarde',
      cep: '50000-000',
      addressNumber: '123',
      addressReference: 'Perto da praça',
    });
    expect(atendente.token).toBeTruthy();

    const inexistente = await amb.chamar('PATCH', '/api/orders/999999', {
      token: admin.token,
      corpo: { notes: 'x' },
    });
    expect(inexistente.status).toBe(404);
    for (const corpo of [
      { status: 'status-que-nao-existe' },
      { status: 'custom:abc' },
      { cep: '123' },
      { entry1AmountCents: -1 },
      { deliveryType: 'teletransporte' },
    ]) {
      const r = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
        token: admin.token,
        corpo,
      });
      expect(r.status, JSON.stringify(corpo)).toBe(400);
    }
    const statusInvalido = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { status: 'status-que-nao-existe' },
    });
    expect(statusInvalido.corpo.codigo).toBe('STATUS_INVALIDO');
  });

  it('pagamento: confirmar exige mínimo; pago 50%/pago travam; manual da equipe recalcula falta', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token, { basePriceCents: 10000 });
    const pedido = await criarPedido(amb, atendente.token, produto.id, {
      paidOption: 'manual',
      entry1AmountCents: 0,
      entry2AmountCents: 0,
    });

    const confirmarSemSinal = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'pagamento_confirmado' },
    });
    expect(confirmarSemSinal.status).toBe(422);
    expect(confirmarSemSinal.corpo.codigo).toBe('PAGAMENTO_NAO_CONFIRMADO');

    const manual = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { paidOption: '', entry1AmountCents: 6000, entry2AmountCents: 4000 },
    });
    expect(dados(manual).order).toMatchObject({
      entry1AmountCents: 6000,
      entry2AmountCents: 4000,
      paidCents: 10000,
      remainingCents: 0,
    });

    const finalSemTotal = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'pagamento_confirmado_final' },
    });
    // 6000 + 4000 = total: neste caso confirma; o caso sem total é o próximo pedido.
    expect(finalSemTotal.status).toBe(200);
    expect(dados(finalSemTotal).order.paymentConfirmed).toBe(true);

    const outro = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Sem total',
      paidOption: 'pago_50',
    });
    const finalCedo = await amb.chamar('PATCH', `/api/orders/${outro.id}`, {
      token: admin.token,
      corpo: { status: 'pagamento_confirmado_final' },
    });
    expect(finalCedo.status).toBe(422);
    expect(finalCedo.corpo.codigo).toBe('PAGAMENTO_NAO_CONFIRMADO');

    const travado50 = await amb.chamar('PATCH', `/api/orders/${outro.id}`, {
      token: atendente.token,
      corpo: { paidOption: 'pago_50', entry1AmountCents: 1, entry2AmountCents: 9999 },
    });
    expect(dados(travado50).order).toMatchObject({
      entry1AmountCents: 5000,
      entry2AmountCents: 0,
      remainingCents: 5000,
    });
    const travadoPago = await amb.chamar('PATCH', `/api/orders/${outro.id}`, {
      token: atendente.token,
      corpo: { paidOption: 'pago', entry1AmountCents: 1 },
    });
    expect(dados(travadoPago).order).toMatchObject({
      entry1AmountCents: 10000,
      entry2AmountCents: 0,
      remainingCents: 0,
    });
  });

  it('produção exige arte aprovada E pagamento confirmado; prazo só nasce com os dois', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token, { basePriceCents: 10000 });
    const pedido = await criarPedido(amb, atendente.token, produto.id, {
      paidOption: 'manual',
      entry1AmountCents: 0,
      entry2AmountCents: 0,
    });

    const producaoSemArte = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'em_producao' },
    });
    expect(producaoSemArte.status).toBe(422);
    expect(producaoSemArte.corpo.codigo).toBe('ARTE_NAO_APROVADA');

    const aprovarSemLayout = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'arte_aprovada' },
    });
    expect(aprovarSemLayout.status).toBe(422);
    expect(aprovarSemLayout.corpo.codigo).toBe('ARTE_SEM_LAYOUT');

    const prazoCedo = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { dueDate: '2030-01-01' },
    });
    expect(prazoCedo.status).toBe(422);
    expect(prazoCedo.corpo.codigo).toBe('PRAZO_ANTES_ARTE_APROVADA');

    await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: atendente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: arquivo(),
    });
    const aprovada = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'arte_aprovada' },
    });
    expect(aprovada.status).toBe(200);
    expect(dados(aprovada).order).toMatchObject({
      status: 'arte_aprovada',
      dueDate: null,
      deadlineState: 'aguardando_confirmacao_pagamento',
      paymentConfirmed: false,
    });
    expect(dados(aprovada).order.artApprovedAt).toBeTruthy();

    const producaoSemPagamento = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'em_producao' },
    });
    expect(producaoSemPagamento.status).toBe(422);
    expect(producaoSemPagamento.corpo.codigo).toBe('PAGAMENTO_NAO_CONFIRMADO');

    await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { paidOption: '', entry1AmountCents: 5000, entry2AmountCents: 5000 },
    });
    const confirmado = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { status: 'pagamento_confirmado' },
    });
    expect(confirmado.status).toBe(200);
    expect(dados(confirmado).order.paymentConfirmed).toBe(true);
    expect(dados(confirmado).order.dueDate).toBeTruthy();
    expect(dados(confirmado).order.deadlineState).toBe('contando');

    const producao = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'em_producao' },
    });
    expect(producao.status).toBe(200);
    expect(dados(producao).order.status).toBe('em_producao');
  });

  it('status personalizado válido entra e sai; fluxo avança notificando sem autonotificar', async () => {
    const { amb, admin, atendente, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });
    const statusCriado = await amb.chamar('POST', '/api/statuses', {
      token: atendente.token,
      corpo: { name: 'Conferindo material' },
    });
    const custom = dados(statusCriado).status as Dados;
    const comCustom = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: `custom:${custom.id}` },
    });
    expect(dados(comCustom).order).toMatchObject({
      customStatusId: custom.id,
      effectiveStatus: `custom:${custom.id}`,
    });
    const volta = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: admin.token,
      corpo: { status: 'pedido_em_verificacao' },
    });
    expect(dados(volta).order).toMatchObject({
      status: 'pedido_em_verificacao',
      customStatusId: null,
    });
    const notificacoesCliente = await amb.consultar(
      'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND order_id = ?',
      Number(cliente.user.id),
      pedido.id,
    );
    expect(Number(notificacoesCliente[0].total)).toBeGreaterThan(0);
  });

  // Corrigido na Rodada 2 de correções (erro conhecido nº 6).
  it('status personalizado inexistente é 404, nunca 500', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, atendente.token, produto.id);
    const r = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { status: 'custom:999999' },
    });
    expect(r.status).toBe(404);
    expect(r.corpo.codigo).toBe('STATUS_NAO_ENCONTRADO');
    // Pedido não foi alterado pela tentativa.
    const depois = await amb.chamar('GET', `/api/orders/${pedido.id}`, {
      token: atendente.token,
    });
    expect(dados(depois).order.customStatusId).toBeNull();
  });

  // Corrigido na Rodada 3 de correções (erro conhecido nº 7): a edição
  // valida o estado final, igual à criação — retirada só com ponto
  // existente e ativo, sem alterar o pedido na tentativa recusada.
  it('editar retirada exige ponto existente e ativo; entrega limpa o ponto', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, atendente.token, produto.id);
    const criarPonto = async (name: string, active = true) => {
      const r = await amb.chamar('POST', '/api/pickup-points', {
        token: admin.token,
        corpo: { name, active },
      });
      expect(r.status).toBe(201);
      return dados(r).pickupPoint as Dados;
    };
    const ativo = await criarPonto('Balcão ativo');
    const outroAtivo = await criarPonto('Balcão reserva');
    const inativo = await criarPonto('Balcão inativo', false);

    for (const corpo of [
      { deliveryType: 'retirada', pickupPointId: 999999 },
      { deliveryType: 'retirada', pickupPointId: null },
      { deliveryType: 'retirada', pickupPointId: inativo.id },
      { deliveryType: 'retirada' },
    ]) {
      const r = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
        token: atendente.token,
        corpo,
      });
      expect(r.status, JSON.stringify(corpo)).toBe(422);
      expect(r.corpo.codigo).toBe('PONTO_RETIRADA_INVALIDO');
    }
    const intacto = await amb.chamar('GET', `/api/orders/${pedido.id}`, {
      token: atendente.token,
    });
    expect(dados(intacto).order).toMatchObject({
      deliveryType: 'entrega',
      pickupPointId: null,
      pickupPointName: '',
    });

    const retirada = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { deliveryType: 'retirada', pickupPointId: ativo.id },
    });
    expect(retirada.status).toBe(200);
    expect(dados(retirada).order).toMatchObject({
      deliveryType: 'retirada',
      pickupPointId: ativo.id,
      pickupPointName: 'Balcão ativo',
    });

    const trocaInvalida = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { pickupPointId: inativo.id },
    });
    expect(trocaInvalida.status).toBe(422);
    expect(trocaInvalida.corpo.codigo).toBe('PONTO_RETIRADA_INVALIDO');
    const trocaValida = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { pickupPointId: outroAtivo.id },
    });
    expect(dados(trocaValida).order).toMatchObject({
      deliveryType: 'retirada',
      pickupPointId: outroAtivo.id,
      pickupPointName: 'Balcão reserva',
    });

    const entrega = await amb.chamar('PATCH', `/api/orders/${pedido.id}`, {
      token: atendente.token,
      corpo: { deliveryType: 'entrega' },
    });
    expect(dados(entrega).order).toMatchObject({
      deliveryType: 'entrega',
      pickupPointId: null,
      pickupPointName: '',
    });
  });
});

describe('aprovar arte (POST /api/orders/:id/approve)', () => {
  it('só equipe, só com layout; registra quem/quando e reaprovar preserva', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });

    expect((await amb.chamar('POST', `/api/orders/${pedido.id}/approve`)).status).toBe(401);
    for (const pessoa of [cliente, outroCliente]) {
      expect(
        (await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, { token: pessoa.token }))
          .status,
      ).toBe(403);
    }
    expect(
      (await amb.chamar('POST', '/api/orders/999999/approve', { token: admin.token })).status,
    ).toBe(404);
    const semLayout = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: designer.token,
    });
    expect(semLayout.status).toBe(422);
    expect(semLayout.corpo.codigo).toBe('ARTE_SEM_LAYOUT');

    // Cliente dono anexa o layout; equipe aprova. Sinal de 50% registrado
    // pelo cliente ainda não confirmado: aprovar confirma e prazo conta.
    await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: cliente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: arquivo(),
    });
    const aprovada = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: designer.token,
    });
    expect(aprovada.status).toBe(200);
    const ordem = dados(aprovada).order as Dados;
    expect(ordem).toMatchObject({
      status: 'arte_aprovada',
      paymentConfirmed: true,
      deadlineState: 'contando',
    });
    expect(ordem.approvedBy).toContain('designer');
    expect(ordem.artApprovedAt).toBeTruthy();
    expect(ordem.dueDate).toBeTruthy();

    const reaprovada = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: admin.token,
    });
    expect(dados(reaprovada).order.approvedBy).toBe(ordem.approvedBy);
    expect(dados(reaprovada).order.artApprovedAt).toBe(ordem.artApprovedAt);
    expect(dados(reaprovada).order.dueDate).toBe(ordem.dueDate);
    expect(atendente.token).toBeTruthy();
  });

  it('aprovar sem sinal não inicia prazo nem confirma pagamento', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token, { basePriceCents: 10000 });
    const pedido = await criarPedido(amb, atendente.token, produto.id, {
      paidOption: 'manual',
      entry1AmountCents: 0,
      entry2AmountCents: 0,
    });
    await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: atendente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: arquivo(),
    });
    const aprovada = await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, {
      token: admin.token,
    });
    expect(dados(aprovada).order).toMatchObject({
      status: 'arte_aprovada',
      dueDate: null,
      deadlineState: 'aguardando_confirmacao_pagamento',
      paymentConfirmed: false,
      remainingCents: 10000,
    });
  });

  // Corrigido na Rodada 3 de correções (erro conhecido nº 8): entregue
  // e cancelado são estados finais; aprovar de novo é recusado antes de
  // gravar, sem voltar a etapa nem trocar quem/quando aprovou.
  it('aprovar arte de pedido entregue/cancelado é recusado e não volta a etapa', async () => {
    const { amb, admin, atendente, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);

    const entregue = await criarPedido(amb, cliente.token, produto.id, {
      paidOption: 'pago',
      artOption: 'enviar',
    });
    await amb.chamarFormulario('POST', `/api/orders/${entregue.id}/files`, {
      token: cliente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: arquivo(),
    });
    const aprovacao = await amb.chamar('POST', `/api/orders/${entregue.id}/approve`, {
      token: atendente.token,
    });
    const aprovadoAntes = dados(aprovacao).order as Dados;
    await amb.chamar('POST', `/api/orders/${entregue.id}/deliver`, {
      token: atendente.token,
      corpo: {
        receiverName: 'Cliente Entregue',
        signature: {
          strokes: [
            [
              { x: 0.08, y: 0.72 },
              { x: 0.3, y: 0.28 },
              { x: 0.52, y: 0.66 },
              { x: 0.74, y: 0.34 },
              { x: 0.92, y: 0.58 },
            ],
          ],
        },
        idempotencyKey: `pagamento-entrega-${entregue.id}`,
      },
    });
    const rEntregue = await amb.chamar('POST', `/api/orders/${entregue.id}/approve`, {
      token: atendente.token,
    });
    expect(rEntregue.status).toBe(422);
    expect(rEntregue.corpo.codigo).toBe('PEDIDO_ENCERRADO');
    const depoisEntregue = await amb.chamar('GET', `/api/orders/${entregue.id}`, {
      token: admin.token,
    });
    expect(dados(depoisEntregue).order).toMatchObject({
      status: 'entregue',
      approvedBy: aprovadoAntes.approvedBy,
      artApprovedAt: aprovadoAntes.artApprovedAt,
    });

    const cancelado = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cliente Cancelado',
    });
    await amb.chamarFormulario('POST', `/api/orders/${cancelado.id}/files`, {
      token: atendente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: arquivo('layout-cancelado.pdf'),
    });
    await amb.chamar('PATCH', `/api/orders/${cancelado.id}`, {
      token: atendente.token,
      corpo: { status: 'cancelado' },
    });
    const rCancelado = await amb.chamar('POST', `/api/orders/${cancelado.id}/approve`, {
      token: atendente.token,
    });
    expect(rCancelado.status).toBe(422);
    expect(rCancelado.corpo.codigo).toBe('PEDIDO_ENCERRADO');
    const depoisCancelado = await amb.chamar('GET', `/api/orders/${cancelado.id}`, {
      token: admin.token,
    });
    expect(dados(depoisCancelado).order).toMatchObject({
      status: 'cancelado',
      approvedBy: null,
      artApprovedAt: null,
    });
  });
});

describe('anexos do pedido (files)', () => {
  it('equipe anexa os 3 tipos; cliente dono layout/comprovante; produção é só equipe', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });

    for (const kind of ['layout_aprovacao', 'producao', 'comprovante']) {
      const r = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
        token: designer.token,
        campos: { kind },
        arquivo: arquivo(`${kind}.pdf`),
      });
      expect(r.status, kind).toBe(201);
      expect(dados(r).file).toMatchObject({ kind, orderId: pedido.id });
      expect(JSON.stringify(dados(r).file)).not.toContain('r2Key');
    }
    for (const kind of ['layout_aprovacao', 'comprovante']) {
      const r = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
        token: cliente.token,
        campos: { kind },
        arquivo: arquivo(`cliente-${kind}.pdf`),
      });
      expect(r.status, kind).toBe(201);
    }
    const producaoCliente = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: cliente.token,
      campos: { kind: 'producao' },
      arquivo: arquivo(),
    });
    expect(producaoCliente.status).toBe(403);
    const alheio = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: outroCliente.token,
      campos: { kind: 'comprovante' },
      arquivo: arquivo(),
    });
    expect(alheio.status).toBe(403);
    expect(
      (
        await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
          campos: { kind: 'comprovante' },
          arquivo: arquivo(),
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await amb.chamarFormulario('POST', '/api/orders/999999/files', {
          token: admin.token,
          campos: { kind: 'comprovante' },
          arquivo: arquivo(),
        })
      ).status,
    ).toBe(404);

    const tipoInvalido = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: atendente.token,
      campos: { kind: 'outro' },
      arquivo: arquivo(),
    });
    expect(tipoInvalido.status).toBe(400);
    expect(tipoInvalido.corpo.codigo).toBe('TIPO_ARQUIVO_INVALIDO');
    const semArquivo = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: atendente.token,
      campos: { kind: 'comprovante' },
    });
    expect(semArquivo.status).toBe(400);
    expect(semArquivo.corpo.codigo).toBe('ARQUIVO_AUSENTE');
  });

  it('baixar: equipe e dono; outro cliente 403; arquivo de outro pedido/inexistente 404', async () => {
    const { amb, admin, atendente, designer, cliente, outroCliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });
    const outroPedido = await criarPedido(amb, cliente.token, produto.id, {
      artOption: 'enviar',
    });
    const anexado = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: cliente.token,
      campos: { kind: 'comprovante' },
      arquivo: arquivo('comprovante.pdf'),
    });
    const fileId = dados(anexado).file.id as number;
    const caminho = `/api/orders/${pedido.id}/files/${fileId}/download`;

    expect((await amb.chamar('GET', caminho)).status).toBe(401);
    for (const pessoa of [admin, atendente, designer, cliente]) {
      const r = await amb.chamar('GET', caminho, { token: pessoa.token });
      expect(r.status).toBe(200);
      expect(r.texto).toBe('conteudo-comprovante.pdf');
      expect(r.cabecalhos.get('content-disposition')).toContain('comprovante.pdf');
    }
    const alheio = await amb.chamar('GET', caminho, { token: outroCliente.token });
    expect(alheio.status).toBe(403);
    expect(alheio.texto).not.toContain('conteudo-comprovante');
    expect(
      (
        await amb.chamar('GET', `/api/orders/${outroPedido.id}/files/${fileId}/download`, {
          token: admin.token,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await amb.chamar('GET', `/api/orders/${pedido.id}/files/999999/download`, {
          token: admin.token,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await amb.chamar('GET', `/api/orders/999999/files/${fileId}/download`, {
          token: admin.token,
        })
      ).status,
    ).toBe(404);
  });

  it('excluir anexo é só equipe; sem armazenamento anexar = 503 honesto', async () => {
    const { amb, admin, atendente, cliente, outroCliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });
    const anexado = await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: cliente.token,
      campos: { kind: 'comprovante' },
      arquivo: arquivo(),
    });
    const fileId = dados(anexado).file.id as number;
    const caminho = `/api/orders/${pedido.id}/files/${fileId}`;
    expect((await amb.chamar('DELETE', caminho)).status).toBe(401);
    for (const pessoa of [cliente, outroCliente]) {
      expect((await amb.chamar('DELETE', caminho, { token: pessoa.token })).status).toBe(403);
    }
    expect(
      (await amb.chamar('DELETE', `/api/orders/${pedido.id}/files/999999`, { token: admin.token }))
        .status,
    ).toBe(404);
    expect((await amb.chamar('DELETE', caminho, { token: atendente.token })).status).toBe(200);
    expect((await amb.chamar('GET', `${caminho}/download`, { token: admin.token })).status).toBe(
      404,
    );

    const sem = await ambienteComEquipe({ semArmazenamento: true });
    const produtoSem = await criarProduto(sem.amb, sem.admin.token);
    const pedidoSem = await criarPedido(sem.amb, sem.atendente.token, produtoSem.id);
    const r = await sem.amb.chamarFormulario('POST', `/api/orders/${pedidoSem.id}/files`, {
      token: sem.atendente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: arquivo(),
    });
    expect(r.status).toBe(503);
    expect(r.corpo.codigo).toBe('ARMAZENAMENTO_INDISPONIVEL');
  });
});

describe('contratar arte em pedido já criado (art-service)', () => {
  it('soma R$ 40 uma única vez sem marcar como pago e vai para verificação', async () => {
    const { amb, admin, atendente, cliente, outroCliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token, { basePriceCents: 10000 });
    const pedido = await criarPedido(amb, cliente.token, produto.id, {
      paidOption: 'pago_50',
      artOption: 'enviar',
    });
    expect(pedido).toMatchObject({
      totalCents: 10000,
      entry1AmountCents: 5000,
      paidCents: 0,
      pendingPaymentCents: 5000,
      remainingCents: 10000,
    });

    expect((await amb.chamar('POST', `/api/orders/${pedido.id}/art-service`)).status).toBe(401);
    expect(
      (
        await amb.chamar('POST', `/api/orders/${pedido.id}/art-service`, {
          token: outroCliente.token,
        })
      ).status,
    ).toBe(403);
    expect(
      (await amb.chamar('POST', '/api/orders/999999/art-service', { token: admin.token })).status,
    ).toBe(404);

    const contratado = await amb.chamar('POST', `/api/orders/${pedido.id}/art-service`, {
      token: atendente.token,
    });
    expect(contratado.status).toBe(200);
    expect(dados(contratado).order).toMatchObject({
      status: 'pedido_em_verificacao',
      artOption: 'contratar',
      artFeeCents: 4000,
      totalCents: 14000,
      // Passo 7/8: contratar arte não marca valor como pago; o
      // informado continua pendente e a arte entra no falta pagar.
      entry1AmountCents: 5000,
      entry2AmountCents: 0,
      paidCents: 0,
      pendingPaymentCents: 5000,
      remainingCents: 14000,
      paidOption: '',
    });
    const deNovo = await amb.chamar('POST', `/api/orders/${pedido.id}/art-service`, {
      token: admin.token,
    });
    expect(dados(deNovo).order.totalCents).toBe(14000);
    expect(dados(deNovo).order.artFeeCents).toBe(4000);
  });

  it('pedido já aprovado não volta de etapa ao contratar arte', async () => {
    const { amb, admin, atendente, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);
    const pedido = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });
    await amb.chamarFormulario('POST', `/api/orders/${pedido.id}/files`, {
      token: atendente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: arquivo(),
    });
    await amb.chamar('POST', `/api/orders/${pedido.id}/approve`, { token: atendente.token });
    const contratado = await amb.chamar('POST', `/api/orders/${pedido.id}/art-service`, {
      token: admin.token,
    });
    expect(dados(contratado).order.status).toBe('arte_aprovada');
    expect(dados(contratado).order.artFeeCents).toBe(4000);
  });

  // Corrigido na Rodada 3 de correções (erro conhecido nº 9): pedido
  // cancelado/entregue não contrata arte, não soma valor e não reabre.
  it('contratar arte em pedido cancelado/entregue é recusado sem cobrar nem reabrir', async () => {
    const { amb, admin, atendente, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token);

    const cancelado = await criarPedido(amb, atendente.token, produto.id);
    await amb.chamar('PATCH', `/api/orders/${cancelado.id}`, {
      token: atendente.token,
      corpo: { status: 'cancelado' },
    });
    const rCancelado = await amb.chamar('POST', `/api/orders/${cancelado.id}/art-service`, {
      token: atendente.token,
    });
    expect(rCancelado.status).toBe(422);
    expect(rCancelado.corpo.codigo).toBe('PEDIDO_ENCERRADO');
    const depoisCancelado = await amb.chamar('GET', `/api/orders/${cancelado.id}`, {
      token: admin.token,
    });
    expect(dados(depoisCancelado).order).toMatchObject({
      status: 'cancelado',
      artOption: '',
      artFeeCents: 0,
      totalCents: cancelado.totalCents,
    });

    const entregue = await criarPedido(amb, cliente.token, produto.id, {
      paidOption: 'pago',
      artOption: 'enviar',
    });
    await amb.chamarFormulario('POST', `/api/orders/${entregue.id}/files`, {
      token: cliente.token,
      campos: { kind: 'layout_aprovacao' },
      arquivo: arquivo('layout-entregue.pdf'),
    });
    await amb.chamar('POST', `/api/orders/${entregue.id}/approve`, { token: atendente.token });
    await amb.chamar('POST', `/api/orders/${entregue.id}/deliver`, {
      token: atendente.token,
      corpo: {
        receiverName: 'Cliente Entregue',
        signature: {
          strokes: [
            [
              { x: 0.08, y: 0.72 },
              { x: 0.3, y: 0.28 },
              { x: 0.52, y: 0.66 },
              { x: 0.74, y: 0.34 },
              { x: 0.92, y: 0.58 },
            ],
          ],
        },
        idempotencyKey: `pagamento-entrega-${entregue.id}`,
      },
    });
    const rEntregue = await amb.chamar('POST', `/api/orders/${entregue.id}/art-service`, {
      token: cliente.token,
    });
    expect(rEntregue.status).toBe(422);
    expect(rEntregue.corpo.codigo).toBe('PEDIDO_ENCERRADO');
    const depoisEntregue = await amb.chamar('GET', `/api/orders/${entregue.id}`, {
      token: admin.token,
    });
    expect(dados(depoisEntregue).order).toMatchObject({
      status: 'entregue',
      artOption: 'enviar',
      artFeeCents: 0,
      totalCents: entregue.totalCents,
    });
  });
});

describe('excluir pedido e exclusão em lote', () => {
  it('adm qualquer status; atendente/designer com permissão só cancelado; cliente nunca', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const atendentePode = await amb.criarPerfil(admin.token, 'atendente', { canDelete: true });
    const designerPode = await amb.criarPerfil(admin.token, 'designer', { canDelete: true });
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token);

    const doCliente = await criarPedido(amb, cliente.token, produto.id, { artOption: 'enviar' });
    expect((await amb.chamar('DELETE', `/api/orders/${doCliente.id}`)).status).toBe(401);
    for (const pessoa of [cliente, atendente, atendentePode, designerPode]) {
      const r = await amb.chamar('DELETE', `/api/orders/${doCliente.id}`, { token: pessoa.token });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('PEDIDO_NAO_PODE_EXCLUIR');
    }
    expect((await amb.chamar('DELETE', '/api/orders/999999', { token: admin.token })).status).toBe(
      404,
    );
    expect(
      (await amb.chamar('DELETE', `/api/orders/${doCliente.id}`, { token: admin.token })).status,
    ).toBe(200);
    expect(
      (await amb.chamar('GET', `/api/orders/${doCliente.id}`, { token: admin.token })).status,
    ).toBe(404);

    for (const pessoa of [atendentePode, designerPode]) {
      const cancelado = await criarPedido(amb, atendente.token, produto.id, {
        clientName: 'Cancelado',
      });
      await amb.chamar('PATCH', `/api/orders/${cancelado.id}`, {
        token: atendente.token,
        corpo: { status: 'cancelado' },
      });
      expect(
        (await amb.chamar('DELETE', `/api/orders/${cancelado.id}`, { token: pessoa.token })).status,
      ).toBe(200);
    }
    const canceladoSemPermissao = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cancelado sem permissão',
    });
    await amb.chamar('PATCH', `/api/orders/${canceladoSemPermissao.id}`, {
      token: atendente.token,
      corpo: { status: 'cancelado' },
    });
    expect(
      (
        await amb.chamar('DELETE', `/api/orders/${canceladoSemPermissao.id}`, {
          token: atendente.token,
        })
      ).status,
    ).toBe(403);
  });

  it('lote confere permissão pedido a pedido, pula e conta; inválidos = 400', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const atendentePode = await amb.criarPerfil(admin.token, 'atendente', { canDelete: true });
    const designerPode = await amb.criarPerfil(admin.token, 'designer', { canDelete: true });
    const cliente = await amb.criarPerfil(admin.token, 'cliente');
    const produto = await criarProduto(amb, admin.token);

    const aberto = await criarPedido(amb, atendente.token, produto.id, { clientName: 'Aberto' });
    const cancelado = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cancelado',
    });
    await amb.chamar('PATCH', `/api/orders/${cancelado.id}`, {
      token: atendente.token,
      corpo: { status: 'cancelado' },
    });

    expect(
      (await amb.chamar('POST', '/api/orders/bulk-delete', { corpo: { ids: [aberto.id] } })).status,
    ).toBe(401);
    for (const corpo of [
      { ids: [] },
      { ids: [0] },
      { ids: Array.from({ length: 101 }, (_, i) => i + 1) },
    ]) {
      const r = await amb.chamar('POST', '/api/orders/bulk-delete', {
        token: admin.token,
        corpo,
      });
      expect(r.status).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }

    const semPermissao = await amb.chamar('POST', '/api/orders/bulk-delete', {
      token: cliente.token,
      corpo: { ids: [aberto.id, cancelado.id] },
    });
    expect(semPermissao.status).toBe(200);
    expect(dados(semPermissao).resultado).toMatchObject({ excluidos: 0, naoExcluidos: 2 });

    const loteAtendente = await amb.chamar('POST', '/api/orders/bulk-delete', {
      token: atendentePode.token,
      corpo: { ids: [aberto.id, cancelado.id, 999999, cancelado.id] },
    });
    expect(dados(loteAtendente).resultado).toMatchObject({ excluidos: 1, naoExcluidos: 2 });
    expect(dados(loteAtendente).resultado.idsExcluidos).toEqual([cancelado.id]);

    const cancelado2 = await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cancelado 2',
    });
    await amb.chamar('PATCH', `/api/orders/${cancelado2.id}`, {
      token: atendente.token,
      corpo: { status: 'cancelado' },
    });
    const loteDesigner = await amb.chamar('POST', '/api/orders/bulk-delete', {
      token: designerPode.token,
      corpo: { ids: [cancelado2.id] },
    });
    expect(dados(loteDesigner).resultado).toMatchObject({ excluidos: 1, naoExcluidos: 0 });

    const loteAdmin = await amb.chamar('POST', '/api/orders/bulk-delete', {
      token: admin.token,
      corpo: { ids: [aberto.id] },
    });
    expect(dados(loteAdmin).resultado).toMatchObject({ excluidos: 1, naoExcluidos: 0 });
  });
});

describe('armazenamento, clientes agregados e resumo', () => {
  it('storage/status: equipe vê disponível/indisponível; visitante 401', async () => {
    const { amb, admin, atendente, designer } = await ambienteComEquipe();
    expect((await amb.chamar('GET', '/api/storage/status')).status).toBe(401);
    for (const pessoa of [admin, atendente, designer]) {
      const r = await amb.chamar('GET', '/api/storage/status', { token: pessoa.token });
      expect(r.status).toBe(200);
      expect(dados(r)).toMatchObject({ disponivel: true });
    }
    const sem = await ambienteComEquipe({ semArmazenamento: true });
    const r = await sem.amb.chamar('GET', '/api/storage/status', { token: sem.admin.token });
    expect(dados(r)).toMatchObject({ disponivel: false });
  });

  it('clients/summary só equipe; funcionário não vira cliente; resumo agrega', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const produto = await criarProduto(amb, admin.token, { basePriceCents: 10000 });
    await criarPedido(amb, cliente.token, produto.id, {
      paidOption: 'pago_50',
      artOption: 'enviar',
    });
    await criarPedido(amb, atendente.token, produto.id, {
      clientName: 'Cliente Balcão',
      paidOption: 'pago',
    });

    for (const rota of ['/api/clients', '/api/summary']) {
      expect((await amb.chamar('GET', rota)).status).toBe(401);
      const doCliente = await amb.chamar('GET', rota, { token: cliente.token });
      expect(doCliente.status).toBe(403);
      expect(doCliente.corpo.codigo).toBe('SEM_PERMISSAO');
      for (const pessoa of [admin, atendente, designer]) {
        expect((await amb.chamar('GET', rota, { token: pessoa.token })).status).toBe(200);
      }
    }

    const clientes = await amb.chamar('GET', '/api/clients', { token: atendente.token });
    const lista = dados(clientes).clients as Dados[];
    expect(lista.some((c) => c.name === 'Cliente Balcão')).toBe(true);
    expect(lista.some((c) => String(c.name).includes('atendente'))).toBe(false);
    expect(lista.some((c) => String(c.name).includes('designer'))).toBe(false);

    const resumo = await amb.chamar('GET', '/api/summary', { token: admin.token });
    expect(dados(resumo)).toMatchObject({
      totalOrders: 2,
      totalSoldCents: 20000,
      receivableCents: 10000,
      overdue: 0,
    });
    expect(dados(resumo).byStatus).toMatchObject({ pagamento_pendente_aprovacao: 1, pago: 1 });
  });
});
