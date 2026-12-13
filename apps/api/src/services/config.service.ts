import { forbidden, notFound } from '../http/errors';
import { ehEquipe } from '../domain/permissions';
import { tipoPessoaPorDocumento } from '../domain/pagamento';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { TokenPayload } from '../security/auth';
import type { NotificationsService } from './notifications.service';
import {
  APARENCIA_PADRAO,
  type AparenciaDto,
  type ClienteInput,
  type PontoRetiradaDtoInput,
} from '../dto/config.dto';

const agora = () => new Date().toISOString();
const CHAVE_APARENCIA = 'aparencia_fase2';

/** Personalização (admin), pontos de retirada e clientes cadastrados. */
export class ConfigService {
  constructor(
    private config: ConfigRepository,
    private orders: OrdersRepository,
    private notifications?: NotificationsService,
  ) {}

  async aparencia(): Promise<AparenciaDto> {
    const bruto = await this.config.lerConfig(CHAVE_APARENCIA);
    if (!bruto) return { ...APARENCIA_PADRAO };
    try {
      return { ...APARENCIA_PADRAO, ...(JSON.parse(bruto) as Partial<AparenciaDto>) };
    } catch {
      return { ...APARENCIA_PADRAO };
    }
  }

  async salvarAparencia(usuario: TokenPayload, dto: Partial<AparenciaDto>): Promise<AparenciaDto> {
    if (usuario.role !== 'admin')
      throw forbidden('Só o administrador personaliza o dashboard e os banners.');
    const nova = { ...(await this.aparencia()), ...dto };
    await this.config.gravarConfig(CHAVE_APARENCIA, JSON.stringify(nova));
    return nova;
  }

  async listarPontosRetirada(somenteAtivos = true) {
    const lista = await this.config.listarPontosRetirada();
    return lista
      .filter((p) => !somenteAtivos || p.active === 1)
      .map((p) => ({ ...p, active: p.active === 1 }));
  }

  private exigirAdminPontos(usuario: TokenPayload) {
    if (usuario.role !== 'admin')
      throw forbidden('Só o administrador cadastra pontos de retirada.');
  }

  async criarPontoRetirada(usuario: TokenPayload, dto: PontoRetiradaDtoInput) {
    this.exigirAdminPontos(usuario);
    const novo = await this.config.criarPontoRetirada({
      name: dto.name,
      address: dto.address ?? '',
      notes: dto.notes ?? '',
      active: dto.active === false ? 0 : 1,
      createdAt: agora(),
    });
    return { ...novo, active: novo.active === 1 };
  }

  async atualizarPontoRetirada(
    usuario: TokenPayload,
    id: number,
    dto: Partial<PontoRetiradaDtoInput>,
  ) {
    this.exigirAdminPontos(usuario);
    const atualizado = await this.config.atualizarPontoRetirada(id, {
      ...(dto.name ? { name: dto.name } : {}),
      ...(typeof dto.address === 'string' ? { address: dto.address } : {}),
      ...(typeof dto.notes === 'string' ? { notes: dto.notes } : {}),
      ...(typeof dto.active === 'boolean' ? { active: dto.active ? 1 : 0 } : {}),
    });
    if (!atualizado) throw notFound('Ponto de retirada');
    return { ...atualizado, active: atualizado.active === 1 };
  }

  async excluirPontoRetirada(usuario: TokenPayload, id: number) {
    this.exigirAdminPontos(usuario);
    if (!(await this.config.buscarPontoRetirada(id))) throw notFound('Ponto de retirada');
    await this.config.excluirPontoRetirada(id);
  }

  /** Clientes + totais agregados NO BANCO (sem carregar todos os pedidos). */
  async clientes(usuario: TokenPayload) {
    if (!ehEquipe(usuario)) throw forbidden();
    const [clientes, agregados] = await Promise.all([
      this.config.listarClientes(),
      this.orders.agregacaoPorCliente(),
    ]);
    return clientes.map((c) => {
      const dele = agregados.filter(
        (a) =>
          a.customerId === c.id ||
          (c.userId !== null && a.clientUserId === c.userId) ||
          (a.customerId === null && a.clientName === c.name && a.whatsapp === c.whatsapp),
      );
      return {
        ...c,
        orders: dele.reduce((s, a) => s + a.orders, 0),
        totalCents: dele.reduce((s, a) => s + a.totalCents, 0),
        receivableCents: dele.reduce((s, a) => s + a.receivableCents, 0),
        lastOrderAt:
          dele.map((a) => a.lastOrderAt).sort().at(-1) ?? null,
      };
    });
  }

  async cliente(usuario: TokenPayload, id: number) {
    const lista = await this.clientes(usuario);
    const encontrado = lista.find((c) => c.id === id);
    if (!encontrado) throw notFound('Cliente');
    const pedidos = await this.orders.pedidosDoCliente(id, encontrado.userId, 100);
    return {
      ...encontrado,
      pedidos: pedidos.map((p) => ({
        id: p.id,
        code: p.code,
        status: p.status,
        totalCents: p.totalCents,
        createdAt: p.createdAt,
      })),
    };
  }

  async criarCliente(usuario: TokenPayload, dto: ClienteInput) {
    if (!ehEquipe(usuario)) throw forbidden();
    const novo = await this.config.criarCliente({
      name: dto.name,
      whatsapp: dto.whatsapp ?? '',
      address: dto.address ?? '',
      document: dto.document ?? '',
      birthDate: dto.birthDate ?? null, // extras nascem nulos por padrão
      maritalStatus: dto.maritalStatus ?? null,
      personType: tipoPessoaPorDocumento(dto.document ?? ''),
      createdAt: agora(),
      updatedAt: agora(),
    });
    await this.notifications?.notificarEquipe(usuario, {
      tipo: 'cliente_novo',
      titulo: 'Cliente novo cadastrado',
      mensagem: `${novo.name} foi cadastrado por ${usuario.name}.`,
      dedupe: `cliente_novo:${novo.id}`,
    });
    return novo;
  }

  async atualizarCliente(usuario: TokenPayload, id: number, dto: Partial<ClienteInput>) {
    if (!ehEquipe(usuario)) throw forbidden();
    const atual = await this.config.buscarCliente(id);
    if (!atual) throw notFound('Cliente');
    const documento = dto.document ?? atual.document;
    const atualizado = await this.config.atualizarCliente(id, {
      ...(dto.name ? { name: dto.name } : {}),
      ...(typeof dto.whatsapp === 'string' ? { whatsapp: dto.whatsapp } : {}),
      ...(typeof dto.address === 'string' ? { address: dto.address } : {}),
      ...(typeof dto.document === 'string' ? { document: dto.document } : {}),
      ...(dto.birthDate !== undefined ? { birthDate: dto.birthDate } : {}),
      ...(dto.maritalStatus !== undefined ? { maritalStatus: dto.maritalStatus } : {}),
      personType: tipoPessoaPorDocumento(documento),
      updatedAt: agora(),
    });
    return atualizado!;
  }
}
