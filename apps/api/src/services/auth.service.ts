import {
  AppError,
  badRequest,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../http/errors';
import { tipoPessoaPorDocumento } from '../domain/pagamento';
import { normalizarWhatsappBr } from '../domain/whatsapp';
import {
  enderecoDto,
  enderecoPrincipalTexto,
  maiorDeIdade,
  normalizarEnderecos,
  podeDefinirCampoTravavel,
  type EnderecoUsuario,
} from '../domain/perfil';
import type { ConfigRepository } from '../repositories/config.repository';
import type { NotificationsService } from './notifications.service';
import { EmailService } from './email.service';
import { WhatsappCodigoService } from './whatsapp-codigo.service';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';
import {
  conferirCodigo,
  conferirSenha,
  criarToken,
  gerarCodigo6Digitos,
  hashCodigo,
  hashSenha,
  type TokenPayload,
} from '../security/auth';
import {
  VERSAO_LGPD,
  usuarioDto,
  type LoginDto,
  type RedefinirSenhaDto,
  type RegistrarClienteDto,
  type SetupDto,
  type TrocarSenhaDto,
  type UsuarioDto,
  type CanalCodigo,
  type VerificarEmailDto,
} from '../dto/auth.dto';

const agora = () => new Date().toISOString();
/** Código de verificação/recuperação/troca: vale 30 minutos, máx. 5 tentativas. */
const VALIDADE_CODIGO_MS = 30 * 60_000;
const MAX_TENTATIVAS_CODIGO = 5;
/** Intervalo mínimo entre envios de código para a mesma conta. */
const COOLDOWN_ENVIO_MS = 60_000;

/** Campos de código limpos (após sucesso ou confirmação manual do admin). */
export const CODIGOS_LIMPOS = {
  emailVerificationCodeHash: null,
  emailVerificationExpiresAt: null,
  emailVerificationAttempts: 0,
  emailCodeLastSentAt: null,
  passwordResetCodeHash: null,
  passwordResetExpiresAt: null,
  passwordResetAttempts: 0,
  passwordResetLastSentAt: null,
} as const;

/**
 * Regras de autenticação e primeiro acesso.
 *
 * E-mail (V7): cadastro público e setup (com provedor configurado) exigem
 * confirmar o código de 6 dígitos enviado ao e-mail; sem provedor, nada é
 * fingido — a conta fica pendente e a resposta avisa. Contas antigas sem
 * e-mail (grandfather da migration) entram normalmente. Perfil criado/
 * editado pelo administrador vale como confirmação manual (verificado).
 */
export class AuthService {
  private readonly email: EmailService;
  private readonly whatsappCodigo: WhatsappCodigoService;

  constructor(
    private users: UsersRepository,
    private jwtSecret: string,
    private aoCriarAdmin: () => Promise<void>,
    private config?: ConfigRepository,
    private notifications?: NotificationsService,
    email?: EmailService,
    whatsappCodigo?: WhatsappCodigoService,
  ) {
    // Sem serviço injetado = provedor não configurado (não finge envio).
    this.email = email ?? new EmailService();
    this.whatsappCodigo = whatsappCodigo ?? new WhatsappCodigoService();
  }

  /** Canais de código realmente ativos (só booleanos, sem segredo). */
  canaisCodigo() {
    return {
      canaisCodigo: {
        email: this.email.configurado,
        whatsapp: this.whatsappCodigo.configurado,
      },
    };
  }

  /**
   * Canal efetivo: o escolhido, se estiver ativo (WhatsApp exige número
   * cadastrado); senão o outro canal ativo; senão o escolhido/e-mail
   * (resposta honesta de indisponível, sem fingir envio).
   */
  /** Canal das respostas genéricas (reenvio/esqueci): NÃO depende da
   * conta existir/ter WhatsApp, p/ não vazar existência na resposta. */
  private canalGenerico(escolhido: CanalCodigo | undefined): CanalCodigo {
    if (escolhido === 'whatsapp' && this.whatsappCodigo.configurado) return 'whatsapp';
    if (escolhido === 'email' && this.email.configurado) return 'email';
    if (escolhido) return escolhido;
    return this.email.configurado ? 'email' : this.whatsappCodigo.configurado ? 'whatsapp' : 'email';
  }

  private canalEfetivo(
    escolhido: CanalCodigo | undefined,
    usuario: UsuarioRegistro,
  ): CanalCodigo {
    const emailOk = this.email.configurado && Boolean(usuario.email);
    const whatsOk = this.whatsappCodigo.configurado && Boolean(usuario.whatsapp);
    if (escolhido === 'whatsapp') return whatsOk ? 'whatsapp' : emailOk ? 'email' : 'whatsapp';
    if (escolhido === 'email') return emailOk ? 'email' : whatsOk ? 'whatsapp' : 'email';
    return emailOk ? 'email' : whatsOk ? 'whatsapp' : 'email';
  }

  async precisaAdmin(): Promise<boolean> {
    return !(await this.users.existeAdmin());
  }

  private async sessao(usuario: UsuarioRegistro) {
    const payload = {
      sub: usuario.id,
      name: usuario.name,
      role: usuario.role as TokenPayload['role'],
      canDelete: usuario.canDelete === 1,
      sv: usuario.sessionVersion ?? 0,
    };
    const enderecos = await this.users.enderecosDoUsuario(usuario.id);
    return {
      token: await criarToken(payload, this.jwtSecret),
      user: usuarioDto({ ...usuario, addresses: enderecos.map(enderecoDto) }) as UsuarioDto,
    };
  }

  /**
   * Confere a sessão no banco (1 busca pela PK por requisição autenticada):
   * usuário excluído ou `sv` diferente (senha trocada/redefinida) revoga o
   * token. Token antigo sem `sv` vale 0, igual às contas existentes.
   *
   * Perfil e permissão de exclusão vêm SEMPRE do banco, nunca do token:
   * se a adm rebaixar um atendente para cliente (ou tirar o `canDelete`),
   * o token antigo passa a valer com o perfil novo na hora, sem esperar
   * expirar (erro conhecido nº 3 do docs/TESTES.md §8, corrigido).
   * Devolve o payload atualizado, ou null se a sessão não vale mais.
   */
  async sessaoAtual(payload: TokenPayload): Promise<TokenPayload | null> {
    const registro = await this.users.buscarPorId(payload.sub);
    if (!registro) return null;
    if ((registro.sessionVersion ?? 0) !== (payload.sv ?? 0)) return null;
    return {
      ...payload,
      name: registro.name,
      role: registro.role as TokenPayload['role'],
      canDelete: registro.canDelete === 1,
    };
  }

  async conferirSessao(payload: TokenPayload): Promise<boolean> {
    return (await this.sessaoAtual(payload)) !== null;
  }

  private async garantirEmailUnico(email: string, excetoId?: number) {
    const existente = await this.users.buscarPorEmail(email);
    if (existente && existente.id !== excetoId) {
      throw new ConflictError('EMAIL_JA_CADASTRADO');
    }
  }

  private podeReenviar(ultimoEnvio: string | null): boolean {
    if (!ultimoEnvio) return true;
    const quando = new Date(ultimoEnvio).getTime();
    return Number.isNaN(quando) || Date.now() - quando >= COOLDOWN_ENVIO_MS;
  }

  /**
   * Gera um código novo de verificação (invalida o anterior), guarda só o
   * hash e envia. Devolve se o e-mail saiu; falha do provedor mantém a
   * conta pendente e libera o reenvio (sem cooldown), sem fingir envio.
   */
  private async emitirCodigoVerificacao(
    usuario: UsuarioRegistro,
    canal: CanalCodigo = 'email',
  ): Promise<boolean> {
    if (!usuario.email) return false;
    const codigo = gerarCodigo6Digitos();
    await this.users.atualizar(usuario.id, {
      emailVerificationCodeHash: await hashCodigo(codigo, this.jwtSecret, usuario.id, 'verificar'),
      emailVerificationExpiresAt: new Date(Date.now() + VALIDADE_CODIGO_MS).toISOString(),
      emailVerificationAttempts: 0,
      emailCodeLastSentAt: agora(),
    });
    try {
      const resultado =
        canal === 'whatsapp' && usuario.whatsapp
          ? await this.whatsappCodigo.enviarCodigoVerificacao(
              usuario.whatsapp,
              usuario.name,
              codigo,
            )
          : await this.email.enviarCodigoVerificacao(usuario.email, usuario.name, codigo);
      return resultado.enviado;
    } catch {
      await this.users.atualizar(usuario.id, { emailCodeLastSentAt: null });
      return false;
    }
  }

  /** Igual ao de verificação, mas para recuperação de senha. */
  private async emitirCodigoRecuperacao(
    usuario: UsuarioRegistro,
    canal: CanalCodigo = 'email',
  ): Promise<boolean> {
    if (!usuario.email) return false;
    const codigo = gerarCodigo6Digitos();
    await this.users.atualizar(usuario.id, {
      passwordResetCodeHash: await hashCodigo(codigo, this.jwtSecret, usuario.id, 'reset'),
      passwordResetExpiresAt: new Date(Date.now() + VALIDADE_CODIGO_MS).toISOString(),
      passwordResetAttempts: 0,
      passwordResetLastSentAt: agora(),
    });
    try {
      const resultado =
        canal === 'whatsapp' && usuario.whatsapp
          ? await this.whatsappCodigo.enviarCodigoRecuperacao(
              usuario.whatsapp,
              usuario.name,
              codigo,
            )
          : await this.email.enviarCodigoRecuperacao(usuario.email, usuario.name, codigo);
      return resultado.enviado;
    } catch {
      await this.users.atualizar(usuario.id, { passwordResetLastSentAt: null });
      return false;
    }
  }

  async setup(dto: SetupDto) {
    if (dto.lgpdAccepted === false) throw new AppError('LGPD_NAO_ACEITA');
    if (await this.users.existeAdmin()) throw new ConflictError('ADMIN_JA_CRIADO');
    if (await this.users.buscarPorUsername(dto.username)) {
      throw new ConflictError('USUARIO_JA_EXISTE');
    }
    await this.garantirEmailUnico(dto.email);
    const configurado = this.email.configurado;
    const admin = await this.users.criar({
      name: dto.name,
      username: dto.username,
      email: dto.email,
      // Bootstrap: com provedor de e-mail configurado, o administrador
      // confirma o código como qualquer cadastro (sem sessão antes disso).
      // SEM provedor, marca verificado na hora — senão uma instalação nova
      // ficaria trancada sem ninguém conseguir entrar para configurar o
      // e-mail. É a única exceção, e só vale para o primeiro administrador.
      emailVerifiedAt: configurado ? null : agora(),
      passwordHash: await hashSenha(dto.password),
      role: 'admin',
      canDelete: 1,
      lgpdAcceptedAt: dto.lgpdAccepted ? agora() : null,
      lgpdVersion: dto.lgpdAccepted ? VERSAO_LGPD : null,
      createdAt: agora(),
    });
    if (dto.lgpdAccepted) await this.config?.registrarAceiteLgpd(admin.id, VERSAO_LGPD, agora());
    await this.aoCriarAdmin();
    if (!configurado) return this.sessao(admin);
    const emailSent = await this.emitirCodigoVerificacao(admin);
    return {
      needsEmailVerification: true,
      email: admin.email,
      emailDeliveryConfigured: true,
      emailSent,
    };
  }

  async login(dto: LoginDto) {
    // Usuário OU e-mail: tenta o nome de usuário primeiro (conta antiga
    // pode ter usuário parecido com e-mail) e depois o e-mail cadastrado.
    const identificador = dto.username.trim().toLowerCase();
    const usuario =
      (await this.users.buscarPorUsername(identificador)) ??
      (identificador.includes('@') ? await this.users.buscarPorEmail(identificador) : undefined);
    if (!usuario || !(await conferirSenha(dto.password, usuario.passwordHash))) {
      throw new UnauthorizedError('CREDENCIAIS_INVALIDAS');
    }
    // Conta nova ainda não verificada não entra. Conta antiga sem e-mail
    // (email null, grandfather) e conta verificada entram normalmente.
    if (usuario.email && !usuario.emailVerifiedAt) {
      throw new AppError('EMAIL_NAO_VERIFICADO');
    }
    return this.sessao(usuario);
  }

  /**
   * Cliente cria a própria conta: perfil forçado, sem permissão de excluir.
   * Nasce NÃO verificada e sem sessão: só entra depois de confirmar o
   * código enviado ao e-mail. Sem provedor configurado, fica pendente e a
   * resposta deixa claro (emailDeliveryConfigured=false, emailSent=false).
   */
  async registrarCliente(dto: RegistrarClienteDto) {
    if (!dto.lgpdAccepted) throw new AppError('LGPD_NAO_ACEITA');
    // Nascimento é obrigatório no cadastro e só maiores de 18 anos
    // (DTO já exige; aqui é a segunda trava, manual §30).
    if (!dto.birthDate)
      throw badRequest('Informe a data de nascimento: ela é obrigatória no cadastro.', [
        { campo: 'birthDate', mensagem: 'Informe a data de nascimento.' },
      ]);
    if (!maiorDeIdade(dto.birthDate)) throw new AppError('MENOR_DE_IDADE');
    if (await this.users.buscarPorUsername(dto.username)) {
      throw new ConflictError('USUARIO_JA_EXISTE');
    }
    await this.garantirEmailUnico(dto.email);
    const cliente = await this.users.criar({
      name: dto.name,
      username: dto.username,
      email: dto.email,
      emailVerifiedAt: null,
      passwordHash: await hashSenha(dto.password),
      role: 'cliente',
      canDelete: 0,
      whatsapp: normalizarWhatsappBr(dto.whatsapp),
      address: dto.address ?? null,
      document: dto.document ?? null,
      birthDate: dto.birthDate ?? null,
      maritalStatus: dto.maritalStatus ?? null,
      personType: dto.personType ?? tipoPessoaPorDocumento(dto.document ?? ''),
      // Definido já no cadastro = a "primeira vez" (trava p/ o cliente).
      birthDateLockedAt: dto.birthDate ? agora() : null,
      maritalStatusLockedAt: dto.maritalStatus ? agora() : null,
      personTypeLockedAt: dto.personType ? agora() : null,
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
      birthDate: cliente.birthDate,
      maritalStatus: cliente.maritalStatus,
      personType: cliente.personType,
      createdAt: agora(),
      updatedAt: agora(),
    });
    if (cliente.address) {
      const quando = agora();
      await this.users.substituirEnderecos(cliente.id, [
        {
          label: 'Principal',
          address: cliente.address,
          cep: '',
          number: '',
          reference: '',
          isPrimary: 1,
          createdAt: quando,
          updatedAt: quando,
        },
      ]);
    }
    await this.notifications?.notificarEquipe(
      { sub: cliente.id, name: cliente.name },
      {
        tipo: 'cliente_novo',
        titulo: 'Cliente novo no sistema',
        mensagem: `${cliente.name} criou uma conta de cliente.`,
        dedupe: `cliente_novo:usuario:${cliente.id}`,
      },
    );
    const canal = this.canalEfetivo(dto.canalCodigo, cliente);
    const canalAtivo =
      canal === 'whatsapp' ? this.whatsappCodigo.configurado : this.email.configurado;
    const codigoEnviado = canalAtivo
      ? await this.emitirCodigoVerificacao(cliente, canal)
      : false;
    return {
      needsEmailVerification: true,
      email: cliente.email,
      emailDeliveryConfigured: this.email.configurado,
      emailSent: canal === 'email' ? codigoEnviado : false,
      ...this.canaisCodigo(),
      canalCodigo: canal,
      codigoEnviado,
    };
  }

  /** Confirma o código do e-mail e já devolve a sessão. */
  async verificarEmail(dto: VerificarEmailDto) {
    const usuario = await this.users.buscarPorEmail(dto.email.trim().toLowerCase());
    if (!usuario || !usuario.emailVerificationCodeHash || usuario.emailVerifiedAt) {
      throw new AppError('EMAIL_CODIGO_INVALIDO');
    }
    if (
      !usuario.emailVerificationExpiresAt ||
      new Date(usuario.emailVerificationExpiresAt).getTime() < Date.now()
    ) {
      throw new AppError('EMAIL_CODIGO_EXPIRADO');
    }
    if ((usuario.emailVerificationAttempts ?? 0) >= MAX_TENTATIVAS_CODIGO) {
      throw new AppError(
        'EMAIL_CODIGO_INVALIDO',
        'Muitas tentativas com código errado. Peça um novo código.',
      );
    }
    const confere = await conferirCodigo(
      dto.code,
      usuario.emailVerificationCodeHash,
      this.jwtSecret,
      usuario.id,
      'verificar',
    );
    if (!confere) {
      await this.users.atualizar(usuario.id, {
        emailVerificationAttempts: (usuario.emailVerificationAttempts ?? 0) + 1,
      });
      throw new AppError('EMAIL_CODIGO_INVALIDO');
    }
    const verificadoEm = agora();
    await this.users.atualizar(usuario.id, {
      emailVerifiedAt: verificadoEm,
      ...CODIGOS_LIMPOS,
    });
    return this.sessao({ ...usuario, emailVerifiedAt: verificadoEm, ...CODIGOS_LIMPOS });
  }

  /**
   * Reenvia o código de verificação. Resposta sempre genérica (não vaza se
   * o e-mail existe, se já verificou ou se está no cooldown de 60s); código
   * novo invalida o anterior.
   */
  async reenviarVerificacao(email: string, canalEscolhido?: CanalCodigo) {
    const usuario = await this.users.buscarPorEmail(email.trim().toLowerCase());
    const canal = this.canalGenerico(canalEscolhido);
    const canalAtivo =
      canal === 'whatsapp' ? this.whatsappCodigo.configurado : this.email.configurado;
    if (
      canalAtivo &&
      usuario &&
      usuario.email &&
      !usuario.emailVerifiedAt &&
      this.podeReenviar(usuario.emailCodeLastSentAt)
    ) {
      await this.emitirCodigoVerificacao(usuario, canal);
    }
    return {
      ok: true,
      emailDeliveryConfigured: this.email.configurado,
      ...this.canaisCodigo(),
      canalCodigo: canal,
    };
  }

  /**
   * "Esqueci minha senha": resposta sempre genérica (não vaza existência).
   * Só conta com e-mail verificado recebe código de recuperação.
   */
  async esqueciSenha(email: string, canalEscolhido?: CanalCodigo) {
    const usuario = await this.users.buscarPorEmail(email.trim().toLowerCase());
    const canal = this.canalGenerico(canalEscolhido);
    const canalAtivo =
      canal === 'whatsapp' ? this.whatsappCodigo.configurado : this.email.configurado;
    if (
      canalAtivo &&
      usuario &&
      usuario.email &&
      usuario.emailVerifiedAt &&
      this.podeReenviar(usuario.passwordResetLastSentAt)
    ) {
      await this.emitirCodigoRecuperacao(usuario, canal);
    }
    return {
      ok: true,
      emailDeliveryConfigured: this.email.configurado,
      ...this.canaisCodigo(),
      canalCodigo: canal,
    };
  }

  /**
   * Redefine a senha com o código do e-mail. Revoga as sessões antigas
   * (session_version+1) e NÃO devolve sessão: a pessoa faz login de novo.
   */
  async redefinirSenha(dto: RedefinirSenhaDto) {
    const usuario = await this.users.buscarPorEmail(dto.email.trim().toLowerCase());
    if (!usuario || !usuario.passwordResetCodeHash) {
      throw new AppError('RESET_CODIGO_INVALIDO');
    }
    if (
      !usuario.passwordResetExpiresAt ||
      new Date(usuario.passwordResetExpiresAt).getTime() < Date.now()
    ) {
      throw new AppError('RESET_CODIGO_EXPIRADO');
    }
    if ((usuario.passwordResetAttempts ?? 0) >= MAX_TENTATIVAS_CODIGO) {
      throw new AppError(
        'RESET_CODIGO_INVALIDO',
        'Muitas tentativas com código errado. Peça um novo código.',
      );
    }
    const confere = await conferirCodigo(
      dto.code,
      usuario.passwordResetCodeHash,
      this.jwtSecret,
      usuario.id,
      'reset',
    );
    if (!confere) {
      await this.users.atualizar(usuario.id, {
        passwordResetAttempts: (usuario.passwordResetAttempts ?? 0) + 1,
      });
      throw new AppError('RESET_CODIGO_INVALIDO');
    }
    await this.users.atualizar(usuario.id, {
      passwordHash: await hashSenha(dto.password),
      sessionVersion: (usuario.sessionVersion ?? 0) + 1,
      ...CODIGOS_LIMPOS,
    });
    return { ok: true };
  }

  /**
   * Troca de senha logado: valida a atual, revoga as outras sessões
   * (session_version+1) e devolve uma sessão nova para esta tela.
   */
  async trocarSenha(usuario: TokenPayload, dto: TrocarSenhaDto) {
    const registro = await this.users.buscarPorId(usuario.sub);
    if (!registro) throw new UnauthorizedError();
    if (!(await conferirSenha(dto.currentPassword, registro.passwordHash))) {
      throw new AppError('SENHA_ATUAL_INVALIDA');
    }
    const novaVersao = (registro.sessionVersion ?? 0) + 1;
    await this.users.atualizar(registro.id, {
      passwordHash: await hashSenha(dto.newPassword),
      sessionVersion: novaVersao,
    });
    return this.sessao({ ...registro, sessionVersion: novaVersao });
  }

  /** Dados do usuário logado (perfil cliente usa daqui, sem recadastrar). */
  async meuPerfil(usuario: TokenPayload) {
    const registro = await this.users.buscarPorId(usuario.sub);
    if (!registro) throw new UnauthorizedError();
    const enderecos = await this.users.enderecosDoUsuario(registro.id);
    return usuarioDto({ ...registro, addresses: enderecos.map(enderecoDto) });
  }

  /**
   * Edita o próprio perfil. Regras (domain/perfil.ts):
   * - nascimento (18+), estado civil e tipo de pessoa: definição única
   *   pelo usuário; depois trava (CAMPO_TRAVADO) e só a adm corrige;
   * - endereços: até 2, editáveis sempre; o principal espelha em
   *   users.address (o pedido usa esse texto como padrão);
   * - e-mail: NÃO troca por aqui para ninguém (só a adm altera, com
   *   código no e-mail novo: solicitarTrocaEmail ou painel de Perfis).
   */
  async atualizarMeuPerfil(
    usuario: TokenPayload,
    dto: {
      name?: string;
      email?: string;
      whatsapp?: string | null;
      address?: string | null;
      addresses?: Partial<EnderecoUsuario>[];
      document?: string | null;
      birthDate?: string | null;
      maritalStatus?: string | null;
      personType?: 'fisica' | 'juridica' | null;
    },
  ) {
    const registro = await this.users.buscarPorId(usuario.sub);
    if (!registro) throw new UnauthorizedError();
    const trocaEmail = dto.email !== undefined && dto.email !== registro.email;
    if (trocaEmail) {
      // Decisão da Suelen em 15/12/2026: só a administradora altera
      // e-mail, e nem ela troca por aqui na hora — a troca exige código
      // no e-mail novo (solicitarTrocaEmail / painel de Perfis).
      // Cliente/atendente/designer só ADICIONAM o primeiro e-mail uma
      // única vez, com código; alterar o já cadastrado é só com a adm.
      throw new ForbiddenError(
        'Só a administradora pode alterar e-mail, com código de confirmação no e-mail novo. Se você ainda não tem e-mail cadastrado, adicione uma única vez com código em Meu perfil.',
        'EMAIL_SOMENTE_ADMIN',
      );
    }
    if (dto.birthDate && !maiorDeIdade(dto.birthDate)) throw new AppError('MENOR_DE_IDADE');
    const travavel = (
      campo: 'birthDate' | 'maritalStatus' | 'personType',
      travadoEm: string | null | undefined,
      rotulo: string,
    ) => {
      if (
        dto[campo] !== undefined &&
        !podeDefinirCampoTravavel({
          travadoEm,
          valorAtual: registro[campo],
          valorNovo: dto[campo],
        })
      ) {
        throw new AppError(
          'CAMPO_TRAVADO',
          `${rotulo} só pode ser definido(a) uma vez e já foi definido(a). Para corrigir, fale com a administradora da CardGraf.`,
        );
      }
    };
    travavel('birthDate', registro.birthDateLockedAt, 'A data de nascimento');
    travavel('maritalStatus', registro.maritalStatusLockedAt, 'O estado civil');
    travavel('personType', registro.personTypeLockedAt, 'O tipo de pessoa');

    let enderecos: EnderecoUsuario[] | undefined;
    let enderecoPrincipal: string | null | undefined;
    if (dto.addresses !== undefined) {
      enderecos = normalizarEnderecos(dto.addresses) ?? undefined;
      if (!enderecos) throw new AppError('ENDERECOS_LIMITE');
      const quando = agora();
      await this.users.substituirEnderecos(
        registro.id,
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
      enderecoPrincipal = enderecoPrincipalTexto(enderecos);
    }

    const documento = dto.document ?? registro.document ?? '';
    // Tipo de pessoa explícito (e travado) não é sobrescrito pelo
    // documento; sem definição explícita, continua derivado dele.
    const tipoPessoa =
      dto.personType !== undefined
        ? dto.personType
        : registro.personTypeLockedAt
          ? registro.personType
          : tipoPessoaPorDocumento(documento);
    const quando = agora();
    await this.users.atualizar(usuario.sub, {
      ...(dto.name ? { name: dto.name } : {}),
      ...(dto.whatsapp !== undefined ? { whatsapp: normalizarWhatsappBr(dto.whatsapp) } : {}),
      ...(enderecoPrincipal !== undefined
        ? { address: enderecoPrincipal }
        : dto.address !== undefined
          ? { address: dto.address }
          : {}),
      ...(dto.document !== undefined ? { document: dto.document } : {}),
      ...(dto.birthDate !== undefined
        ? {
            birthDate: dto.birthDate,
            ...(dto.birthDate && !registro.birthDateLockedAt ? { birthDateLockedAt: quando } : {}),
          }
        : {}),
      ...(dto.maritalStatus !== undefined
        ? {
            maritalStatus: dto.maritalStatus,
            ...(dto.maritalStatus && !registro.maritalStatusLockedAt
              ? { maritalStatusLockedAt: quando }
              : {}),
          }
        : {}),
      personType: tipoPessoa,
      ...(dto.personType && !registro.personTypeLockedAt ? { personTypeLockedAt: quando } : {}),
      lastEditedBy: registro.name,
      lastEditedAt: quando,
    });
    const cliente = await this.config?.buscarClientePorUsuario(usuario.sub);
    if (cliente) {
      await this.config?.atualizarCliente(cliente.id, {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.whatsapp !== undefined ? { whatsapp: dto.whatsapp ?? '' } : {}),
        ...(enderecoPrincipal !== undefined
          ? { address: enderecoPrincipal ?? '' }
          : dto.address !== undefined
            ? { address: dto.address ?? '' }
            : {}),
        ...(dto.document !== undefined ? { document: dto.document ?? '' } : {}),
        ...(dto.birthDate !== undefined ? { birthDate: dto.birthDate } : {}),
        ...(dto.maritalStatus !== undefined ? { maritalStatus: dto.maritalStatus } : {}),
        personType: tipoPessoa,
        updatedAt: quando,
      });
    }
    return this.meuPerfil(usuario);
  }

  /**
   * Troca única de e-mail pelo próprio usuário, com reverificação: o
   * código vai para o NOVO e-mail e o atual continua valendo até
   * confirmar. Sem provedor de e-mail ativado, NADA é fingido: erro
   * claro (EMAIL_NAO_CONFIGURADO) e a troca única NÃO é consumida —
   * a administradora pode trocar/confirmar manualmente em Perfis.
   */
  async solicitarTrocaEmail(usuario: TokenPayload, novoEmailBruto: string) {
    const registro = await this.users.buscarPorId(usuario.sub);
    if (!registro) throw new UnauthorizedError();
    const novoEmail = novoEmailBruto.trim().toLowerCase();
    // Só a administradora altera e-mail já cadastrado (o dela, por
    // aqui; o das outras pessoas, pelo painel de Perfis). Quem não é
    // adm só ADICIONA o primeiro e-mail uma única vez, com código.
    if (registro.role !== 'admin' && (registro.email || registro.emailChangeUsedAt)) {
      throw new AppError(
        'EMAIL_SOMENTE_ADMIN',
        'Só a administradora pode alterar e-mail. Fale com a CardGraf.',
      );
    }
    if (novoEmail === registro.email) {
      throw new AppError('VALIDACAO', 'Esse já é o seu e-mail atual. Informe um e-mail diferente.');
    }
    await this.garantirEmailUnico(novoEmail, registro.id);
    if (!this.email.configurado) throw new AppError('EMAIL_NAO_CONFIGURADO');
    if (!this.podeReenviar(registro.pendingEmailLastSentAt)) {
      return {
        ok: true,
        emailDeliveryConfigured: true,
        emailSent: false,
        pendingEmail: registro.pendingEmail,
        aguardarReenvio: true,
      };
    }
    const codigo = gerarCodigo6Digitos();
    await this.users.atualizar(registro.id, {
      pendingEmail: novoEmail,
      pendingEmailCodeHash: await hashCodigo(codigo, this.jwtSecret, registro.id, 'trocar-email'),
      pendingEmailExpiresAt: new Date(Date.now() + VALIDADE_CODIGO_MS).toISOString(),
      pendingEmailAttempts: 0,
      pendingEmailLastSentAt: agora(),
    });
    let emailSent: boolean;
    try {
      emailSent = (await this.email.enviarCodigoTrocaEmail(novoEmail, registro.name, codigo))
        .enviado;
    } catch {
      await this.users.atualizar(registro.id, { pendingEmailLastSentAt: null });
      throw new AppError('EMAIL_ENVIO_FALHOU');
    }
    if (emailSent && registro.email) {
      // Avisa o e-mail antigo de que uma troca foi pedida.
      await this.email.enviarAvisoTrocaEmail(registro.email, registro.name, novoEmail);
    }
    return { ok: true, emailDeliveryConfigured: true, emailSent, pendingEmail: novoEmail };
  }

  /** Confirma a troca com o código do novo e-mail; consome a troca única. */
  async confirmarTrocaEmail(usuario: TokenPayload, codigo: string) {
    const registro = await this.users.buscarPorId(usuario.sub);
    if (!registro) throw new UnauthorizedError();
    if (!registro.pendingEmail || !registro.pendingEmailCodeHash) {
      throw new AppError('EMAIL_CODIGO_INVALIDO', 'Nenhuma troca de e-mail aguardando código.');
    }
    if (
      !registro.pendingEmailExpiresAt ||
      new Date(registro.pendingEmailExpiresAt).getTime() < Date.now()
    ) {
      throw new AppError('EMAIL_CODIGO_EXPIRADO');
    }
    if ((registro.pendingEmailAttempts ?? 0) >= MAX_TENTATIVAS_CODIGO) {
      throw new AppError(
        'EMAIL_CODIGO_INVALIDO',
        'Muitas tentativas com código errado. Peça um novo código.',
      );
    }
    const confere = await conferirCodigo(
      codigo,
      registro.pendingEmailCodeHash,
      this.jwtSecret,
      registro.id,
      'trocar-email',
    );
    if (!confere) {
      await this.users.atualizar(registro.id, {
        pendingEmailAttempts: (registro.pendingEmailAttempts ?? 0) + 1,
      });
      throw new AppError('EMAIL_CODIGO_INVALIDO');
    }
    await this.garantirEmailUnico(registro.pendingEmail, registro.id);
    const quando = agora();
    await this.users.atualizar(registro.id, {
      email: registro.pendingEmail,
      emailVerifiedAt: quando,
      emailChangeUsedAt: quando,
      pendingEmail: null,
      pendingEmailCodeHash: null,
      pendingEmailExpiresAt: null,
      pendingEmailAttempts: 0,
      pendingEmailLastSentAt: null,
      lastEditedBy: registro.name,
      lastEditedAt: quando,
    });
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
