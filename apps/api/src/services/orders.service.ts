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
  valorAReceberCentavos,
} from '../domain/pricing';
import {
  VALOR_CRIACAO_ARTE_CENTAVOS,
  clientePagouSinalMinimo,
  dataPrevistaEntrega,
  montarDuasEntradas,
  prazoProducaoDias,
  tipoPessoaPorDocumento,
} from '../domain/pagamento';
import type { ConfigRepository } from '../repositories/config.repository';
import type { UsersRepository } from '../repositories/users.repository';
import { parseVariations } from '../dto/products.dto';
import { STATUS_FIXOS, statusEfetivo } from '../domain/status';
import type { OrdersRepository, PedidoRegistro } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import {
  arquivoDto,
  pedidoDto,
  type AtualizarPedidoDto,
  type CriarPedidoDto,
  type ListarPedidosQuery,
  type PedidoDto,
  type TipoArquivoPedido,
} from '../dto/orders.dto';
import { produtoDto } from '../dto/products.dto';

const agora = () => new Date().toISOString();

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
    private extras?: { config: ConfigRepository; users: UsersRepository },
  ) {}

  /** Monta DTOs de vários pedidos com 2 consultas em lote (sem N+1). */
  private async montarVarios(pedidos: PedidoRegistro[]): Promise<PedidoDto[]> {
    const ids = pedidos.map((p) => p.id);
    const [itens, arquivos] = await Promise.all([
      this.orders.itensDosPedidos(ids),
      this.orders.arquivosDosPedidos(ids),
    ]);
    return pedidos.map((pedido) =>
      pedidoDto(
        pedido,
        itens.filter((i) => i.orderId === pedido.id),
        arquivos.filter((a) => a.orderId === pedido.id),
      ),
    );
  }

  private async montarUm(pedido: PedidoRegistro): Promise<PedidoDto> {
    return (await this.montarVarios([pedido]))[0];
  }

  private async buscarAcessivel(usuario: TokenPayload, id: number): Promise<PedidoRegistro> {
    const pedido = await this.orders.buscarPorId(id);
    if (!pedido) throw notFound('Pedido');
    if (!podeAcessarPedido(usuario, pedido)) throw forbidden('Você não tem acesso a esse pedido.');
    return pedido;
  }

  async listar(usuario: TokenPayload, query: ListarPedidosQuery) {
    // Filtro por status efetivo (inclui "atrasado"/personalizado) é calculado
    // na aplicação; buscamos uma janela ampla e paginamos o resultado.
    const filtroStatus = query.status;
    const { pedidos, total } = await this.orders.listar({
      clientUserId: usuario.role === 'cliente' ? usuario.sub : undefined,
      busca: query.busca || undefined,
      limit: filtroStatus ? 1000 : query.limit,
      offset: filtroStatus ? 0 : (query.page - 1) * query.limit,
    });
    let montados = await this.montarVarios(pedidos);
    let totalFinal = total;
    if (filtroStatus) {
      montados = montados.filter((p) => p.effectiveStatus === filtroStatus);
      totalFinal = montados.length;
      montados = montados.slice((query.page - 1) * query.limit, query.page * query.limit);
    }
    return { pedidos: montados, meta: metaPaginacao(query, totalFinal) };
  }

  async obter(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    return this.montarUm(await this.buscarAcessivel(usuario, id));
  }

  async criar(usuario: TokenPayload, dto: CriarPedidoDto): Promise<PedidoDto> {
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
      const produto = produtoDto(registro);
      const variacao = parseVariations(registro.variations).find(
        (v) =>
          v.id === item.variationId || (item.variationLabel && v.label === item.variationLabel),
      );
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

    // Cliente: sem "a combinar" e só finaliza pagando 50% na 1ª entrada.
    const forma1 = dto.entry1Method || dto.paymentMethod || 'Pix';
    const forma2 = dto.entry2Method || forma1;
    if (ehCliente && [forma1, forma2].some((f) => f.toLowerCase() === 'a combinar')) {
      throw badRequest('Escolha uma forma de pagamento (não pode ser "a combinar").');
    }
    const entradas = montarDuasEntradas({
      totalCents,
      paidOption: ehCliente && !dto.paidOption ? 'pago_50' : dto.paidOption,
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
      clientName = dto.clientName?.trim() || cadastrado.name;
      whatsapp = dto.whatsapp || cadastrado.whatsapp;
      address = dto.address || cadastrado.address;
      document = dto.document || cadastrado.document;
    } else if (this.extras) {
      // Novo cliente da equipe já fica cadastrado para selecionar depois.
      const existente = (await this.extras.config.listarClientes()).find(
        (c) => c.name === clientName && c.whatsapp === whatsapp,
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

    const pedido = await this.orders.criar({
      code: `TMP-${Date.now()}`,
      clientUserId: ehCliente ? usuario.sub : null,
      customerId,
      clientName,
      whatsapp,
      address: dto.deliveryType === 'retirada' ? address : address,
      document,
      paymentMethod: entradas.entry1.method || entradas.entry2.method || forma1,
      status: 'arte_em_aprovacao', // todo pedido nasce aguardando aprovação da arte
      subtotalCents: calculado.subtotalCents,
      discountCents: calculado.discountCents,
      totalCents,
      depositPercent: entradas.depositPercent,
      paidOption:
        entradas.entry1.amountCents >= totalCents && totalCents > 0
          ? 'pago'
          : entradas.entry1.amountCents > 0
            ? 'pago_50'
            : '',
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
      // Cliente não seleciona prazo: vem do produto/variação. Equipe pode ajustar.
      dueDate: !ehCliente && dto.dueDate ? dto.dueDate : dataPrevistaEntrega(maiorPrazo),
      notes: dto.notes,
      attendantId: ehCliente ? null : usuario.sub,
      attendantName: ehCliente ? '' : usuario.name,
      createdAt: agora(),
      updatedAt: agora(),
    });
    const codigo = `CG-${String(pedido.id).padStart(4, '0')}`;
    await this.orders.atualizar(pedido.id, { code: codigo });
    await this.orders.inserirItens(itens.map((i) => ({ ...i, orderId: pedido.id })));
    return this.montarUm({ ...pedido, code: codigo });
  }

  async atualizar(usuario: TokenPayload, id: number, dto: AtualizarPedidoDto): Promise<PedidoDto> {
    if (!ehEquipe(usuario)) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    const alteracoes: Record<string, unknown> = { updatedAt: agora() };

    if (dto.status) {
      if (dto.status.startsWith('custom:')) {
        const customId = Number(dto.status.replace('custom:', ''));
        if (!Number.isInteger(customId) || customId <= 0)
          throw new ValidationError(undefined, undefined, 'STATUS_INVALIDO');
        alteracoes.customStatusId = customId;
      } else if ((STATUS_FIXOS as readonly string[]).includes(dto.status)) {
        // Trava: ir para produção exige arte aprovada (com layout anexado).
        if (dto.status === 'em_producao' && !pedido.approvedAt) {
          throw new BusinessRuleError('ARTE_NAO_APROVADA');
        }
        alteracoes.status = dto.status;
        alteracoes.customStatusId = null;
      } else {
        throw new ValidationError(undefined, undefined, 'STATUS_INVALIDO');
      }
    }
    if (typeof dto.dueDate === 'string') alteracoes.dueDate = dto.dueDate || null;
    if (dto.paymentMethod) alteracoes.paymentMethod = dto.paymentMethod;
    if (typeof dto.paidOption === 'string') alteracoes.paidOption = dto.paidOption;
    if (typeof dto.depositPercent === 'number') alteracoes.depositPercent = dto.depositPercent;
    const mexeuPagamento =
      dto.entry1AmountCents !== undefined ||
      dto.entry2AmountCents !== undefined ||
      dto.entry1Method ||
      dto.entry2Method ||
      dto.entry1Installments ||
      dto.entry2Installments ||
      dto.singlePayment !== undefined ||
      typeof dto.paidOption === 'string';
    if (mexeuPagamento) {
      const entradas = montarDuasEntradas({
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
      alteracoes.depositPercent = entradas.depositPercent;
      alteracoes.paymentMethod = entradas.entry1.method || entradas.entry2.method;
    }
    if (dto.deliveryType) alteracoes.deliveryType = dto.deliveryType;
    if (dto.pickupPointId !== undefined) {
      alteracoes.pickupPointId = dto.pickupPointId;
      const ponto = dto.pickupPointId
        ? await this.extras?.config.buscarPontoRetirada(dto.pickupPointId)
        : undefined;
      alteracoes.pickupPointName = ponto?.name ?? '';
    }
    if (typeof dto.notes === 'string') alteracoes.notes = dto.notes;
    if (typeof dto.address === 'string') alteracoes.address = dto.address;
    if (typeof dto.whatsapp === 'string') alteracoes.whatsapp = dto.whatsapp;

    const atualizado = await this.orders.atualizar(id, alteracoes);
    return this.montarUm(atualizado!);
  }

  /** Aprova a arte só com layout anexado; registra quem aprovou e quando. */
  async aprovarArte(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    if (!ehEquipe(usuario)) throw forbidden();
    await this.buscarAcessivel(usuario, id);
    const temLayout = await this.orders.temArquivoDoTipo(id, 'layout_aprovacao');
    if (!podeAprovarArte(temLayout)) {
      throw new BusinessRuleError('ARTE_SEM_LAYOUT');
    }
    const atualizado = await this.orders.atualizar(id, {
      status: 'em_producao',
      customStatusId: null,
      approvedBy: usuario.name,
      approvedAt: agora(),
      updatedAt: agora(),
    });
    return this.montarUm(atualizado!);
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

  async anexarArquivo(usuario: TokenPayload, id: number, kind: TipoArquivoPedido, arquivo: File) {
    // Cliente envia a arte (layout) e o comprovante do próprio pedido;
    // arquivo de produção continua sendo só da equipe.
    if (!ehEquipe(usuario) && kind === 'producao') throw forbidden();
    await this.buscarAcessivel(usuario, id);
    const chave = `pedidos/${id}/${kind}-${Date.now()}-${arquivo.name}`;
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
    if (pedido.artFeeCents > 0) return this.montarUm(pedido);
    const totalCents = pedido.totalCents + VALOR_CRIACAO_ARTE_CENTAVOS;
    const entradas = montarDuasEntradas({
      totalCents,
      paidOption: pedido.paidOption,
      entry1AmountCents:
        pedido.entry1AmountCents > 0
          ? pedido.entry1AmountCents + Math.round(VALOR_CRIACAO_ARTE_CENTAVOS / 2)
          : 0,
      entry1Method: pedido.entry1Method || 'Pix',
      entry2Method: pedido.entry2Method || pedido.entry1Method || 'Pix',
      entry1Installments: pedido.entry1Installments,
      entry2Installments: pedido.entry2Installments,
    });
    const atualizado = await this.orders.atualizar(id, {
      totalCents,
      artOption: 'contratar',
      artFeeCents: VALOR_CRIACAO_ARTE_CENTAVOS,
      entry1AmountCents: entradas.entry1.amountCents,
      entry1Method: entradas.entry1.method,
      entry1InterestCents: entradas.entry1.interestCents,
      entry2AmountCents: entradas.entry2.amountCents,
      entry2Method: entradas.entry2.method,
      entry2InterestCents: entradas.entry2.interestCents,
      interestCents: entradas.interestCents,
      amountDueCents: entradas.amountDueCents,
      depositPercent: entradas.depositPercent,
      updatedAt: agora(),
    });
    return this.montarUm(atualizado!);
  }

  async clientes(usuario: TokenPayload) {
    if (!ehEquipe(usuario)) throw forbidden();
    const pedidos = await this.orders.listarTodos();
    const mapa = new Map<
      string,
      {
        name: string;
        whatsapp: string;
        orders: number;
        totalCents: number;
        receivableCents: number;
        lastOrderAt: string;
      }
    >();
    for (const p of pedidos) {
      const chave = `${p.clientName}|${p.whatsapp}`;
      const atual = mapa.get(chave) ?? {
        name: p.clientName,
        whatsapp: p.whatsapp,
        orders: 0,
        totalCents: 0,
        receivableCents: 0,
        lastOrderAt: p.createdAt,
      };
      atual.orders += 1;
      atual.totalCents += p.totalCents;
      if (p.status !== 'cancelado') {
        atual.receivableCents += valorAReceberCentavos(p);
      }
      mapa.set(chave, atual);
    }
    return [...mapa.values()];
  }

  async resumo(usuario: TokenPayload) {
    if (!ehEquipe(usuario)) throw forbidden();
    const pedidos = await this.orders.listarTodos();
    const byStatus: Record<string, number> = {};
    let totalSoldCents = 0;
    let receivableCents = 0;
    let overdue = 0;
    for (const p of pedidos) {
      const efetivo = statusEfetivo(p);
      byStatus[efetivo] = (byStatus[efetivo] ?? 0) + 1;
      if (efetivo === 'atrasado') overdue += 1;
      if (p.status !== 'cancelado') {
        totalSoldCents += p.totalCents;
        receivableCents += valorAReceberCentavos(p);
      }
    }
    return { totalOrders: pedidos.length, totalSoldCents, receivableCents, overdue, byStatus };
  }
}
