import {
  badRequest,
  BusinessRuleError,
  ForbiddenError,
  forbidden,
  notFound,
  ValidationError,
} from '../http/errors';
import { metaPaginacao } from '../http/pagination';
import { descontoPorQuantidade } from '../domain/catalogo';
import {
  ehEquipe,
  podeAcessarPedido,
  podeAprovarArte,
  podeExcluirPedido,
} from '../domain/permissions';
import {
  calcularPedido,
  calcularPrecoPorM2,
  formatarMetros,
  precoUnitarioCentavos,
} from '@cardgraf/regras/pricing';
import {
  VALOR_CRIACAO_ARTE_CENTAVOS,
  clientePagouSinalMinimo,
  dataPrevistaEntrega,
  montarDuasEntradas,
  prazoProducaoDias,
  resumirPagamentos,
  simularParcelas,
  ehCartaoCredito,
  tipoPessoaPorDocumento,
} from '@cardgraf/regras/pagamento';
import type { ConfigRepository } from '../repositories/config.repository';
import type { StatusesRepository } from '../repositories/statuses.repository';
import type { UsersRepository } from '../repositories/users.repository';
import { parseVariations } from '../dto/products.dto';
import {
  STATUS_FIXOS,
  eixosDoPedido,
  ehStatusPagamento,
  ehStatusProducao,
  estadoPrazo,
  hojeISO,
  pedidoEncerrado,
  rotuloStatusFixo,
  statusLegadoDosEixos,
  statusPagamentoPorConfirmado,
  statusesIniciaisPedido,
  type StatusPagamento,
  type StatusProducao,
} from '@cardgraf/regras/status';
import { AVISO_PRAZO_PRODUCAO } from '../domain/rodape';
import { rotuloStatus } from '../domain/notifications';
import type { NotificationsService } from './notifications.service';
import type { NotificacoesExternasService } from './notificacoes-externas.service';
import type {
  OrdersRepository,
  PagamentoRegistro,
  PedidoRegistro,
} from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import {
  arquivoDto,
  pagamentoDto,
  pedidoDto,
  type AtualizarPedidoDto,
  type CriarPedidoDto,
  type ExcluirPedidosLoteDto,
  type EstornarPagamentoDto,
  type ListarPedidosQuery,
  type PedidoDto,
  type RegistrarPagamentoDto,
  type TipoArquivoPedido,
} from '../dto/orders.dto';
import { produtoDto } from '../dto/products.dto';

const agora = () => new Date().toISOString();
const formatarReais = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Regras de negócio dos pedidos: cálculo, status, aprovação da arte,
 * anexos, clientes e resumo. Controllers só traduzem HTTP <-> service.
 */
export class OrdersService {
  constructor(
    private orders: OrdersRepository,
    private products: ProductsRepository,
    private storage: Storage,
    private semearCatalogo: () => Promise<void>,
    private extras?: {
      config: ConfigRepository;
      users: UsersRepository;
      statuses?: StatusesRepository;
    },
    private notifications?: NotificationsService,
    private externas?: NotificacoesExternasService,
  ) {}

  /** Monta DTOs de vários pedidos com 2 consultas em lote (sem N+1). */
  private async montarVarios(pedidos: PedidoRegistro[]): Promise<PedidoDto[]> {
    const ids = pedidos.map((p) => p.id);
    const [itens, arquivos, pagamentos] = await Promise.all([
      this.orders.itensDosPedidos(ids),
      this.orders.arquivosDosPedidos(ids),
      // Pagamentos em lote (sem N+1): paidCents/falta pagar saem só
      // dos confirmados da tabela payments.
      this.orders.pagamentosDosPedidos?.(ids),
    ]);
    return pedidos.map((pedido) =>
      pedidoDto(
        pedido,
        itens.filter((i) => i.orderId === pedido.id),
        arquivos.filter((a) => a.orderId === pedido.id),
        pagamentos?.filter((pagamento) => pagamento.orderId === pedido.id),
      ),
    );
  }

  /** Pagamentos gravados do pedido ([] em repositório falso antigo). */
  private async pagamentosDoPedido(id: number): Promise<PagamentoRegistro[] | undefined> {
    return this.orders.pagamentosDosPedidos?.([id]);
  }

  /**
   * Entradas legadas como pagamentos confirmados. Só é usado quando o
   * repositório não expõe a tabela payments (dublês unitários antigos);
   * no banco real, quem manda é sempre a tabela.
   */
  private pagamentosLegados(pedido: PedidoRegistro): PagamentoRegistro[] {
    return ([1, 2] as const)
      .filter((n) => (n === 1 ? pedido.entry1AmountCents : pedido.entry2AmountCents) > 0)
      .map((n) => ({
        id: -n,
        orderId: pedido.id,
        amountCents: n === 1 ? pedido.entry1AmountCents : pedido.entry2AmountCents,
        method: n === 1 ? pedido.entry1Method : pedido.entry2Method,
        installments: n === 1 ? pedido.entry1Installments : pedido.entry2Installments,
        interestCents: n === 1 ? pedido.entry1InterestCents : pedido.entry2InterestCents,
        status: 'confirmado',
        origin: 'migracao',
        legacyEntry: n,
        notes: '',
        createdById: null,
        createdByName: '',
        confirmedById: null,
        confirmedByName: pedido.paymentConfirmedBy,
        confirmedAt: pedido.paymentConfirmedAt ?? pedido.createdAt,
        reversedById: null,
        reversedByName: null,
        reversedAt: null,
        createdAt: pedido.createdAt,
        updatedAt: pedido.updatedAt,
      }));
  }

  /** Resumo dos pagamentos; sem tabela (fake antigo), usa as entradas. */
  private resumoDosPagamentos(
    pedido: PedidoRegistro,
    pagamentos: PagamentoRegistro[] | undefined,
    totalCents = pedido.totalCents,
  ) {
    return resumirPagamentos(
      pagamentos ?? [
        { amountCents: pedido.entry1AmountCents, status: 'confirmado' },
        { amountCents: pedido.entry2AmountCents, status: 'confirmado' },
      ],
      totalCents,
    );
  }

  /**
   * Recalcula status/carimbos de pagamento a partir da soma CONFIRMADA
   * e grava no pedido. Pendente/estornado nunca contam como pago;
   * sinal confirmado exige 50% confirmado e a confirmação final exige
   * o total confirmado. Se um estorno derrubar a soma, os carimbos e
   * o prazo deixam de valer (o prazo só conta com pagamento confirmado).
   */
  private async sincronizarPagamentoDoPedido(
    pedido: PedidoRegistro,
    usuario: TokenPayload,
    opcoes: {
      manualZeradoPendente?: boolean;
      statusLegado?: string;
      totalCents?: number;
    } = {},
  ): Promise<{ pedido: PedidoRegistro; resumo: ReturnType<typeof resumirPagamentos> }> {
    const pagamentos = await this.pagamentosDoPedido(pedido.id);
    const totalCents = opcoes.totalCents ?? pedido.totalCents;
    const resumo = this.resumoDosPagamentos(pedido, pagamentos, totalCents);
    const eixos = eixosDoPedido(pedido);
    const paymentStatus = statusPagamentoPorConfirmado({
      totalCents,
      confirmedCents: resumo.confirmedCents,
      pendingCents: resumo.pendingCents,
      manualZeradoPendente: opcoes.manualZeradoPendente,
      statusAtual: eixos.paymentStatus,
    });
    const sinalConfirmado = totalCents > 0 && resumo.confirmedCents * 2 >= totalCents;
    const totalConfirmado = totalCents > 0 && resumo.confirmedCents >= totalCents;
    const carimbo = agora();
    const confirmadoEm = sinalConfirmado ? (pedido.paymentConfirmedAt ?? carimbo) : null;
    const finalEm = totalConfirmado
      ? (pedido.paymentFinalConfirmedAt ?? confirmadoEm ?? carimbo)
      : null;
    const alteracoes: Record<string, unknown> = {
      paymentStatus,
      paymentConfirmedAt: confirmadoEm,
      paymentConfirmedBy: sinalConfirmado ? (pedido.paymentConfirmedBy ?? usuario.name) : null,
      paymentFinalConfirmedAt: finalEm,
      paymentFinalConfirmedBy: totalConfirmado
        ? (pedido.paymentFinalConfirmedBy ?? usuario.name)
        : null,
      depositPercent: totalCents > 0 ? Math.round((resumo.confirmedCents / totalCents) * 100) : 0,
      updatedAt: carimbo,
    };
    if (opcoes.totalCents !== undefined) alteracoes.totalCents = totalCents;
    alteracoes.status =
      opcoes.statusLegado ?? statusLegadoDosEixos(eixos.productionStatus, paymentStatus);
    // Prazo nasce/recalcula quando arte aprovada + sinal confirmado
    // coexistem; sem sinal confirmado, não há prazo contando.
    if (pedido.approvedAt && confirmadoEm) {
      const base = new Date(
        Math.max(new Date(pedido.approvedAt).getTime(), new Date(confirmadoEm).getTime()),
      );
      alteracoes.dueDate =
        pedido.dueDate && pedido.paymentConfirmedAt
          ? pedido.dueDate
          : dataPrevistaEntrega(pedido.productionDays ?? 7, base);
    } else if (!sinalConfirmado) {
      alteracoes.dueDate = null;
    }
    const atualizado = await this.orders.atualizar(pedido.id, alteracoes);
    return { pedido: atualizado ?? ({ ...pedido, ...alteracoes } as PedidoRegistro), resumo };
  }

  private async montarUm(
    pedido: PedidoRegistro,
    pagamentosFornecidos?: PagamentoRegistro[],
  ): Promise<PedidoDto> {
    const [itens, arquivos, pagamentos] = await Promise.all([
      this.orders.itensDosPedidos([pedido.id]),
      this.orders.arquivosDosPedidos([pedido.id]),
      pagamentosFornecidos === undefined
        ? this.pagamentosDoPedido(pedido.id)
        : Promise.resolve(pagamentosFornecidos),
    ]);
    return pedidoDto(pedido, itens, arquivos, pagamentos);
  }

  private async buscarAcessivel(usuario: TokenPayload, id: number): Promise<PedidoRegistro> {
    const pedido = await this.orders.buscarPorId(id);
    if (!pedido) throw notFound('Pedido');
    if (!podeAcessarPedido(usuario, pedido)) throw forbidden('Você não tem acesso a esse pedido.');
    return pedido;
  }

  /**
   * Entregue/cancelado é estado final: ação de arte não reabre o pedido
   * nem gera cobrança nova. A recusa acontece antes de qualquer gravação
   * ou notificação, para a tentativa não deixar efeito colateral.
   */
  private exigirPedidoAberto(pedido: PedidoRegistro, acao: string): void {
    const { productionStatus } = eixosDoPedido(pedido);
    if (!pedidoEncerrado(productionStatus)) return;
    throw new BusinessRuleError(
      'PEDIDO_ENCERRADO',
      `Este pedido já está ${rotuloStatusFixo(productionStatus).toLowerCase()} e não pode ${acao}. Fale com a CardGraf se precisar de um novo pedido.`,
    );
  }

  async listar(usuario: TokenPayload, query: ListarPedidosQuery) {
    // Filtro por status efetivo resolvido NO BANCO (índices), paginado:
    // nada de buscar 1000 pedidos e filtrar em memória com muita gente.
    const { pedidos, total } = await this.orders.listar({
      // Cliente sempre só os próprios (ignora filtro vindo da tela);
      // equipe pode filtrar por cliente (customerId/clientUserId).
      clientUserId: usuario.role === 'cliente' ? usuario.sub : query.clientUserId,
      customerId: usuario.role === 'cliente' ? undefined : query.customerId,
      busca: query.busca || undefined,
      statusEfetivo: query.status || undefined,
      productionStatus: query.productionStatus || undefined,
      paymentStatus: query.paymentStatus || undefined,
      ordenar: query.ordenar,
      hoje: hojeISO(),
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
    });
    return { pedidos: await this.montarVarios(pedidos), meta: metaPaginacao(query, total) };
  }

  async obter(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    return this.montarUm(await this.buscarAcessivel(usuario, id));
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
      if (existente) return this.montarUm(existente);
    }
    await this.semearCatalogo();
    const ehCliente = usuario.role === 'cliente';
    const ids = [...new Set(dto.items.map((i) => i.productId))];
    const produtos = await this.products.buscarPorIds(ids);
    const porId = new Map(produtos.map((p) => [p.id, p]));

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
      const produto = produtoDto(registro);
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
        });
        const unitPriceCents = Math.round(calculoM2.unitPriceCents * fatorVariacao);
        return {
          productId: produto.id,
          productName: produto.name,
          size: `${formatarMetros(item.widthMeters)} m × ${formatarMetros(item.heightMeters)} m`,
          colors: 1,
          quantity: item.quantity,
          unitPriceCents,
          totalCents: unitPriceCents * item.quantity,
          variationLabel: variacao?.label ?? item.variationLabel ?? '',
          productionDays: dias,
          widthMm: calculoM2.larguraMm,
          heightMm: calculoM2.alturaMm,
          areaM2X10000: calculoM2.areaM2X10000,
          pricePerM2Cents: produto.pricePerM2Cents,
          cutExtraPerM2Cents: comRecorte ? produto.cutExtraPerM2Cents : 0,
          cutOption: produto.supportsCut ? (comRecorte ? 'com_recorte' : 'sem_recorte') : '',
        };
      }

      const unitPriceCents = Math.round(
        precoUnitarioCentavos(produto, item.size, item.colors) * fatorVariacao,
      );
      return {
        productId: produto.id,
        productName: produto.name,
        size: item.size,
        colors: item.colors,
        quantity: item.quantity,
        unitPriceCents,
        totalCents: unitPriceCents * item.quantity,
        variationLabel: variacao?.label ?? item.variationLabel ?? '',
        productionDays: dias,
        widthMm: null,
        heightMm: null,
        areaM2X10000: null,
        pricePerM2Cents: null,
        cutExtraPerM2Cents: null,
        cutOption: '',
      };
    });
    const calculado = calcularPedido(itens, descontoPorQuantidade);

    // Arte do cliente: envia o arquivo OU contrata a criação por R$ 40,00.
    if (ehCliente && !dto.artOption) throw new BusinessRuleError('ARTE_OPCAO_OBRIGATORIA');
    const artFeeCents = dto.artOption === 'contratar' ? VALOR_CRIACAO_ARTE_CENTAVOS : 0;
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
    let clientName = dto.clientName?.trim() || 'Cliente';
    let whatsapp = dto.whatsapp;
    let address = dto.address;
    let document = dto.document;
    let customerId: number | null = dto.customerId ?? null;
    if (ehCliente) {
      const perfil = await this.extras?.users.buscarPorId(usuario.sub);
      clientName = perfil?.name ?? usuario.name;
      whatsapp = dto.whatsapp || perfil?.whatsapp || '';
      address = dto.address || perfil?.address || '';
      document = dto.document || perfil?.document || '';
      const cadastrado = await this.extras?.config.buscarClientePorUsuario(usuario.sub);
      customerId = cadastrado?.id ?? null;
      if (!cadastrado && this.extras) {
        const novo = await this.extras.config.criarCliente({
          userId: usuario.sub,
          name: clientName,
          whatsapp,
          address,
          document,
          birthDate: perfil?.birthDate ?? null,
          maritalStatus: perfil?.maritalStatus ?? null,
          personType: tipoPessoaPorDocumento(document),
          createdAt: agora(),
          updatedAt: agora(),
        });
        customerId = novo.id;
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
      const existente = (await this.extras.config.listarClientes()).find(
        (c) => !c.archivedAt && c.name === clientName && c.whatsapp === whatsapp,
      );
      if (existente) {
        customerId = existente.id;
      } else {
        const novo = await this.extras.config.criarCliente({
          name: clientName,
          whatsapp,
          address,
          document,
          birthDate: null,
          maritalStatus: null,
          personType: tipoPessoaPorDocumento(document),
          createdAt: agora(),
          updatedAt: agora(),
        });
        customerId = novo.id;
      }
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
    let pedido: PedidoRegistro;
    let pagamentosCriados: PagamentoRegistro[];
    if (this.orders.criarPedidoCompleto) {
      try {
        const gravado = await this.orders.criarPedidoCompleto(
          dadosPedido,
          itens,
          pagamentosIniciais,
        );
        pedido = gravado.pedido;
        pagamentosCriados = gravado.pagamentos;
      } catch (erro) {
        if (chaveIdempotencia && this.orders.buscarPorChaveIdempotencia) {
          const existente = await this.orders.buscarPorChaveIdempotencia(chaveIdempotencia);
          if (existente) return this.montarUm(existente);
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
      await this.orders.inserirItens(itens.map((i) => ({ ...i, orderId: pedido.id })));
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
    const dtoCriado = await this.montarUm(criado, pagamentosCriados);
    // E-mail (PDF do orçamento) + WhatsApp ao cliente; falha de envio
    // nunca derruba o pedido já registrado (fila V11, manual §31).
    await this.externas?.notificarPedidoRegistrado(dtoCriado);
    return dtoCriado;
  }

  async atualizar(usuario: TokenPayload, id: number, dto: AtualizarPedidoDto): Promise<PedidoDto> {
    if (!ehEquipe(usuario)) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const alteracoes: Record<string, unknown> = { updatedAt: agora() };
    // Rodada 2: trabalha numa projeção dos pagamentos e só grava
    // depois de todas as validações — PATCH recusado não confirma nem
    // estorna pagamento como efeito colateral.
    const pagamentosGravados = await this.pagamentosDoPedido(id);
    const pagamentosAntes = pagamentosGravados ?? this.pagamentosLegados(pedido);
    const pagamentosProjetados: PagamentoRegistro[] = pagamentosAntes.map((pagamento) => ({
      ...pagamento,
    }));
    let proximoIdTemporario = -1;
    const resumoProjetado = () => resumirPagamentos(pagamentosProjetados, pedido.totalCents);
    const confirmarPendentesProjetados = (limiteCents?: number) => {
      for (const pagamento of pagamentosProjetados) {
        if (limiteCents !== undefined && resumoProjetado().confirmedCents >= limiteCents) break;
        if (pagamento.status !== 'pendente') continue;
        pagamento.status = 'confirmado';
        pagamento.confirmedById = usuario.sub;
        pagamento.confirmedByName = usuario.name;
        pagamento.confirmedAt = agora();
        pagamento.updatedAt = pagamento.confirmedAt;
      }
    };

    // Entrega/retirada é validada pelo estado FINAL da edição, antes de
    // gravar qualquer campo: retirada exige ponto existente e ativo,
    // igual à criação. Assim, trocar só o tipo, só o ponto ou os dois
    // não deixa pedido de retirada sem ponto (ou com ponto desativado).
    if (dto.deliveryType !== undefined || dto.pickupPointId !== undefined) {
      const tipoDepois = dto.deliveryType ?? pedido.deliveryType;
      const pontoIdDepois =
        dto.pickupPointId !== undefined ? dto.pickupPointId : pedido.pickupPointId;
      if (tipoDepois === 'retirada') {
        const ponto = pontoIdDepois
          ? await this.extras?.config.buscarPontoRetirada(pontoIdDepois)
          : undefined;
        if (!ponto || ponto.active !== 1) {
          throw new BusinessRuleError('PONTO_RETIRADA_INVALIDO');
        }
        alteracoes.deliveryType = 'retirada';
        alteracoes.pickupPointId = ponto.id;
        alteracoes.pickupPointName = ponto.name;
      } else {
        // Entrega não carrega ponto de retirada antigo/informado: limpa
        // os dois campos para o orçamento não mostrar balcão errado.
        alteracoes.deliveryType = 'entrega';
        alteracoes.pickupPointId = null;
        alteracoes.pickupPointName = '';
      }
    }

    let aprovadoEmDepois: string | null = pedido.approvedAt;
    let confirmadoEmDepois: string | null = pedido.paymentConfirmedAt;
    let confirmouAgora = false;

    // Passo 8: produção e pagamento independentes. O campo legado
    // `status` continua aceito e é traduzido para o eixo certo;
    // productionStatus/paymentStatus podem vir juntos e vencem o
    // legado no eixo correspondente. Um eixo nunca apaga o outro.
    const eixosAntes = eixosDoPedido(pedido);
    let producaoDepois: StatusProducao = eixosAntes.productionStatus;
    let pagamentoDepois: StatusPagamento = eixosAntes.paymentStatus;
    let customDepois: number | null = pedido.customStatusId;
    let confirmacaoSolicitada: 'sinal' | 'final' | null = null;
    let pagamentoExplicito = false;
    let statusSolicitado = '';
    const mexeuPagamento =
      dto.entry1AmountCents !== undefined ||
      dto.entry2AmountCents !== undefined ||
      dto.entry1Method ||
      dto.entry2Method ||
      dto.entry1Installments ||
      dto.entry2Installments ||
      dto.singlePayment !== undefined ||
      typeof dto.paidOption === 'string';
    // Entradas legadas editadas pela equipe sincronizam as linhas
    // legacyEntry 1/2 de payments como CONFIRMADAS (equipe registrando
    // confirma); zerar uma entrada estorna a linha, sem apagar o
    // histórico. Pagamentos extras fora das entradas não são tocados.
    let entradasDepois: ReturnType<typeof montarDuasEntradas> | null = null;
    if (mexeuPagamento) {
      entradasDepois = montarDuasEntradas({
        totalCents: pedido.totalCents,
        paidOption: dto.paidOption ?? pedido.paidOption,
        entry1AmountCents: dto.entry1AmountCents ?? pedido.entry1AmountCents,
        entry2AmountCents: dto.entry2AmountCents ?? pedido.entry2AmountCents,
        entry1Method: dto.entry1Method || pedido.entry1Method || dto.paymentMethod || 'Pix',
        entry2Method: dto.entry2Method || pedido.entry2Method || dto.paymentMethod || 'Pix',
        entry1Installments: dto.entry1Installments ?? pedido.entry1Installments,
        entry2Installments: dto.entry2Installments ?? pedido.entry2Installments,
        singlePayment: dto.singlePayment,
      });
      for (const [indice, entrada] of [entradasDepois.entry1, entradasDepois.entry2].entries()) {
        const legado = indice + 1;
        const existente = pagamentosProjetados.find(
          (pagamento) => pagamento.legacyEntry === legado && pagamento.status !== 'estornado',
        );
        if (entrada.amountCents <= 0) {
          if (existente) {
            existente.status = 'estornado';
            existente.reversedById = usuario.sub;
            existente.reversedByName = usuario.name;
            existente.reversedAt = agora();
            existente.updatedAt = existente.reversedAt;
            existente.notes = `${existente.notes} Estornado ao zerar a ${legado}ª entrada.`.trim();
          }
          continue;
        }
        if (existente) {
          existente.amountCents = entrada.amountCents;
          existente.method = entrada.method || 'Pix';
          existente.installments = entrada.installments;
          existente.interestCents = entrada.interestCents;
          existente.status = 'confirmado';
          existente.origin = `entrada${legado}`;
          existente.confirmedById = existente.confirmedById ?? usuario.sub;
          existente.confirmedByName = existente.confirmedByName ?? usuario.name;
          existente.confirmedAt = existente.confirmedAt ?? agora();
          existente.updatedAt = agora();
        } else {
          pagamentosProjetados.push({
            id: proximoIdTemporario--,
            orderId: id,
            amountCents: entrada.amountCents,
            method: entrada.method || 'Pix',
            installments: entrada.installments,
            interestCents: entrada.interestCents,
            status: 'confirmado',
            origin: `entrada${legado}`,
            legacyEntry: legado,
            notes: `Pagamento registrado pela equipe na ${legado}ª entrada.`,
            createdById: usuario.sub,
            createdByName: usuario.name,
            confirmedById: usuario.sub,
            confirmedByName: usuario.name,
            confirmedAt: agora(),
            reversedById: null,
            reversedByName: null,
            reversedAt: null,
            createdAt: agora(),
            updatedAt: agora(),
          });
        }
      }
    }
    const sinalMinimoCents = Math.ceil(pedido.totalCents / 2);

    if (dto.status) {
      statusSolicitado = dto.status;
      if (dto.status.startsWith('custom:')) {
        const customId = Number(dto.status.replace('custom:', ''));
        if (!Number.isInteger(customId) || customId <= 0)
          throw new ValidationError(undefined, undefined, 'STATUS_INVALIDO');
        const statusPersonalizado = this.extras?.statuses
          ? await this.extras.statuses.buscarPorId(customId)
          : undefined;
        if (!statusPersonalizado) throw notFound('Status');
        customDepois = customId;
      } else if ((STATUS_FIXOS as readonly string[]).includes(dto.status)) {
        if (dto.status === 'pagamento_confirmado') {
          confirmacaoSolicitada = 'sinal';
          pagamentoDepois = 'pago_50';
          pagamentoExplicito = true;
        } else if (dto.status === 'pagamento_confirmado_final') {
          confirmacaoSolicitada = 'final';
          pagamentoDepois = 'pago';
          pagamentoExplicito = true;
        } else if (ehStatusPagamento(dto.status)) {
          pagamentoDepois = dto.status;
          pagamentoExplicito = true;
        } else if (ehStatusProducao(dto.status)) {
          producaoDepois = dto.status;
          customDepois = null;
        }
      } else {
        throw new ValidationError(undefined, undefined, 'STATUS_INVALIDO');
      }
    }
    if (dto.productionStatus) {
      producaoDepois = dto.productionStatus;
      customDepois = null;
      statusSolicitado = dto.productionStatus;
    }
    if (dto.paymentStatus) {
      pagamentoDepois = dto.paymentStatus;
      pagamentoExplicito = true;
      statusSolicitado = dto.paymentStatus;
    }

    const producaoSolicitada =
      dto.productionStatus ?? (dto.status && ehStatusProducao(dto.status) ? dto.status : undefined);
    const avancaFluxo =
      producaoSolicitada !== undefined &&
      [
        'arte_em_criacao',
        'arte_em_aprovacao',
        'arte_aprovada',
        'em_producao',
        'pronto',
        'entregue',
      ].includes(producaoSolicitada);
    // Confirmar é ato da equipe sobre os pagamentos pendentes: sinal
    // confirma pendentes até atingir 50%; final/entregue confirma
    // todos. Avançar arte/produção confirma o sinal informado.
    // Status de pagamento explícito também confirma pendentes até a
    // faixa pedida — nunca marca pago sem soma confirmada que sustente.
    if (confirmacaoSolicitada === 'sinal') confirmarPendentesProjetados(sinalMinimoCents);
    if (confirmacaoSolicitada === 'final' || producaoSolicitada === 'entregue')
      confirmarPendentesProjetados();
    if (avancaFluxo) confirmarPendentesProjetados(sinalMinimoCents);
    if (pagamentoExplicito && pagamentoDepois === 'pago_50')
      confirmarPendentesProjetados(sinalMinimoCents);
    if (pagamentoExplicito && pagamentoDepois === 'pago') confirmarPendentesProjetados();

    const resumoDepois = resumoProjetado();
    const sinalEfetivoDepois =
      pedido.totalCents > 0 && resumoDepois.confirmedCents * 2 >= pedido.totalCents;
    const totalEfetivoDepois =
      pedido.totalCents > 0 && resumoDepois.confirmedCents >= pedido.totalCents;
    const mexeuPagamentoOuStatus =
      mexeuPagamento || pagamentoExplicito || confirmacaoSolicitada !== null || avancaFluxo;
    if (mexeuPagamentoOuStatus) {
      const calculado = statusPagamentoPorConfirmado({
        totalCents: pedido.totalCents,
        confirmedCents: resumoDepois.confirmedCents,
        pendingCents: resumoDepois.pendingCents,
        statusAtual: eixosAntes.paymentStatus,
      });
      if (pagamentoExplicito && !confirmacaoSolicitada) {
        const ordem: StatusPagamento[] = [
          'aguardando_pagamento',
          'pagamento_pendente_aprovacao',
          'pago_50',
          'pago',
        ];
        if (ordem.indexOf(pagamentoDepois) < ordem.indexOf(calculado)) {
          throw new BusinessRuleError(
            'PAGAMENTO_NAO_CONFIRMADO',
            `O status de pagamento é calculado dos pagamentos confirmados (${rotuloStatusFixo(calculado)}). Para voltar, estorne o pagamento.`,
          );
        }
        if (ordem.indexOf(pagamentoDepois) > ordem.indexOf(calculado)) {
          throw new BusinessRuleError(
            'PAGAMENTO_NAO_CONFIRMADO',
            'Ainda não há pagamento confirmado suficiente para esse status. Registre/confirme o pagamento primeiro.',
          );
        }
        // Equipe pode marcar pendente de aprovação mesmo sem valor
        // (manual zerado aguardando conferência).
        pagamentoDepois =
          pagamentoDepois === 'pagamento_pendente_aprovacao' && calculado === 'aguardando_pagamento'
            ? 'pagamento_pendente_aprovacao'
            : calculado;
      } else {
        pagamentoDepois = calculado;
      }
      confirmadoEmDepois = sinalEfetivoDepois ? (pedido.paymentConfirmedAt ?? agora()) : null;
      confirmouAgora = Boolean(sinalEfetivoDepois && !pedido.paymentConfirmedAt);
      alteracoes.paymentConfirmedAt = confirmadoEmDepois;
      alteracoes.paymentConfirmedBy = sinalEfetivoDepois
        ? (pedido.paymentConfirmedBy ?? usuario.name)
        : null;
      alteracoes.paymentFinalConfirmedAt = totalEfetivoDepois
        ? (pedido.paymentFinalConfirmedAt ?? confirmadoEmDepois ?? agora())
        : null;
      alteracoes.paymentFinalConfirmedBy = totalEfetivoDepois
        ? (pedido.paymentFinalConfirmedBy ?? usuario.name)
        : null;
      alteracoes.depositPercent =
        pedido.totalCents > 0
          ? Math.round((resumoDepois.confirmedCents / pedido.totalCents) * 100)
          : 0;
      if (!sinalEfetivoDepois) alteracoes.dueDate = null;
    }
    if (confirmacaoSolicitada === 'sinal' && !sinalEfetivoDepois) {
      throw new BusinessRuleError('PAGAMENTO_NAO_CONFIRMADO');
    }
    if (confirmacaoSolicitada === 'final' && !totalEfetivoDepois) {
      throw new BusinessRuleError(
        'PAGAMENTO_NAO_CONFIRMADO',
        'O pagamento total ainda não consta. Registre o restante antes de confirmar o pagamento total.',
      );
    }
    if (producaoSolicitada === 'em_producao') {
      if (!pedido.approvedAt) throw new BusinessRuleError('ARTE_NAO_APROVADA');
      // Impressão só após mínimo de 50% CONFIRMADO.
      if (!sinalEfetivoDepois) throw new BusinessRuleError('PAGAMENTO_NAO_CONFIRMADO');
    }
    if (
      producaoDepois === 'arte_aprovada' &&
      (dto.status === 'arte_aprovada' || dto.productionStatus === 'arte_aprovada')
    ) {
      const temLayout = await this.orders.temArquivoDoTipo(id, 'layout_aprovacao');
      if (!podeAprovarArte(temLayout)) {
        throw new BusinessRuleError('ARTE_SEM_LAYOUT');
      }
      if (!pedido.approvedAt) {
        aprovadoEmDepois = agora();
        alteracoes.approvedBy = usuario.name;
        alteracoes.approvedAt = aprovadoEmDepois;
      }
    }
    // Prazo de produção: nasce quando arte aprovada + pagamento
    // confirmado coexistem, contando dias úteis da ÚLTIMA confirmação.
    // Confirmação nova depois da aprovação recalcula (o prazo só
    // começou a contar agora); aprovação nova, idem.
    const aprovouAgora = Boolean(aprovadoEmDepois && !pedido.approvedAt);
    if (aprovadoEmDepois && confirmadoEmDepois) {
      if (!pedido.dueDate || aprovouAgora || confirmouAgora) {
        const base = new Date(
          Math.max(
            new Date(aprovadoEmDepois).getTime(),
            new Date(confirmadoEmDepois ?? pedido.paymentConfirmedAt ?? aprovadoEmDepois).getTime(),
          ),
        );
        alteracoes.dueDate = dataPrevistaEntrega(pedido.productionDays ?? 7, base);
      }
    }
    if (typeof dto.dueDate === 'string' && dto.dueDate) {
      // Prazo manual só com arte aprovada + pagamento confirmado (ou
      // aprovando/confirmando neste mesmo PATCH, como ajuste fino).
      const podePrazo = Boolean(aprovadoEmDepois) && Boolean(confirmadoEmDepois);
      if (!podePrazo) {
        throw new BusinessRuleError('PRAZO_ANTES_ARTE_APROVADA');
      }
      alteracoes.dueDate = dto.dueDate;
    } else if (dto.dueDate === '' && estadoPrazo(pedido) === 'contando') {
      alteracoes.dueDate = null;
    }
    if (dto.paymentMethod) alteracoes.paymentMethod = dto.paymentMethod;
    if (typeof dto.paidOption === 'string') alteracoes.paidOption = dto.paidOption;
    if (typeof dto.depositPercent === 'number' && !mexeuPagamentoOuStatus)
      alteracoes.depositPercent = dto.depositPercent;
    // Restante recalculado só dos confirmados (p/ a notificação).
    const restanteAtualizado = mexeuPagamentoOuStatus ? resumoDepois.remainingCents : null;
    if (mexeuPagamento && entradasDepois) {
      const entradas = entradasDepois;
      alteracoes.entry1AmountCents = entradas.entry1.amountCents;
      alteracoes.entry1Method = entradas.entry1.method;
      alteracoes.entry1Installments = entradas.entry1.installments;
      alteracoes.entry1InterestCents = entradas.entry1.interestCents;
      alteracoes.entry2AmountCents = entradas.entry2.amountCents;
      alteracoes.entry2Method = entradas.entry2.method;
      alteracoes.entry2Installments = entradas.entry2.installments;
      alteracoes.entry2InterestCents = entradas.entry2.interestCents;
      alteracoes.interestCents = entradas.interestCents;
      alteracoes.amountDueCents = entradas.amountDueCents;
      alteracoes.paymentMethod = entradas.entry1.method || entradas.entry2.method;
      if (dto.singlePayment) alteracoes.paidOption = 'pago';
    }
    // Grava os dois eixos + projeção legada sempre que status ou
    // pagamento mexeram. Confirmação explícita mantém a etapa legada
    // própria (pagamento confirmado/final) sem apagar os eixos.
    const mexeuEixo =
      dto.status !== undefined ||
      dto.productionStatus !== undefined ||
      dto.paymentStatus !== undefined ||
      mexeuPagamento;
    if (mexeuEixo) {
      alteracoes.productionStatus = producaoDepois;
      alteracoes.paymentStatus = pagamentoDepois;
      alteracoes.customStatusId = customDepois;
      alteracoes.status =
        customDepois !== null && dto.status?.startsWith('custom:')
          ? pedido.status
          : confirmacaoSolicitada === 'final' &&
              producaoDepois !== 'entregue' &&
              producaoDepois !== 'cancelado'
            ? 'pagamento_confirmado_final'
            : confirmacaoSolicitada === 'sinal' &&
                !['em_producao', 'pronto', 'entregue', 'cancelado'].includes(producaoDepois)
              ? 'pagamento_confirmado'
              : pedido.status === 'pagamento_confirmado' &&
                  !['em_producao', 'pronto', 'entregue', 'cancelado'].includes(producaoDepois) &&
                  !dto.status &&
                  !dto.productionStatus &&
                  !dto.paymentStatus
                ? 'pagamento_confirmado'
                : pedido.status === 'pagamento_confirmado_final' &&
                    producaoDepois === 'pronto' &&
                    pagamentoDepois === 'pago' &&
                    !dto.status &&
                    !dto.productionStatus &&
                    !dto.paymentStatus
                  ? 'pagamento_confirmado_final'
                  : statusLegadoDosEixos(producaoDepois, pagamentoDepois);
    }
    if (typeof dto.notes === 'string') alteracoes.notes = dto.notes;
    if (typeof dto.address === 'string') alteracoes.address = dto.address;
    // Endereço estruturado: ausente não mexe, '' limpa (CEP já normalizado).
    if (typeof dto.cep === 'string') alteracoes.cep = dto.cep;
    if (typeof dto.addressNumber === 'string') alteracoes.addressNumber = dto.addressNumber;
    if (typeof dto.addressReference === 'string')
      alteracoes.addressReference = dto.addressReference;
    if (typeof dto.whatsapp === 'string') alteracoes.whatsapp = dto.whatsapp;

    // Grava só as diferenças da projeção de pagamentos, depois de
    // todas as validações acima.
    const pagamentosPorId = new Map(pagamentosAntes.map((pagamento) => [pagamento.id, pagamento]));
    for (const pagamento of pagamentosGravados === undefined ? [] : pagamentosProjetados) {
      if (pagamento.id < 0) {
        const { id: _temporario, ...dados } = pagamento;
        await this.orders.registrarPagamento?.(dados);
      } else if (JSON.stringify(pagamentosPorId.get(pagamento.id)) !== JSON.stringify(pagamento)) {
        const { id: pagamentoId, orderId: _pedidoId, ...dados } = pagamento;
        await this.orders.atualizarPagamento?.(pagamentoId, dados);
      }
    }
    const atualizado = await this.orders.atualizar(id, alteracoes);
    const depois = atualizado!;
    const carimbo = depois.updatedAt;
    // Toda mudança de eixo notifica os envolvidos, dizendo os dois
    // status (produção + pagamento) para um não esconder o outro.
    const eixosDepois = eixosDoPedido(depois);
    const mudouEixo =
      eixosDepois.productionStatus !== eixosAntes.productionStatus ||
      eixosDepois.paymentStatus !== eixosAntes.paymentStatus ||
      depois.customStatusId !== pedido.customStatusId ||
      depois.status !== pedido.status;
    if (mudouEixo && (dto.status || dto.productionStatus || dto.paymentStatus)) {
      const chave = statusSolicitado || depois.status;
      const tipo =
        chave === 'orcamento_enviado'
          ? 'orcamento'
          : chave === 'arte_em_aprovacao'
            ? 'arte_em_aprovacao'
            : chave === 'arte_em_criacao'
              ? 'arte_em_criacao'
              : chave === 'arte_aprovada'
                ? 'arte_aprovada'
                : chave === 'pagamento_pendente_aprovacao'
                  ? 'pagamento_pendente_aprovacao'
                  : chave === 'aguardando_pagamento'
                    ? 'aguardando_pagamento'
                    : chave === 'pedido_em_verificacao'
                      ? 'pedido_em_verificacao'
                      : chave === 'pagamento_confirmado' || chave === 'pagamento_confirmado_final'
                        ? 'pagamento_confirmado'
                        : chave === 'pago' || chave === 'pago_50'
                          ? 'pagamento'
                          : 'status_alterado';
      await this.notifications?.notificarPedido(usuario, depois, {
        tipo,
        titulo: `Pedido ${depois.code}: ${rotuloStatus(chave)}`,
        mensagem:
          `Produção: ${rotuloStatus(eixosDepois.productionStatus)} · ` +
          `Pagamento: ${rotuloStatus(eixosDepois.paymentStatus)} ` +
          `(antes: produção ${rotuloStatus(eixosAntes.productionStatus)}, ` +
          `pagamento ${rotuloStatus(eixosAntes.paymentStatus)}).`,
        dedupe: `status:${id}:${eixosDepois.productionStatus}:${eixosDepois.paymentStatus}:${depois.customStatusId ?? ''}:${carimbo}`,
      });
    }
    if (mexeuPagamento) {
      await this.notifications?.notificarPedido(usuario, depois, {
        tipo: 'pagamento',
        titulo: `Pagamento atualizado: ${depois.code}`,
        // Restante = o que falta pagar na retirada (remainingCents), não
        // o amountDueCents (que é o total + juros do pedido inteiro).
        mensagem: `Pago confirmado: ${formatarReais(resumoDepois.confirmedCents)}${resumoDepois.pendingCents > 0 ? `; aguardando confirmação: ${formatarReais(resumoDepois.pendingCents)}` : ''}. Falta pagar: ${formatarReais(restanteAtualizado ?? resumoDepois.remainingCents)}.`,
        dedupe: `pagamento:${id}:${carimbo}`,
      });
    }
    if (dto.deliveryType || dto.pickupPointId !== undefined) {
      await this.notifications?.notificarPedido(usuario, depois, {
        tipo: 'entrega_retirada',
        titulo: `Entrega/retirada do pedido ${depois.code}`,
        mensagem:
          depois.deliveryType === 'retirada'
            ? `Retirada em: ${depois.pickupPointName || 'ponto a definir'}.`
            : 'O pedido será entregue no endereço cadastrado.',
        dedupe: `entrega_retirada:${id}:${carimbo}`,
      });
    }
    const dtoDepois = await this.montarUm(
      depois,
      pagamentosGravados === undefined ? pagamentosProjetados : undefined,
    );
    // Cada atualização de eixo avisa o cliente por e-mail/WhatsApp,
    // com produção e pagamento no texto.
    if (mudouEixo && (dto.status || dto.productionStatus || dto.paymentStatus)) {
      await this.externas?.notificarStatusAlterado(
        dtoDepois,
        pedido.status,
        carimbo,
        dto.status?.startsWith('custom:')
          ? 'Status atualizado'
          : `${rotuloStatus(eixosDepois.productionStatus)} · ${rotuloStatus(eixosDepois.paymentStatus)}`,
      );
    }
    return dtoDepois;
  }

  /**
   * Aprova a arte só com layout anexado; registra quem aprovou e quando.
   * O pedido vai para 'arte_aprovada' (etapa própria do fluxo, antes da
   * produção) e é aqui que o prazo de entrega nasce: dias ÚTEIS de
   * produção (productionDays do pedido, padrão 7) a partir da aprovação.
   * Reaprovar mantém a aprovação e o prazo originais.
   */
  /**
   * Aprova a arte só com layout anexado; registra quem aprovou e quando.
   * O pedido vai para 'arte_aprovada' (etapa própria do fluxo, antes da
   * produção). O prazo de produção só conta com arte aprovada E
   * pagamento confirmado: aprovar com o sinal mínimo registrado
   * confirma o pagamento; sem sinal, o prazo fica aguardando a
   * confirmação (sem data enganosa). Reaprovar mantém os originais.
   */
  async aprovarArte(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    if (!ehEquipe(usuario)) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    this.exigirPedidoAberto(pedido, 'ter a arte aprovada de novo');
    const temLayout = await this.orders.temArquivoDoTipo(id, 'layout_aprovacao');
    if (!podeAprovarArte(temLayout)) {
      throw new BusinessRuleError('ARTE_SEM_LAYOUT');
    }
    const aprovadoEm = pedido.approvedAt ?? agora();
    // Aprovar a arte é ato da equipe: confirma pagamentos pendentes
    // até o sinal mínimo. Sem 50% confirmado, prazo não conta.
    const pagamentosAprovacao = await this.pagamentosDoPedido(id);
    if (pagamentosAprovacao) {
      let confirmado = resumirPagamentos(pagamentosAprovacao, pedido.totalCents).confirmedCents;
      for (const pagamento of pagamentosAprovacao) {
        if (confirmado * 2 >= pedido.totalCents) break;
        if (pagamento.status !== 'pendente') continue;
        const carimbo = agora();
        await this.orders.atualizarPagamento?.(pagamento.id, {
          status: 'confirmado',
          confirmedById: usuario.sub,
          confirmedByName: usuario.name,
          confirmedAt: carimbo,
          updatedAt: carimbo,
        });
        pagamento.status = 'confirmado';
        confirmado += pagamento.amountCents;
      }
    }
    const resumoAprovacao = this.resumoDosPagamentos(pedido, pagamentosAprovacao);
    const sinalMinimo =
      pedido.totalCents > 0 && resumoAprovacao.confirmedCents * 2 >= pedido.totalCents;
    const confirmadoEm = sinalMinimo ? (pedido.paymentConfirmedAt ?? agora()) : null;
    const contando = Boolean(confirmadoEm);
    const prazo = !contando
      ? null
      : pedido.approvedAt && pedido.dueDate && pedido.paymentConfirmedAt
        ? pedido.dueDate
        : dataPrevistaEntrega(
            pedido.productionDays ?? 7,
            new Date(
              Math.max(
                new Date(aprovadoEm).getTime(),
                new Date(confirmadoEm ?? aprovadoEm).getTime(),
              ),
            ),
          );
    const eixosAprovacao = eixosDoPedido(pedido);
    const pagamentoAprovacao = statusPagamentoPorConfirmado({
      totalCents: pedido.totalCents,
      confirmedCents: resumoAprovacao.confirmedCents,
      pendingCents: resumoAprovacao.pendingCents,
      statusAtual: eixosAprovacao.paymentStatus,
    });
    const atualizado = await this.orders.atualizar(id, {
      status: 'arte_aprovada',
      productionStatus: 'arte_aprovada',
      paymentStatus: pagamentoAprovacao,
      customStatusId: null,
      approvedBy: pedido.approvedBy ?? usuario.name,
      approvedAt: aprovadoEm,
      paymentConfirmedAt: confirmadoEm,
      paymentConfirmedBy: confirmadoEm ? (pedido.paymentConfirmedBy ?? usuario.name) : null,
      paymentFinalConfirmedAt:
        resumoAprovacao.confirmedCents >= pedido.totalCents
          ? (pedido.paymentFinalConfirmedAt ?? confirmadoEm)
          : null,
      paymentFinalConfirmedBy:
        resumoAprovacao.confirmedCents >= pedido.totalCents
          ? (pedido.paymentFinalConfirmedBy ?? usuario.name)
          : null,
      dueDate: prazo,
      updatedAt: agora(),
    });
    await this.notifications?.notificarPedido(usuario, atualizado!, {
      tipo: 'arte_aprovada',
      titulo: `Arte aprovada: ${atualizado!.code}`,
      mensagem: contando
        ? `Arte aprovada por ${usuario.name} e pagamento confirmado. O prazo de produção começou a contar: previsão para ${prazo}.`
        : `Arte aprovada por ${usuario.name}. ${AVISO_PRAZO_PRODUCAO} Falta confirmar o pagamento (mínimo de 50%).`,
      dedupe: `arte_aprovada:${id}:${atualizado!.approvedAt}`,
    });
    const dtoAprovado = await this.montarUm(atualizado!);
    if (eixosAprovacao.productionStatus !== 'arte_aprovada' || pedido.customStatusId !== null) {
      await this.externas?.notificarStatusAlterado(
        dtoAprovado,
        pedido.status,
        atualizado!.updatedAt,
        `Arte aprovada · ${rotuloStatus(pagamentoAprovacao)}`,
      );
    }
    return dtoAprovado;
  }

  async excluir(usuario: TokenPayload, id: number): Promise<void> {
    const pedido = await this.orders.buscarPorId(id);
    if (!pedido) throw notFound('Pedido');
    if (!podeExcluirPedido(usuario, pedido)) {
      throw new ForbiddenError(undefined, 'PEDIDO_NAO_PODE_EXCLUIR');
    }
    const arquivos = await this.orders.arquivosDoPedido(id);
    for (const arquivo of arquivos) await this.storage.delete(arquivo.r2Key);
    await this.orders.excluir(id);
  }

  /**
   * Exclusão em massa da seleção da lista (ex.: todos de um status).
   * Permissão é conferida pedido a pedido no servidor: admin exclui
   * qualquer status; atendente/designer com permissão só cancelado.
   * Quem não pode (ou já não existe) é PULADO e contado no retorno,
   * para a tela mostrar quantos foram e quantos não — sem derrubar
   * a exclusão dos demais.
   */
  async excluirEmLote(usuario: TokenPayload, dto: ExcluirPedidosLoteDto) {
    const ids = [...new Set(dto.ids)];
    const pedidos = await this.orders.buscarPorIds(ids);
    const porId = new Map(pedidos.map((p) => [p.id, p]));
    const excluidos: PedidoRegistro[] = [];
    const naoExcluidos: { id: number; codigo: string | null; motivo: string }[] = [];
    for (const id of ids) {
      const pedido = porId.get(id);
      if (!pedido) {
        naoExcluidos.push({ id, codigo: null, motivo: 'Pedido não encontrado (já excluído?).' });
      } else if (!podeExcluirPedido(usuario, pedido)) {
        naoExcluidos.push({
          id,
          codigo: pedido.code,
          motivo:
            usuario.role === 'cliente'
              ? 'Cliente não exclui pedido.'
              : 'Sem permissão: atendente/designer com permissão só exclui pedido cancelado.',
        });
      } else {
        excluidos.push(pedido);
      }
    }
    if (excluidos.length) {
      const arquivos = await this.orders.arquivosDosPedidos(excluidos.map((p) => p.id));
      for (const arquivo of arquivos) await this.storage.delete(arquivo.r2Key);
      await this.orders.excluirVarios(excluidos.map((p) => p.id));
      // Aviso p/ a equipe (sem link: o pedido não existe mais) —
      // falha ao notificar não derruba a exclusão já feita.
      await this.notifications?.notificarEquipe(usuario, {
        tipo: 'pedido_excluido',
        titulo: `${excluidos.length} pedido(s) excluído(s) em massa`,
        mensagem: `${usuario.name} excluiu: ${excluidos.map((p) => p.code).join(', ')}.`,
        dedupe: `exclusao_lote:${usuario.sub}:${excluidos.map((p) => p.id).join('-')}:${agora()}`,
      });
    }
    return {
      excluidos: excluidos.length,
      naoExcluidos: naoExcluidos.length,
      idsExcluidos: excluidos.map((p) => p.id),
      detalhesNaoExcluidos: naoExcluidos,
    };
  }

  async anexarArquivo(usuario: TokenPayload, id: number, kind: TipoArquivoPedido, arquivo: File) {
    // Cliente envia a arte (layout) e o comprovante do próprio pedido;
    // arquivo de produção continua sendo só da equipe.
    if (!ehEquipe(usuario) && kind === 'producao') throw forbidden();
    const pedidoArquivo = await this.buscarAcessivel(usuario, id);
    if (arquivo.size > 25 * 1024 * 1024) {
      throw new BusinessRuleError(
        'CORPO_MUITO_GRANDE',
        'Arquivo maior que 25 MB. Envie uma versão menor ou fale com a CardGraf.',
      );
    }
    const chave = `pedidos/${id}/${kind}-${crypto.randomUUID()}-${arquivo.name}`;
    await this.storage.put(chave, arquivo.stream(), arquivo.type || 'application/octet-stream');
    const registro = await this.orders.registrarArquivo({
      orderId: id,
      kind,
      r2Key: chave,
      fileName: arquivo.name,
      contentType: arquivo.type || 'application/octet-stream',
      sizeBytes: arquivo.size,
      uploadedBy: usuario.name,
      createdAt: agora(),
    });
    await this.notifications?.notificarPedido(usuario, pedidoArquivo, {
      tipo: kind === 'comprovante' ? 'pagamento' : 'arquivo',
      titulo:
        kind === 'layout_aprovacao'
          ? `Layout da arte enviado: ${pedidoArquivo.code}`
          : kind === 'comprovante'
            ? `Comprovante enviado: ${pedidoArquivo.code}`
            : `Arquivo enviado: ${pedidoArquivo.code}`,
      mensagem: `${arquivo.name} foi anexado ao pedido.`,
      dedupe: `arquivo:${registro.id}`,
    });
    return arquivoDto(registro);
  }

  async baixarArquivo(usuario: TokenPayload, id: number, fileId: number) {
    await this.buscarAcessivel(usuario, id);
    const arquivo = await this.orders.buscarArquivo(id, fileId);
    if (!arquivo) throw notFound('Arquivo');
    const objeto = await this.storage.get(arquivo.r2Key);
    if (!objeto) throw notFound('Arquivo');
    return { ...objeto, contentType: arquivo.contentType, fileName: arquivo.fileName };
  }

  async excluirArquivo(usuario: TokenPayload, id: number, fileId: number): Promise<void> {
    if (!ehEquipe(usuario)) throw forbidden();
    await this.buscarAcessivel(usuario, id);
    const arquivo = await this.orders.buscarArquivo(id, fileId);
    if (!arquivo) throw notFound('Arquivo');
    await this.storage.delete(arquivo.r2Key);
    await this.orders.excluirArquivo(fileId);
  }

  /** Contratar criação de arte (R$ 40) num pedido já criado, uma única vez. */
  async contratarArte(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    const pedido = await this.buscarAcessivel(usuario, id);
    this.exigirPedidoAberto(pedido, 'contratar criação de arte');
    if (pedido.artFeeCents > 0) return this.montarUm(pedido);
    const totalCents = pedido.totalCents + VALOR_CRIACAO_ARTE_CENTAVOS;
    // Passo 7: contratar a arte NÃO é pagamento. A 1ª entrada (o que já
    // foi pago) fica exatamente como estava — nunca recalculada a partir
    // de 'pago'/'pago_50' sobre o total novo, o que marcava a arte como
    // paga sem pagamento. Os R$ 40,00 entram inteiros no falta pagar:
    // inteiros no falta pagar (total novo − pagamentos confirmados),
    // sem somar em nenhuma entrada/pagamento. Por isso a opção
    // travada deixa de valer e o pedido volta ao modo manual ('').
    const entradas = montarDuasEntradas({
      totalCents,
      paidOption: '',
      entry1AmountCents: pedido.entry1AmountCents,
      entry2AmountCents: pedido.entry2AmountCents,
      entry1Method: pedido.entry1Method || 'Pix',
      entry2Method: pedido.entry2Method || pedido.entry1Method || 'Pix',
      entry1Installments: pedido.entry1Installments,
      entry2Installments: pedido.entry2Installments,
    });
    // Contratar a criação (também em pedido já criado) leva o pedido a
    // "Pedido em verificação" — etapa 4 do fluxo com arte, independente
    // do valor pago. Pedido já com arte aprovada não volta de etapa.
    const eixosArte = eixosDoPedido(pedido);
    const novaProducao: StatusProducao = pedido.approvedAt
      ? eixosArte.productionStatus
      : 'pedido_em_verificacao';
    // Pagamento recalculado sobre o total novo, sem marcar a arte como
    // paga: pago 50% pode virar pendente se a entrada ficou abaixo do
    // sinal do total novo; pago pode virar pago 50%.
    const pagamentosArte = await this.pagamentosDoPedido(id);
    const resumoArte = this.resumoDosPagamentos(pedido, pagamentosArte, totalCents);
    const novoPagamento = statusPagamentoPorConfirmado({
      totalCents,
      confirmedCents: resumoArte.confirmedCents,
      pendingCents: resumoArte.pendingCents,
      manualZeradoPendente: true,
    });
    const novoStatus = pedido.approvedAt
      ? statusLegadoDosEixos(novaProducao, novoPagamento)
      : 'pedido_em_verificacao';
    const atualizado = await this.orders.atualizar(id, {
      totalCents,
      status: novoStatus,
      productionStatus: novaProducao,
      paymentStatus: novoPagamento,
      customStatusId: pedido.approvedAt ? pedido.customStatusId : null,
      artOption: 'contratar',
      paidOption: '',
      artFeeCents: VALOR_CRIACAO_ARTE_CENTAVOS,
      entry1AmountCents: entradas.entry1.amountCents,
      entry1Method: entradas.entry1.method,
      entry1InterestCents: entradas.entry1.interestCents,
      entry2AmountCents: entradas.entry2.amountCents,
      entry2Method: entradas.entry2.method,
      entry2InterestCents: entradas.entry2.interestCents,
      interestCents: entradas.interestCents,
      amountDueCents: entradas.amountDueCents,
      depositPercent:
        totalCents > 0 ? Math.round((resumoArte.confirmedCents / totalCents) * 100) : 0,
      // Carimbos acompanham a soma confirmada sobre o total novo.
      paymentConfirmedAt:
        resumoArte.confirmedCents * 2 >= totalCents ? pedido.paymentConfirmedAt : null,
      paymentConfirmedBy:
        resumoArte.confirmedCents * 2 >= totalCents ? pedido.paymentConfirmedBy : null,
      paymentFinalConfirmedAt:
        resumoArte.confirmedCents >= totalCents ? pedido.paymentFinalConfirmedAt : null,
      paymentFinalConfirmedBy:
        resumoArte.confirmedCents >= totalCents ? pedido.paymentFinalConfirmedBy : null,
      dueDate: resumoArte.confirmedCents * 2 >= totalCents ? pedido.dueDate : null,
      updatedAt: agora(),
    });
    const criadoEmBruto = new Date(pedido.createdAt);
    const criadoEm = Number.isNaN(criadoEmBruto.getTime()) ? new Date() : criadoEmBruto;
    if (novoStatus === 'pedido_em_verificacao') {
      await this.notifications?.notificarPedido(usuario, atualizado!, {
        tipo: 'pedido_em_verificacao',
        titulo: `Pedido em verificação: ${atualizado!.code}`,
        mensagem: `Criação de arte contratada: o pedido entra em verificação (independente do valor pago); o designer entra em contato até ${dataPrevistaEntrega(1, criadoEm)} (1 dia útil) e a arte fica para aprovação até ${dataPrevistaEntrega(4, criadoEm)} (4 dias úteis).`,
        dedupe: `pedido_em_verificacao:${id}:arte`,
      });
    }
    const dtoContratado = await this.montarUm(atualizado!);
    if (novaProducao !== eixosArte.productionStatus || novoPagamento !== eixosArte.paymentStatus) {
      await this.externas?.notificarStatusAlterado(
        dtoContratado,
        pedido.status,
        atualizado!.updatedAt,
        `${rotuloStatus(novaProducao)} · ${rotuloStatus(novoPagamento)}`,
      );
    }
    return dtoContratado;
  }

  /** Histórico de pagamentos do pedido (tela da Rodada 3). */
  async listarPagamentos(usuario: TokenPayload, id: number) {
    const pedido = await this.buscarAcessivel(usuario, id);
    const pagamentos = (await this.pagamentosDoPedido(id)) ?? [];
    const resumo = this.resumoDosPagamentos(pedido, pagamentos);
    return {
      payments: pagamentos.map(pagamentoDto),
      paidCents: resumo.confirmedCents,
      pendingPaymentCents: resumo.pendingCents,
      remainingCents: resumo.remainingCents,
      paymentStatus: eixosDoPedido(pedido).paymentStatus,
    };
  }

  /**
   * Registra um pagamento (várias parcelas/formas no mesmo pedido).
   * Cliente informa e fica PENDENTE até a equipe confirmar; equipe
   * registra já CONFIRMADO. Só confirmado abate o falta pagar.
   */
  async registrarPagamento(usuario: TokenPayload, id: number, dto: RegistrarPagamentoDto) {
    const pedido = await this.buscarAcessivel(usuario, id);
    const eixosAntes = eixosDoPedido(pedido);
    if (eixosAntes.productionStatus === 'cancelado') {
      throw new BusinessRuleError(
        'PEDIDO_ENCERRADO',
        'Este pedido foi cancelado e não recebe pagamento novo.',
      );
    }
    const ehCliente = usuario.role === 'cliente';
    if (ehCliente && dto.method.toLowerCase() === 'a combinar') {
      throw badRequest('Escolha uma forma de pagamento (não pode ser "a combinar").');
    }
    const pagamentos = (await this.pagamentosDoPedido(id)) ?? [];
    const resumo = resumirPagamentos(pagamentos, pedido.totalCents);
    const teto = pedido.totalCents - resumo.confirmedCents - resumo.pendingCents;
    if (dto.amountCents <= 0 || dto.amountCents > teto) {
      throw new BusinessRuleError('PAGAMENTO_VALOR_INVALIDO');
    }
    const sim = ehCartaoCredito(dto.method)
      ? simularParcelas(dto.amountCents, dto.installments)
      : { parcelas: 1, jurosCents: 0 };
    const carimbo = agora();
    const pagamento = await this.orders.registrarPagamento?.({
      orderId: id,
      amountCents: dto.amountCents,
      method: dto.method,
      installments: sim.parcelas,
      interestCents: sim.jurosCents,
      status: ehCliente ? 'pendente' : 'confirmado',
      origin: ehCliente ? 'cliente' : 'equipe',
      legacyEntry: null,
      notes: dto.notes,
      createdById: usuario.sub,
      createdByName: usuario.name,
      confirmedById: ehCliente ? null : usuario.sub,
      confirmedByName: ehCliente ? null : usuario.name,
      confirmedAt: ehCliente ? null : carimbo,
      createdAt: carimbo,
      updatedAt: carimbo,
    });
    if (!pagamento) throw new BusinessRuleError('ERRO_INTERNO');
    const { pedido: atualizado, resumo: resumoDepois } = await this.sincronizarPagamentoDoPedido(
      pedido,
      usuario,
    );
    await this.notifications?.notificarPedido(usuario, atualizado, {
      tipo: 'pagamento',
      titulo: ehCliente
        ? `Pagamento informado: ${atualizado.code}`
        : `Pagamento confirmado: ${atualizado.code}`,
      mensagem: ehCliente
        ? `${usuario.name} informou ${formatarReais(dto.amountCents)} (${dto.method}); aguardando confirmação da equipe. Falta pagar ${formatarReais(resumoDepois.remainingCents)}.`
        : `${formatarReais(dto.amountCents)} (${dto.method}) confirmado. Falta pagar ${formatarReais(resumoDepois.remainingCents)}.`,
      dedupe: `pagamento:${id}:${pagamento.id}:${pagamento.status}`,
    });
    const dtoPedido = await this.montarUm(atualizado);
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.externas?.notificarStatusAlterado(
        dtoPedido,
        pedido.status,
        atualizado.updatedAt,
        `${rotuloStatus(eixosAntes.productionStatus)} · ${rotuloStatus(eixosDoPedido(atualizado).paymentStatus)}`,
      );
    }
    return { payment: pagamentoDto(pagamento), order: dtoPedido };
  }

  /** Equipe confirma um pagamento informado (pendente -> confirmado). */
  async confirmarPagamento(usuario: TokenPayload, id: number, paymentId: number) {
    if (!ehEquipe(usuario)) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const eixosAntes = eixosDoPedido(pedido);
    if (eixosAntes.productionStatus === 'cancelado') {
      throw new BusinessRuleError(
        'PEDIDO_ENCERRADO',
        'Este pedido foi cancelado e não recebe confirmação de pagamento.',
      );
    }
    const pagamento = await this.orders.buscarPagamento?.(id, paymentId);
    if (!pagamento) {
      throw new BusinessRuleError('PAGAMENTO_NAO_ENCONTRADO');
    }
    if (pagamento.status === 'confirmado') throw new BusinessRuleError('PAGAMENTO_JA_CONFIRMADO');
    if (pagamento.status === 'estornado') throw new BusinessRuleError('PAGAMENTO_JA_ESTORNADO');
    const carimbo = agora();
    const confirmado = await this.orders.atualizarPagamento?.(paymentId, {
      status: 'confirmado',
      confirmedById: usuario.sub,
      confirmedByName: usuario.name,
      confirmedAt: carimbo,
      updatedAt: carimbo,
    });
    const { pedido: atualizado, resumo } = await this.sincronizarPagamentoDoPedido(pedido, usuario);
    await this.notifications?.notificarPedido(usuario, atualizado, {
      tipo: 'pagamento_confirmado',
      titulo: `Pagamento confirmado: ${atualizado.code}`,
      mensagem: `${formatarReais(pagamento.amountCents)} (${pagamento.method}) confirmado por ${usuario.name}. Falta pagar ${formatarReais(resumo.remainingCents)}.`,
      dedupe: `pagamento:${id}:${paymentId}:confirmado`,
    });
    const dtoPedido = await this.montarUm(atualizado);
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.externas?.notificarStatusAlterado(
        dtoPedido,
        pedido.status,
        atualizado.updatedAt,
        `${rotuloStatus(eixosAntes.productionStatus)} · ${rotuloStatus(eixosDoPedido(atualizado).paymentStatus)}`,
      );
    }
    return { payment: pagamentoDto(confirmado ?? pagamento), order: dtoPedido };
  }

  /**
   * Equipe estorna confirmado ou RECUSA pendente informado pelo
   * cliente (Passo 8, Rodada 3): nos dois casos sai da conta e o
   * histórico fica; recusado é o estornado que nunca foi confirmado.
   */
  async estornarPagamento(
    usuario: TokenPayload,
    id: number,
    paymentId: number,
    dto: EstornarPagamentoDto,
  ) {
    if (!ehEquipe(usuario)) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const eixosAntes = eixosDoPedido(pedido);
    const pagamento = await this.orders.buscarPagamento?.(id, paymentId);
    if (!pagamento) throw new BusinessRuleError('PAGAMENTO_NAO_ENCONTRADO');
    if (pagamento.status === 'estornado') throw new BusinessRuleError('PAGAMENTO_JA_ESTORNADO');
    const recusando = pagamento.status === 'pendente';
    const carimbo = agora();
    const estornado = await this.orders.atualizarPagamento?.(paymentId, {
      status: 'estornado',
      reversedById: usuario.sub,
      reversedByName: usuario.name,
      reversedAt: carimbo,
      notes: dto.notes
        ? `${pagamento.notes} ${recusando ? 'Recusa' : 'Estorno'}: ${dto.notes}`.trim()
        : pagamento.notes,
      updatedAt: carimbo,
    });
    const { pedido: atualizado, resumo } = await this.sincronizarPagamentoDoPedido(
      pedido,
      usuario,
      {
        manualZeradoPendente: eixosAntes.paymentStatus === 'pagamento_pendente_aprovacao',
      },
    );
    await this.notifications?.notificarPedido(usuario, atualizado, {
      tipo: 'pagamento',
      titulo: recusando
        ? `Pagamento informado recusado: ${atualizado.code}`
        : `Pagamento estornado: ${atualizado.code}`,
      mensagem: recusando
        ? `${formatarReais(pagamento.amountCents)} (${pagamento.method}) informado não foi confirmado pela equipe. Falta pagar ${formatarReais(resumo.remainingCents)}.`
        : `${formatarReais(pagamento.amountCents)} (${pagamento.method}) estornado por ${usuario.name}. Falta pagar ${formatarReais(resumo.remainingCents)}.`,
      dedupe: `pagamento:${id}:${paymentId}:${recusando ? 'recusado' : 'estornado'}`,
    });
    const dtoPedido = await this.montarUm(atualizado);
    if (eixosDoPedido(atualizado).paymentStatus !== eixosAntes.paymentStatus) {
      await this.externas?.notificarStatusAlterado(
        dtoPedido,
        pedido.status,
        atualizado.updatedAt,
        `${rotuloStatus(eixosAntes.productionStatus)} · ${rotuloStatus(eixosDoPedido(atualizado).paymentStatus)}`,
      );
    }
    return { payment: pagamentoDto(estornado ?? pagamento), order: dtoPedido };
  }

  async clientes(usuario: TokenPayload) {
    if (!ehEquipe(usuario)) throw forbidden();
    const agregados = await this.orders.agregacaoPorCliente();
    return agregados.map((a) => ({
      // Ids para a tela abrir os pedidos do cliente ao clicar nele.
      customerId: a.customerId,
      clientUserId: a.clientUserId,
      name: a.clientName,
      whatsapp: a.whatsapp,
      orders: a.orders,
      totalCents: a.totalCents,
      receivableCents: a.receivableCents,
      lastOrderAt: a.lastOrderAt,
    }));
  }

  async resumo(usuario: TokenPayload) {
    if (!ehEquipe(usuario)) throw forbidden();
    return this.orders.resumoAgregado(hojeISO());
  }
}
