import { criarDb } from './db/client';
import type { Bindings } from './env';
import { DrizzleOrdersRepository } from './repositories/orders.repository';
import { DrizzleProductsRepository } from './repositories/products.repository';
import { DrizzleFinishesRepository } from './repositories/finishes.repository';
import { DrizzleStatusesRepository } from './repositories/statuses.repository';
import { R2Storage } from './repositories/storage';
import { DrizzleUsersRepository } from './repositories/users.repository';
import { DrizzleLoginAttemptsRepository } from './repositories/login-attempts.repository';
import { DrizzleConfigRepository } from './repositories/config.repository';
import { DrizzleNotificationsRepository } from './repositories/notifications.repository';
import { DrizzleExternalNotificationsRepository } from './repositories/external-notifications.repository';
import { DrizzleReceiptsRepository } from './repositories/receipts.repository';
import { DrizzleDadosRepository } from './repositories/dados.repository';
import { DrizzleIntegracoesRepository } from './repositories/integracoes.repository';
import { DrizzleInstallationRepository } from './repositories/installation.repository';
import { DrizzleLicenseRepository } from './repositories/license.repository';
import { DrizzleOperationRepository } from './repositories/operation.repository';
import { NotificacoesExternasService } from './services/notificacoes-externas.service';
import { ConfigService } from './services/config.service';
import { AuthService } from './services/auth.service';
import { OrdersService } from './services/orders.service';
import { ProductsService } from './services/products.service';
import { FinishesService } from './services/finishes.service';
import { StatusesService } from './services/statuses.service';
import { UsersService } from './services/users.service';
import { AccessProfilesService } from './services/access-profiles.service';
import { NotificationsService } from './services/notifications.service';
import { CepService } from './services/cep.service';
import { DadosService } from './services/dados.service';
import { IntegracoesService } from './services/integracoes.service';
import { criarEmailService } from './services/email.service';
import { criarWhatsappCodigoService } from './services/whatsapp-codigo.service';
import { InstallationService } from './services/installation.service';
import { LicenseService } from './services/license.service';
import { CentralHeartbeatService } from './services/central-heartbeat.service';
import { OperationService } from './services/operation.service';

/**
 * Injeção de dependências simples: monta repositories -> services.
 * Controllers recebem os services prontos; testes podem montar services
 * com repositories falsos, sem banco.
 */
export function criarServicos(
  env: Bindings,
  // Passo 9: ctx.waitUntil do Worker p/ e-mail/WhatsApp não travarem
  // a resposta. Ausente no local/testes = envio inline, como antes.
  agendarPosResposta?: (tarefa: Promise<void>) => void,
) {
  const db = criarDb(env.DB);
  const storage = new R2Storage(env.FILES);
  const usersRepo = new DrizzleUsersRepository(db);
  const productsRepo = new DrizzleProductsRepository(db);
  const finishesRepo = new DrizzleFinishesRepository(db);
  const statusesRepo = new DrizzleStatusesRepository(db);
  const ordersRepo = new DrizzleOrdersRepository(db);
  const configRepo = new DrizzleConfigRepository(db);

  const instalacao = new InstallationService(new DrizzleInstallationRepository(db), {
    token: env.SETUP_TOKEN,
    expiresAt: env.SETUP_TOKEN_EXPIRES_AT,
    appName: env.APP_NAME,
  });
  const licenca = new LicenseService(new DrizzleLicenseRepository(db), instalacao, env.LICENSE_PUBLIC_KEY);
  const centralHeartbeat = new CentralHeartbeatService(instalacao, licenca, {
    enabled: env.CENTRAL_HEARTBEAT_ENABLED,
    url: env.CENTRAL_URL,
    privateKeyJwk: env.CENTRAL_HEARTBEAT_PRIVATE_KEY,
    lastBackupAt: env.CENTRAL_LAST_BACKUP_AT,
    databaseBytesApprox: env.CENTRAL_DATABASE_BYTES_APPROX,
  });
  const products = new ProductsService(productsRepo, storage, finishesRepo, instalacao);
  // Canais externos compartilhados: códigos (auth) e avisos ao cliente
  // (pedido registrado/status) usam o mesmo Brevo/WAHA configurado.
  const emailService = criarEmailService(env, instalacao);
  const whatsappService = criarWhatsappCodigoService(env, instalacao);
  const notificacoesExternas = new NotificacoesExternasService(
    new DrizzleExternalNotificationsRepository(db),
    emailService,
    whatsappService,
    configRepo,
    usersRepo,
    agendarPosResposta,
    instalacao,
  );
  const notifications = new NotificationsService(
    new DrizzleNotificationsRepository(db),
    usersRepo,
    ordersRepo,
    instalacao,
  );
  // Recibo de entrega (3B): repositório próprio + fonte do PDF p/ o
  // worker da fila conferir vigente/hash antes de anexar no e-mail.
  const receiptsRepo = new DrizzleReceiptsRepository(db);
  const integracoes = new IntegracoesService(
    new DrizzleIntegracoesRepository(db),
    env.JWT_SECRET,
    agendarPosResposta,
    undefined,
    env.WEBHOOKS_DESATIVADOS === '1',
    licenca,
  );
  notificacoesExternas.definirFonteRecibo(storage, receiptsRepo);
  const orders = new OrdersService(
    ordersRepo,
    productsRepo,
    storage,
    () => products.semearCatalogoSeVazio(),
    { config: configRepo, users: usersRepo, statuses: statusesRepo },
    notifications,
    notificacoesExternas,
    finishesRepo,
    receiptsRepo,
    integracoes,
    instalacao,
  );
  const dados = new DadosService(new DrizzleDadosRepository(db), productsRepo, finishesRepo, instalacao);
  return {
    instalacao,
    licenca,
    centralHeartbeat,
    auth: new AuthService(
      usersRepo,
      env.JWT_SECRET,
      (modo) => products.prepararCatalogoSetup(modo ?? 'vazio'),
      configRepo,
      notifications,
      // E-mail plugável (Resend/Brevo) pelas variáveis EMAIL_*; sem
      // configuração, o cadastro fica pendente sem fingir envio.
      emailService,
      // Código por WhatsApp (WAHA) pelas variáveis WAHA_*; sem
      // configuração, o canal fica indisponível sem fingir envio.
      whatsappService,
      // Contador persistente de falhas de login (Rodada D, V16).
      new DrizzleLoginAttemptsRepository(db),
      instalacao,
      licenca,
    ),
    users: new UsersService(
      usersRepo,
      notifications,
      emailService,
      env.JWT_SECRET,
      whatsappService,
      licenca,
    ),
    accessProfiles: new AccessProfilesService(usersRepo),
    products,
    finishes: new FinishesService(finishesRepo, storage),
    statuses: new StatusesService(statusesRepo, ordersRepo),
    // storage = R2 (FILES): imagens de aparência moram lá (Rodada C).
    config: new ConfigService(configRepo, ordersRepo, notifications, usersRepo, storage, instalacao),
    cep: new CepService(),
    // Exportação/importação (4B): registro sem conteúdo do arquivo.
    dados,
    operacao: new OperationService(new DrizzleOperationRepository(db), dados, instalacao),
    integracoes,
    notifications,
    notificacoesExternas,
    armazenamentoDisponivel: Boolean(env.FILES),
    orders,
    // Abandonados/recuperação (4.5/4.6): mesmo serviço da fachada,
    // exposto p/ Cron e configuração no Personalizar.
    recuperacao: orders.recuperacao,
  };
}
export type Servicos = ReturnType<typeof criarServicos>;
