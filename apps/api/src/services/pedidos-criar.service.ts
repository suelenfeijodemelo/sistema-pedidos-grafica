import { badRequest, BusinessRuleError, forbidden, notFound } from '../http/errors';
import {
  alocarCobrancaUnicaAcabamentos,
  calcularAcabamentoCentavos,
  calcularPrecoPorM2,
  calcularTotaisComFaixas,
  formatarMetros,
  prazoItemComAcabamentosDias,
  precoUnitarioCentavos,
  selecionarFaixaPreco,
  type ModoCobrancaAcabamento,
} from '@cardgraf/regras/pricing';
import {
  somarArteItensCentavos,
  clientePagouSinalMinimo,
  dataPrevistaEntrega,
  montarDuasEntradas,
  prazoProducaoDias,
  tipoPessoaPorDocumento,
} from '@cardgraf/regras/pagamento';
import { codigoPedidoIdentidade } from '@cardgraf/regras/identidade';
import { parseVariations } from '../dto/products.dto';
import { statusesIniciaisPedido } from '@cardgraf/regras/status';
import { AVISO_PRAZO_PRODUCAO } from '../domain/rodape';
import { temPermissao } from '../domain/permissions';
import { rotuloStatus } from '../domain/notifications';
import { normalizarWhatsappBr } from '../domain/whatsapp';
import { erroClienteDuplicado, mesmoNome, mesmoWhatsapp } from '../domain/duplicidade-cliente';
import type {
  NovoRetratoAcabamento,
  PagamentoRegistro,
  PedidoRegistro,
} from '../repositories/orders.repository';
import type { VinculoComAcabamentoRegistro } from '../repositories/finishes.repository';
import type { TokenPayload } from '../security/auth';
import { type CriarPedidoDto, type PedidoDto } from '../dto/orders.dto';
import { produtoDto } from '../dto/products.dto';
import { PedidosBase, agora, formatarReais } from './pedidos-base';

/** Retrato de acabamento antes da alocação "uma vez no pedido" e do carimbo. */
interface RetratoAcabamentoPreliminar {
  finishId: number;
  productFinishId: number;
  name: string;
  pricingMode: ModoCobrancaAcabamento;
  priceCents: number;
  quantityPerUnit: number;
  totalQuantity: number;
  chargedAreaM2X10000: number | null;
  totalCents: number;
  additionalDays: number;
}

/** Criação do pedido (Passo 12, Rodada 2): cálculo no servidor, entradas, arte contratada, idempotência, gravação atômica e avisos — corpo movido na íntegra do antigo orders.service.ts, sem mudar comportamento. */
export class CriarPedidoService extends PedidosBase {
  /**
   * Acabamentos de uma linha (Rodada 8B), validados e calculados só
   * no servidor: vínculo da variação substitui o do produto inteiro
   * p/ o mesmo acabamento; inativo, de outro produto/variação,
   * duplicado, obrigatório faltando, grupo de seleção única com mais
   * de um ou quantidade fora do mínimo/máximo recusam o pedido
   * inteiro antes de gravar qualquer coisa. Preço nunca vem da tela.
   */
  private selecionarAcabamentos(op: {
    produtoId: number;
    produtoNome: string;
    vinculos: VinculoComAcabamentoRegistro[];
    variationId: string;
    quantity: number;
    chargedAreaMm2PerPiece: number | null;
    selecoes: { finishId: number; quantityPerUnit?: number | null }[] | undefined;
  }): RetratoAcabamentoPreliminar[] {
    const aplicaveis = new Map<number, VinculoComAcabamentoRegistro>();
    for (const registro of op.vinculos) {
      const { vinculo } = registro;
      if (vinculo.productId !== op.produtoId) continue;
      if (vinculo.variationId && vinculo.variationId !== op.variationId) continue;
      const existente = aplicaveis.get(vinculo.finishId);
      // Variação específica substitui o produto inteiro, em qualquer
      // ordem de leitura; produto inteiro nunca substitui a variação.
      if (!existente || (vinculo.variationId && vinculo.variationId === op.variationId)) {
        aplicaveis.set(vinculo.finishId, registro);
      }
    }
    const selecoes = op.selecoes ?? [];
    const selecionados = new Set<number>();
    for (const selecao of selecoes) {
      if (selecionados.has(selecao.finishId)) {
        throw new BusinessRuleError(
          'ACABAMENTO_DUPLICADO',
          `O acabamento ${selecao.finishId} foi escolhido mais de uma vez no item "${op.produtoNome}". Confira os acabamentos do item (campo finishes).`,
        );
      }
      selecionados.add(selecao.finishId);
    }
    const retratos = selecoes.map((selecao) => {
      const registro = aplicaveis.get(selecao.finishId);
      if (!registro) {
        throw new BusinessRuleError(
          'ACABAMENTO_INDISPONIVEL',
          `O acabamento ${selecao.finishId} não é oferecido para "${op.produtoNome}" nesta variação. Confira os acabamentos do item (campo finishes/finishId).`,
        );
      }
      const { vinculo, acabamento } = registro;
      if (vinculo.active !== 1 || acabamento.active !== 1) {
        throw new BusinessRuleError(
          'ACABAMENTO_INDISPONIVEL',
          `O acabamento "${acabamento.name}" está inativo para "${op.produtoNome}" e não pode entrar num pedido novo. Confira os acabamentos do item (campo finishes).`,
        );
      }
      let quantityPerUnit = 1;
      if (acabamento.quantityEnabled === 1) {
        quantityPerUnit =
          selecao.quantityPerUnit ??
          acabamento.defaultQuantityPerUnit ??
          acabamento.minQuantityPerUnit ??
          1;
        const minimo = acabamento.minQuantityPerUnit ?? 1;
        const maximo = acabamento.maxQuantityPerUnit ?? null;
        if (quantityPerUnit < minimo || (maximo !== null && quantityPerUnit > maximo)) {
          throw new BusinessRuleError(
            'ACABAMENTO_QUANTIDADE_INVALIDA',
            `A quantidade do acabamento "${acabamento.name}" por peça (campo quantityPerUnit) precisa ficar entre ${minimo} e ${maximo ?? 'sem máximo'}.`,
          );
        }
      } else if (selecao.quantityPerUnit != null && selecao.quantityPerUnit !== 1) {
        throw new BusinessRuleError(
          'ACABAMENTO_QUANTIDADE_INVALIDA',
          `O acabamento "${acabamento.name}" não tem quantidade por peça: o campo quantityPerUnit precisa ficar vazio ou ser 1.`,
        );
      }
      const pricingMode = (
        ['linha', 'unidade', 'm2', 'pedido'].includes(acabamento.pricingMode)
          ? acabamento.pricingMode
          : 'linha'
      ) as ModoCobrancaAcabamento;
      if (pricingMode === 'm2' && op.chargedAreaMm2PerPiece === null) {
        throw new BusinessRuleError(
          'ACABAMENTO_INVALIDO',
          `O acabamento "${acabamento.name}" cobra por m², mas "${op.produtoNome}" não é vendido por m². Confira a forma de cobrança do acabamento (campo pricingMode) ou tire-o do item (campo finishes).`,
        );
      }
      const priceCents = vinculo.priceOverrideCents ?? acabamento.priceCents;
      const totalQuantity =
        pricingMode === 'unidade' || pricingMode === 'm2'
          ? op.quantity * quantityPerUnit
          : quantityPerUnit;
      const chargedAreaM2X10000 =
        pricingMode === 'm2' && op.chargedAreaMm2PerPiece !== null
          ? Number(
              (BigInt(Math.round(op.chargedAreaMm2PerPiece)) *
                BigInt(op.quantity) *
                BigInt(quantityPerUnit) +
                50n) /
                100n,
            )
          : null;
      return {
        finishId: acabamento.id,
        productFinishId: vinculo.id,
        name: acabamento.name,
        pricingMode,
        priceCents,
        quantityPerUnit,
        totalQuantity,
        chargedAreaM2X10000,
        totalCents: calcularAcabamentoCentavos({
          pricingMode,
          priceCents,
          quantityPerUnit,
          quantity: op.quantity,
          chargedAreaMm2PerPiece: op.chargedAreaMm2PerPiece,
        }),
        additionalDays: acabamento.additionalDays ?? 0,
      };
    });
    // Obrigatórios e grupos valem sobre os aplicáveis ATIVOS: vínculo
    // ou acabamento inativo não é oferecido e não trava a venda.
    const ativos = [...aplicaveis.values()].filter(
      ({ vinculo, acabamento }) => vinculo.active === 1 && acabamento.active === 1,
    );
    const gruposUnica = new Map<string, VinculoComAcabamentoRegistro[]>();
    for (const registro of ativos) {
      if (registro.vinculo.selectionMode === 'unica' && registro.vinculo.groupKey) {
        const grupo = gruposUnica.get(registro.vinculo.groupKey) ?? [];
        grupo.push(registro);
        gruposUnica.set(registro.vinculo.groupKey, grupo);
      }
    }
    for (const [groupKey, grupo] of gruposUnica) {
      const escolhidos = grupo.filter(({ vinculo }) => selecionados.has(vinculo.finishId));
      if (escolhidos.length > 1) {
        throw new BusinessRuleError(
          'ACABAMENTO_SELECAO_INVALIDA',
          `Escolha só um acabamento do grupo "${groupKey}" no item "${op.produtoNome}". Confira os acabamentos do item (campo finishes).`,
        );
      }
      if (grupo.some(({ vinculo }) => vinculo.required === 1) && escolhidos.length === 0) {
        throw new BusinessRuleError(
          'ACABAMENTO_OBRIGATORIO',
          `Escolha um acabamento obrigatório do grupo "${groupKey}" para "${op.produtoNome}" (${grupo
            .map(({ acabamento }) => acabamento.name)
            .join(', ')}). Confira os acabamentos do item (campo finishes).`,
        );
      }
    }
    for (const { vinculo, acabamento } of ativos) {
      if (vinculo.required !== 1 || selecionados.has(vinculo.finishId)) continue;
      // Seleção única com grupo já foi conferida acima (ao menos um).
      if (vinculo.selectionMode === 'unica' && vinculo.groupKey) continue;
      throw new BusinessRuleError(
        'ACABAMENTO_OBRIGATORIO',
        `O acabamento "${acabamento.name}" é obrigatório para "${op.produtoNome}". Confira os acabamentos do item (campo finishes).`,
      );
    }
    return retratos;
  }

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
    const ehCliente = usuario.role === 'cliente';
    if (!ehCliente && !temPermissao(usuario, 'pedidos.criar_equipe')) throw forbidden();
    if (
      !ehCliente &&
      (dto.entry1AmountCents || dto.entry2AmountCents || dto.paidOption) &&
      !temPermissao(usuario, 'pedidos.pagamentos_registrar')
    ) {
      throw forbidden('Você não tem permissão para registrar pagamentos.');
    }
    await this.semearCatalogo();
    const ids = [...new Set(dto.items.map((i) => i.productId))];
    const produtos = await this.products.buscarPorIds(ids);
    const porId = new Map(produtos.map((p) => [p.id, p]));
    // Faixas de todos os produtos do carrinho numa consulta só.
    const faixasPreco = this.products.faixasDosProdutos
      ? await this.products.faixasDosProdutos(ids)
      : [];
    // Vínculos de acabamento de todos os produtos numa consulta só.
    const vinculosAcabamentos = this.finishes ? await this.finishes.vinculosDosProdutos(ids) : [];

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
          `"${registro.name}" está inativo e não está à venda. Escolha outro produto ou fale com a gráfica.`,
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
        const acabamentos = this.selecionarAcabamentos({
          produtoId: produto.id,
          produtoNome: produto.name,
          vinculos: vinculosAcabamentos,
          variationId: variacao?.id ?? '',
          quantity: item.quantity,
          chargedAreaMm2PerPiece: calculoM2.areaCobradaMm2,
          selecoes: item.finishes,
        });
        const diasComAcabamentos = prazoItemComAcabamentosDias(dias, acabamentos);
        maiorPrazo = Math.max(maiorPrazo, diasComAcabamentos);
        return {
          productId: produto.id,
          productName: produto.name,
          size: `${formatarMetros(item.widthMeters)} m × ${formatarMetros(item.heightMeters)} m`,
          colors: 1,
          quantity: item.quantity,
          unitPriceCents: baseUnitPriceCents,
          totalCents: baseUnitPriceCents * item.quantity,
          variationLabel: variacao?.label ?? item.variationLabel ?? '',
          productionDays: diasComAcabamentos,
          finishesTotalCents: 0,
          _acabamentos: acabamentos,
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
      const acabamentos = this.selecionarAcabamentos({
        produtoId: produto.id,
        produtoNome: produto.name,
        vinculos: vinculosAcabamentos,
        variationId: variacao?.id ?? '',
        quantity: item.quantity,
        chargedAreaMm2PerPiece: null,
        selecoes: item.finishes,
      });
      const diasComAcabamentos = prazoItemComAcabamentosDias(dias, acabamentos);
      maiorPrazo = Math.max(maiorPrazo, diasComAcabamentos);
      return {
        productId: produto.id,
        productName: produto.name,
        size: item.size,
        colors: item.colors,
        quantity: item.quantity,
        unitPriceCents: baseUnitPriceCents,
        totalCents: baseUnitPriceCents * item.quantity,
        variationLabel: variacao?.label ?? item.variationLabel ?? '',
        productionDays: diasComAcabamentos,
        finishesTotalCents: 0,
        _acabamentos: acabamentos,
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
        priceTierCountedQuantity: faixa && faixa.discountPercentX100 > 0 ? quantidadeContada : null,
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
    // Acabamentos (Rodada 8B): somados DEPOIS da faixa e fora do
    // desconto geral (que só vale sobre a base elegível). O modo
    // "pedido" repetido em várias linhas cobra uma vez só, pelo maior
    // preço efetivo, alocado na primeira ocorrência desse preço.
    const ocorrenciasAcabamentos = itensFinais.flatMap((item, indice) =>
      item._acabamentos.map((retrato) => ({ ...retrato, _itemIndice: indice })),
    );
    const acabamentosAlocados = alocarCobrancaUnicaAcabamentos(ocorrenciasAcabamentos);
    const acabamentosPorItem: (RetratoAcabamentoPreliminar & { chargedOnce: boolean })[][] =
      itensFinais.map(() => []);
    for (const alocado of acabamentosAlocados) {
      const { _itemIndice, ...retrato } = alocado;
      acabamentosPorItem[_itemIndice].push(retrato);
    }
    itensFinais.forEach((item, indice) => {
      item.finishesTotalCents = acabamentosPorItem[indice].reduce(
        (soma, retrato) => soma + retrato.totalCents,
        0,
      );
    });
    const finishesTotalCents = acabamentosAlocados.reduce(
      (soma, retrato) => soma + retrato.totalCents,
      0,
    );
    if (
      acabamentosAlocados.length > 0 &&
      !this.orders.criarPedidoCompleto &&
      !this.orders.inserirAcabamentosItens
    ) {
      // Sem como gravar o retrato, recusar antes de gravar qualquer
      // coisa é melhor que registrar pedido sem o acabamento cobrado.
      throw new BusinessRuleError(
        'ACABAMENTO_INVALIDO',
        'Os acabamentos do pedido (campo finishes) não estão disponíveis neste ambiente.',
      );
    }
    // Total: subtotal − desconto (faixas + geral) + acabamentos + arte.
    const totalCents = calculado.totalCents + finishesTotalCents + artFeeCents;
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
    // Conta do cliente vinculada (V24): cliente logado ou ficha
    // selecionada/reaproveitada com conta. Sem isto o pedido da
    // equipe nascia sem clientUserId e o e-mail/recibo não achavam
    // a conta verificada que já existia no cadastro.
    let contaClienteId: number | null = ehCliente ? usuario.sub : null;
    let emailContaCliente: string | null = null;
    let fichaPendente:
      Parameters<NonNullable<typeof this.extras>['config']['criarCliente']>[0] | null = null;
    if (ehCliente) {
      const perfil = await this.extras?.users.buscarPorId(usuario.sub);
      emailContaCliente = perfil?.email ?? null;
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
      if (cadastrado.userId && this.extras) {
        const conta = await this.extras.users.buscarPorId(cadastrado.userId);
        // Só conta de cliente vira dona do pedido; ficha ligada a
        // funcionário nunca transforma o pedido em pedido dele.
        if (conta?.role === 'cliente') {
          contaClienteId = conta.id;
          emailContaCliente = conta.email ?? null;
        }
      }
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
        if (existente.userId && this.extras) {
          const conta = await this.extras.users.buscarPorId(existente.userId);
          if (conta?.role === 'cliente') {
            contaClienteId = conta.id;
            emailContaCliente = conta.email ?? null;
          }
        }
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
      clientUserId: contaClienteId,
      // Retrato (V24): e-mail explicitamente informado vence; sem
      // ele, o e-mail da conta vinculada entra no pedido.
      clientEmail: dto.clientEmail?.trim() || emailContaCliente || '',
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
      finishesTotalCents,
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
    const itensGravaveis = itensFinais.map(({ _acabamentos: _a, ...item }) => item);
    const retratosGravaveis: NovoRetratoAcabamento[][] = acabamentosPorItem.map((retratos) =>
      retratos.map((retrato) => ({
        ...retrato,
        chargedOnce: retrato.chargedOnce ? 1 : 0,
        createdAt: criadoEm,
      })),
    );
    let pedido: PedidoRegistro;
    let pagamentosCriados: PagamentoRegistro[];
    if (this.orders.criarPedidoCompleto) {
      try {
        const gravado = await this.orders.criarPedidoCompleto(
          dadosPedido,
          itensGravaveis,
          pagamentosIniciais,
          responsaveisIniciais,
          retratosGravaveis,
          (await this.identidadeAtual()).orderPrefix,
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
      const codigoLegado = codigoPedidoIdentidade(await this.identidadeAtual(), pedido.id);
      await this.orders.atualizar(pedido.id, { code: codigoLegado });
      pedido = { ...pedido, code: codigoLegado };
      await this.orders.inserirItens(itensGravaveis.map((i) => ({ ...i, orderId: pedido.id })));
      if (retratosGravaveis.some((retratos) => retratos.length > 0)) {
        const itensGravados = (await this.orders.itensDosPedidos([pedido.id])).sort(
          (a, b) => a.id - b.id,
        );
        await this.orders.inserirAcabamentosItens?.(
          retratosGravaveis.flatMap((retratos, indice) =>
            retratos.map((retrato) => ({
              ...retrato,
              orderId: pedido.id,
              orderItemId: itensGravados[indice].id,
            })),
          ),
        );
      }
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
        mensagem: `Criação de arte contratada: o pedido entra em verificação (independente do valor pago); o designer entra em contato até ${dataPrevistaEntrega(1, new Date(criadoEm), await this.fusoAtual())} (1 dia útil) e a arte fica para aprovação até ${dataPrevistaEntrega(4, new Date(criadoEm), await this.fusoAtual())} (4 dias úteis).`,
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
    await this.emitirWebhook(dtoCriado, 'order.created', `order.created:${dtoCriado.id}`);
    if (dtoCriado.paymentConfirmed) {
      await this.emitirWebhook(
        dtoCriado,
        'order.payment_confirmed',
        `order.payment_confirmed:${dtoCriado.id}:criacao`,
      );
    }
    return dtoCriado;
  }
}
