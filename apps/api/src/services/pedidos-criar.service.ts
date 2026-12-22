import { badRequest, BusinessRuleError, notFound } from '../http/errors';
import {
  calcularPrecoPorM2,
  calcularTotaisComFaixas,
  formatarMetros,
  precoUnitarioCentavos,
  selecionarFaixaPreco,
} from '@cardgraf/regras/pricing';
import {
  somarArteItensCentavos,
  clientePagouSinalMinimo,
  dataPrevistaEntrega,
  montarDuasEntradas,
  prazoProducaoDias,
  tipoPessoaPorDocumento,
} from '@cardgraf/regras/pagamento';
import { parseVariations } from '../dto/products.dto';
import { statusesIniciaisPedido } from '@cardgraf/regras/status';
import { AVISO_PRAZO_PRODUCAO } from '../domain/rodape';
import { rotuloStatus } from '../domain/notifications';
import { normalizarWhatsappBr } from '../domain/whatsapp';
import { erroClienteDuplicado, mesmoNome, mesmoWhatsapp } from '../domain/duplicidade-cliente';
import type { PagamentoRegistro, PedidoRegistro } from '../repositories/orders.repository';
import type { TokenPayload } from '../security/auth';
import { type CriarPedidoDto, type PedidoDto } from '../dto/orders.dto';
import { produtoDto } from '../dto/products.dto';
import { PedidosBase, agora, formatarReais } from './pedidos-base';

/** Criação do pedido (Passo 12, Rodada 2): cálculo no servidor, entradas, arte contratada, idempotência, gravação atômica e avisos — corpo movido na íntegra do antigo orders.service.ts, sem mudar comportamento. */
export class CriarPedidoService extends PedidosBase {
  async criar(usuario: TokenPayload, dto: CriarPedidoDto): Promise<PedidoDto> {
    // Passo 9 — idempotência: a mesma tentativa de finalizar reenviada
    // (toque duplo, retry após queda de rede) devolve o pedido já
    // criado, sem duplicar pedido/pagamento/notificação. A chave tem
    // escopo de quem registrou: a chave de outra pessoa nunca alcança
    // o pedido dela.
    const chaveIdempotencia = dto.idempotencyKey ? `u${usuario.sub}:${dto.idempotencyKey}` : null;
    if (chaveIdempotencia && this.orders.buscarPorChaveIdempotencia) {
      const existente = await this.orders.buscarPorChaveIdempotencia(chaveIdempotencia);
      if (existente) return this.montarUm(existente, undefined, usuario);
    }
    await this.semearCatalogo();
    const ehCliente = usuario.role === 'cliente';
    const ids = [...new Set(dto.items.map((i) => i.productId))];
    const produtos = await this.products.buscarPorIds(ids);
    const porId = new Map(produtos.map((p) => [p.id, p]));
    // Faixas de todos os produtos do carrinho numa consulta só.
    const faixasPreco = this.products.faixasDosProdutos
      ? await this.products.faixasDosProdutos(ids)
      : [];

    // Cálculo automático no servidor (nunca confiamos no valor vindo da tela).
    // Prazo vem do produto/variação (cliente não escolhe prazo de entrega).
    let maiorPrazo = 0;
    const itens = dto.items.map((item) => {
      const registro = porId.get(item.productId);
      if (!registro) throw badRequest(`Produto ${item.productId} não encontrado.`);
      // Produto desativado sai do catálogo e também não entra em pedido
      // novo pela API direta — a regra vale no servidor, não só na tela.
      if (registro.active !== 1) {
        throw new BusinessRuleError(
          'PRODUTO_INATIVO',
          `"${registro.name}" está inativo e não está à venda. Escolha outro produto ou fale com a CardGraf.`,
        );
      }
      const produto = produtoDto(registro, faixasPreco);
      // Opção informada precisa existir no cadastro do produto: tamanho,
      // cores ou variação fora das opções são recusados aqui, no
      // servidor — nunca calculados com fator 1 silencioso (preço-base
      // disfarçado). Tamanho vazio = não informado (compatibilidade da
      // API); produto sem opções de cor cadastradas aceita o padrão.
      const opcaoInvalida = (detalhe: string) =>
        new BusinessRuleError(
          'OPCAO_PRODUTO_INVALIDA',
          `${detalhe} para "${produto.name}". Escolha entre as opções cadastradas do produto.`,
        );
      if (item.size && !produto.sizes.some((s) => s.label === item.size)) {
        throw opcaoInvalida(`O tamanho "${item.size}" não existe`);
      }
      if (
        produto.colorOptions.length > 0 &&
        !produto.colorOptions.some((c) => c.colors === item.colors)
      ) {
        throw opcaoInvalida(`A opção de ${item.colors} cor(es) não existe`);
      }
      const variacoes = parseVariations(registro.variations);
      let variacao;
      if (item.variationId) {
        variacao = variacoes.find((v) => v.id === item.variationId);
        if (!variacao || (item.variationLabel && variacao.label !== item.variationLabel)) {
          throw opcaoInvalida('A variação escolhida não existe');
        }
      } else if (item.variationLabel) {
        variacao = variacoes.find((v) => v.label === item.variationLabel);
        if (!variacao) throw opcaoInvalida('A variação escolhida não existe');
      }
      const fatorVariacao = variacao?.factor ?? 1;
      const dias = prazoProducaoDias(produto, variacao);
      maiorPrazo = Math.max(maiorPrazo, dias);

      // Banner/adesivo por m²: valor da peça = largura × altura (área em
      // m²) × preço do m²; adesivo com recorte soma o adicional POR M²
      // do produto (padrão +R$ 20,00/m²). Medidas e preços ficam em
      // snapshot no item, p/ o orçamento não mudar se a tabela mudar.
      if (produto.pricingMode === 'm2') {
        if (!item.widthMeters || !item.heightMeters) {
          throw new BusinessRuleError(
            'MEDIDAS_OBRIGATORIAS',
            `Informe a largura e a altura (em metros) de "${produto.name}" para calcular a área em m².`,
          );
        }
        if (!(produto.pricePerM2Cents > 0)) {
          throw new BusinessRuleError(
            'PRECO_M2_NAO_CONFIGURADO',
            `"${produto.name}" é vendido por m², mas o preço do m² ainda não foi configurado na tabela de produtos.`,
          );
        }
        const comRecorte = item.cutOption === 'com_recorte';
        if (comRecorte && !produto.supportsCut) {
          throw new BusinessRuleError(
            'RECORTE_NAO_DISPONIVEL',
            `"${produto.name}" não tem a opção com recorte.`,
          );
        }
        const calculoM2 = calcularPrecoPorM2({
          larguraMetros: item.widthMeters,
          alturaMetros: item.heightMeters,
          precoM2Centavos: produto.pricePerM2Cents,
          comRecorte,
          recorteExtraM2Centavos: produto.cutExtraPerM2Cents,
          areaMinimaM2X10000: produto.minAreaM2X10000,
          larguraMinimaMm: produto.minWidthMm,
          alturaMinimaMm: produto.minHeightMm,
        });
        const baseUnitPriceCents = Math.round(calculoM2.unitPriceCents * fatorVariacao);
        return {
          productId: produto.id,
          productName: produto.name,
          size: `${formatarMetros(item.widthMeters)} m × ${formatarMetros(item.heightMeters)} m`,
          colors: 1,
          quantity: item.quantity,
          unitPriceCents: baseUnitPriceCents,
          totalCents: baseUnitPriceCents * item.quantity,
          variationLabel: variacao?.label ?? item.variationLabel ?? '',
          productionDays: dias,
          widthMm: calculoM2.larguraMm,
          heightMm: calculoM2.alturaMm,
          areaM2X10000: calculoM2.areaM2X10000,
          chargedAreaM2X10000: calculoM2.areaCobradaM2X10000,
          minAreaM2X10000: calculoM2.areaMinimaM2X10000,
          minWidthMm: calculoM2.larguraMinimaMm,
          minHeightMm: calculoM2.alturaMinimaMm,
          pricePerM2Cents: produto.pricePerM2Cents,
          cutExtraPerM2Cents: comRecorte ? produto.cutExtraPerM2Cents : 0,
          cutOption: produto.supportsCut ? (comRecorte ? 'com_recorte' : 'sem_recorte') : '',
          // Retrato da arte desta linha (uma vez, sem multiplicar peças).
          artFeeCents: dto.artOption === 'contratar' ? produto.artFeeCents : 0,
          baseUnitPriceCents,
          priceTierMinQuantity: null as number | null,
          priceTierDiscountPercentX100: 0,
          priceTierCountedQuantity: null as number | null,
          priceTierDiscountCents: 0,
          _variationId: variacao?.id ?? '',
          _globalDiscountWithPriceTiers: produto.globalDiscountWithPriceTiers,
          _priceTiers: produto.priceTiers,
          _chaveFaixa: [
            produto.id,
            variacao?.id ?? '',
            calculoM2.larguraMm,
            calculoM2.alturaMm,
            comRecorte ? 'com_recorte' : 'sem_recorte',
          ].join('|'),
        };
      }

      const baseUnitPriceCents = Math.round(
        precoUnitarioCentavos(produto, item.size, item.colors) * fatorVariacao,
      );
      return {
        productId: produto.id,
        productName: produto.name,
        size: item.size,
        colors: item.colors,
        quantity: item.quantity,
        unitPriceCents: baseUnitPriceCents,
        totalCents: baseUnitPriceCents * item.quantity,
        variationLabel: variacao?.label ?? item.variationLabel ?? '',
        productionDays: dias,
        widthMm: null,
        heightMm: null,
        areaM2X10000: null,
        chargedAreaM2X10000: null,
        minAreaM2X10000: null,
        minWidthMm: null,
        minHeightMm: null,
        pricePerM2Cents: null,
        cutExtraPerM2Cents: null,
        cutOption: '',
        artFeeCents: dto.artOption === 'contratar' ? produto.artFeeCents : 0,
        baseUnitPriceCents,
        priceTierMinQuantity: null as number | null,
        priceTierDiscountPercentX100: 0,
        priceTierCountedQuantity: null as number | null,
        priceTierDiscountCents: 0,
        _variationId: variacao?.id ?? '',
        _globalDiscountWithPriceTiers: produto.globalDiscountWithPriceTiers,
        _priceTiers: produto.priceTiers,
        _chaveFaixa: [produto.id, variacao?.id ?? '', item.size, item.colors].join('|'),
      };
    });

    // Faixas por quantidade (Rodada 8A): linhas do mesmo produto,
    // variação e configuração somam para alcançar a faixa; arte
    // continua por linha. Item com faixa aplicada sai do desconto
    // geral, salvo interruptor do produto ligado pela administradora.
    const quantidadePorConfiguracao = new Map<string, number>();
    for (const item of itens) {
      quantidadePorConfiguracao.set(
        item._chaveFaixa,
        (quantidadePorConfiguracao.get(item._chaveFaixa) ?? 0) + item.quantity,
      );
    }
    const faixasSelecionadas = itens.map((item) => {
      const quantidadeContada = quantidadePorConfiguracao.get(item._chaveFaixa) ?? item.quantity;
      const faixa = selecionarFaixaPreco(item._priceTiers, item._variationId, quantidadeContada);
      return { faixa, quantidadeContada };
    });
    const calculado = calcularTotaisComFaixas(
      itens.map((item, indice) => {
        const { faixa } = faixasSelecionadas[indice];
        const percentual = faixa?.discountPercentX100 ?? 0;
        return {
          baseUnitPriceCents: item.baseUnitPriceCents,
          quantity: item.quantity,
          tierDiscountPercentX100: percentual,
          globalDiscountEligible: percentual <= 0 || item._globalDiscountWithPriceTiers,
        };
      }),
    );
    const itensFinais = itens.map((item, indice) => {
      const { faixa, quantidadeContada } = faixasSelecionadas[indice];
      const linha = calculado.linhas[indice];
      const {
        _variationId: _v,
        _globalDiscountWithPriceTiers: _g,
        _priceTiers: _f,
        _chaveFaixa: _c,
        ...gravavel
      } = item;
      return {
        ...gravavel,
        unitPriceCents: linha.unitPriceCents,
        totalCents: linha.totalCents,
        priceTierMinQuantity: faixa && faixa.discountPercentX100 > 0 ? faixa.minQuantity : null,
        priceTierDiscountPercentX100: faixa?.discountPercentX100 ?? 0,
        priceTierCountedQuantity:
          faixa && faixa.discountPercentX100 > 0 ? quantidadeContada : null,
        priceTierDiscountCents: linha.tierDiscountCents,
      };
    });

    // Arte do cliente: envia o arquivo OU contrata a criação. O valor é
    // o de cada produto (painel da adm; 0 = grátis), cobrado uma vez por
    // linha do carrinho — quantidade de unidades não multiplica.
    if (ehCliente && !dto.artOption) throw new BusinessRuleError('ARTE_OPCAO_OBRIGATORIA');
    const artFeeCents =
      dto.artOption === 'contratar'
        ? somarArteItensCentavos(itensFinais.map((item) => item.artFeeCents))
        : 0;
    const totalCents = calculado.totalCents + artFeeCents;
    // Regra: pedido com valor igual ou menor que zero NÃO registra
    // (produto sem preço, desconto que zera etc.) — vale p/ todos os
    // perfis e é conferido aqui, nunca só na tela.
    if (totalCents <= 0) throw new BusinessRuleError('PEDIDO_VALOR_INVALIDO');

    // Cliente: sem "a combinar" e só finaliza pagando 50% na 1ª entrada.
    const forma1 = dto.entry1Method || dto.paymentMethod || 'Pix';
    const forma2 = dto.entry2Method || forma1;
    if (ehCliente && [forma1, forma2].some((f) => f.toLowerCase() === 'a combinar')) {
      throw badRequest('Escolha uma forma de pagamento (não pode ser "a combinar").');
    }
    // Cliente NÃO tem valor manual (só adm/atendente): 'pago_50' e
    // 'pago' iguais ao perfil adm, valores setados/bloqueados. Manual
    // explícito ou valores digitados sem opção travada = recusa.
    if (
      ehCliente &&
      !dto.singlePayment &&
      (dto.paidOption === 'manual' ||
        (!dto.paidOption && (dto.entry1AmountCents != null || dto.entry2AmountCents != null)))
    ) {
      throw new BusinessRuleError('VALOR_MANUAL_SOMENTE_EQUIPE');
    }
    // Cliente sem opção cai no sinal travado de 50% (compatibilidade).
    const paidOptionEfetiva =
      dto.paidOption === 'manual'
        ? ''
        : dto.paidOption || (ehCliente && !dto.singlePayment ? 'pago_50' : '');
    const entradas = montarDuasEntradas({
      totalCents,
      paidOption: paidOptionEfetiva,
      entry1AmountCents: dto.entry1AmountCents,
      entry2AmountCents: dto.entry2AmountCents,
      entry1Method: forma1,
      entry2Method: forma2,
      entry1Installments: dto.entry1Installments,
      entry2Installments: dto.entry2Installments,
      singlePayment: dto.singlePayment,
    });
    if (ehCliente && !clientePagouSinalMinimo(totalCents, entradas.entry1.amountCents)) {
      throw new BusinessRuleError('CLIENTE_SINAL_50');
    }

    // Cliente logado usa os dados do perfil; equipe pode selecionar cadastrado.
    // A ficha nova só é criada DEPOIS da trava de contato (abaixo):
    // pedido recusado por falta de WhatsApp não deixa cliente fantasma.
    let clientName = dto.clientName?.trim() || 'Cliente';
    let whatsapp = dto.whatsapp;
    let address = dto.address;
    let document = dto.document;
    let customerId: number | null = dto.customerId ?? null;
    let fichaPendente:
      Parameters<NonNullable<typeof this.extras>['config']['criarCliente']>[0] | null = null;
    if (ehCliente) {
      const perfil = await this.extras?.users.buscarPorId(usuario.sub);
      clientName = perfil?.name ?? usuario.name;
      whatsapp = dto.whatsapp || perfil?.whatsapp || '';
      address = dto.address || perfil?.address || '';
      document = dto.document || perfil?.document || '';
      const cadastrado = await this.extras?.config.buscarClientePorUsuario(usuario.sub);
      customerId = cadastrado?.id ?? null;
      if (!cadastrado && this.extras) {
        fichaPendente = {
          userId: usuario.sub,
          name: clientName,
          whatsapp,
          address,
          document,
          birthDate: perfil?.birthDate ?? null,
          // Estado civil não é mais coletado nem copiado.
          maritalStatus: null,
          personType: tipoPessoaPorDocumento(document),
          createdAt: agora(),
          updatedAt: agora(),
        };
      }
    } else if (customerId && this.extras) {
      const cadastrado = await this.extras.config.buscarCliente(customerId);
      if (!cadastrado) throw notFound('Cliente');
      // Ficha arquivada (conta excluída) é só histórico — não recebe
      // pedido novo nem pela API direta (manual §32).
      if (cadastrado.archivedAt) throw new BusinessRuleError('CLIENTE_ARQUIVADO');
      clientName = dto.clientName?.trim() || cadastrado.name;
      whatsapp = dto.whatsapp || cadastrado.whatsapp;
      address = dto.address || cadastrado.address;
      document = dto.document || cadastrado.document;
    } else if (this.extras) {
      // Novo cliente da equipe já fica cadastrado para selecionar depois.
      // Duplicidade (Fase 1, Rodada 2): WhatsApp normalizado igual ao de
      // ficha ativa não cria outra ficha. Mesma pessoa digitada de novo
      // (nome e WhatsApp iguais, em qualquer formato) reaproveita a
      // ficha; nome diferente com o mesmo número pode ser outra pessoa
      // da família — o servidor recusa e a tela oferece usar o cadastro
      // existente, sem juntar ninguém automaticamente.
      const existente = (await this.extras.config.listarClientes()).find(
        (c) => !c.archivedAt && mesmoWhatsapp(c.whatsapp, whatsapp),
      );
      if (existente && mesmoNome(existente.name, clientName)) {
        customerId = existente.id;
      } else if (existente) {
        const conta =
          existente.userId !== null
            ? await this.extras.users.buscarPorId(existente.userId)
            : undefined;
        throw erroClienteDuplicado('whatsapp', {
          id: existente.id,
          customerId: existente.id,
          userId: existente.userId,
          name: existente.name,
          whatsapp: existente.whatsapp,
          email: conta?.email ?? null,
        });
      } else {
        fichaPendente = {
          name: clientName,
          whatsapp,
          address,
          document,
          birthDate: null,
          maritalStatus: null,
          personType: tipoPessoaPorDocumento(document),
          createdAt: agora(),
          updatedAt: agora(),
        };
      }
    }

    // Contato obrigatório no pedido (Fase 1, Rodada 1): sem
    // WhatsApp/telefone válido — nem digitado, nem do perfil, nem da
    // ficha — o servidor recusa e nada é gravado. Conta antiga sem
    // WhatsApp completa o campo na tela do pedido.
    if (!normalizarWhatsappBr(whatsapp)) {
      throw new BusinessRuleError('CONTATO_PEDIDO_OBRIGATORIO');
    }
    // Entrega ou retirada (ponto cadastrado pela administradora).
    let pickupPointName = '';
    if (dto.deliveryType === 'retirada') {
      const ponto = dto.pickupPointId
        ? await this.extras?.config.buscarPontoRetirada(dto.pickupPointId)
        : undefined;
      if (!ponto || ponto.active !== 1) throw new BusinessRuleError('PONTO_RETIRADA_INVALIDO');
      pickupPointName = ponto.name;
    }
    // Ficha nova só nasce com o pedido válido até aqui: recusa por
    // contato, duplicidade ou retirada não deixa cliente fantasma.
    if (fichaPendente && this.extras) {
      const novo = await this.extras.config.criarCliente(fichaPendente);
      customerId = novo.id;
    }

    // Status inicial pelo fluxo da dona — ver @cardgraf/regras/status. Com
    // criação de arte contratada nasce SEMPRE em "Pedido em verificação"
    // (etapa 4, após "Pagamento confirmado"), independente do valor pago.
    // criadoEm único: os prazos da arte contratada (DTO) derivam do
    // createdAt gravado.
    // Rodada 2: equipe registrando já confirma o pagamento; cliente
    // apenas INFORMA (pendente) e a equipe confirma depois. Só a soma
    // confirmada marca Pago 50%/Pago e libera impressão/prazo.
    const informadoCents = entradas.entry1.amountCents + entradas.entry2.amountCents;
    const confirmedCents = ehCliente ? 0 : informadoCents;
    const pendingCents = ehCliente ? informadoCents : 0;
    const equipeConfirmouPagamento =
      !ehCliente && confirmedCents * 2 >= totalCents && totalCents > 0;
    const iniciais = statusesIniciaisPedido({
      artOption: dto.artOption,
      paidOption: paidOptionEfetiva,
      singlePayment: dto.singlePayment,
      entry1AmountCents: entradas.entry1.amountCents,
      totalCents,
      confirmedCents,
      pendingCents,
      equipeConfirmouPagamento,
    });
    const statusInicial = iniciais.status;
    const criadoEm = agora();
    const dadosPedido = {
      // Sufixo aleatório: com muita gente criando pedido no mesmo milissegundo,
      // TMP-<timestamp> colidia na coluna única. UUID não colide.
      code: `TMP-${crypto.randomUUID()}`,
      clientUserId: ehCliente ? usuario.sub : null,
      customerId,
      clientName,
      whatsapp,
      address,
      // Endereço estruturado já normalizado pelo DTO (CEP "00000-000").
      cep: dto.cep,
      addressNumber: dto.addressNumber,
      addressReference: dto.addressReference,
      document,
      paymentMethod: entradas.entry1.method || entradas.entry2.method || forma1,
      status: statusInicial,
      productionStatus: iniciais.productionStatus,
      paymentStatus: iniciais.paymentStatus,
      subtotalCents: calculado.subtotalCents,
      discountCents: calculado.discountCents,
      tierDiscountCents: calculado.tierDiscountCents,
      globalDiscountCents: calculado.globalDiscountCents,
      totalCents,
      depositPercent: totalCents > 0 ? Math.round((confirmedCents / totalCents) * 100) : 0,
      // Guarda a opção que realmente travou o cálculo (pagamento único e
      // manual de 100% contam como 'pago'); manual parcial continua ''
      // para não virar um "pago 50%" travado numa edição futura.
      paidOption:
        dto.singlePayment || (totalCents > 0 && entradas.entry1.amountCents >= totalCents)
          ? 'pago'
          : paidOptionEfetiva,
      entry1AmountCents: entradas.entry1.amountCents,
      entry1Method: entradas.entry1.method,
      entry1Installments: entradas.entry1.installments,
      entry1InterestCents: entradas.entry1.interestCents,
      entry2AmountCents: entradas.entry2.amountCents,
      entry2Method: entradas.entry2.method,
      entry2Installments: entradas.entry2.installments,
      entry2InterestCents: entradas.entry2.interestCents,
      interestCents: entradas.interestCents,
      amountDueCents: entradas.amountDueCents,
      deliveryType: dto.deliveryType,
      pickupPointId: dto.deliveryType === 'retirada' ? (dto.pickupPointId ?? null) : null,
      pickupPointName,
      artOption: dto.artOption,
      artFeeCents,
      productionDays: maiorPrazo,
      // Equipe registrando com sinal mínimo já confirma o pagamento;
      // cliente registrando, a equipe confirma depois (status
      // "Pagamento confirmado"). Sem arte aprovada, prazo não nasce.
      paymentConfirmedAt: equipeConfirmouPagamento ? criadoEm : null,
      paymentConfirmedBy: equipeConfirmouPagamento ? usuario.name : null,
      paymentFinalConfirmedAt: !ehCliente && confirmedCents >= totalCents ? criadoEm : null,
      paymentFinalConfirmedBy: !ehCliente && confirmedCents >= totalCents ? usuario.name : null,
      // Prazo de produção só conta após a aprovação da arte e a
      // confirmação de pagamento: na criação é sempre null e um
      // dto.dueDate enviado é ignorado de propósito.
      dueDate: null,
      notes: dto.notes,
      attendantId: ehCliente ? null : usuario.sub,
      attendantName: ehCliente ? '' : usuario.name,
      // Chave de idempotência com escopo (Passo 9); null = sem chave.
      idempotencyKey: chaveIdempotencia,
      createdAt: criadoEm,
      updatedAt: criadoEm,
    };
    // Cada entrada registrada vira uma linha em payments. Cliente:
    // pendente aguardando confirmação. Equipe: confirmado na hora.
    const pagamentosIniciais = [entradas.entry1, entradas.entry2]
      .map((entrada, indice) => ({ entrada, indice }))
      .filter(({ entrada }) => entrada.amountCents > 0)
      .map(({ entrada, indice }) => ({
        amountCents: entrada.amountCents,
        method: entrada.method || forma1,
        installments: entrada.installments,
        interestCents: entrada.interestCents,
        status: ehCliente ? 'pendente' : 'confirmado',
        origin: ehCliente ? 'cliente' : `entrada${indice + 1}`,
        legacyEntry: indice + 1,
        notes: ehCliente
          ? 'Pagamento informado pelo cliente no registro do pedido.'
          : 'Pagamento registrado pela equipe no registro do pedido.',
        createdById: usuario.sub,
        createdByName: usuario.name,
        confirmedById: ehCliente ? null : usuario.sub,
        confirmedByName: ehCliente ? null : usuario.name,
        confirmedAt: ehCliente ? null : criadoEm,
        createdAt: criadoEm,
        updatedAt: criadoEm,
      }));
    // Passo 9: pedido + itens + pagamento inicial gravam num batch
    // transacional só — tudo junto ou nada. Se uma corrida com a
    // mesma chave de idempotência vencer primeiro (índice único), o
    // batch inteiro desfaz e devolvemos o pedido que já existe.
    // Responsáveis iniciais (Rodada 7): equipe lançando nasce
    // responsável por atendimento/verificação e pagamento, no mesmo
    // batch atômico do pedido. Cliente lançando nasce sem responsável
    // (destacado p/ equipe assumir). attendantId/Name continuam como
    // registro de quem lançou, sem serem apagados.
    const responsaveisIniciais = ehCliente
      ? []
      : (['atendimento_verificacao', 'pagamento'] as const).map((stage) => ({
          stage,
          responsibleUserId: usuario.sub,
          responsibleName: usuario.name,
          responsibleRole: usuario.role,
          previousUserId: null,
          previousName: '',
          previousRole: '',
          assignedById: usuario.sub,
          assignedByName: usuario.name,
          action: 'criacao',
          isCurrent: 1,
          createdAt: criadoEm,
          endedAt: null,
        }));
    let pedido: PedidoRegistro;
    let pagamentosCriados: PagamentoRegistro[];
    if (this.orders.criarPedidoCompleto) {
      try {
        const gravado = await this.orders.criarPedidoCompleto(
          dadosPedido,
          itensFinais,
          pagamentosIniciais,
          responsaveisIniciais,
        );
        pedido = gravado.pedido;
        pagamentosCriados = gravado.pagamentos;
      } catch (erro) {
        if (chaveIdempotencia && this.orders.buscarPorChaveIdempotencia) {
          const existente = await this.orders.buscarPorChaveIdempotencia(chaveIdempotencia);
          if (existente) return this.montarUm(existente, undefined, usuario);
        }
        throw erro;
      }
    } else {
      // Repositório falso de teste unitário antigo, sem batch: caminho
      // sequencial equivalente (produção/dev sempre usam o batch).
      pedido = await this.orders.criar(dadosPedido);
      const codigoLegado = `CG-${String(pedido.id).padStart(4, '0')}`;
      await this.orders.atualizar(pedido.id, { code: codigoLegado });
      pedido = { ...pedido, code: codigoLegado };
      await this.orders.inserirItens(itensFinais.map((i) => ({ ...i, orderId: pedido.id })));
      pagamentosCriados = [];
      for (const [indice, dadosPagamento] of pagamentosIniciais.entries()) {
        const registrado = await this.orders.registrarPagamento?.({
          ...dadosPagamento,
          orderId: pedido.id,
        });
        pagamentosCriados.push(
          registrado ??
            ({ ...dadosPagamento, orderId: pedido.id, id: -(indice + 1) } as PagamentoRegistro),
        );
      }
    }
    const codigo = pedido.code;
    const criado = pedido;
    // Notificações para todos os envolvidos (equipe toda + cliente dono,
    // sem autonotificar quem criou), coerentes com o status inicial.
    await this.notifications?.notificarPedido(usuario, criado, {
      tipo: 'novo_pedido',
      titulo: `Novo pedido ${codigo}`,
      mensagem: `${clientName} registrou um pedido de ${formatarReais(totalCents)} — ${rotuloStatus(statusInicial)}.`,
      dedupe: `novo_pedido:${pedido.id}`,
    });
    if (dto.artOption === 'contratar') {
      await this.notifications?.notificarPedido(usuario, criado, {
        tipo: 'pedido_em_verificacao',
        titulo: `Pedido em verificação: ${codigo}`,
        mensagem: `Criação de arte contratada: o pedido entra em verificação (independente do valor pago); o designer entra em contato até ${dataPrevistaEntrega(1, new Date(criadoEm))} (1 dia útil) e a arte fica para aprovação até ${dataPrevistaEntrega(4, new Date(criadoEm))} (4 dias úteis).`,
        dedupe: `pedido_em_verificacao:${pedido.id}`,
      });
    } else if (statusInicial === 'pagamento_pendente_aprovacao' && !ehCliente) {
      await this.notifications?.notificarPedido(usuario, criado, {
        tipo: 'pagamento_pendente_aprovacao',
        titulo: `Pagamento pendente de aprovação: ${codigo}`,
        mensagem: `O pedido de ${formatarReais(totalCents)} foi registrado com valor manual abaixo do sinal mínimo de 50% e aguarda aprovação do pagamento para seguir.`,
        dedupe: `pagamento_pendente_aprovacao:${pedido.id}`,
      });
    } else if (statusInicial === 'pedido_em_verificacao') {
      await this.notifications?.notificarPedido(usuario, criado, {
        tipo: 'pedido_em_verificacao',
        titulo: `Pedido em verificação: ${codigo}`,
        mensagem: `Primeira entrada manual de ${formatarReais(entradas.entry1.amountCents)}; a equipe confere o pagamento.`,
        dedupe: `pedido_em_verificacao:${pedido.id}`,
      });
    }
    if (informadoCents > 0) {
      await this.notifications?.notificarPedido(usuario, criado, {
        tipo: 'pagamento',
        titulo: ehCliente
          ? `Pagamento informado no pedido ${codigo}`
          : `Pagamento no pedido ${codigo}`,
        mensagem: ehCliente
          ? `${clientName} informou ${formatarReais(informadoCents)} (${entradas.entry1.method}); aguardando confirmação da equipe para contar como pago.`
          : `Pagamento confirmado de ${formatarReais(informadoCents)} (${entradas.entry1.method}). Falta pagar ${formatarReais(Math.max(0, totalCents - confirmedCents))}.`,
        dedupe: `pagamento:${pedido.id}:registro:${informadoCents}:${ehCliente ? 'pendente' : 'confirmado'}`,
      });
    }
    await this.notifications?.notificarPedido(usuario, criado, {
      tipo: 'entrega_retirada',
      titulo:
        dto.deliveryType === 'retirada'
          ? `Retirada no pedido ${codigo}`
          : `Entrega no pedido ${codigo}`,
      mensagem:
        dto.deliveryType === 'retirada'
          ? `Retirada em: ${pickupPointName}. ${AVISO_PRAZO_PRODUCAO}`
          : `Entrega para ${clientName}. ${AVISO_PRAZO_PRODUCAO}`,
      dedupe: `entrega_retirada:${pedido.id}:${dto.deliveryType}`,
    });
    const dtoCriado = await this.montarUm(criado, pagamentosCriados, usuario);
    // E-mail (PDF do orçamento) + WhatsApp ao cliente; falha de envio
    // nunca derruba o pedido já registrado (fila V11, manual §31).
    await this.externas?.notificarPedidoRegistrado(dtoCriado);
    return dtoCriado;
  }
}
