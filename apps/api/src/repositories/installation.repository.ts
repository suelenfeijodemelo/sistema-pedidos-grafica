import { and, eq, isNull, lte, or } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

/** Identidade da instalação (V28): linha única id=1. */
export type IdentidadeRegistro = typeof schema.installationIdentity.$inferSelect;
export type IdentidadeDados = typeof schema.installationIdentity.$inferInsert;

export interface InstallationRepository {
  buscar(): Promise<IdentidadeRegistro | undefined>;
  criar(dados: IdentidadeDados): Promise<IdentidadeRegistro>;
  atualizar(dados: Partial<IdentidadeDados>): Promise<IdentidadeRegistro | undefined>;
  /** Reivindica o setup se pendente e sem reivindicação vigente. */
  reivindicarSetup(
    claimId: string,
    claimExpiresAt: string,
    agoraISO: string,
  ): Promise<boolean>;
  concluirSetup(
    claimId: string,
    dados: Partial<IdentidadeDados>,
  ): Promise<IdentidadeRegistro | undefined>;
  liberarSetup(claimId: string): Promise<void>;
}

export class DrizzleInstallationRepository implements InstallationRepository {
  constructor(private db: Db) {}

  async buscar() {
    const [linha] = await this.db
      .select()
      .from(schema.installationIdentity)
      .where(eq(schema.installationIdentity.id, 1))
      .limit(1);
    return linha;
  }

  async criar(dados: IdentidadeDados) {
    const [linha] = await this.db
      .insert(schema.installationIdentity)
      .values({ ...dados, id: 1 })
      .onConflictDoNothing({ target: schema.installationIdentity.id })
      .returning();
    return linha ?? (await this.buscar())!;
  }

  async atualizar(dados: Partial<IdentidadeDados>) {
    const [linha] = await this.db
      .update(schema.installationIdentity)
      .set(dados)
      .where(eq(schema.installationIdentity.id, 1))
      .returning();
    return linha;
  }

  async reivindicarSetup(claimId: string, claimExpiresAt: string, agoraISO: string) {
    const linhas = await this.db
      .update(schema.installationIdentity)
      .set({ setupClaimId: claimId, setupClaimExpiresAt: claimExpiresAt, updatedAt: agoraISO })
      .where(
        and(
          eq(schema.installationIdentity.id, 1),
          isNull(schema.installationIdentity.setupCompletedAt),
          or(
            isNull(schema.installationIdentity.setupClaimId),
            isNull(schema.installationIdentity.setupClaimExpiresAt),
            lte(schema.installationIdentity.setupClaimExpiresAt, agoraISO),
          ),
        ),
      )
      .returning({ id: schema.installationIdentity.id });
    return linhas.length === 1;
  }

  async concluirSetup(claimId: string, dados: Partial<IdentidadeDados>) {
    const [linha] = await this.db
      .update(schema.installationIdentity)
      .set({ ...dados, setupClaimId: null, setupClaimExpiresAt: null })
      .where(
        and(
          eq(schema.installationIdentity.id, 1),
          eq(schema.installationIdentity.setupClaimId, claimId),
          isNull(schema.installationIdentity.setupCompletedAt),
        ),
      )
      .returning();
    return linha;
  }

  async liberarSetup(claimId: string) {
    await this.db
      .update(schema.installationIdentity)
      .set({ setupClaimId: null, setupClaimExpiresAt: null })
      .where(
        and(
          eq(schema.installationIdentity.id, 1),
          eq(schema.installationIdentity.setupClaimId, claimId),
          isNull(schema.installationIdentity.setupCompletedAt),
        ),
      );
  }
}
