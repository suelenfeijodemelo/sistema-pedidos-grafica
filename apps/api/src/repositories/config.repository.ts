import { and, asc, desc, eq, inArray, like } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

/** Configurações (aparência/banners), pontos de retirada, clientes e LGPD. */
export type ClienteRegistro = typeof schema.customers.$inferSelect;
export type PontoRetiradaRegistro = typeof schema.pickupPoints.$inferSelect;
export type AparenciaVersaoRegistro = typeof schema.appearanceVersions.$inferSelect;
export type AparenciaVersaoDados = typeof schema.appearanceVersions.$inferInsert;

export interface ConfigRepository {
  lerConfig(chave: string): Promise<string | null>;
  gravarConfig(chave: string, valor: string): Promise<void>;
  /** Linhas de `settings` cujo nome começa com o prefixo (migração/órfãos). */
  listarConfigs(prefixo: string): Promise<{ key: string; value: string }[]>;
  listarPontosRetirada(): Promise<PontoRetiradaRegistro[]>;
  buscarPontoRetirada(id: number): Promise<PontoRetiradaRegistro | undefined>;
  criarPontoRetirada(
    dados: typeof schema.pickupPoints.$inferInsert,
  ): Promise<PontoRetiradaRegistro>;
  atualizarPontoRetirada(
    id: number,
    dados: Partial<typeof schema.pickupPoints.$inferInsert>,
  ): Promise<PontoRetiradaRegistro | undefined>;
  excluirPontoRetirada(id: number): Promise<void>;
  listarClientes(): Promise<ClienteRegistro[]>;
  buscarCliente(id: number): Promise<ClienteRegistro | undefined>;
  buscarClientePorUsuario(userId: number): Promise<ClienteRegistro | undefined>;
  criarCliente(dados: typeof schema.customers.$inferInsert): Promise<ClienteRegistro>;
  atualizarCliente(
    id: number,
    dados: Partial<typeof schema.customers.$inferInsert>,
  ): Promise<ClienteRegistro | undefined>;
  registrarAceiteLgpd(userId: number, version: string, quando: string): Promise<void>;
  // Editor visual (V25): opcionais na interface para os mocks antigos
  // dos testes unitários; o repositório real sempre implementa.
  buscarRascunhoAparencia?(): Promise<AparenciaVersaoRegistro | undefined>;
  salvarRascunhoAparencia?(dados: AparenciaVersaoDados): Promise<AparenciaVersaoRegistro>;
  excluirRascunhoAparencia?(): Promise<void>;
  inserirVersaoPublicadaAparencia?(dados: AparenciaVersaoDados): Promise<AparenciaVersaoRegistro>;
  listarVersoesPublicadasAparencia?(limite: number): Promise<AparenciaVersaoRegistro[]>;
  buscarVersaoPublicadaAparencia?(id: number): Promise<AparenciaVersaoRegistro | undefined>;
  excluirVersoesPublicadasAparencia?(ids: number[]): Promise<void>;
}

export class DrizzleConfigRepository implements ConfigRepository {
  constructor(private db: Db) {}
  async lerConfig(chave: string) {
    const [linha] = await this.db
      .select()
      .from(schema.settings)
      .where(eq(schema.settings.key, chave))
      .limit(1);
    return linha?.value ?? null;
  }
  async gravarConfig(chave: string, valor: string) {
    await this.db
      .insert(schema.settings)
      .values({ key: chave, value: valor })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: valor } });
  }
  listarConfigs(prefixo: string) {
    // Prefixo é constante do código (sem %/_ do usuário): LIKE seguro.
    return this.db
      .select()
      .from(schema.settings)
      .where(like(schema.settings.key, `${prefixo}%`))
      .orderBy(asc(schema.settings.key));
  }
  listarPontosRetirada() {
    return this.db.select().from(schema.pickupPoints).orderBy(asc(schema.pickupPoints.id));
  }
  async buscarPontoRetirada(id: number) {
    const [p] = await this.db
      .select()
      .from(schema.pickupPoints)
      .where(eq(schema.pickupPoints.id, id))
      .limit(1);
    return p;
  }
  async criarPontoRetirada(dados: typeof schema.pickupPoints.$inferInsert) {
    const [p] = await this.db.insert(schema.pickupPoints).values(dados).returning();
    return p;
  }
  async atualizarPontoRetirada(
    id: number,
    dados: Partial<typeof schema.pickupPoints.$inferInsert>,
  ) {
    const [p] = await this.db
      .update(schema.pickupPoints)
      .set(dados)
      .where(eq(schema.pickupPoints.id, id))
      .returning();
    return p;
  }
  async excluirPontoRetirada(id: number) {
    await this.db.delete(schema.pickupPoints).where(eq(schema.pickupPoints.id, id));
  }
  listarClientes() {
    return this.db.select().from(schema.customers).orderBy(asc(schema.customers.name));
  }
  async buscarCliente(id: number) {
    const [c] = await this.db
      .select()
      .from(schema.customers)
      .where(eq(schema.customers.id, id))
      .limit(1);
    return c;
  }
  async buscarClientePorUsuario(userId: number) {
    const [c] = await this.db
      .select()
      .from(schema.customers)
      .where(eq(schema.customers.userId, userId))
      .limit(1);
    return c;
  }
  async criarCliente(dados: typeof schema.customers.$inferInsert) {
    const [c] = await this.db.insert(schema.customers).values(dados).returning();
    return c;
  }
  async atualizarCliente(id: number, dados: Partial<typeof schema.customers.$inferInsert>) {
    const [c] = await this.db
      .update(schema.customers)
      .set(dados)
      .where(eq(schema.customers.id, id))
      .returning();
    return c;
  }
  async registrarAceiteLgpd(userId: number, version: string, quando: string) {
    await this.db.insert(schema.lgpdAcceptances).values({ userId, version, acceptedAt: quando });
  }
  async buscarRascunhoAparencia() {
    const [linha] = await this.db
      .select()
      .from(schema.appearanceVersions)
      .where(eq(schema.appearanceVersions.kind, 'draft'))
      .limit(1);
    return linha;
  }
  async salvarRascunhoAparencia(dados: AparenciaVersaoDados) {
    const existente = await this.buscarRascunhoAparencia();
    if (existente) {
      const [linha] = await this.db
        .update(schema.appearanceVersions)
        .set(dados)
        .where(eq(schema.appearanceVersions.id, existente.id))
        .returning();
      return linha;
    }
    const [linha] = await this.db.insert(schema.appearanceVersions).values(dados).returning();
    return linha;
  }
  async excluirRascunhoAparencia() {
    await this.db
      .delete(schema.appearanceVersions)
      .where(eq(schema.appearanceVersions.kind, 'draft'));
  }
  async inserirVersaoPublicadaAparencia(dados: AparenciaVersaoDados) {
    const [linha] = await this.db.insert(schema.appearanceVersions).values(dados).returning();
    return linha;
  }
  listarVersoesPublicadasAparencia(limite: number) {
    return this.db
      .select()
      .from(schema.appearanceVersions)
      .where(eq(schema.appearanceVersions.kind, 'published'))
      .orderBy(desc(schema.appearanceVersions.id))
      .limit(limite);
  }
  async buscarVersaoPublicadaAparencia(id: number) {
    const [linha] = await this.db
      .select()
      .from(schema.appearanceVersions)
      .where(
        and(
          eq(schema.appearanceVersions.id, id),
          eq(schema.appearanceVersions.kind, 'published'),
        ),
      )
      .limit(1);
    return linha;
  }
  async excluirVersoesPublicadasAparencia(ids: number[]) {
    if (ids.length === 0) return;
    await this.db
      .delete(schema.appearanceVersions)
      .where(
        and(
          eq(schema.appearanceVersions.kind, 'published'),
          inArray(schema.appearanceVersions.id, ids),
        ),
      );
  }
}
