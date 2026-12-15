import { normalizarWhatsappBr } from '../domain/whatsapp';
import { AppError, badRequest, ConflictError, forbidden, notFound } from '../http/errors';
import { podeGerenciarPerfis } from '../domain/permissions';
import {
  enderecoDto,
  enderecoPrincipalTexto,
  maiorDeIdade,
  normalizarEnderecos,
} from '../domain/perfil';
import { tipoPessoaPorDocumento } from '../domain/pagamento';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';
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

/** Perfis de login — somente o administrador gerencia (painel completo). */
export class UsersService {
  constructor(
    private users: UsersRepository,
    private notifications?: NotificationsService,
  ) {}

  private exigirAdmin(usuario: TokenPayload) {
    if (!podeGerenciarPerfis(usuario)) throw forbidden('Só o administrador gerencia perfis.');
  }

  private validarNascimento(birthDate: string | null | undefined) {
    if (birthDate && !maiorDeIdade(birthDate)) throw new AppError('MENOR_DE_IDADE');
  }

  /** Grava endereços normalizados e devolve DTOs + texto do principal. */
  private async gravarEnderecos(userId: number, lista: Parameters<typeof normalizarEnderecos>[0]) {
    const enderecos = normalizarEnderecos(lista);
    if (!enderecos) throw new AppError('ENDERECOS_LIMITE');
    const quando = agora();
    const gravados = await this.users.substituirEnderecos(
      userId,
      enderecos.map((e) => ({
        label: e.rotulo,
        address: e.endereco,
        cep: e.cep,
        number: e.numero,
        reference: e.referencia,
        isPrimary: e.principal ? 1 : 0,
        createdAt: quando,
        updatedAt: quando,
      })),
    );
    return { dtos: gravados.map(enderecoDto), principalTexto: enderecoPrincipalTexto(enderecos) };
  }

  private async auditar(usuario: TokenPayload, userId: number, campos: string[]): Promise<void> {
    if (campos.length === 0) return;
    await this.users.registrarAuditoria({
      userId,
      actorId: usuario.sub,
      actorName: usuario.name,
      fields: campos.join(','),
      createdAt: agora(),
    });
  }

  async listar(usuario: TokenPayload): Promise<PerfilDto[]> {
    this.exigirAdmin(usuario);
    const lista = await this.users.listar();
    // Endereços de todos em 1 consulta (sem N+1).
    const enderecos = await this.users.enderecosDosUsuarios(lista.map((u) => u.id));
    return lista.map((u) =>
      perfilDto(u, enderecos.filter((e) => e.userId === u.id).map(enderecoDto)),
    );
  }

  async criar(usuario: TokenPayload, dto: CriarUsuarioDto): Promise<PerfilDto> {
    this.exigirAdmin(usuario);
    this.validarNascimento(dto.birthDate);
    if (await this.users.buscarPorUsername(dto.username))
      throw new ConflictError('USUARIO_JA_EXISTE');
    if (await this.users.buscarPorEmail(dto.email)) {
      throw new ConflictError('EMAIL_JA_CADASTRADO');
    }
    const quando = agora();
    const novo = await this.users.criar({
      name: dto.name,
      username: dto.username,
      email: dto.email,
      // Decisão: perfil criado pelo administrador = confirmação manual do
      // e-mail (nasce verificado, sem código). Assim atendente/cliente
      // cadastrado pela equipe não fica travado quando o provedor de
      // e-mail ainda não está configurado; o cadastro público, sim, exige
      // o código enviado ao e-mail.
      emailVerifiedAt: quando,
      passwordHash: await hashSenha(dto.password),
      role: dto.role,
      // Cliente nunca exclui; admin sempre pode; atendente/designer conforme liberado.
      canDelete:
        dto.role === 'admin'
          ? 1
          : (dto.role === 'atendente' || dto.role === 'designer') && dto.canDelete
            ? 1
            : 0,
      whatsapp: normalizarWhatsappBr(dto.whatsapp),
      document: dto.document ?? null,
      birthDate: dto.birthDate ?? null,
      maritalStatus: dto.maritalStatus ?? null,
      personType: dto.personType ?? tipoPessoaPorDocumento(dto.document ?? ''),
      // Dado definido já no cadastro pela adm conta como a 1ª vez.
      birthDateLockedAt: dto.birthDate ? quando : null,
      maritalStatusLockedAt: dto.maritalStatus ? quando : null,
      personTypeLockedAt: dto.personType ? quando : null,
      lastEditedBy: usuario.name,
      lastEditedAt: quando,
      createdAt: quando,
    });
    let enderecosDto: ReturnType<typeof enderecoDto>[] = [];
    if (dto.addresses) {
      const gravados = await this.gravarEnderecos(novo.id, dto.addresses);
      enderecosDto = gravados.dtos;
      await this.users.atualizar(novo.id, { address: gravados.principalTexto });
    }
    await this.auditar(usuario, novo.id, ['criacao']);
    if (novo.role === 'cliente') {
      await this.notifications?.notificarEquipe(usuario, {
        tipo: 'cliente_novo',
        titulo: 'Cliente novo cadastrado',
        mensagem: `${novo.name} foi cadastrado por ${usuario.name}.`,
        dedupe: `cliente_novo:usuario:${novo.id}`,
      });
    }
    const recarregado = (await this.users.buscarPorId(novo.id)) ?? novo;
    return perfilDto(recarregado, enderecosDto);
  }

  /**
   * Painel da administradora: edita qualquer informação do usuário —
   * inclusive nascimento/estado civil/tipo (travados para o próprio
   * usuário), endereços e confirmação manual do e-mail. Toda edição
   * grava auditoria (quem + quais campos, sem valores).
   */
  async atualizar(usuario: TokenPayload, id: number, dto: AtualizarUsuarioDto): Promise<void> {
    // Adm edita tudo; atendente/designer (mesmas permissões) editam SÓ
    // e-mail (e confirmação) de contas que não são de administradora.
    // Cliente não usa o painel.
    if (usuario.role === 'cliente') this.exigirAdmin(usuario);
    const existente = await this.users.buscarPorId(id);
    if (!existente) throw notFound('Perfil');
    if (usuario.role === 'atendente' || usuario.role === 'designer') {
      const outrosCampos = Object.entries(dto).some(
        ([campo, valor]) => valor !== undefined && !['email', 'emailVerified'].includes(campo),
      );
      if (outrosCampos || existente.role === 'admin') {
        throw forbidden(
          'Atendente/designer só pode editar o e-mail de clientes e funcionários (exceto administradora).',
        );
      }
    }
    this.validarNascimento(dto.birthDate);
    const alteracoes: Record<string, unknown> = {};
    const campos: string[] = [];
    const definir = (campo: string, valor: unknown) => {
      alteracoes[campo] = valor;
      campos.push(campo);
    };
    if (dto.name && dto.name !== existente.name) definir('name', dto.name);
    if (dto.username && dto.username !== existente.username) {
      // Usuário novo não pode ter espaço; o antigo com espaço continua
      // valendo até ser trocado (transição segura, manual §30).
      if (/\s/.test(dto.username))
        throw badRequest(
          'O usuário não pode ter espaços. Use letras, números, ponto ou underline, sem espaços (ex.: maria.silva).',
          [{ campo: 'username', mensagem: 'O usuário não pode ter espaços.' }],
        );
      const dono = await this.users.buscarPorUsername(dto.username);
      if (dono && dono.id !== id) throw new ConflictError('USUARIO_JA_EXISTE');
      definir('username', dto.username);
    }
    if (dto.email !== undefined && dto.email !== existente.email) {
      // dto.email null = adm removendo o e-mail (ou conta antiga sem
      // e-mail salva de novo): não busca dono nem marca verificado.
      if (dto.email) {
        const dono = await this.users.buscarPorEmail(dto.email);
        if (dono && dono.id !== id) throw new ConflictError('EMAIL_JA_CADASTRADO');
      }
      // Admin editando o e-mail = confirmação manual: marca verificado
      // agora e limpa códigos pendentes (verificação e recuperação).
      definir('email', dto.email);
      alteracoes.emailVerifiedAt = dto.email ? agora() : null;
      alteracoes.pendingEmail = null;
      alteracoes.pendingEmailCodeHash = null;
      alteracoes.pendingEmailExpiresAt = null;
      alteracoes.pendingEmailAttempts = 0;
      alteracoes.pendingEmailLastSentAt = null;
      Object.assign(alteracoes, CODIGOS_LIMPOS);
    } else if (dto.emailVerified === true && !existente.emailVerifiedAt) {
      // Confirmação manual sem trocar o e-mail: caminho alternativo
      // enquanto o envio de código não está ativado (o código "não
      // chega" porque não há provedor — a adm confirma em Perfis).
      definir('emailVerified', true);
      alteracoes.emailVerifiedAt = agora();
      Object.assign(alteracoes, CODIGOS_LIMPOS);
    } else if (dto.emailVerified === false && existente.emailVerifiedAt) {
      definir('emailVerified', false);
      alteracoes.emailVerifiedAt = null;
    }
    if (dto.role && dto.role !== existente.role) definir('role', dto.role);
    // Mesma regra da criação, também na edição (erro conhecido nº 2 do
    // docs/TESTES.md §8): cliente NUNCA pode excluir — nem pedindo
    // canDelete=true no PATCH, nem sendo rebaixado de funcionário com a
    // permissão ligada; admin sempre pode; atendente/designer conforme
    // liberado (sem pedido novo, mantém o que já tinha).
    const papelFinal = dto.role ?? existente.role;
    const canDeleteFinal =
      papelFinal === 'admin'
        ? 1
        : papelFinal === 'cliente'
          ? 0
          : typeof dto.canDelete === 'boolean'
            ? dto.canDelete
              ? 1
              : 0
            : existente.canDelete;
    if (canDeleteFinal !== existente.canDelete) definir('canDelete', canDeleteFinal);
    if (dto.whatsapp !== undefined && dto.whatsapp !== existente.whatsapp)
      definir('whatsapp', normalizarWhatsappBr(dto.whatsapp));
    if (dto.document !== undefined && dto.document !== existente.document)
      definir('document', dto.document);
    if (dto.birthDate !== undefined && dto.birthDate !== existente.birthDate) {
      definir('birthDate', dto.birthDate);
      alteracoes.birthDateLockedAt = dto.birthDate ? agora() : null;
    }
    if (dto.maritalStatus !== undefined && dto.maritalStatus !== existente.maritalStatus) {
      definir('maritalStatus', dto.maritalStatus);
      alteracoes.maritalStatusLockedAt = dto.maritalStatus ? agora() : null;
    }
    if (dto.personType !== undefined && dto.personType !== existente.personType) {
      definir('personType', dto.personType);
      alteracoes.personTypeLockedAt = dto.personType ? agora() : null;
    }
    if (dto.password) {
      definir('password', await hashSenha(dto.password));
      alteracoes.passwordHash = alteracoes.password;
      delete alteracoes.password;
      // Senha trocada pelo admin revoga as sessões antigas da pessoa.
      alteracoes.sessionVersion = (existente.sessionVersion ?? 0) + 1;
    }
    if (dto.addresses !== undefined) {
      const gravados = await this.gravarEnderecos(id, dto.addresses);
      definir('addresses', undefined);
      delete alteracoes.addresses;
      alteracoes.address = gravados.principalTexto;
    } else if (dto.address !== undefined && dto.address !== existente.address) {
      definir('address', dto.address);
    }
    if (campos.length === 0) return;
    alteracoes.lastEditedBy = usuario.name;
    alteracoes.lastEditedAt = agora();
    await this.users.atualizar(id, alteracoes as Partial<UsuarioRegistro>);
    await this.auditar(usuario, id, campos);
  }

  async excluir(usuario: TokenPayload, id: number): Promise<void> {
    this.exigirAdmin(usuario);
    if (id === usuario.sub) throw badRequest('Você não pode excluir o próprio perfil.');
    if (!(await this.users.buscarPorId(id))) throw notFound('Perfil');
    await this.users.excluir(id);
  }
}
