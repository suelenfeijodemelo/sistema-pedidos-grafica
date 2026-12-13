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
import { calcularPedido, precoUnitarioCentavos, valorPagoCentavos } from '../domain/pricing';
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
    const ids = [...new Set(dto.items.map((i) => i.productId))];
    const produtos = await this.products.buscarPorIds(ids);
    const porId = new Map(produtos.map((p) => [p.id, produtoDto(p)]));

    // Cálculo automático no servidor (nunca confiamos no valor vindo da tela).
    const itens = dto.items.map((item) => {
      const produto = porId.get(item.productId);
      if (!produto) throw badRequest(`Produto ${item.productId} não encontrado.`);
      const unitPriceCents = precoUnitarioCentavos(produto, item.size, item.colors);
      return {
        productId: produto.id,
        productName: produto.name,
        size: item.size,
        colors: item.colors,
        quantity: item.quantity,
        unitPriceCents,
        totalCents: unitPriceCents * item.quantity,
      };
    });
    const { subtotalCents, discountCents, totalCents } = calcularPedido(
      itens,
      descontoPorQuantidade,
    );
    const ehCliente = usuario.role === 'cliente';

    const pedido = await this.orders.criar({
      code: `TMP-${Date.now()}`,
      clientUserId: ehCliente ? usuario.sub : null,
      // Cliente registra o próprio pedido: nome/atendente forçados pelo login.
      clientName: ehCliente ? usuario.name : dto.clientName?.trim() || 'Cliente',
      whatsapp: dto.whatsapp,
      address: dto.address,
      document: dto.document,
      paymentMethod: dto.paymentMethod,
      status: 'arte_em_aprovacao', // todo pedido nasce aguardando aprovação da arte
      subtotalCents,
      discountCents,
      totalCents,
      depositPercent:
        dto.paidOption === 'pago' ? 100 : dto.paidOption === 'pago_50' ? 50 : dto.depositPercent,
      paidOption: dto.paidOption,
      dueDate: dto.dueDate || null,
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
    if (!ehEquipe(usuario)) throw forbidden();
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
    const arquivo = await this.orders.buscarArquivo(id, fileId);
    if (!arquivo) throw notFound('Arquivo');
    await this.storage.delete(arquivo.r2Key);
    await this.orders.excluirArquivo(fileId);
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
        atual.receivableCents += Math.max(0, p.totalCents - valorPagoCentavos(p));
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
        receivableCents += Math.max(0, p.totalCents - valorPagoCentavos(p));
      }
    }
    return { totalOrders: pedidos.length, totalSoldCents, receivableCents, overdue, byStatus };
  }
}
