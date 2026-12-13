import { ConflictError, UnauthorizedError } from '../http/errors';
import type { UsersRepository } from '../repositories/users.repository';
import { conferirSenha, criarToken, hashSenha, type TokenPayload } from '../security/auth';
import {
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
  ) {}

  async precisaAdmin(): Promise<boolean> {
    return !(await this.users.existeAdmin());
  }

  private async sessao(usuario: { id: number; name: string; role: string; canDelete: number }) {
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
    if (await this.users.existeAdmin()) throw new ConflictError('ADMIN_JA_CRIADO');
    const admin = await this.users.criar({
      name: dto.name,
      username: dto.username,
      passwordHash: await hashSenha(dto.password),
      role: 'admin',
      canDelete: 1,
      createdAt: agora(),
    });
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
      createdAt: agora(),
    });
    return this.sessao(cliente);
  }
}
