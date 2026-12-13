import { forbidden, notFound } from '../http/errors';
import { ehEquipe } from '../domain/permissions';
import { tipoPessoaPorDocumento } from '../domain/pagamento';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import { valorAReceberCentavos } from '../domain/pricing';
import type { TokenPayload } from '../security/auth';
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

  /** Clientes cadastrados + nº de pedidos/totais (clique abre os dados). */
  async clientes(usuario: TokenPayload) {
    if (!ehEquipe(usuario)) throw forbidden();
    const [clientes, pedidos] = await Promise.all([
      this.config.listarClientes(),
      this.orders.listarTodos(),
    ]);
    return clientes.map((c) => {
      const dele = pedidos.filter(
        (p) =>
          p.customerId === c.id ||
          (c.userId !== null && p.clientUserId === c.userId) ||
          (!p.customerId && p.clientName === c.name && p.whatsapp === c.whatsapp),
      );
      return {
        ...c,
        orders: dele.length,
        totalCents: dele.reduce((s, p) => s + p.totalCents, 0),
        receivableCents: dele
          .filter((p) => p.status !== 'cancelado')
          .reduce((s, p) => s + valorAReceberCentavos(p), 0),
        lastOrderAt: dele[0]?.createdAt ?? null,
      };
    });
  }

  async cliente(usuario: TokenPayload, id: number) {
    const lista = await this.clientes(usuario);
    const encontrado = lista.find((c) => c.id === id);
    if (!encontrado) throw notFound('Cliente');
    const pedidos = (await this.orders.listarTodos()).filter(
      (p) =>
        p.customerId === id || (encontrado.userId !== null && p.clientUserId === encontrado.userId),
    );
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
    return this.config.criarCliente({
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
