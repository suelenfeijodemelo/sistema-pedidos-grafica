import type { ConfigRepository } from '../repositories/config.repository';
import type { StatusesRepository } from '../repositories/statuses.repository';
import type { UsersRepository } from '../repositories/users.repository';
import type { NotificationsService } from './notifications.service';
import type { NotificacoesExternasService } from './notificacoes-externas.service';
import type { IntegracoesService } from './integracoes.service';
import type { ProvedorIdentidade } from './installation.service';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { ProductsRepository } from '../repositories/products.repository';
import type { FinishesRepository } from '../repositories/finishes.repository';
import type { ReceiptsRepository } from '../repositories/receipts.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import type {
  AtualizarPedidoDto,
  CriarPedidoDto,
  ExcluirPedidosLoteDto,
  EstornarPagamentoDto,
  ListarPedidosQuery,
  PedidoDto,
  AtribuirResponsavelDto,
  OptOutRecuperacaoDto,
  RegistrarPagamentoDto,
  TipoArquivoPedido,
  EntregarPedidoDto,
  NovaVersaoReciboDto,
} from '../dto/orders.dto';
import { CriarPedidoService } from './pedidos-criar.service';
import { StatusPedidoService } from './pedidos-status.service';
import { ArtePedidoService } from './pedidos-arte.service';
import { PagamentoPedidoService } from './pedidos-pagamento.service';
import { ResponsaveisPedidoService } from './pedidos-responsaveis.service';
import { RecuperacaoPedidosService } from './pedidos-recuperacao.service';
import { ReciboPedidoService } from './pedidos-recibo.service';

/**
 * Fachada dos pedidos (Passo 12, Rodada 2): mantém a API pública de
 * sempre (mesmo construtor e mesmos métodos que rotas e testes usam) e
 * delega cada operação ao serviço do seu assunto — criar, status,
 * arte e pagamento — sobre a base compartilhada de pedidos-base.ts.
 * A divisão não muda comportamento: os corpos foram movidos na íntegra
 * do antigo arquivo único de 1.802 linhas.
 */
export class OrdersService {
  private criarPedido: CriarPedidoService;
  private statusPedido: StatusPedidoService;
  private artePedido: ArtePedidoService;
  private pagamentoPedido: PagamentoPedidoService;
  private responsaveisPedido: ResponsaveisPedidoService;
  private reciboPedido: ReciboPedidoService;
  readonly recuperacao: RecuperacaoPedidosService;

  constructor(
    orders: OrdersRepository,
    products: ProductsRepository,
    storage: Storage,
    semearCatalogo: () => Promise<void>,
    extras?: {
      config: ConfigRepository;
      users: UsersRepository;
      statuses?: StatusesRepository;
    },
    notifications?: NotificationsService,
    externas?: NotificacoesExternasService,
    finishes?: FinishesRepository,
    receipts?: ReceiptsRepository,
    integracoes?: IntegracoesService,
    instalacao?: ProvedorIdentidade,
  ) {
    const deps = [
      orders,
      products,
      storage,
      semearCatalogo,
      extras,
      notifications,
      externas,
      finishes,
      receipts,
      integracoes,
      instalacao,
    ] as const;
    this.criarPedido = new CriarPedidoService(...deps);
    this.statusPedido = new StatusPedidoService(...deps);
    this.artePedido = new ArtePedidoService(...deps);
    this.pagamentoPedido = new PagamentoPedidoService(...deps);
    this.responsaveisPedido = new ResponsaveisPedidoService(...deps);
    this.reciboPedido = new ReciboPedidoService(...deps);
    this.recuperacao = new RecuperacaoPedidosService(...deps);
    this.recuperacao.ligarValidador();
  }

  listar(usuario: TokenPayload, query: ListarPedidosQuery) {
    return this.statusPedido.listar(usuario, query);
  }

  obter(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    return this.statusPedido.obter(usuario, id);
  }

  criar(usuario: TokenPayload, dto: CriarPedidoDto): Promise<PedidoDto> {
    return this.criarPedido.criar(usuario, dto);
  }

  atualizar(usuario: TokenPayload, id: number, dto: AtualizarPedidoDto): Promise<PedidoDto> {
    return this.statusPedido.atualizar(usuario, id, dto);
  }

  aprovarArte(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    return this.artePedido.aprovarArte(usuario, id);
  }

  excluir(usuario: TokenPayload, id: number): Promise<void> {
    return this.statusPedido.excluir(usuario, id);
  }

  excluirEmLote(usuario: TokenPayload, dto: ExcluirPedidosLoteDto) {
    return this.statusPedido.excluirEmLote(usuario, dto);
  }

  anexarArquivo(usuario: TokenPayload, id: number, kind: TipoArquivoPedido, arquivo: File) {
    return this.artePedido.anexarArquivo(usuario, id, kind, arquivo);
  }

  baixarArquivo(usuario: TokenPayload, id: number, fileId: number) {
    return this.artePedido.baixarArquivo(usuario, id, fileId);
  }

  excluirArquivo(usuario: TokenPayload, id: number, fileId: number): Promise<void> {
    return this.artePedido.excluirArquivo(usuario, id, fileId);
  }

  contratarArte(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    return this.artePedido.contratarArte(usuario, id);
  }

  listarPagamentos(usuario: TokenPayload, id: number) {
    return this.pagamentoPedido.listarPagamentos(usuario, id);
  }

  registrarPagamento(usuario: TokenPayload, id: number, dto: RegistrarPagamentoDto) {
    return this.pagamentoPedido.registrarPagamento(usuario, id, dto);
  }

  confirmarPagamento(usuario: TokenPayload, id: number, paymentId: number) {
    return this.pagamentoPedido.confirmarPagamento(usuario, id, paymentId);
  }

  estornarPagamento(
    usuario: TokenPayload,
    id: number,
    paymentId: number,
    dto: EstornarPagamentoDto,
  ) {
    return this.pagamentoPedido.estornarPagamento(usuario, id, paymentId, dto);
  }

  listarResponsaveis(usuario: TokenPayload, id: number) {
    return this.responsaveisPedido.listarResponsaveis(usuario, id);
  }

  atribuirResponsavel(
    usuario: TokenPayload,
    id: number,
    etapa: string,
    dto: AtribuirResponsavelDto,
  ) {
    return this.responsaveisPedido.atribuirResponsavel(usuario, id, etapa, dto);
  }

  recuperarAbandonado(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    return this.recuperacao.recuperarAbandonado(usuario, id);
  }

  optOutRecuperacao(usuario: TokenPayload, id: number, dto: OptOutRecuperacaoDto) {
    return this.recuperacao.optOutRecuperacao(usuario, id, dto);
  }

  /** Entrega com recibo assinado (Rodada 3B). */
  entregar(usuario: TokenPayload, id: number, dto: EntregarPedidoDto) {
    return this.reciboPedido.entregar(usuario, id, dto);
  }

  obterRecibo(usuario: TokenPayload, id: number) {
    return this.reciboPedido.obterRecibo(usuario, id);
  }

  baixarRecibo(usuario: TokenPayload, id: number, version?: number) {
    return this.reciboPedido.baixarRecibo(usuario, id, version);
  }

  reenviarEmailRecibo(usuario: TokenPayload, id: number) {
    return this.reciboPedido.reenviarEmail(usuario, id);
  }

  novaVersaoRecibo(usuario: TokenPayload, id: number, dto: NovaVersaoReciboDto) {
    return this.reciboPedido.novaVersao(usuario, id, dto);
  }

  clientes(usuario: TokenPayload) {
    return this.statusPedido.clientes(usuario);
  }

  resumo(usuario: TokenPayload) {
    return this.statusPedido.resumo(usuario);
  }
}
