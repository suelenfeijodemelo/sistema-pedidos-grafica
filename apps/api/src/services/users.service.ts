import { badRequest, ConflictError, forbidden, notFound } from '../http/errors';
import { podeGerenciarPerfis } from '../domain/permissions';
import type { UsersRepository } from '../repositories/users.repository';
import { hashSenha, type TokenPayload } from '../security/auth';
import type { NotificationsService } from './notifications.service';
import type { AtualizarUsuarioDto, CriarUsuarioDto, PerfilDto } from '../dto/users.dto';

const agora = () => new Date().toISOString();

/** Perfis de login — somente o administrador gerencia. */
export class UsersService {
  constructor(
    private users: UsersRepository,
    private notifications?: NotificationsService,
  ) {}

  private exigirAdmin(usuario: TokenPayload) {
    if (!podeGerenciarPerfis(usuario)) throw forbidden('Só o administrador gerencia perfis.');
  }

  async listar(usuario: TokenPayload): Promise<PerfilDto[]> {
    this.exigirAdmin(usuario);
    const lista = await this.users.listar();
    return lista.map(({ passwordHash: _hash, ...resto }) => ({
      ...resto,
      canDelete: resto.canDelete === 1,
    }));
  }

  async criar(usuario: TokenPayload, dto: CriarUsuarioDto): Promise<PerfilDto> {
    this.exigirAdmin(usuario);
    if (await this.users.buscarPorUsername(dto.username))
      throw new ConflictError('USUARIO_JA_EXISTE');
    const novo = await this.users.criar({
      name: dto.name,
      username: dto.username,
      passwordHash: await hashSenha(dto.password),
      role: dto.role,
      // Cliente nunca exclui; admin sempre pode; atendente conforme liberado.
      canDelete: dto.role === 'admin' ? 1 : dto.role === 'atendente' && dto.canDelete ? 1 : 0,
      whatsapp: dto.whatsapp ?? null,
      createdAt: agora(),
    });
    if (novo.role === 'cliente') {
      await this.notifications?.notificarEquipe(usuario, {
        tipo: 'cliente_novo',
        titulo: 'Cliente novo cadastrado',
        mensagem: `${novo.name} foi cadastrado por ${usuario.name}.`,
        dedupe: `cliente_novo:usuario:${novo.id}`,
      });
    }
    const { passwordHash: _hash, ...resto } = novo;
    return { ...resto, canDelete: resto.canDelete === 1 };
  }

  async atualizar(usuario: TokenPayload, id: number, dto: AtualizarUsuarioDto): Promise<void> {
    this.exigirAdmin(usuario);
    if (!(await this.users.buscarPorId(id))) throw notFound('Perfil');
    const alteracoes: Record<string, unknown> = {};
    if (dto.name) alteracoes.name = dto.name;
    if (dto.role) alteracoes.role = dto.role;
    if (typeof dto.canDelete === 'boolean') alteracoes.canDelete = dto.canDelete ? 1 : 0;
    if (dto.password) alteracoes.passwordHash = await hashSenha(dto.password);
    await this.users.atualizar(id, alteracoes);
  }

  async excluir(usuario: TokenPayload, id: number): Promise<void> {
    this.exigirAdmin(usuario);
    if (id === usuario.sub) throw badRequest('Você não pode excluir o próprio perfil.');
    if (!(await this.users.buscarPorId(id))) throw notFound('Perfil');
    await this.users.excluir(id);
  }
}
