import { criarDb } from './db/client';
import type { Bindings } from './env';
import { DrizzleOrdersRepository } from './repositories/orders.repository';
import { DrizzleProductsRepository } from './repositories/products.repository';
import { DrizzleStatusesRepository } from './repositories/statuses.repository';
import { R2Storage } from './repositories/storage';
import { DrizzleUsersRepository } from './repositories/users.repository';
import { DrizzleConfigRepository } from './repositories/config.repository';
import { ConfigService } from './services/config.service';
import { AuthService } from './services/auth.service';
import { OrdersService } from './services/orders.service';
import { ProductsService } from './services/products.service';
import { StatusesService } from './services/statuses.service';
import { UsersService } from './services/users.service';

/**
 * Injeção de dependências simples: monta repositories -> services.
 * Controllers recebem os services prontos; testes podem montar services
 * com repositories falsos, sem banco.
 */
export function criarServicos(env: Bindings) {
  const db = criarDb(env.DB);
  const storage = new R2Storage(env.FILES);
  const usersRepo = new DrizzleUsersRepository(db);
  const productsRepo = new DrizzleProductsRepository(db);
  const statusesRepo = new DrizzleStatusesRepository(db);
  const ordersRepo = new DrizzleOrdersRepository(db);
  const configRepo = new DrizzleConfigRepository(db);

  const products = new ProductsService(productsRepo, storage);
  return {
    auth: new AuthService(
      usersRepo,
      env.JWT_SECRET,
      () => products.semearCatalogoSeVazio(),
      configRepo,
    ),
    users: new UsersService(usersRepo),
    products,
    statuses: new StatusesService(statusesRepo, ordersRepo),
    config: new ConfigService(configRepo, ordersRepo),
    armazenamentoDisponivel: Boolean(env.FILES),
    orders: new OrdersService(
      ordersRepo,
      productsRepo,
      storage,
      () => products.semearCatalogoSeVazio(),
      { config: configRepo, users: usersRepo },
    ),
  };
}
export type Servicos = ReturnType<typeof criarServicos>;
