import {
  CHAVES_PERMISSAO,
  ehChavePermissao,
  type PermissaoChave,
} from '@cardgraf/regras/permissoes';
import { badRequest, ConflictError, forbidden, notFound } from '../http/errors';
import { temPermissao } from '../domain/permissions';
import type { PerfilAcessoRegistro, UsersRepository } from '../repositories/users.repository';
import type { TokenPayload } from '../security/auth';
import type {
  AtualizarPerfilAcessoDto,
  AuditoriaPermissaoDto,
  CriarPerfilAcessoDto,
  PerfilAcessoDto,
} from '../dto/access-profiles.dto';

const agora = () => new Date().toISOString();
const ordenar = (chaves: Iterable<string>): PermissaoChave[] => {
  const conjunto = new Set(chaves);
  return CHAVES_PERMISSAO.filter((chave) => conjunto.has(chave));
};

/** Gerenciador de perfis de acesso da equipe (Fase 3, Rodada 3A). */
export class AccessProfilesService {
  constructor(private users: UsersRepository) {}

  private repo() {
    if (
      !this.users.listarPerfisAcesso ||
      !this.users.permissoesDosPerfis ||
      !this.users.criarPerfilAcesso ||
      !this.users.atualizarPerfilAcesso ||
      !this.users.substituirPermissoesPerfil
    ) {
      throw forbidden('Perfis de acesso ainda não estão disponíveis neste banco.');
    }
    return this.users;
  }

  private exigirVer(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'pessoas.ver_perfis')) throw forbidden();
  }

  private exigirGerenciar(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'pessoas.gerenciar_permissoes')) {
      throw forbidden('Só a administradora gerencia permissões e perfis personalizados.');
    }
  }

  private async montar(perfis: PerfilAcessoRegistro[]): Promise<PerfilAcessoDto[]> {
    const repo = this.repo();
    const [permissoes, usuarios] = await Promise.all([
      repo.permissoesDosPerfis!(perfis.map((p) => p.id)),
      repo.listar(),
    ]);
    return perfis.map((perfil) => ({
      id: perfil.id,
      name: perfil.name,
      description: perfil.description,
      systemKey: perfil.systemKey,
      active: perfil.active === 1,
      permissions: ordenar(
        permissoes.filter((p) => p.profileId === perfil.id).map((p) => p.permissionKey),
      ),
      userCount: usuarios.filter((u) => u.accessProfileId === perfil.id).length,
      createdAt: perfil.createdAt,
      updatedAt: perfil.updatedAt,
    }));
  }

  private async auditar(
    usuario: TokenPayload,
    action: string,
    perfil: PerfilAcessoRegistro,
    before: unknown,
    after: unknown,
  ) {
    await this.users.registrarAuditoriaPermissao?.({
      actorUserId: usuario.sub,
      actorName: usuario.name,
      action,
      targetType: 'access_profile',
      targetId: perfil.id,
      targetName: perfil.name,
      beforeJson: JSON.stringify(before),
      afterJson: JSON.stringify(after),
      createdAt: agora(),
    });
  }

  private async garantirNomeUnico(nome: string, excetoId?: number) {
    const perfis = await this.repo().listarPerfisAcesso!();
    const normalizado = nome.trim().toLocaleLowerCase('pt-BR');
    if (
      perfis.some(
        (p) => p.id !== excetoId && p.name.trim().toLocaleLowerCase('pt-BR') === normalizado,
      )
    ) {
      throw new ConflictError(
        'PERFIL_ACESSO_JA_EXISTE',
        'Já existe um perfil de acesso com esse nome.',
      );
    }
  }

  /**
   * Anti-lockout: depois da edição precisa sobrar administradora
   * principal ou outra administradora capaz de gerenciar permissões.
   */
  private async garantirGerenciadorRestante(
    perfilEditadoId: number,
    permissoesDepois: PermissaoChave[],
    ativoDepois: boolean,
  ) {
    const repo = this.repo();
    const usuarios = await repo.listar();
    if (usuarios.some((u) => u.role === 'admin' && u.isPrimaryAdmin === 1)) return;
    const perfis = await repo.listarPerfisAcesso!();
    const permissoes = await repo.permissoesDosPerfis!(perfis.map((p) => p.id));
    const porPerfil = new Map<number, Set<string>>();
    for (const linha of permissoes) {
      const conjunto = porPerfil.get(linha.profileId) ?? new Set<string>();
      conjunto.add(linha.permissionKey);
      porPerfil.set(linha.profileId, conjunto);
    }
    const ativoPorPerfil = new Map(perfis.map((p) => [p.id, p.active === 1]));
    const resta = usuarios.some((u) => {
      if (u.role !== 'admin' || !u.accessProfileId) return false;
      if (u.accessProfileId === perfilEditadoId) {
        return ativoDepois && permissoesDepois.includes('pessoas.gerenciar_permissoes');
      }
      return (
        ativoPorPerfil.get(u.accessProfileId) &&
        porPerfil.get(u.accessProfileId)?.has('pessoas.gerenciar_permissoes')
      );
    });
    if (!resta) {
      throw badRequest(
        'Essa mudança deixaria o sistema sem administradora capaz de gerenciar permissões.',
      );
    }
  }

  async listar(usuario: TokenPayload): Promise<PerfilAcessoDto[]> {
    this.exigirVer(usuario);
    return this.montar(await this.repo().listarPerfisAcesso!());
  }

  async criar(usuario: TokenPayload, dto: CriarPerfilAcessoDto): Promise<PerfilAcessoDto> {
    this.exigirGerenciar(usuario);
    await this.garantirNomeUnico(dto.name);
    const repo = this.repo();
    let permissoes = ordenar(dto.permissions ?? []);
    if (dto.cloneFromId) {
      const origem = await repo.buscarPerfilAcesso?.(dto.cloneFromId);
      if (!origem) throw notFound('Perfil de acesso');
      if (origem.systemKey === 'cliente') {
        throw badRequest('Perfil personalizado é só para a equipe; cliente continua fixo.');
      }
      if (!dto.permissions) {
        permissoes = ordenar((await repo.permissoesDoPerfil?.(origem.id)) ?? []);
      }
    }
    const quando = agora();
    const perfil = await repo.criarPerfilAcesso!({
      name: dto.name.trim(),
      description: dto.description?.trim() ?? '',
      systemKey: null,
      active: 1,
      createdAt: quando,
      updatedAt: quando,
    });
    await repo.substituirPermissoesPerfil!(perfil.id, permissoes);
    await this.auditar(
      usuario,
      'criar_perfil_acesso',
      perfil,
      {},
      {
      name: perfil.name,
      description: perfil.description,
      active: true,
      permissions: permissoes,
      cloneFromId: dto.cloneFromId ?? null,
      },
    );
    return (await this.montar([perfil]))[0];
  }

  async atualizar(
    usuario: TokenPayload,
    id: number,
    dto: AtualizarPerfilAcessoDto,
  ): Promise<PerfilAcessoDto> {
    this.exigirGerenciar(usuario);
    const repo = this.repo();
    const perfil = await repo.buscarPerfilAcesso?.(id);
    if (!perfil) throw notFound('Perfil de acesso');
    if (perfil.systemKey === 'cliente') {
      throw badRequest('O perfil Cliente é fixo e não pode ser editado.');
    }
    if (perfil.systemKey && dto.active === false) {
      throw badRequest('Perfil do sistema não pode ser desativado; crie um personalizado.');
    }
    if (perfil.systemKey && dto.name && dto.name.trim() !== perfil.name) {
      throw badRequest('Perfil do sistema não pode ser renomeado; crie um personalizado.');
    }
    if (dto.name) await this.garantirNomeUnico(dto.name, id);
    const antesPermissoes = ordenar((await repo.permissoesDoPerfil?.(id)) ?? []);
    const depoisPermissoes = dto.permissions ? ordenar(dto.permissions) : antesPermissoes;
    const ativoDepois = dto.active ?? perfil.active === 1;
    await this.garantirGerenciadorRestante(id, depoisPermissoes, ativoDepois);
    // A própria pessoa não tira de si a permissão crítica se ela é a
    // única administradora não-principal capaz de gerenciar.
    if (
      !usuario.isPrimaryAdmin &&
      usuario.accessProfileId === id &&
      !depoisPermissoes.includes('pessoas.gerenciar_permissoes')
    ) {
      const usuarios = await repo.listar();
      const temPrincipal = usuarios.some(
        (u) => u.role === 'admin' && u.isPrimaryAdmin === 1 && u.id !== usuario.sub,
      );
      if (!temPrincipal) {
        throw badRequest('Você não pode tirar de si a permissão de gerenciar permissões.');
      }
    }
    const antes = {
      name: perfil.name,
      description: perfil.description,
      active: perfil.active === 1,
      permissions: antesPermissoes,
    };
    await repo.atualizarPerfilAcesso!(id, {
      ...(dto.name ? { name: dto.name.trim() } : {}),
      ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
      ...(dto.active !== undefined ? { active: dto.active ? 1 : 0 } : {}),
      updatedAt: agora(),
    });
    if (dto.permissions) await repo.substituirPermissoesPerfil!(id, depoisPermissoes);
    const atualizado = (await repo.buscarPerfilAcesso?.(id)) ?? perfil;
    await this.auditar(usuario, 'atualizar_perfil_acesso', atualizado, antes, {
      name: atualizado.name,
      description: atualizado.description,
      active: atualizado.active === 1,
      permissions: depoisPermissoes,
    });
    return (await this.montar([atualizado]))[0];
  }

  async historico(usuario: TokenPayload): Promise<AuditoriaPermissaoDto[]> {
    this.exigirVer(usuario);
    const ler = (texto: string) => {
      try {
        return JSON.parse(texto) as unknown;
      } catch {
        return {};
      }
    };
    const permissoes: AuditoriaPermissaoDto[] = (
      (await this.users.listarAuditoriaPermissoes?.(100)) ?? []
    ).map((linha) => ({
      id: linha.id,
      source: 'permissoes' as const,
      actorUserId: linha.actorUserId,
      actorName: linha.actorName,
      action: linha.action,
      targetType: linha.targetType,
      targetId: linha.targetId,
      targetName: linha.targetName,
      before: ler(linha.beforeJson),
      after: ler(linha.afterJson),
      identityMethod: null,
      reason: null,
      createdAt: linha.createdAt,
    }));
    // Auditoria de segurança (redefinição de senha, V23) só entra
    // para quem tem pessoas.redefinir_senha: quem só vê perfis não
    // vê evento nem motivo de senha. Nunca traz a senha/documento.
    if (!temPermissao(usuario, 'pessoas.redefinir_senha')) return permissoes;
    const seguranca: AuditoriaPermissaoDto[] = (
      (await this.users.listarAuditoriaSeguranca?.(100)) ?? []
    ).map((linha) => ({
      id: linha.id,
      source: 'seguranca' as const,
      actorUserId: linha.actorId,
      actorName: linha.actorName,
      action: linha.action,
      targetType: 'user',
      targetId: linha.targetId,
      targetName: linha.targetName,
      before: {},
      after: ler(linha.detailsJson),
      identityMethod: linha.identityMethod,
      reason: linha.reason,
      createdAt: linha.createdAt,
    }));
    return [...permissoes, ...seguranca]
      .sort((a, b) =>
        a.createdAt === b.createdAt ? b.id - a.id : a.createdAt < b.createdAt ? 1 : -1,
      )
      .slice(0, 100);
  }
}

export { ehChavePermissao };
