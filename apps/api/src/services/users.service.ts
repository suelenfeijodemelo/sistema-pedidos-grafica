import { badRequest, ConflictError, forbidden, notFound } from '../http/errors';
import { podeGerenciarPerfis } from '../domain/permissions';
import type { UsersRepository } from '../repositories/users.repository';
import { hashSenha, type TokenPayload } from '../security/auth';
import type { NotificationsService } from './notifications.service';
import { CODIGOS_LIMPOS } from './auth.service';
import {
  perfilDto,
  type AtualizarUsuarioDto,
  type CriarUsuarioDto,
  type PerfilDto,
} from '../dto/users.dto';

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
    // DTO explícito: nunca vaza hash de senha/código nem versão de sessão.
    return lista.map(perfilDto);
  }

  async criar(usuario: TokenPayload, dto: CriarUsuarioDto): Promise<PerfilDto> {
    this.exigirAdmin(usuario);
    if (await this.users.buscarPorUsername(dto.username))
      throw new ConflictError('USUARIO_JA_EXISTE');
    if (await this.users.buscarPorEmail(dto.email)) {
      throw new ConflictError('EMAIL_JA_CADASTRADO');
    }
    const novo = await this.users.criar({
      name: dto.name,
      username: dto.username,
      email: dto.email,
      // Decisão: perfil criado pelo administrador = confirmação manual do
      // e-mail (nasce verificado, sem código). Assim atendente/cliente
      // cadastrado pela equipe não fica travado quando o provedor de
      // e-mail ainda não está configurado; o cadastro público, sim, exige
      // o código enviado ao e-mail.
      emailVerifiedAt: agora(),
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
    return perfilDto(novo);
  }

  async atualizar(usuario: TokenPayload, id: number, dto: AtualizarUsuarioDto): Promise<void> {
    this.exigirAdmin(usuario);
    const existente = await this.users.buscarPorId(id);
    if (!existente) throw notFound('Perfil');
    const alteracoes: Record<string, unknown> = {};
    if (dto.name) alteracoes.name = dto.name;
    if (dto.email !== undefined && dto.email !== existente.email) {
      const dono = await this.users.buscarPorEmail(dto.email);
      if (dono && dono.id !== id) throw new ConflictError('EMAIL_JA_CADASTRADO');
      // Admin editando o e-mail = confirmação manual: marca verificado
      // agora e limpa códigos pendentes (verificação e recuperação).
      alteracoes.email = dto.email;
      alteracoes.emailVerifiedAt = agora();
      Object.assign(alteracoes, CODIGOS_LIMPOS);
    }
    if (dto.role) alteracoes.role = dto.role;
    if (typeof dto.canDelete === 'boolean') alteracoes.canDelete = dto.canDelete ? 1 : 0;
    if (dto.password) {
      alteracoes.passwordHash = await hashSenha(dto.password);
      // Senha trocada pelo admin revoga as sessões antigas da pessoa.
      alteracoes.sessionVersion = (existente.sessionVersion ?? 0) + 1;
    }
    await this.users.atualizar(id, alteracoes);
  }

  async excluir(usuario: TokenPayload, id: number): Promise<void> {
    this.exigirAdmin(usuario);
    if (id === usuario.sub) throw badRequest('Você não pode excluir o próprio perfil.');
    if (!(await this.users.buscarPorId(id))) throw notFound('Perfil');
    await this.users.excluir(id);
  }
}
