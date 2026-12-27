import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type UsuarioRegistro = typeof schema.users.$inferSelect;

export type EnderecoRegistro = typeof schema.userAddresses.$inferSelect;
export type PerfilAcessoRegistro = typeof schema.accessProfiles.$inferSelect;
export type AuditoriaPermissaoRegistro = typeof schema.permissionAuditLog.$inferSelect;
export type AuditoriaSegurancaRegistro = typeof schema.securityAuditLog.$inferSelect;

export interface UsersRepository {
  /** Endereços (até 2) de vários usuários em 1 consulta (sem N+1). */
  enderecosDosUsuarios(ids: number[]): Promise<EnderecoRegistro[]>;
  enderecosDoUsuario(userId: number): Promise<EnderecoRegistro[]>;
  /** Substitui a lista inteira (máx. 2, já normalizada no service). */
  substituirEnderecos(
    userId: number,
    enderecos: Omit<typeof schema.userAddresses.$inferInsert, 'id' | 'userId'>[],
  ): Promise<EnderecoRegistro[]>;
  registrarAuditoria(dados: typeof schema.userAuditLog.$inferInsert): Promise<void>;
  buscarPorId(id: number): Promise<UsuarioRegistro | undefined>;
  /** Vários usuários em 1 consulta (e-mail do cliente no pedido, sem N+1). */
  buscarVariosPorIds?(ids: number[]): Promise<UsuarioRegistro[]>;
  buscarPorUsername(username: string): Promise<UsuarioRegistro | undefined>;
  /** E-mail já normalizado (minúsculas); índice único parcial da V7. */
  buscarPorEmail(email: string): Promise<UsuarioRegistro | undefined>;
  existeAdmin(): Promise<boolean>;
  listar(): Promise<UsuarioRegistro[]>;
  criar(dados: typeof schema.users.$inferInsert): Promise<UsuarioRegistro>;
  atualizar(id: number, dados: Partial<typeof schema.users.$inferInsert>): Promise<void>;
  excluir(id: number): Promise<void>;
  // Perfis de acesso/permissões (V22). Opcionais na interface para os
  // repositórios falsos antigos dos testes unitários continuarem
  // válidos; o repositório real implementa todos.
  buscarPerfilAcesso?(id: number): Promise<PerfilAcessoRegistro | undefined>;
  buscarPerfilAcessoPorChave?(systemKey: string): Promise<PerfilAcessoRegistro | undefined>;
  listarPerfisAcesso?(): Promise<PerfilAcessoRegistro[]>;
  permissoesDoPerfil?(profileId: number): Promise<string[]>;
  permissoesDosPerfis?(
    profileIds: number[],
  ): Promise<Array<{ profileId: number; permissionKey: string }>>;
  excecoesPermissaoUsuario?(
    userId: number,
  ): Promise<Array<{ permissionKey: string; allowed: number }>>;
  excecoesPermissaoUsuarios?(
    userIds: number[],
  ): Promise<Array<{ userId: number; permissionKey: string; allowed: number }>>;
  definirExcecaoPermissao?(userId: number, permissionKey: string, allowed: boolean): Promise<void>;
  criarPerfilAcesso?(
    dados: typeof schema.accessProfiles.$inferInsert,
  ): Promise<PerfilAcessoRegistro>;
  atualizarPerfilAcesso?(
    id: number,
    dados: Partial<typeof schema.accessProfiles.$inferInsert>,
  ): Promise<void>;
  substituirPermissoesPerfil?(profileId: number, chaves: string[]): Promise<void>;
  registrarAuditoriaPermissao?(dados: typeof schema.permissionAuditLog.$inferInsert): Promise<void>;
  listarAuditoriaPermissoes?(limite: number): Promise<AuditoriaPermissaoRegistro[]>;
  // Auditoria de segurança (V23): sem FK, sobrevive à exclusão de
  // contas; nunca guarda senha/documento.
  registrarAuditoriaSeguranca?(dados: typeof schema.securityAuditLog.$inferInsert): Promise<void>;
  listarAuditoriaSeguranca?(limite: number): Promise<AuditoriaSegurancaRegistro[]>;
}

export class DrizzleUsersRepository implements UsersRepository {
  constructor(private db: Db) {}
  async buscarPorId(id: number) {
    const [u] = await this.db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
    return u;
  }
  async buscarVariosPorIds(ids: number[]) {
    if (ids.length === 0) return [];
    return this.db.select().from(schema.users).where(inArray(schema.users.id, ids));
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
    // Exclusão segura (manual §30): pedidos, ficha de cliente e aceite
    // LGPD apontam para users(id) com chave estrangeira — apagar a
    // conta direto estourava "FOREIGN KEY constraint failed" e virava
    // ERRO_INTERNO na tela. A conta sai, o histórico fica:
    // - pedidos preservados, só desvinculados (nome/atendente em texto
    //   continuam no pedido);
    // - ficha de cliente preservada sem conta de acesso e ARQUIVADA
    //   (archived_at): histórico fica, mas ela sai das listas de
    //   seleção p/ novo pedido (manual §32);
    // - aceite LGPD preservado anonimizado;
    // - notificações, auditoria da conta e endereços apagados;
    // - auditoria feita POR essa pessoa em outras contas fica, sem o
    //   vínculo (o nome de quem editou continua registrado).
    await this.db
      .update(schema.orders)
      .set({ clientUserId: null })
      .where(eq(schema.orders.clientUserId, id));
    await this.db
      .update(schema.orders)
      .set({ attendantId: null })
      .where(eq(schema.orders.attendantId, id));
    // Responsáveis por etapa (V18): desvincula os IDs e preserva os
    // retratos de nome/papel. A atribuição vigente fica visível como
    // "precisa de novo responsável", sem sumir nem quebrar o pedido.
    await this.db
      .update(schema.orderStageAssignments)
      .set({ responsibleUserId: null })
      .where(eq(schema.orderStageAssignments.responsibleUserId, id));
    await this.db
      .update(schema.orderStageAssignments)
      .set({ previousUserId: null })
      .where(eq(schema.orderStageAssignments.previousUserId, id));
    await this.db
      .update(schema.orderStageAssignments)
      .set({ assignedById: null })
      .where(eq(schema.orderStageAssignments.assignedById, id));
    // Opt-out/recuperação (V21): desvincula quem registrou e preserva
    // o nome retratado, p/ a FK não travar a exclusão da conta.
    await this.db
      .update(schema.orders)
      .set({ abandonedRecoveredById: null })
      .where(eq(schema.orders.abandonedRecoveredById, id));
    await this.db
      .update(schema.orders)
      .set({ recoveryOptOutById: null })
      .where(eq(schema.orders.recoveryOptOutById, id));
    await this.db
      .update(schema.customers)
      .set({ recoveryOptOutById: null })
      .where(eq(schema.customers.recoveryOptOutById, id));
    await this.db
      .update(schema.users)
      .set({ recoveryOptOutById: null })
      .where(eq(schema.users.recoveryOptOutById, id));
    // Entrega/recibo (V23): desvincula quem entregou e preserva o
    // nome retratado no pedido e no recibo, p/ a FK não travar a
    // exclusão da conta nem apagar a prova de entrega.
    await this.db
      .update(schema.orders)
      .set({ deliveredById: null })
      .where(eq(schema.orders.deliveredById, id));
    await this.db
      .update(schema.orderReceipts)
      .set({ deliveredById: null })
      .where(eq(schema.orderReceipts.deliveredById, id));
    await this.db
      .update(schema.customers)
      .set({ userId: null, archivedAt: new Date().toISOString() })
      .where(eq(schema.customers.userId, id));
    await this.db
      .update(schema.lgpdAcceptances)
      .set({ userId: null })
      .where(eq(schema.lgpdAcceptances.userId, id));
    await this.db.delete(schema.notifications).where(eq(schema.notifications.userId, id));
    await this.db.delete(schema.userAuditLog).where(eq(schema.userAuditLog.userId, id));
    await this.db
      .update(schema.userAuditLog)
      .set({ actorId: null })
      .where(eq(schema.userAuditLog.actorId, id));
    await this.db.delete(schema.userAddresses).where(eq(schema.userAddresses.userId, id));
    // Balde de falhas de login da conta (V16) sai junto com ela.
    await this.db
      .delete(schema.loginAttemptCounters)
      .where(eq(schema.loginAttemptCounters.bucketKey, `conta:${id}`));
    await this.db
      .delete(schema.userPermissionOverrides)
      .where(eq(schema.userPermissionOverrides.userId, id));
    await this.db
      .update(schema.permissionAuditLog)
      .set({ actorUserId: null })
      .where(eq(schema.permissionAuditLog.actorUserId, id));
    await this.db.delete(schema.users).where(eq(schema.users.id, id));
  }
  enderecosDosUsuarios(ids: number[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db
      .select()
      .from(schema.userAddresses)
      .where(inArray(schema.userAddresses.userId, ids))
      .orderBy(asc(schema.userAddresses.id));
  }
  enderecosDoUsuario(userId: number) {
    return this.db
      .select()
      .from(schema.userAddresses)
      .where(eq(schema.userAddresses.userId, userId))
      .orderBy(asc(schema.userAddresses.id));
  }
  async substituirEnderecos(
    userId: number,
    enderecos: Omit<typeof schema.userAddresses.$inferInsert, 'id' | 'userId'>[],
  ) {
    await this.db.delete(schema.userAddresses).where(eq(schema.userAddresses.userId, userId));
    if (enderecos.length > 0) {
      await this.db.insert(schema.userAddresses).values(enderecos.map((e) => ({ ...e, userId })));
    }
    return this.enderecosDoUsuario(userId);
  }
  async registrarAuditoria(dados: typeof schema.userAuditLog.$inferInsert) {
    await this.db.insert(schema.userAuditLog).values(dados);
  }

  async buscarPerfilAcesso(id: number) {
    const [perfil] = await this.db
      .select()
      .from(schema.accessProfiles)
      .where(eq(schema.accessProfiles.id, id))
      .limit(1);
    return perfil;
  }
  async buscarPerfilAcessoPorChave(systemKey: string) {
    const [perfil] = await this.db
      .select()
      .from(schema.accessProfiles)
      .where(eq(schema.accessProfiles.systemKey, systemKey))
      .limit(1);
    return perfil;
  }
  listarPerfisAcesso() {
    return this.db.select().from(schema.accessProfiles).orderBy(asc(schema.accessProfiles.id));
  }
  async permissoesDoPerfil(profileId: number) {
    const linhas = await this.db
      .select({ permissionKey: schema.accessProfilePermissions.permissionKey })
      .from(schema.accessProfilePermissions)
      .where(eq(schema.accessProfilePermissions.profileId, profileId));
    return linhas.map((l) => l.permissionKey);
  }
  permissoesDosPerfis(profileIds: number[]) {
    if (profileIds.length === 0) return Promise.resolve([]);
    return this.db
      .select({
        profileId: schema.accessProfilePermissions.profileId,
        permissionKey: schema.accessProfilePermissions.permissionKey,
      })
      .from(schema.accessProfilePermissions)
      .where(inArray(schema.accessProfilePermissions.profileId, profileIds));
  }
  excecoesPermissaoUsuario(userId: number) {
    return this.db
      .select({
        permissionKey: schema.userPermissionOverrides.permissionKey,
        allowed: schema.userPermissionOverrides.allowed,
      })
      .from(schema.userPermissionOverrides)
      .where(eq(schema.userPermissionOverrides.userId, userId));
  }
  excecoesPermissaoUsuarios(userIds: number[]) {
    if (userIds.length === 0) return Promise.resolve([]);
    return this.db
      .select({
        userId: schema.userPermissionOverrides.userId,
        permissionKey: schema.userPermissionOverrides.permissionKey,
        allowed: schema.userPermissionOverrides.allowed,
      })
      .from(schema.userPermissionOverrides)
      .where(inArray(schema.userPermissionOverrides.userId, userIds));
  }
  async definirExcecaoPermissao(userId: number, permissionKey: string, allowed: boolean) {
    const existente = await this.db
      .select()
      .from(schema.userPermissionOverrides)
      .where(
        and(
          eq(schema.userPermissionOverrides.userId, userId),
          eq(schema.userPermissionOverrides.permissionKey, permissionKey),
        ),
      )
      .limit(1);
    if (existente.length > 0) {
      await this.db
        .update(schema.userPermissionOverrides)
        .set({ allowed: allowed ? 1 : 0 })
        .where(
          and(
            eq(schema.userPermissionOverrides.userId, userId),
            eq(schema.userPermissionOverrides.permissionKey, permissionKey),
          ),
        );
    } else {
      await this.db.insert(schema.userPermissionOverrides).values({
        userId,
        permissionKey,
        allowed: allowed ? 1 : 0,
      });
    }
  }
  async criarPerfilAcesso(dados: typeof schema.accessProfiles.$inferInsert) {
    const [perfil] = await this.db.insert(schema.accessProfiles).values(dados).returning();
    return perfil;
  }
  async atualizarPerfilAcesso(
    id: number,
    dados: Partial<typeof schema.accessProfiles.$inferInsert>,
  ) {
    await this.db.update(schema.accessProfiles).set(dados).where(eq(schema.accessProfiles.id, id));
  }
  async substituirPermissoesPerfil(profileId: number, chaves: string[]) {
    await this.db
      .delete(schema.accessProfilePermissions)
      .where(eq(schema.accessProfilePermissions.profileId, profileId));
    if (chaves.length > 0) {
      await this.db
        .insert(schema.accessProfilePermissions)
        .values(chaves.map((permissionKey) => ({ profileId, permissionKey })));
    }
  }
  async registrarAuditoriaPermissao(dados: typeof schema.permissionAuditLog.$inferInsert) {
    await this.db.insert(schema.permissionAuditLog).values(dados);
  }
  listarAuditoriaPermissoes(limite: number) {
    return this.db
      .select()
      .from(schema.permissionAuditLog)
      .orderBy(desc(schema.permissionAuditLog.id))
      .limit(limite);
  }
  async registrarAuditoriaSeguranca(dados: typeof schema.securityAuditLog.$inferInsert) {
    await this.db.insert(schema.securityAuditLog).values(dados);
  }
  listarAuditoriaSeguranca(limite: number) {
    return this.db
      .select()
      .from(schema.securityAuditLog)
      .orderBy(desc(schema.securityAuditLog.id))
      .limit(limite);
  }
}
