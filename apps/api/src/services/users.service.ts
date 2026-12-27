import { normalizarWhatsappBr } from '../domain/whatsapp';
import { erroClienteDuplicado, normalizarEmail } from '../domain/duplicidade-cliente';
import { AppError, badRequest, ConflictError, forbidden, notFound } from '../http/errors';
import { podeGerenciarPerfis, temPermissao } from '../domain/permissions';
import {
  CHAVES_PERMISSAO,
  ehPermissaoSensivel,
  type PermissaoChave,
} from '@cardgraf/regras/permissoes';
import {
  enderecoDto,
  enderecoPrincipalTexto,
  maiorDeIdade,
  normalizarEnderecos,
} from '../domain/perfil';
import { tipoPessoaPorDocumento } from '@cardgraf/regras/pagamento';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';
import { gerarCodigo6Digitos, hashCodigo, hashSenha, type TokenPayload } from '../security/auth';
import { EmailService } from './email.service';
import { WhatsappCodigoService } from './whatsapp-codigo.service';
import type { NotificationsService } from './notifications.service';
import type { LicenseService } from './license.service';
import {
  CODIGO_RECUPERACAO_LIMPO,
  CODIGOS_LIMPOS,
  TROCA_EMAIL_PENDENTE_LIMPA,
} from './auth.service';
import {
  perfilDto,
  type AtualizarUsuarioDto,
  type CriarUsuarioDto,
  type PerfilDto,
  type RedefinirSenhaUsuarioDto,
  type StatusAvisoEmail,
  type StatusAvisoInterno,
  type StatusAvisoWhatsapp,
} from '../dto/users.dto';

const agora = () => new Date().toISOString();

/** Perfis de login — somente o administrador gerencia (painel completo). */
export class UsersService {
  private readonly email: EmailService;
  private readonly whatsapp: WhatsappCodigoService;

  constructor(
    private users: UsersRepository,
    private notifications?: NotificationsService,
    email?: EmailService,
    private jwtSecret = '',
    whatsapp?: WhatsappCodigoService,
    private licenca?: LicenseService,
  ) {
    this.email = email ?? new EmailService();
    // Sem serviço injetado = WhatsApp não configurado (aviso honesto
    // 'nao_configurado' na redefinição, sem fingir envio).
    this.whatsapp = whatsapp ?? new WhatsappCodigoService();
  }

  private exigirAdmin(usuario: TokenPayload) {
    if (!podeGerenciarPerfis(usuario)) throw forbidden('Só o administrador gerencia perfis.');
  }

  private exigirVerPerfis(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'pessoas.ver_perfis')) {
      throw forbidden('Você não tem permissão para ver perfis de acesso.');
    }
  }

  private exigirGerenciarUsuarios(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'pessoas.gerenciar_usuarios')) {
      throw forbidden('Você não tem permissão para gerenciar usuários.');
    }
  }

  private async resolverPerfilAcesso(role: string, accessProfileId?: number | null) {
    if (role === 'cliente') {
      const cliente = await this.users.buscarPerfilAcessoPorChave?.('cliente');
      return cliente?.id ?? null;
    }
    if (accessProfileId) {
      const perfil = await this.users.buscarPerfilAcesso?.(accessProfileId);
      if (!perfil || perfil.active !== 1) throw badRequest('Perfil de acesso inválido ou inativo.');
      if (perfil.systemKey === 'cliente') {
        throw badRequest('Funcionário não pode usar o perfil fixo de Cliente.');
      }
      return perfil.id;
    }
    const sistema = await this.users.buscarPerfilAcessoPorChave?.(role);
    return sistema?.id ?? null;
  }

  private async enriquecerPerfis(lista: UsuarioRegistro[]): Promise<PerfilDto[]> {
    const [enderecos, perfis, permissoes, excecoes] = await Promise.all([
      this.users.enderecosDosUsuarios?.(lista.map((u) => u.id)) ?? Promise.resolve([]),
      this.users.listarPerfisAcesso?.() ?? Promise.resolve([]),
      this.users.permissoesDosPerfis?.([
        ...new Set(lista.map((u) => u.accessProfileId).filter((id): id is number => !!id)),
      ]) ?? Promise.resolve([]),
      this.users.excecoesPermissaoUsuarios?.(lista.map((u) => u.id)) ?? Promise.resolve([]),
    ]);
    return lista.map((u) => {
      const perfil = perfis.find((item) => item.id === u.accessProfileId);
      let efetivas: PermissaoChave[] = [];
      if (u.role === 'admin' && u.isPrimaryAdmin === 1) efetivas = [...CHAVES_PERMISSAO];
      else if (u.role !== 'cliente' && perfil?.active === 1) {
        const conjunto = new Set<string>(
          permissoes
            .filter((item) => item.profileId === perfil.id)
            .map((item) => item.permissionKey),
        );
        for (const excecao of excecoes.filter((item) => item.userId === u.id)) {
          if (excecao.allowed === 1) conjunto.add(excecao.permissionKey);
          else conjunto.delete(excecao.permissionKey);
        }
        efetivas = CHAVES_PERMISSAO.filter(
          (chave) => conjunto.has(chave) && (u.role === 'admin' || !ehPermissaoSensivel(chave)),
        );
      }
      return perfilDto(
        {
          ...u,
          canDelete:
            efetivas.includes('pedidos.excluir_cancelado') ||
            efetivas.includes('pedidos.excluir_qualquer')
              ? 1
              : u.role === 'cliente'
                ? 0
                : u.canDelete,
          accessProfileName: perfil?.name ?? (u.role === 'cliente' ? 'Cliente' : null),
          permissions: efetivas,
        },
        enderecos.filter((e) => e.userId === u.id).map(enderecoDto),
      );
    });
  }

  private async auditarPermissao(
    usuario: TokenPayload,
    alvo: UsuarioRegistro,
    action: string,
    before: unknown,
    after: unknown,
  ) {
    await this.users.registrarAuditoriaPermissao?.({
      actorUserId: usuario.sub,
      actorName: usuario.name,
      action,
      targetType: 'user',
      targetId: alvo.id,
      targetName: alvo.name,
      beforeJson: JSON.stringify(before),
      afterJson: JSON.stringify(after),
      createdAt: agora(),
    });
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
    this.exigirVerPerfis(usuario);
    return this.enriquecerPerfis(await this.users.listar());
  }

  async criar(usuario: TokenPayload, dto: CriarUsuarioDto): Promise<PerfilDto> {
    this.exigirGerenciarUsuarios(usuario);
    // Criar conta define a senha inicial de outra pessoa: sensível, só adm.
    if (!temPermissao(usuario, 'pessoas.redefinir_senha')) {
      throw forbidden('Só a administradora cria conta definindo a senha inicial.');
    }
    if (dto.role !== 'cliente') await this.licenca?.exigirNovoUsuarioEquipe();
    this.validarNascimento(dto.birthDate);
    if (await this.users.buscarPorUsername(dto.username))
      throw new ConflictError('USUARIO_JA_EXISTE');
    const donoEmail = await this.users.buscarPorEmail(normalizarEmail(dto.email) ?? dto.email);
    if (donoEmail) {
      // Só a adm chega aqui: pode ver de quem é o e-mail e usar o
      // cadastro existente em vez de duplicar a pessoa.
      throw erroClienteDuplicado(
        'email',
        {
        userId: donoEmail.id,
        name: donoEmail.name,
        whatsapp: donoEmail.whatsapp ?? undefined,
        email: donoEmail.email,
        },
        'EMAIL_JA_CADASTRADO',
      );
    }
    const quando = agora();
    const novo = await this.users.criar({
      name: dto.name,
      username: dto.username,
      email: normalizarEmail(dto.email),
      // Decisão: perfil criado pelo administrador = confirmação manual do
      // e-mail (nasce verificado, sem código). Assim atendente/cliente
      // cadastrado pela equipe não fica travado quando o provedor de
      // e-mail ainda não está configurado; o cadastro público, sim, exige
      // o código enviado ao e-mail.
      emailVerifiedAt: quando,
      passwordHash: await hashSenha(dto.password),
      // Senha definida pela administradora é TEMPORÁRIA (Rodada 3B):
      // a pessoa só usa o sistema depois de trocar no primeiro acesso.
      mustChangePassword: 1,
      passwordChangedAt: quando,
      role: dto.role,
      accessProfileId: await this.resolverPerfilAcesso(dto.role, dto.accessProfileId),
      isPrimaryAdmin: 0,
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
      // Estado civil não é mais coletado (legado ignorado).
      maritalStatus: null,
      personType: dto.personType ?? tipoPessoaPorDocumento(dto.document ?? ''),
      // Dado definido já no cadastro pela adm conta como a 1ª vez.
      birthDateLockedAt: dto.birthDate ? quando : null,
      maritalStatusLockedAt: null,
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
    if ((dto.role === 'atendente' || dto.role === 'designer') && dto.canDelete) {
      await this.users.definirExcecaoPermissao?.(novo.id, 'pedidos.excluir_cancelado', true);
    }
    await this.auditar(usuario, novo.id, ['criacao']);
    await this.auditarPermissao(
      usuario,
      novo,
      'criar_usuario',
      {},
      {
      role: novo.role,
      accessProfileId: novo.accessProfileId ?? null,
      canDelete: novo.canDelete === 1,
      },
    );
    if (novo.role === 'cliente') {
      await this.notifications?.notificarEquipe(usuario, {
        tipo: 'cliente_novo',
        titulo: 'Cliente novo cadastrado',
        mensagem: `${novo.name} foi cadastrado por ${usuario.name}.`,
        dedupe: `cliente_novo:usuario:${novo.id}`,
      });
    }
    const recarregado = (await this.users.buscarPorId(novo.id)) ?? novo;
    const [dtoSaida] = await this.enriquecerPerfis([recarregado]);
    return { ...dtoSaida, addresses: enderecosDto.length ? enderecosDto : dtoSaida.addresses };
  }

  /**
   * Painel da administradora: edita qualquer informação do usuário —
   * inclusive nascimento/tipo (travados para o próprio
   * usuário), endereços e confirmação manual do e-mail. Toda edição
   * grava auditoria (quem + quais campos, sem valores).
   */
  async atualizar(usuario: TokenPayload, id: number, dto: AtualizarUsuarioDto): Promise<void> {
    // Decisão da Suelen em 15/12/2026: SÓ a administradora altera
    // e-mail — o dela e o de qualquer outra pessoa. Atendente/designer
    // não alteram e-mail de ninguém (nem o próprio já cadastrado) e
    // cliente não usa o painel. Adicionar o PRIMEIRO e-mail uma única
    // vez, com código, continua valendo em Meu perfil (não é alterar).
    if (
      (dto.email !== undefined || dto.emailVerified !== undefined) &&
      !temPermissao(usuario, 'pessoas.alterar_email')
    ) {
      throw new AppError(
        'EMAIL_SOMENTE_ADMIN',
        'Só a administradora pode alterar e-mail. Fale com a gráfica.',
      );
    }
    // Senha NÃO se altera na edição geral (Rodada 3B) — nem pela
    // administradora: o caminho é a ação específica "Redefinir
    // senha" (POST /api/users/:id/reset-password), com confirmação
    // de identidade, motivo, auditoria e troca obrigatória. Campo
    // vazio é o formulário antigo sem intenção de trocar: ignora.
    if (dto.password) {
      throw new AppError('SENHA_SOMENTE_ACAO_REDEFINIR', undefined, [
        { campo: 'password', mensagem: 'Use a ação específica "Redefinir senha" em Perfis.' },
      ]);
    }
    this.exigirGerenciarUsuarios(usuario);
    const existente = await this.users.buscarPorId(id);
    if (!existente) throw notFound('Perfil');
    if (existente.isPrimaryAdmin === 1) {
      if (dto.role && dto.role !== 'admin') {
        throw forbidden('A administradora principal não pode ser rebaixada.');
      }
      if (dto.accessProfileId !== undefined && dto.accessProfileId !== existente.accessProfileId) {
        throw forbidden('A administradora principal não pode perder o controle do sistema.');
      }
    }
    // Anti-autopromoção (Rodada 3B): quem só tem
    // pessoas.gerenciar_usuarios edita dados, mas NÃO muda role,
    // perfil de acesso nem a exceção de exclusão (canDelete) de
    // ninguém — isso é só da administradora (role admin). E ninguém,
    // nem a administradora, muda o PRÓPRIO role/perfil/canDelete
    // pelo painel: outra administradora faz, ou fica como está.
    const mudaRole = Boolean(dto.role && dto.role !== existente.role);
    const mudaPerfilAcesso =
      // Cliente tem perfil fixo: accessProfileId enviado p/ cliente
      // é ignorado pela regra, não é mudança de acesso.
      (dto.role ?? existente.role) !== 'cliente' &&
      dto.accessProfileId !== undefined &&
      dto.accessProfileId !== (existente.accessProfileId ?? null);
    const mudaCanDelete =
      typeof dto.canDelete === 'boolean' &&
      (dto.canDelete ? 1 : 0) !== existente.canDelete &&
      // Admin sempre pode e cliente nunca: nesses papéis o valor é
      // forçado pela regra, não é escolha de quem edita.
      (dto.role ?? existente.role) !== 'admin' &&
      (dto.role ?? existente.role) !== 'cliente';
    if (mudaRole || mudaPerfilAcesso || mudaCanDelete) {
      if (id === usuario.sub) {
        throw forbidden('Você não pode mudar o seu próprio perfil de acesso pelo painel.');
      }
      if (usuario.role !== 'admin') {
        throw forbidden(
          'Só a administradora muda o perfil de acesso, o tipo de conta ou a permissão de excluir de outra pessoa.',
        );
      }
    }
    if (existente.role === 'admin' && dto.role && dto.role !== 'admin') {
      const admins = (await this.users.listar()).filter((u) => u.role === 'admin');
      if (admins.length <= 1) {
        throw badRequest('O sistema precisa manter pelo menos uma administradora.');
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
    if (
      dto.email !== undefined &&
      normalizarEmail(dto.email) !== normalizarEmail(existente.email)
    ) {
      if (!dto.email) {
        // Remover o e-mail (dto.email null): só a adm, vale na hora e
        // limpa qualquer troca pendente. Não há código para enviar.
        definir('email', null);
        alteracoes.emailVerifiedAt = null;
        alteracoes.pendingEmail = null;
        alteracoes.pendingEmailCodeHash = null;
        alteracoes.pendingEmailExpiresAt = null;
        alteracoes.pendingEmailAttempts = 0;
        alteracoes.pendingEmailLastSentAt = null;
        Object.assign(alteracoes, CODIGOS_LIMPOS);
      } else {
        const novoEmail = normalizarEmail(dto.email) ?? dto.email;
        const dono = await this.users.buscarPorEmail(novoEmail);
        if (dono && dono.id !== id)
          throw erroClienteDuplicado(
            'email',
            {
            userId: dono.id,
            name: dono.name,
            whatsapp: dono.whatsapp ?? undefined,
            email: dono.email,
            },
            'EMAIL_JA_CADASTRADO',
          );
        // Troca pedida pela adm NÃO vale na hora: o e-mail atual
        // continua valendo, um código vai para o NOVO e-mail e o
        // ANTIGO recebe aviso. A troca só se completa quando a pessoa
        // confirma o código em Meu perfil (email-change/confirm).
        // Sem provedor de e-mail, erro claro e nada muda.
        if (!this.email.configurado) throw new AppError('EMAIL_NAO_CONFIGURADO');
        const codigo = gerarCodigo6Digitos();
        definir('email', novoEmail);
        // O campo email em si NÃO muda ainda: só a pendência é gravada.
        delete alteracoes.email;
        alteracoes.pendingEmail = novoEmail;
        alteracoes.pendingEmailCodeHash = await hashCodigo(
          codigo,
          this.jwtSecret,
          id,
          'trocar-email',
        );
        alteracoes.pendingEmailExpiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
        alteracoes.pendingEmailAttempts = 0;
        alteracoes.pendingEmailLastSentAt = agora();
        // Envia antes de gravar o restante: se o provedor falhar, a
        // edição inteira falha sem deixar pendência órfã no banco.
        await this.email.enviarCodigoTrocaEmail(novoEmail, existente.name, codigo);
        if (existente.email) {
          await this.email.enviarAvisoTrocaEmail(existente.email, existente.name, novoEmail);
        }
      }
    } else if (dto.emailVerified === true && !existente.emailVerifiedAt) {
      // Confirmação manual do e-mail ATUAL (sem trocar): caminho
      // alternativo enquanto o envio de código não está ativado.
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
    if (dto.accessProfileId !== undefined || (dto.role && dto.role !== existente.role)) {
      const perfilFinal = await this.resolverPerfilAcesso(
        papelFinal,
        dto.accessProfileId !== undefined ? dto.accessProfileId : undefined,
      );
      if (perfilFinal !== (existente.accessProfileId ?? null)) {
        definir('accessProfileId', perfilFinal);
      }
    }
    if (dto.whatsapp !== undefined && dto.whatsapp !== existente.whatsapp)
      definir('whatsapp', normalizarWhatsappBr(dto.whatsapp));
    if (dto.document !== undefined && dto.document !== existente.document)
      definir('document', dto.document);
    if (dto.birthDate !== undefined && dto.birthDate !== existente.birthDate) {
      definir('birthDate', dto.birthDate);
      alteracoes.birthDateLockedAt = dto.birthDate ? agora() : null;
    }
    // maritalStatus legado é ignorado: não grava valor novo nem
    // apaga o histórico guardado no banco.
    if (dto.personType !== undefined && dto.personType !== existente.personType) {
      definir('personType', dto.personType);
      alteracoes.personTypeLockedAt = dto.personType ? agora() : null;
    }
    // Passo 7: mudar perfil (role) ou permissão de exclusão
    // (canDelete) incrementa a versão da sessão: qualquer acesso
    // aberto antes da mudança deixa de valer e a pessoa precisa
    // entrar de novo. Senha não entra aqui: é a ação específica
    // redefinirSenha, que também revoga as sessões.
    if (campos.includes('role') || campos.includes('canDelete')) {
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
    if (typeof dto.canDelete === 'boolean' && papelFinal !== 'cliente') {
      await this.users.definirExcecaoPermissao?.(id, 'pedidos.excluir_cancelado', dto.canDelete);
    }
    if (papelFinal === 'cliente') {
      await this.users.definirExcecaoPermissao?.(id, 'pedidos.excluir_cancelado', false);
    }
    await this.auditar(usuario, id, campos);
    if (campos.some((campo) => ['role', 'accessProfileId', 'canDelete'].includes(campo))) {
      await this.auditarPermissao(
        usuario,
        existente,
        'atualizar_acesso_usuario',
        {
          role: existente.role,
          accessProfileId: existente.accessProfileId ?? null,
          canDelete: existente.canDelete === 1,
        },
        {
          role: papelFinal,
          accessProfileId:
            (alteracoes.accessProfileId as number | null | undefined) ??
            existente.accessProfileId ??
            null,
          canDelete: canDeleteFinal === 1,
        },
      );
    }
  }

  /**
   * Redefine a senha de OUTRA pessoa (ação separada e sensível,
   * Rodada 3B — POST /api/users/:id/reset-password).
   *
   * Regras do alvo, para ninguém tomar a conta da dona:
   * - ninguém redefine a PRÓPRIA senha por este painel (use Meu
   *   perfil ou "esqueci minha senha");
   * - outra administradora só a principal redefine;
   * - a principal ninguém além dela mesma — logo, a principal NÃO é
   *   redefinível por este painel.
   * Cliente e equipe (atendente/designer) podem ser alvo.
   *
   * A temporária definida pela administradora só é gravada como
   * hash, obriga troca no primeiro acesso, revoga as sessões
   * (sessionVersion+1), limpa o código de recuperação e cancela
   * troca de e-mail pendente. Auditoria de segurança registra quem,
   * em quem, método de identidade e motivo — nunca a senha nem
   * documento. Avisos (sininho, e-mail verificado, WhatsApp
   * cadastrado) vão SEM a senha e com status honesto por canal;
   * falha de aviso não desfaz a redefinição.
   */
  async redefinirSenha(
    usuario: TokenPayload,
    id: number,
    dto: RedefinirSenhaUsuarioDto,
  ): Promise<{
    user: PerfilDto;
    notices: {
      internal: StatusAvisoInterno;
      email: StatusAvisoEmail;
      whatsapp: StatusAvisoWhatsapp;
    };
  }> {
    // Sensível e não delegável: role admin + gerenciar usuários +
    // redefinir senha (temPermissao já barra a sensível p/ não-admin;
    // o role é conferido de novo aqui, sem depender só do perfil).
    if (
      usuario.role !== 'admin' ||
      !temPermissao(usuario, 'pessoas.gerenciar_usuarios') ||
      !temPermissao(usuario, 'pessoas.redefinir_senha')
    ) {
      throw forbidden('Só a administradora redefine a senha de outra pessoa.');
    }
    // Segunda trava além do Zod da rota (chamada direta ao service).
    if (dto.identityConfirmed !== true) {
      throw badRequest('Confirme que você conferiu a identidade da pessoa.');
    }
    const motivo = dto.reason?.trim() ?? '';
    if (motivo.length < 3 || motivo.length > 500) {
      throw badRequest('Escreva o motivo da redefinição (de 3 a 500 caracteres).');
    }
    if (
      !dto.temporaryPassword ||
      dto.temporaryPassword.length < 6 ||
      dto.temporaryPassword.length > 128
    ) {
      throw badRequest('Senha temporária com 6 a 128 caracteres.');
    }
    const alvo = await this.users.buscarPorId(id);
    if (!alvo) throw notFound('Perfil');
    if (id === usuario.sub) {
      throw forbidden(
        'Você não redefine a própria senha por este painel. Use Meu perfil ou "esqueci minha senha".',
      );
    }
    if (alvo.isPrimaryAdmin === 1) {
      throw forbidden(
        'A senha da administradora principal não é redefinida pelo painel: só ela mesma, em Meu perfil ou pelo "esqueci minha senha".',
      );
    }
    if (alvo.role === 'admin') {
      // Outra administradora: só a principal. O banco manda (token
      // pode estar velho); sem registro do ator, vale o payload.
      const ator = await this.users.buscarPorId(usuario.sub).catch(() => undefined);
      const atorEhPrincipal = ator
        ? ator.role === 'admin' && ator.isPrimaryAdmin === 1
        : usuario.isPrimaryAdmin === true;
      if (!atorEhPrincipal) {
        throw forbidden('Só a administradora principal redefine a senha de outra administradora.');
      }
    }
    const quando = agora();
    const novaVersaoSessao = (alvo.sessionVersion ?? 0) + 1;
    // Auditoria ANTES de trocar: redefinição sem registro não
    // acontece (se gravar a auditoria falhar, a senha não muda).
    await this.users.registrarAuditoriaSeguranca?.({
      actorId: usuario.sub,
      actorName: usuario.name,
      targetId: alvo.id,
      targetName: alvo.name,
      action: 'redefinir_senha_usuario',
      identityMethod: dto.identityMethod,
      reason: motivo,
      detailsJson: JSON.stringify({
        mustChangePassword: true,
        sessionsRevoked: true,
        pendingEmailChangeCancelled: Boolean(alvo.pendingEmail),
      }),
      createdAt: quando,
    });
    await this.users.atualizar(id, {
      passwordHash: await hashSenha(dto.temporaryPassword),
      mustChangePassword: 1,
      passwordChangedAt: quando,
      sessionVersion: novaVersaoSessao,
      ...CODIGO_RECUPERACAO_LIMPO,
      ...TROCA_EMAIL_PENDENTE_LIMPA,
      lastEditedBy: usuario.name,
      lastEditedAt: quando,
    });
    await this.auditar(usuario, id, ['password']);
    // Avisos sem a senha, status honesto por canal; falha de aviso
    // não desfaz a redefinição já gravada e auditada.
    const internal: StatusAvisoInterno =
      this.notifications &&
      (await this.notifications.notificarUsuario(usuario, id, {
        tipo: 'senha_redefinida',
        titulo: 'Sua senha foi redefinida',
        mensagem:
          'A administradora redefiniu a sua senha e encerrou as sessões abertas. ' +
          'Entre com a senha temporária informada pela equipe e troque por uma ' +
          'definitiva no primeiro acesso.',
        dedupe: `senha_redefinida:usuario:${id}:sv${novaVersaoSessao}`,
      }))
        ? 'registrado'
        : 'falhou';
    let email: StatusAvisoEmail;
    if (!alvo.email || !alvo.emailVerifiedAt) {
      email = 'sem_email_verificado';
    } else if (!this.email.configurado) {
      email = 'nao_configurado';
    } else {
      try {
        email = (await this.email.enviarAvisoSenhaRedefinida(alvo.email, alvo.name)).enviado
          ? 'enviado'
          : 'falhou';
      } catch {
        email = 'falhou';
      }
    }
    let whatsapp: StatusAvisoWhatsapp;
    if (!alvo.whatsapp || !normalizarWhatsappBr(alvo.whatsapp)) {
      whatsapp = 'sem_whatsapp';
    } else if (!this.whatsapp.configurado) {
      whatsapp = 'nao_configurado';
    } else {
      try {
        whatsapp = (await this.whatsapp.enviarAvisoSenhaRedefinida(alvo.whatsapp, alvo.name))
          .enviado
          ? 'enviado'
          : 'falhou';
      } catch {
        whatsapp = 'falhou';
      }
    }
    const recarregado = (await this.users.buscarPorId(id)) ?? {
      ...alvo,
      mustChangePassword: 1,
      passwordChangedAt: quando,
      sessionVersion: novaVersaoSessao,
      lastEditedBy: usuario.name,
      lastEditedAt: quando,
    };
    const [user] = await this.enriquecerPerfis([recarregado]);
    return { user, notices: { internal, email, whatsapp } };
  }

  async excluir(usuario: TokenPayload, id: number): Promise<void> {
    this.exigirGerenciarUsuarios(usuario);
    if (id === usuario.sub) throw badRequest('Você não pode excluir o próprio perfil.');
    const existente = await this.users.buscarPorId(id);
    if (!existente) throw notFound('Perfil');
    if (existente.isPrimaryAdmin === 1) {
      throw forbidden('A administradora principal não pode ser excluída.');
    }
    if (existente.role === 'admin') {
      const admins = (await this.users.listar()).filter((u) => u.role === 'admin');
      if (admins.length <= 1) {
        throw badRequest('O sistema precisa manter pelo menos uma administradora.');
      }
    }
    await this.auditarPermissao(
      usuario,
      existente,
      'excluir_usuario',
      {
        role: existente.role,
        accessProfileId: existente.accessProfileId ?? null,
        canDelete: existente.canDelete === 1,
      },
      {},
    );
    await this.users.excluir(id);
  }
}
