import { AppError, ConflictError, UnauthorizedError } from '../http/errors';
import { tipoPessoaPorDocumento } from '../domain/pagamento';
import type { ConfigRepository } from '../repositories/config.repository';
import type { NotificationsService } from './notifications.service';
import type { UsersRepository } from '../repositories/users.repository';
import { conferirSenha, criarToken, hashSenha, type TokenPayload } from '../security/auth';
import {
  VERSAO_LGPD,
  usuarioDto,
  type LoginDto,
  type RegistrarClienteDto,
  type SetupDto,
  type UsuarioDto,
} from '../dto/auth.dto';

const agora = () => new Date().toISOString();

/** Regras de autenticação e primeiro acesso. */
export class AuthService {
  constructor(
    private users: UsersRepository,
    private jwtSecret: string,
    private aoCriarAdmin: () => Promise<void>,
    private config?: ConfigRepository,
    private notifications?: NotificationsService,
  ) {}

  async precisaAdmin(): Promise<boolean> {
    return !(await this.users.existeAdmin());
  }

  private async sessao(usuario: Parameters<typeof usuarioDto>[0]) {
    const payload = {
      sub: usuario.id,
      name: usuario.name,
      role: usuario.role as TokenPayload['role'],
      canDelete: usuario.canDelete === 1,
    };
    return {
      token: await criarToken(payload, this.jwtSecret),
      user: usuarioDto(usuario) as UsuarioDto,
    };
  }

  async setup(dto: SetupDto) {
    if (dto.lgpdAccepted === false) throw new AppError('LGPD_NAO_ACEITA');
    if (await this.users.existeAdmin()) throw new ConflictError('ADMIN_JA_CRIADO');
    const admin = await this.users.criar({
      name: dto.name,
      username: dto.username,
      passwordHash: await hashSenha(dto.password),
      role: 'admin',
      canDelete: 1,
      lgpdAcceptedAt: dto.lgpdAccepted ? agora() : null,
      lgpdVersion: dto.lgpdAccepted ? VERSAO_LGPD : null,
      createdAt: agora(),
    });
    if (dto.lgpdAccepted) await this.config?.registrarAceiteLgpd(admin.id, VERSAO_LGPD, agora());
    await this.aoCriarAdmin();
    return this.sessao(admin);
  }

  async login(dto: LoginDto) {
    const usuario = await this.users.buscarPorUsername(dto.username);
    if (!usuario || !(await conferirSenha(dto.password, usuario.passwordHash))) {
      throw new UnauthorizedError('CREDENCIAIS_INVALIDAS');
    }
    return this.sessao(usuario);
  }

  /** Cliente cria a própria conta: perfil forçado, sem permissão de excluir. */
  async registrarCliente(dto: RegistrarClienteDto) {
    if (!dto.lgpdAccepted) throw new AppError('LGPD_NAO_ACEITA');
    if (await this.users.buscarPorUsername(dto.username)) {
      throw new ConflictError('USUARIO_JA_EXISTE');
    }
    const cliente = await this.users.criar({
      name: dto.name,
      username: dto.username,
      passwordHash: await hashSenha(dto.password),
      role: 'cliente',
      canDelete: 0,
      whatsapp: dto.whatsapp ?? null,
      address: dto.address ?? null,
      document: dto.document ?? null,
      personType: tipoPessoaPorDocumento(dto.document ?? ''),
      lgpdAcceptedAt: agora(),
      lgpdVersion: VERSAO_LGPD,
      createdAt: agora(),
    });
    await this.config?.registrarAceiteLgpd(cliente.id, VERSAO_LGPD, agora());
    // Cliente já nasce cadastrado (sem recadastrar no pedido).
    await this.config?.criarCliente({
      userId: cliente.id,
      name: cliente.name,
      whatsapp: cliente.whatsapp ?? '',
      address: cliente.address ?? '',
      document: cliente.document ?? '',
      birthDate: null,
      maritalStatus: null,
      personType: cliente.personType,
      createdAt: agora(),
      updatedAt: agora(),
    });
    await this.notifications?.notificarEquipe(
      { sub: cliente.id, name: cliente.name },
      {
        tipo: 'cliente_novo',
        titulo: 'Cliente novo no sistema',
        mensagem: `${cliente.name} criou uma conta de cliente.`,
        dedupe: `cliente_novo:usuario:${cliente.id}`,
      },
    );
    return this.sessao(cliente);
  }

  /** Dados do usuário logado (perfil cliente usa daqui, sem recadastrar). */
  async meuPerfil(usuario: TokenPayload) {
    const registro = await this.users.buscarPorId(usuario.sub);
    if (!registro) throw new UnauthorizedError();
    return usuarioDto(registro);
  }

  async atualizarMeuPerfil(
    usuario: TokenPayload,
    dto: {
      name?: string;
      whatsapp?: string | null;
      address?: string | null;
      document?: string | null;
      birthDate?: string | null;
      maritalStatus?: string | null;
    },
  ) {
    const registro = await this.users.buscarPorId(usuario.sub);
    if (!registro) throw new UnauthorizedError();
    const documento = dto.document ?? registro.document ?? '';
    await this.users.atualizar(usuario.sub, {
      ...(dto.name ? { name: dto.name } : {}),
      ...(dto.whatsapp !== undefined ? { whatsapp: dto.whatsapp } : {}),
      ...(dto.address !== undefined ? { address: dto.address } : {}),
      ...(dto.document !== undefined ? { document: dto.document } : {}),
      ...(dto.birthDate !== undefined ? { birthDate: dto.birthDate } : {}),
      ...(dto.maritalStatus !== undefined ? { maritalStatus: dto.maritalStatus } : {}),
      personType: tipoPessoaPorDocumento(documento),
    });
    const cliente = await this.config?.buscarClientePorUsuario(usuario.sub);
    if (cliente) {
      await this.config?.atualizarCliente(cliente.id, {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.whatsapp !== undefined ? { whatsapp: dto.whatsapp ?? '' } : {}),
        ...(dto.address !== undefined ? { address: dto.address ?? '' } : {}),
        ...(dto.document !== undefined ? { document: dto.document ?? '' } : {}),
        ...(dto.birthDate !== undefined ? { birthDate: dto.birthDate } : {}),
        ...(dto.maritalStatus !== undefined ? { maritalStatus: dto.maritalStatus } : {}),
        personType: tipoPessoaPorDocumento(documento),
        updatedAt: agora(),
      });
    }
    return this.meuPerfil(usuario);
  }

  /** Registra o aceite dos Termos/Privacidade (LGPD) com data e versão. */
  async aceitarLgpd(usuario: TokenPayload, version = VERSAO_LGPD) {
    const quando = agora();
    await this.users.atualizar(usuario.sub, { lgpdAcceptedAt: quando, lgpdVersion: version });
    await this.config?.registrarAceiteLgpd(usuario.sub, version, quando);
    return { lgpdAcceptedAt: quando, version };
  }
}
