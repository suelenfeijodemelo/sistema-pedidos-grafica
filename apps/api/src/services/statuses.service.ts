import { forbidden, notFound } from '../http/errors';
import { podeExcluirStatus, temPermissao } from '../domain/permissions';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { StatusesRepository } from '../repositories/statuses.repository';
import type { TokenPayload } from '../security/auth';
import type { AtualizarStatusDto, CriarStatusDto, StatusDto } from '../dto/statuses.dto';

const agora = () => new Date().toISOString();

/** Status personalizados: equipe cria/edita; só admin exclui. */
export class StatusesService {
  constructor(
    private statuses: StatusesRepository,
    private orders: OrdersRepository,
  ) {}

  listar(): Promise<StatusDto[]> {
    return this.statuses.listar();
  }

  async criar(usuario: TokenPayload, dto: CriarStatusDto): Promise<StatusDto> {
    if (!temPermissao(usuario, 'status.criar_editar')) throw forbidden();
    return this.statuses.criar({
      name: dto.name,
      color: dto.color || '#7c3aed',
      createdAt: agora(),
    });
  }

  async atualizar(usuario: TokenPayload, id: number, dto: AtualizarStatusDto): Promise<StatusDto> {
    if (!temPermissao(usuario, 'status.criar_editar')) throw forbidden();
    const atualizado = await this.statuses.atualizar(id, dto);
    if (!atualizado) throw notFound('Status');
    return atualizado;
  }

  async excluir(usuario: TokenPayload, id: number): Promise<void> {
    if (!podeExcluirStatus(usuario)) throw forbidden('Só o administrador exclui status.');
    if (!(await this.statuses.buscarPorId(id))) throw notFound('Status');
    await this.orders.liberarStatusPersonalizado(id, agora());
    await this.statuses.excluir(id);
  }
}
