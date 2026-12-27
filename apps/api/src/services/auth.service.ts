import {
  AppError,
  badRequest,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../http/errors';
import { tipoPessoaPorDocumento } from '@cardgraf/regras/pagamento';
import {
  CHAVES_PERMISSAO,
  ehChavePermissao,
  ehPermissaoSensivel,
  permissoesLegadas,
  type PermissaoChave,
} from '@cardgraf/regras/permissoes';
import { normalizarWhatsappBr } from '../domain/whatsapp';
import { baseUsuarioDoEmail } from '../domain/usuario';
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
import type { InstallationService } from './installation.service';
import type { LicenseService } from './license.service';
import type { ModoCatalogoInstalacao } from '@cardgraf/regras/identidade';
import type { UsersRepository, UsuarioRegistro } from '../repositories/users.repository';
import type { LoginAttemptsRepository } from '../repositories/login-attempts.repository';
import {
  aguardarSegundos,
  contadorAposFalha,
  type ContadorLogin,
} from '../domain/login-tentativas';
import {
  conferirCodigo,
  conferirSenha,
  criarToken,
  gerarCodigo6Digitos,
  hashBaldeLogin,
  hashCodigo,
  hashPrecisaAtualizar,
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
 * Só o código de recuperação limpo: qualquer troca/redefinição de
 * senha bem-sucedida invalida o código de "esqueci minha senha"
 * pendente, sem mexer no código de verificação de e-mail.
 */
export const CODIGO_RECUPERACAO_LIMPO = {
  passwordResetCodeHash: null,
  passwordResetExpiresAt: null,
  passwordResetAttempts: 0,
  passwordResetLastSentAt: null,
} as const;

/** Troca de e-mail pendente cancelada (redefinição pela adm, V23). */
export const TROCA_EMAIL_PENDENTE_LIMPA = {
  pendingEmail: null,
  pendingEmailCodeHash: null,
  pendingEmailExpiresAt: null,
  pendingEmailAttempts: 0,
  pendingEmailLastSentAt: null,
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
    private aoCriarAdmin: (modo?: ModoCatalogoInstalacao) => Promise<void>,
    private config?: ConfigRepository,
    private notifications?: NotificationsService,
    email?: EmailService,
    whatsappCodigo?: WhatsappCodigoService,
    // Contador persistente de falhas de login (Rodada D). O container
    // sempre injeta; ausente só em teste unitário antigo, e aí o login
    // segue sem a camada persistente (a trava de rajada do middleware
    // continua valendo na rota).
    private tentativasLogin?: LoginAttemptsRepository,
    private instalacao?: InstallationService,
    private licenca?: LicenseService,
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
   * Canal ESTRITO (Rodada 3B): o canal escolhido é o canal usado —
   * WhatsApp escolhido sem número cadastrado ou com WAHA inativo NÃO
   * cai silenciosamente para o e-mail, e e-mail escolhido inativo
   * NÃO cai para o WhatsApp. Sem escolha explícita (cliente antigo),
   * vale a preferência histórica: e-mail ativo, senão WhatsApp ativo,
   * senão e-mail (resposta honesta de indisponível).
   */
  private canalEscolhido(escolhido: CanalCodigo | undefined): CanalCodigo {
    if (escolhido) return escolhido;
    return this.email.configurado
      ? 'email'
      : this.whatsappCodigo.configurado
        ? 'whatsapp'
        : 'email';
  }

  /** O provedor do canal está configurado/ativo? (não diz nada da conta) */
  private canalAtivo(canal: CanalCodigo): boolean {
    return canal === 'whatsapp' ? this.whatsappCodigo.configurado : this.email.configurado;
  }

  /**
   * A conta consegue receber pelo canal? WhatsApp exige número
   * cadastrado; e-mail exige endereço. Nas respostas genéricas
   * (reenvio/esqueci) isto NUNCA aparece: canal ativo responde igual
   * exista a conta ou não, tenha número ou não.
   */
  private contaRecebeNoCanal(canal: CanalCodigo, usuario: UsuarioRegistro): boolean {
    return canal === 'whatsapp' ? Boolean(usuario.whatsapp) : Boolean(usuario.email);
  }

  /**
   * Mensagem honesta do canal inativo: nenhum código foi enviado por
   * ele, sem revelar se a conta existe. Canal ativo usa a mensagem
   * genérica de cada fluxo, sem prometer entrega absoluta (o
   * provedor pode falhar/demorar mesmo com o pedido aceito).
   */
  private mensagemCanalInativo(canal: CanalCodigo): string {
    const rotulo = canal === 'whatsapp' ? 'WhatsApp' : 'e-mail';
    return (
      `O canal escolhido (${rotulo}) não está ativo no momento, então nenhum código ` +
      'foi enviado por ele. Escolha o outro canal, se estiver disponível, ou fale com a gráfica.'
    );
  }

  async precisaAdmin(): Promise<boolean> {
    return !(await this.users.existeAdmin());
  }

  /** Permissões efetivas relidas do banco; perfil inválido nega a equipe. */
  async acessoEfetivo(usuario: UsuarioRegistro): Promise<{
    permissions: PermissaoChave[];
    accessProfileId: number | null;
    accessProfileName: string | null;
    isPrimaryAdmin: boolean;
    canDelete: boolean;
  }> {
    const isPrimaryAdmin = usuario.role === 'admin' && usuario.isPrimaryAdmin === 1;
    if (usuario.role === 'cliente') {
      return {
        permissions: [],
        accessProfileId: usuario.accessProfileId ?? null,
        accessProfileName: 'Cliente',
        isPrimaryAdmin: false,
        canDelete: false,
      };
    }
    if (isPrimaryAdmin) {
      return {
        permissions: [...CHAVES_PERMISSAO],
        accessProfileId: usuario.accessProfileId ?? null,
        accessProfileName: 'Administradora',
        isPrimaryAdmin: true,
        canDelete: true,
      };
    }
    // Repositório falso antigo (teste unitário) não conhece V22.
    if (!this.users.buscarPerfilAcesso || !this.users.permissoesDoPerfil) {
      const permissions = permissoesLegadas(usuario.role, usuario.canDelete === 1);
      return {
        permissions,
        accessProfileId: usuario.accessProfileId ?? null,
        accessProfileName: null,
        isPrimaryAdmin: false,
        canDelete: permissions.includes('pedidos.excluir_cancelado'),
      };
    }
    const perfil = usuario.accessProfileId
      ? await this.users.buscarPerfilAcesso(usuario.accessProfileId)
      : await this.users.buscarPerfilAcessoPorChave?.(usuario.role);
    if (!perfil || perfil.active !== 1) {
      return {
        permissions: [],
        accessProfileId: usuario.accessProfileId ?? null,
        accessProfileName: perfil?.name ?? null,
        isPrimaryAdmin: false,
        canDelete: false,
      };
    }
    const conjunto = new Set<PermissaoChave>(
      (await this.users.permissoesDoPerfil(perfil.id)).filter(ehChavePermissao),
    );
    for (const excecao of (await this.users.excecoesPermissaoUsuario?.(usuario.id)) ?? []) {
      if (!ehChavePermissao(excecao.permissionKey)) continue;
      if (excecao.allowed === 1) conjunto.add(excecao.permissionKey);
      else conjunto.delete(excecao.permissionKey);
    }
    if (usuario.role !== 'admin') {
      for (const chave of [...conjunto]) if (ehPermissaoSensivel(chave)) conjunto.delete(chave);
    }
    const permissions = CHAVES_PERMISSAO.filter((chave) => conjunto.has(chave));
    return {
      permissions,
      accessProfileId: perfil.id,
      accessProfileName: perfil.name,
      isPrimaryAdmin: false,
      canDelete:
        permissions.includes('pedidos.excluir_cancelado') ||
        permissions.includes('pedidos.excluir_qualquer'),
    };
  }

  private async sessao(usuario: UsuarioRegistro) {
    const acesso = await this.acessoEfetivo(usuario);
    const payload = {
      sub: usuario.id,
      name: usuario.name,
      role: usuario.role as TokenPayload['role'],
      canDelete: acesso.canDelete,
      permissions: acesso.permissions,
      accessProfileId: acesso.accessProfileId,
      accessProfileName: acesso.accessProfileName,
      isPrimaryAdmin: acesso.isPrimaryAdmin,
      mustChangePassword: usuario.mustChangePassword === 1,
      sv: usuario.sessionVersion ?? 0,
    };
    const enderecos = await this.users.enderecosDoUsuario(usuario.id);
    return {
      token: await criarToken(payload, this.jwtSecret),
      user: usuarioDto({
        ...usuario,
        canDelete: acesso.canDelete,
        accessProfileId: acesso.accessProfileId,
        accessProfileName: acesso.accessProfileName,
        isPrimaryAdmin: acesso.isPrimaryAdmin,
        permissions: acesso.permissions,
        addresses: enderecos.map(enderecoDto),
      }) as UsuarioDto,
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
    const acesso = await this.acessoEfetivo(registro);
    return {
      ...payload,
      name: registro.name,
      role: registro.role as TokenPayload['role'],
      canDelete: acesso.canDelete,
      permissions: acesso.permissions,
      accessProfileId: acesso.accessProfileId,
      accessProfileName: acesso.accessProfileName,
      isPrimaryAdmin: acesso.isPrimaryAdmin,
      // Senha temporária também é relida do banco: redefinir a senha
      // de alguém restringe a sessão dela na hora (além de revogar
      // pelo sv), e trocar a senha libera sem esperar o token vencer.
      mustChangePassword: registro.mustChangePassword === 1,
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
    // Canal estrito também aqui dentro: sem destino no canal
    // escolhido, nada sai pelo outro canal.
    if (!usuario.email || !this.contaRecebeNoCanal(canal, usuario)) return false;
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
    if (!usuario.email || !this.contaRecebeNoCanal(canal, usuario)) return false;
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
    if (this.instalacao && !dto.identity?.businessName?.trim()) {
      throw new AppError(
        'IDENTIDADE_INVALIDA',
        'Informe o nome da gráfica para concluir a primeira configuração.',
      );
    }
    // Token temporário + reivindicação atômica (5A): repetido, expirado
    // ou duas tentativas ao mesmo tempo são recusados antes de criar.
    const claimId = this.instalacao
      ? await this.instalacao.validarEReivindicarSetup(dto.setupToken)
      : null;
    let adminCriado = false;
    try {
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
        // Senha definida pela própria pessoa: sem troca obrigatória.
        mustChangePassword: 0,
        passwordChangedAt: agora(),
        role: 'admin',
        canDelete: 1,
        accessProfileId: (await this.users.buscarPerfilAcessoPorChave?.('admin'))?.id ?? null,
        isPrimaryAdmin: 1,
        lgpdAcceptedAt: dto.lgpdAccepted ? agora() : null,
        lgpdVersion: dto.lgpdAccepted ? VERSAO_LGPD : null,
        createdAt: agora(),
      });
      adminCriado = true;
      if (dto.lgpdAccepted) await this.config?.registrarAceiteLgpd(admin.id, VERSAO_LGPD, agora());
      await this.aoCriarAdmin((dto.catalogMode ?? 'vazio'));
      const identidade = claimId
        ? await this.instalacao!.concluirSetup(claimId, dto.identity ?? {}, (dto.catalogMode ?? 'vazio'))
        : null;
      // Instalação nova sem licença nasce no gratuito (5C); a atual
      // migrada como legado não passa por setup e não é trancada.
      await this.licenca?.marcarGratuitoSeSemLicenca().catch(() => undefined);
      const instalacaoPublica = identidade
        ? await this.instalacao!.publica()
        : undefined;
      if (!configurado) {
        return {
          ...(await this.sessao(admin)),
          ...(instalacaoPublica ? { installation: instalacaoPublica } : {}),
          catalogMode: (dto.catalogMode ?? 'vazio'),
        };
      }
      const emailSent = await this.emitirCodigoVerificacao(admin);
      return {
        needsEmailVerification: true,
        email: admin.email,
        emailDeliveryConfigured: true,
        emailSent,
        ...(instalacaoPublica ? { installation: instalacaoPublica } : {}),
        catalogMode: (dto.catalogMode ?? 'vazio'),
      };
    } catch (erro) {
      // Falha antes de criar a administradora libera a reivindicação
      // para nova tentativa com o mesmo token ainda válido.
      if (claimId && !adminCriado) await this.instalacao?.liberarSetup(claimId);
      throw erro;
    }
  }

  /**
   * Login com limite de tentativas (Passo 10, Rodada D; manual §45).
   *
   * Só falhas contam, por conta (usuário e e-mail no mesmo balde) e num
   * teto agregado alto por IP contando só falhas — rede compartilhada
   * com muita gente logando certo nunca é bloqueada. Após 5 falhas o
   * atraso é progressivo com teto de 5 min, sem bloqueio duro: passado
   * o atraso, a senha certa entra e limpa o contador. Tentativa
   * recusada pelo atraso não conta nem estende o atraso. Parâmetros e
   * porquê em domain/login-tentativas.ts.
   *
   * Falha do contador (ex.: migration ainda não aplicada) nunca tranca
   * a dona fora do sistema: registra aviso no log e o login segue só
   * com a trava de rajada do middleware. O mesmo vale para a limpeza
   * do contador e para a atualização transparente do hash no sucesso.
   */
  async login(dto: LoginDto, contexto: { ip?: string; agoraMs?: number } = {}) {
    // Usuário OU e-mail: tenta o nome de usuário primeiro (conta antiga
    // pode ter usuário parecido com e-mail) e depois o e-mail cadastrado.
    const identificador = dto.username.trim().toLowerCase();
    const usuario =
      (await this.users.buscarPorUsername(identificador)) ??
      (identificador.includes('@') ? await this.users.buscarPorEmail(identificador) : undefined);
    const agoraMs = contexto.agoraMs ?? Date.now();

    // Baldes do contador: conta existente pelo id (usuário/e-mail = um
    // balde só); identificador inexistente por hash, com o mesmo
    // comportamento, para a resposta não revelar se a conta existe.
    // IP também só como hash — nada em claro no banco.
    let chaveConta: string | undefined;
    let chaveIp: string | undefined;
    let contadores = new Map<string, ContadorLogin>();
    if (this.tentativasLogin) {
      try {
        chaveConta = usuario
          ? `conta:${usuario.id}`
          : `ident:${await hashBaldeLogin(identificador, this.jwtSecret, 'identificador')}`;
        chaveIp = contexto.ip
          ? `ip:${await hashBaldeLogin(contexto.ip, this.jwtSecret, 'ip')}`
          : undefined;
        contadores = await this.tentativasLogin.buscarVarios(
          [chaveConta, chaveIp].filter((c): c is string => Boolean(c)),
        );
        const aguardar = Math.max(
          aguardarSegundos('conta', contadores.get(chaveConta), agoraMs),
          chaveIp ? aguardarSegundos('ip', contadores.get(chaveIp), agoraMs) : 0,
        );
        if (aguardar > 0) {
          throw new AppError(
            'LOGIN_AGUARDE',
            `Muitas tentativas de login sem sucesso. Aguarde ${aguardar} ${
              aguardar === 1 ? 'segundo' : 'segundos'
            } e tente de novo com a sua senha.`,
            { retryAfterSeconds: aguardar },
            aguardar,
          );
        }
      } catch (erro) {
        if (erro instanceof AppError) throw erro;
        console.warn('[auth] contador de tentativas indisponível; login segue sem ele.');
        chaveConta = undefined;
        chaveIp = undefined;
        contadores = new Map();
      }
    }

    if (!usuario || !(await conferirSenha(dto.password, usuario.passwordHash))) {
      // Só a falha grava (conta/identificador + IP). Se gravar falhar,
      // a resposta continua sendo credenciais inválidas.
      if (this.tentativasLogin && chaveConta) {
        try {
          await this.tentativasLogin.registrarFalha(
            chaveConta,
            contadorAposFalha('conta', contadores.get(chaveConta), agoraMs),
          );
          if (chaveIp) {
            await this.tentativasLogin.registrarFalha(
              chaveIp,
              contadorAposFalha('ip', contadores.get(chaveIp), agoraMs),
            );
          }
        } catch {
          console.warn('[auth] não foi possível gravar a falha de login no contador.');
        }
      }
      throw new UnauthorizedError('CREDENCIAIS_INVALIDAS');
    }

    // Senha certa: limpa o contador da conta (só grava se havia linha —
    // sucesso comum não escreve no banco) e atualiza o hash para o
    // formato versionado/custo atual, se preciso, sem a pessoa perceber.
    if (this.tentativasLogin && chaveConta && contadores.has(chaveConta)) {
      try {
        await this.tentativasLogin.apagar(chaveConta);
      } catch {
        console.warn('[auth] não foi possível limpar o contador de tentativas da conta.');
      }
    }
    if (hashPrecisaAtualizar(usuario.passwordHash)) {
      try {
        await this.users.atualizar(usuario.id, { passwordHash: await hashSenha(dto.password) });
      } catch {
        console.warn('[auth] não foi possível atualizar o formato do hash da senha.');
      }
    }

    // Conta nova ainda não verificada não entra. Conta antiga sem e-mail
    // (email null, grandfather) e conta verificada entram normalmente.
    if (usuario.email && !usuario.emailVerifiedAt) {
      throw new AppError('EMAIL_NAO_VERIFICADO');
    }
    return this.sessao(usuario);
  }

  /**
   * Limpeza dos contadores expirados (Cron de 30 min): a tabela de
   * falhas não cresce sem limite. Erro aqui não derruba o Cron.
   */
  async limparTentativasLoginExpiradas(agoraMs = Date.now()): Promise<number> {
    if (!this.tentativasLogin) return 0;
    try {
      return await this.tentativasLogin.limparExpirados(new Date(agoraMs).toISOString());
    } catch {
      console.warn('[auth] limpeza de tentativas de login expiradas falhou.');
      return 0;
    }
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
    await this.garantirEmailUnico(dto.email);
    // Cadastro menor: o usuário nasce do e-mail (parte antes do @),
    // com número no fim se já existir — nunca colide. Editável depois
    // em Meu perfil; a entrada do dia a dia é com e-mail e senha.
    const base = baseUsuarioDoEmail(dto.email);
    let username = base;
    for (let n = 2; await this.users.buscarPorUsername(username); n += 1) {
      username = `${base}${n}`;
    }
    const cliente = await this.users.criar({
      name: dto.name,
      username,
      email: dto.email,
      emailVerifiedAt: null,
      passwordHash: await hashSenha(dto.password),
      // Cadastro público: senha da própria pessoa, sem troca obrigatória.
      mustChangePassword: 0,
      passwordChangedAt: agora(),
      role: 'cliente',
      canDelete: 0,
      accessProfileId: (await this.users.buscarPerfilAcessoPorChave?.('cliente'))?.id ?? null,
      isPrimaryAdmin: 0,
      whatsapp: normalizarWhatsappBr(dto.whatsapp),
      // Endereço e CPF/CNPJ não são pedidos no cadastro: entram no
      // pedido ou em Meu perfil, quando fizerem falta.
      address: null,
      document: null,
      birthDate: dto.birthDate ?? null,
      maritalStatus: null,
      personType: null,
      // Definido já no cadastro = a "primeira vez" (trava p/ o cliente).
      birthDateLockedAt: dto.birthDate ? agora() : null,
      maritalStatusLockedAt: null,
      personTypeLockedAt: null,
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
      // Estado civil não é mais coletado nem copiado p/ a ficha.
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
    // Canal escolhido é estrito: inativo não cai para o outro canal
    // e nenhum código é fingido — a resposta avisa com honestidade.
    const canal = this.canalEscolhido(dto.canalCodigo);
    const canalAtivo = this.canalAtivo(canal);
    const codigoEnviado =
      canalAtivo && this.contaRecebeNoCanal(canal, cliente)
        ? await this.emitirCodigoVerificacao(cliente, canal)
        : false;
    return {
      needsEmailVerification: true,
      email: cliente.email,
      emailDeliveryConfigured: this.email.configurado,
      emailSent: canal === 'email' ? codigoEnviado : false,
      ...this.canaisCodigo(),
      canalCodigo: canal,
      canalAtivo,
      codigoEnviado,
      mensagem: !canalAtivo
        ? this.mensagemCanalInativo(canal)
        : codigoEnviado
          ? 'Solicitamos o envio do código pelo canal escolhido. A entrega depende do ' +
            'provedor e pode demorar ou falhar; se não chegar, peça o reenvio.'
          : 'Sua conta foi criada, mas não foi possível enviar o código agora pelo canal ' +
            'escolhido. Peça o reenvio ou fale com a gráfica.',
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
    // Canal escolhido é estrito e a resposta NÃO depende da conta
    // existir/ter WhatsApp: canal ativo = genérica; inativo = aviso
    // honesto de que nada foi enviado por ele.
    const canal = this.canalEscolhido(canalEscolhido);
    const canalAtivo = this.canalAtivo(canal);
    if (
      canalAtivo &&
      usuario &&
      usuario.email &&
      !usuario.emailVerifiedAt &&
      this.contaRecebeNoCanal(canal, usuario) &&
      this.podeReenviar(usuario.emailCodeLastSentAt)
    ) {
      await this.emitirCodigoVerificacao(usuario, canal);
    }
    return {
      ok: true,
      emailDeliveryConfigured: this.email.configurado,
      ...this.canaisCodigo(),
      canalCodigo: canal,
      canalAtivo,
      mensagem: canalAtivo
        ? 'Se houver uma conta aguardando confirmação com esse e-mail, um código pode ' +
          'ser enviado pelo canal escolhido. A entrega depende do provedor e pode ' +
          'demorar ou falhar; se não chegar, tente de novo ou fale com a gráfica.'
        : this.mensagemCanalInativo(canal),
    };
  }

  /**
   * "Esqueci minha senha": resposta sempre genérica (não vaza existência).
   * Só conta com e-mail verificado recebe código de recuperação.
   */
  async esqueciSenha(email: string, canalEscolhido?: CanalCodigo) {
    // Conta localizada pelo e-mail VERIFICADO; o código vai pelo
    // canal escolhido, estrito: WhatsApp sem número/inativo não cai
    // para o e-mail e e-mail inativo não cai para o WhatsApp.
    const usuario = await this.users.buscarPorEmail(email.trim().toLowerCase());
    const canal = this.canalEscolhido(canalEscolhido);
    const canalAtivo = this.canalAtivo(canal);
    if (
      canalAtivo &&
      usuario &&
      usuario.email &&
      usuario.emailVerifiedAt &&
      this.contaRecebeNoCanal(canal, usuario) &&
      this.podeReenviar(usuario.passwordResetLastSentAt)
    ) {
      await this.emitirCodigoRecuperacao(usuario, canal);
    }
    return {
      ok: true,
      emailDeliveryConfigured: this.email.configurado,
      ...this.canaisCodigo(),
      canalCodigo: canal,
      canalAtivo,
      mensagem: canalAtivo
        ? 'Se houver uma conta com esse e-mail verificado, um código de recuperação ' +
          'pode ser enviado pelo canal escolhido. A entrega depende do provedor e ' +
          'pode demorar ou falhar; se não chegar, tente de novo ou fale com a gráfica.'
        : this.mensagemCanalInativo(canal),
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
    // Nova igual à atual não vale — em especial, não limpa a troca
    // obrigatória mantendo a senha temporária que outra pessoa sabe.
    if (await conferirSenha(dto.password, usuario.passwordHash)) {
      throw new AppError('SENHA_NOVA_IGUAL_ATUAL');
    }
    await this.users.atualizar(usuario.id, {
      passwordHash: await hashSenha(dto.password),
      mustChangePassword: 0,
      passwordChangedAt: agora(),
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
    // Nova igual à atual é recusada: com senha temporária, manter a
    // mesma não encerra a troca obrigatória.
    if (dto.newPassword === dto.currentPassword) {
      throw new AppError('SENHA_NOVA_IGUAL_ATUAL');
    }
    const novaVersao = (registro.sessionVersion ?? 0) + 1;
    const quando = agora();
    await this.users.atualizar(registro.id, {
      passwordHash: await hashSenha(dto.newPassword),
      mustChangePassword: 0,
      passwordChangedAt: quando,
      sessionVersion: novaVersao,
      // Troca bem-sucedida invalida código de recuperação pendente.
      ...CODIGO_RECUPERACAO_LIMPO,
    });
    // Sessão devolvida já liberada (flag limpa, sv novo).
    return this.sessao({
      ...registro,
      mustChangePassword: 0,
      passwordChangedAt: quando,
      sessionVersion: novaVersao,
      ...CODIGO_RECUPERACAO_LIMPO,
    });
  }

  /** Dados do usuário logado (perfil cliente usa daqui, sem recadastrar). */
  async meuPerfil(usuario: TokenPayload) {
    const registro = await this.users.buscarPorId(usuario.sub);
    if (!registro) throw new UnauthorizedError();
    const enderecos = await this.users.enderecosDoUsuario(registro.id);
    const acesso = await this.acessoEfetivo(registro);
    return usuarioDto({
      ...registro,
      canDelete: acesso.canDelete,
      accessProfileId: acesso.accessProfileId,
      accessProfileName: acesso.accessProfileName,
      isPrimaryAdmin: acesso.isPrimaryAdmin,
      permissions: acesso.permissions,
      addresses: enderecos.map(enderecoDto),
    });
  }

  /**
   * Edita o próprio perfil. Regras (domain/perfil.ts):
   * - nascimento (18+) e tipo de pessoa: definição única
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
      username?: string;
      email?: string;
      whatsapp?: string | null;
      address?: string | null;
      addresses?: Partial<EnderecoUsuario>[];
      document?: string | null;
      birthDate?: string | null;
      /** Legado aceito e ignorado: estado civil saiu da coleta. */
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
    // Usuário editável em Meu perfil (gerado no cadastro menor).
    // Trocar por outro com espaço é recusado nomeando o campo; manter
    // o usuário antigo com espaço continua liberado.
    let novoUsername: string | undefined;
    if (dto.username !== undefined && dto.username !== registro.username) {
      if (/\s/.test(dto.username)) {
        throw badRequest(
          'O usuário não pode ter espaços. Use letras, números, ponto ou underline, sem espaços (ex.: maria.silva).',
          [{ campo: 'username', mensagem: 'O usuário não pode ter espaços.' }],
        );
      }
      const dono = await this.users.buscarPorUsername(dto.username);
      if (dono && dono.id !== registro.id) throw new ConflictError('USUARIO_JA_EXISTE');
      novoUsername = dto.username;
    }
    if (dto.birthDate && !maiorDeIdade(dto.birthDate)) throw new AppError('MENOR_DE_IDADE');
    const travavel = (
      campo: 'birthDate' | 'personType',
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
          `${rotulo} só pode ser definido(a) uma vez e já foi definido(a). Para corrigir, fale com a administradora da gráfica.`,
        );
      }
    };
    travavel('birthDate', registro.birthDateLockedAt, 'A data de nascimento');
    // maritalStatus de cliente antigo é ignorado de propósito:
    // não trava, não grava e não apaga o valor histórico.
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
      ...(novoUsername ? { username: novoUsername } : {}),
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
        'Só a administradora pode alterar e-mail. Fale com a gráfica.',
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
