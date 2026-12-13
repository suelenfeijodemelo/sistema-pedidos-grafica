import { asc, eq } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type UsuarioRegistro = typeof schema.users.$inferSelect;

export interface UsersRepository {
  buscarPorId(id: number): Promise<UsuarioRegistro | undefined>;
  buscarPorUsername(username: string): Promise<UsuarioRegistro | undefined>;
  /** E-mail já normalizado (minúsculas); índice único parcial da V7. */
  buscarPorEmail(email: string): Promise<UsuarioRegistro | undefined>;
  existeAdmin(): Promise<boolean>;
  listar(): Promise<UsuarioRegistro[]>;
  criar(dados: typeof schema.users.$inferInsert): Promise<UsuarioRegistro>;
  atualizar(id: number, dados: Partial<typeof schema.users.$inferInsert>): Promise<void>;
  excluir(id: number): Promise<void>;
}

export class DrizzleUsersRepository implements UsersRepository {
  constructor(private db: Db) {}
  async buscarPorId(id: number) {
    const [u] = await this.db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
    return u;
  }
  async buscarPorUsername(username: string) {
    const [u] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.username, username))
      .limit(1);
    return u;
  }
  async buscarPorEmail(email: string) {
    const [u] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);
    return u;
  }
  async existeAdmin() {
    const [u] = await this.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.role, 'admin'))
      .limit(1);
    return Boolean(u);
  }
  listar() {
    return this.db.select().from(schema.users).orderBy(asc(schema.users.id));
  }
  async criar(dados: typeof schema.users.$inferInsert) {
    const [u] = await this.db.insert(schema.users).values(dados).returning();
    return u;
  }
  async atualizar(id: number, dados: Partial<typeof schema.users.$inferInsert>) {
    await this.db.update(schema.users).set(dados).where(eq(schema.users.id, id));
  }
  async excluir(id: number) {
    await this.db.delete(schema.users).where(eq(schema.users.id, id));
  }
}
