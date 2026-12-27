import { and, asc, desc, eq, inArray, isNotNull, isNull, like, lt, ne, or, sql } from 'drizzle-orm';
import { schema, type Db } from '../db/client';

export type PedidoRegistro = typeof schema.orders.$inferSelect;
export type ItemRegistro = typeof schema.orderItems.$inferSelect;
export type ArquivoRegistro = typeof schema.orderFiles.$inferSelect;
export type PagamentoRegistro = typeof schema.payments.$inferSelect;
export type ResponsavelEtapaRegistro = typeof schema.orderStageAssignments.$inferSelect;
export type AcabamentoItemRegistro = typeof schema.orderItemFinishes.$inferSelect;
/** Retrato de acabamento ainda sem pedido/item (nascem na gravação). */
export type NovoRetratoAcabamento = Omit<
  typeof schema.orderItemFinishes.$inferInsert,
  'orderId' | 'orderItemId'
>;

export interface FiltroPedidos {
  clientUserId?: number;
  /** Cadastro de clientes (equipe clicando num cliente da lista). */
  customerId?: number;
  busca?: string;
  /** Status efetivo filtrado NO BANCO (fixo, custom:<id> ou atrasado). */
  statusEfetivo?: string;
  /** Filtros por eixo (Passo 8), combináveis. */
  productionStatus?: string;
  paymentStatus?: string;
  /** Rodada 7: só pedidos cuja etapa atual/pagamento pendente é desta pessoa. */
  responsavelAtualUsuarioId?: number;
  /** Rodada 7: etapa atual ou pagamento pendente sem responsável válido. */
  semResponsavel?: boolean;
  /** 4.3: produções do grupo simplificado do cliente. */
  clientStatusProductions?: string[];
  /** 4.5: 'somente' = aba abandonados; 'excluir' = lista principal da equipe. */
  abandonados?: 'somente' | 'excluir';
  /** Instante de referência da elegibilidade de abandono (ISO). */
  agoraISO?: string;
  /** Ordenação no SQL: data/nome, crescente/decrescente. */
  ordenar?: 'data_desc' | 'data_asc' | 'nome_asc' | 'nome_desc';
  hoje?: string;
  limit: number;
  offset: number;
}

/** Ficha/conta efetiva do pedido p/ recuperação (4.6), sem N+1. */
export interface ContextoRecuperacaoRegistro {
  orderId: number;
  customerId: number | null;
  customerUserId: number | null;
  customerArchivedAt: string | null;
  customerOptOutAt: string | null;
  customerOptOutByName: string | null;
  effectiveUserId: number | null;
  userRole: string | null;
  userName: string | null;
  userWhatsapp: string | null;
  userEmail: string | null;
  userEmailVerifiedAt: string | null;
  userLgpdAcceptedAt: string | null;
  userOptOutAt: string | null;
  userOptOutByName: string | null;
}

export interface AgregacaoCliente {
  customerId: number | null;
  clientUserId: number | null;
  clientName: string;
  whatsapp: string;
  orders: number;
  totalCents: number;
  receivableCents: number;
  lastOrderAt: string;
}

export interface OrdersRepository {
  listar(filtro: FiltroPedidos): Promise<{ pedidos: PedidoRegistro[]; total: number }>;
  /** Agregação no banco (resumo/clientes sem carregar todos os pedidos). */
  resumoAgregado(hoje: string): Promise<{
    totalOrders: number;
    totalSoldCents: number;
    receivableCents: number;
    overdue: number;
    byStatus: Record<string, number>;
    byProductionStatus: Record<string, number>;
    byPaymentStatus: Record<string, number>;
  }>;
  agregacaoPorCliente(): Promise<AgregacaoCliente[]>;
  pedidosDoCliente(
    customerId: number,
    clientUserId: number | null,
    limit: number,
  ): Promise<PedidoRegistro[]>;
  pedidosAtrasados(hoje: string, limit: number): Promise<PedidoRegistro[]>;
  buscarPorId(id: number): Promise<PedidoRegistro | undefined>;
  /** Vários pedidos numa consulta só (exclusão em massa sem N+1). */
  buscarPorIds(ids: number[]): Promise<PedidoRegistro[]>;
  /** Exclui vários pedidos (arquivos, itens e pedidos) em lotes seguros. */
  excluirVarios(ids: number[]): Promise<void>;
  criar(dados: typeof schema.orders.$inferInsert): Promise<PedidoRegistro>;
  /**
   * Passo 9: grava pedido + itens + pagamentos iniciais num único
   * batch transacional (tudo junto ou nada) e já troca o código
   * temporário pelo prefixo da instalação (ex.: PED-####) dentro da mesma transação. Opcional na
   * interface só para os fakes antigos de teste unitário; a
   * implementação real (Drizzle/D1) sempre tem.
   */
  criarPedidoCompleto?(
    pedido: typeof schema.orders.$inferInsert,
    itens: Omit<typeof schema.orderItems.$inferInsert, 'orderId'>[],
    pagamentos: Omit<typeof schema.payments.$inferInsert, 'orderId'>[],
    responsaveis?: Omit<typeof schema.orderStageAssignments.$inferInsert, 'orderId'>[],
    /** Retratos de acabamento por item, na mesma ordem dos itens (8B). */
    acabamentosPorItem?: NovoRetratoAcabamento[][],
    /** Prefixo dos pedidos novos da instalação (5A); antigos intactos. */
    prefixoPedido?: string,
  ): Promise<{ pedido: PedidoRegistro; pagamentos: PagamentoRegistro[] }>;
  /** Pedido já criado com esta chave de idempotência (Passo 9). */
  buscarPorChaveIdempotencia?(chave: string): Promise<PedidoRegistro | undefined>;
  atualizar(
    id: number,
    dados: Partial<typeof schema.orders.$inferInsert>,
  ): Promise<PedidoRegistro | undefined>;
  excluir(id: number): Promise<void>;
  inserirItens(itens: (typeof schema.orderItems.$inferInsert)[]): Promise<void>;
  /** Retrato da arte por item ao contratar depois (Rodada 5). Opcional p/ fakes antigos. */
  atualizarArteItens?(itens: { id: number; artFeeCents: number }[]): Promise<void>;
  /** Itens de vários pedidos numa consulta só (evita N+1 na listagem). */
  itensDosPedidos(orderIds: number[]): Promise<ItemRegistro[]>;
  /**
   * Retratos de acabamento (Rodada 8B) de vários pedidos/itens numa
   * consulta só. Opcionais só p/ fakes antigos; o real sempre tem.
   */
  acabamentosDosPedidos?(orderIds: number[]): Promise<AcabamentoItemRegistro[]>;
  acabamentosDosItens?(orderItemIds: number[]): Promise<AcabamentoItemRegistro[]>;
  inserirAcabamentosItens?(
    retratos: (typeof schema.orderItemFinishes.$inferInsert)[],
  ): Promise<void>;
  arquivosDosPedidos(orderIds: number[]): Promise<ArquivoRegistro[]>;
  arquivosDoPedido(orderId: number): Promise<ArquivoRegistro[]>;
  /**
   * Responsáveis por etapa (Rodada 7). Opcionais só p/ fakes antigos;
   * a implementação real sempre tem. `responsaveisDosPedidos` traz só
   * as atribuições vigentes, em lote (sem N+1 na listagem).
   */
  responsaveisDosPedidos?(orderIds: number[]): Promise<ResponsavelEtapaRegistro[]>;
  historicoResponsaveis?(orderId: number): Promise<ResponsavelEtapaRegistro[]>;
  atribuirResponsavel?(
    dados: typeof schema.orderStageAssignments.$inferInsert,
  ): Promise<ResponsavelEtapaRegistro>;
  /**
   * Pagamentos (Passo 8, Rodada 2). Opcionais na interface para os
   * testes unitários antigos com repositório falso continuarem
   * montando o service; a implementação real (Drizzle) sempre tem.
   */
  pagamentosDosPedidos?(orderIds: number[]): Promise<PagamentoRegistro[]>;
  registrarPagamento?(dados: typeof schema.payments.$inferInsert): Promise<PagamentoRegistro>;
  atualizarPagamento?(
    id: number,
    dados: Partial<typeof schema.payments.$inferInsert>,
  ): Promise<PagamentoRegistro | undefined>;
  buscarPagamento?(orderId: number, paymentId: number): Promise<PagamentoRegistro | undefined>;
  temArquivoDoTipo(orderId: number, kind: string): Promise<boolean>;
  registrarArquivo(dados: typeof schema.orderFiles.$inferInsert): Promise<ArquivoRegistro>;
  buscarArquivo(orderId: number, fileId: number): Promise<ArquivoRegistro | undefined>;
  excluirArquivo(fileId: number): Promise<void>;
  /**
   * Abandonados/recuperação (4.5/4.6). Opcionais só p/ fakes antigos;
   * a implementação real sempre tem. Elegibilidade resolvida no SQL
   * com as somas confirmada/pendente da tabela payments.
   */
  contarAbandonados?(agoraISO: string): Promise<number>;
  candidatosAbandono?(agoraISO: string, limite: number): Promise<PedidoRegistro[]>;
  candidatosRecuperacao?(
    agoraISO: string,
    enabledSinceISO: string,
    limite: number,
  ): Promise<PedidoRegistro[]>;
  carimbarAbandonado?(id: number, agoraISO: string): Promise<boolean>;
  limparCarimbosAbandonoInvalidos?(agoraISO: string): Promise<void>;
  contextosRecuperacao?(orderIds: number[]): Promise<ContextoRecuperacaoRegistro[]>;
  /** Ao excluir um status personalizado, a produção volta p/ orçamento enviado (pagamento não muda). */
  liberarStatusPersonalizado(customStatusId: number, agora: string): Promise<void>;
}

/** Início do ciclo (criação ou recuperação), normalizado p/ comparar. */
const cicloRecuperacaoSql = sql`replace(CASE
  WHEN orders.abandoned_recovered_at IS NOT NULL
   AND replace(orders.abandoned_recovered_at, ' ', 'T') > replace(orders.created_at, ' ', 'T')
  THEN orders.abandoned_recovered_at ELSE orders.created_at END, ' ', 'T')`;
const somaPagamentoSql = (status: string) =>
  sql`COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.order_id = orders.id AND p.status = ${status}), 0)`;
/** Base de elegibilidade: etapa inicial, sem sinal, sem pendente. */
const condicaoBaseRecuperacao = () => sql`(
  orders.production_status IN ('orcamento_enviado','pedido_em_verificacao','arte_em_criacao','arte_em_aprovacao','arte_aprovada')
  AND orders.total_cents > 0
  AND ${somaPagamentoSql('confirmado')} * 2 < orders.total_cents
  AND ${somaPagamentoSql('pendente')} = 0
)`;
/** Abandonado atual: base + ciclo com mais de 5 dias corridos. */
const condicaoAbandonadoAtual = (agoraISO: string) => {
  const corte = new Date(new Date(agoraISO).getTime() - 5 * 24 * 3600_000).toISOString();
  return sql`(${condicaoBaseRecuperacao()} AND ${cicloRecuperacaoSql} < ${corte})`;
};

export class DrizzleOrdersRepository implements OrdersRepository {
  constructor(private db: Db) {}

  async listar(filtro: FiltroPedidos) {
    const condicoes = [];
    if (filtro.clientUserId !== undefined)
      condicoes.push(eq(schema.orders.clientUserId, filtro.clientUserId));
    if (filtro.customerId !== undefined)
      condicoes.push(eq(schema.orders.customerId, filtro.customerId));
    if (filtro.busca) {
      const termo = `%${filtro.busca}%`;
      condicoes.push(or(like(schema.orders.clientName, termo), like(schema.orders.code, termo)));
    }
    // Status efetivo resolvido no SQL com índice — antes buscávamos 1000
    // pedidos e filtrávamos em memória (gargalo com muitos usuários).
    // "Atrasado" só existe com arte aprovada E pagamento confirmado
    // (o prazo de produção conta após as duas confirmações).
    const pagamentoConfirmadoSql = or(
      isNotNull(schema.orders.paymentConfirmedAt),
      isNotNull(schema.orders.paymentFinalConfirmedAt),
      sql`${schema.orders.productionStatus} IN ('em_producao','pronto','entregue')`,
      sql`${schema.orders.status} IN ('pagamento_confirmado','pagamento_confirmado_final')`,
    );
    const naoAtrasado = or(
      isNull(schema.orders.approvedAt),
      sql`NOT (${pagamentoConfirmadoSql})`,
      isNull(schema.orders.dueDate),
      sql`${schema.orders.dueDate} >= ${filtro.hoje ?? ''}`,
      eq(schema.orders.productionStatus, 'entregue'),
      eq(schema.orders.productionStatus, 'cancelado'),
    );
    if (filtro.statusEfetivo === 'atrasado') {
      condicoes.push(
        isNotNull(schema.orders.approvedAt),
        pagamentoConfirmadoSql,
        isNotNull(schema.orders.dueDate),
        lt(schema.orders.dueDate, filtro.hoje ?? ''),
        ne(schema.orders.productionStatus, 'entregue'),
        ne(schema.orders.productionStatus, 'cancelado'),
      );
    } else if (filtro.statusEfetivo?.startsWith('custom:')) {
      const customId = Number(filtro.statusEfetivo.replace('custom:', ''));
      condicoes.push(eq(schema.orders.customStatusId, customId));
      // Pedido atrasado exibe "atrasado", não o personalizado.
      condicoes.push(naoAtrasado);
    } else if (filtro.statusEfetivo) {
      // Filtro legado traduzido para o eixo certo (Passo 8): valor de
      // pagamento filtra payment_status (mesmo em produção/atrasado,
      // sem um eixo esconder o outro); valor de produção filtra
      // production_status; confirmações filtram pelos carimbos.
      const v = filtro.statusEfetivo;
      if (['aguardando_pagamento', 'pagamento_pendente_aprovacao', 'pago_50', 'pago'].includes(v)) {
        condicoes.push(eq(schema.orders.paymentStatus, v));
      } else if (v === 'pagamento_confirmado') {
        condicoes.push(
          or(
            eq(schema.orders.status, 'pagamento_confirmado'),
            and(pagamentoConfirmadoSql, eq(schema.orders.productionStatus, 'orcamento_enviado')),
          ),
          isNull(schema.orders.customStatusId),
          naoAtrasado,
        );
      } else if (v === 'pagamento_confirmado_final') {
        condicoes.push(
          or(
            eq(schema.orders.status, 'pagamento_confirmado_final'),
            and(
              isNotNull(schema.orders.paymentFinalConfirmedAt),
              eq(schema.orders.productionStatus, 'pronto'),
            ),
          ),
          isNull(schema.orders.customStatusId),
          naoAtrasado,
        );
      } else if (
        [
          'orcamento_enviado',
          'pedido_em_verificacao',
          'arte_em_criacao',
          'arte_em_aprovacao',
          'arte_aprovada',
          'em_producao',
          'pronto',
          'entregue',
          'cancelado',
        ].includes(v)
      ) {
        condicoes.push(eq(schema.orders.productionStatus, v));
        condicoes.push(isNull(schema.orders.customStatusId));
        condicoes.push(naoAtrasado);
      } else {
        condicoes.push(eq(schema.orders.status, v));
        condicoes.push(isNull(schema.orders.customStatusId));
        condicoes.push(naoAtrasado);
      }
    }
    if (filtro.productionStatus)
      condicoes.push(eq(schema.orders.productionStatus, filtro.productionStatus));
    if (filtro.paymentStatus) condicoes.push(eq(schema.orders.paymentStatus, filtro.paymentStatus));
    // Responsáveis por etapa (Rodada 7) filtram NO SQL, antes de
    // limit/offset: total e páginas continuam certos e o pedido não
    // duplica quando a mesma pessoa responde pela etapa e pagamento.
    // Responsável válido = atribuição vigente de conta que ainda existe
    // e continua funcionária; excluída/rebaixada conta como sem
    // responsável (o retrato do nome continua no card/histórico).
    const etapaAtualSql = sql`CASE
      WHEN orders.production_status IN ('orcamento_enviado','pedido_em_verificacao') THEN 'atendimento_verificacao'
      WHEN orders.production_status IN ('arte_em_criacao','arte_em_aprovacao','arte_aprovada') THEN 'arte'
      WHEN orders.production_status = 'em_producao' THEN 'producao'
      WHEN orders.production_status IN ('pronto','entregue') THEN 'entrega'
      ELSE NULL END`;
    const existeResponsavelValido = (etapa: unknown, usuarioId?: number) => sql`EXISTS (
      SELECT 1
      FROM order_stage_assignments osa
      JOIN users u ON u.id = osa.responsible_user_id
      WHERE osa.order_id = orders.id
        AND osa.stage = ${etapa}
        AND osa.is_current = 1
        AND u.role IN ('admin','atendente','designer')
        ${usuarioId === undefined ? sql`` : sql`AND osa.responsible_user_id = ${usuarioId}`}
    )`;
    if (filtro.responsavelAtualUsuarioId !== undefined) {
      condicoes.push(
        ne(schema.orders.productionStatus, 'cancelado'),
        sql`(
          (orders.production_status <> 'entregue' AND ${existeResponsavelValido(etapaAtualSql, filtro.responsavelAtualUsuarioId)})
          OR
          (orders.payment_status <> 'pago' AND ${existeResponsavelValido('pagamento', filtro.responsavelAtualUsuarioId)})
        )`,
      );
    }
    if (filtro.semResponsavel) {
      condicoes.push(
        ne(schema.orders.productionStatus, 'cancelado'),
        sql`(
          (orders.production_status <> 'entregue' AND NOT ${existeResponsavelValido(etapaAtualSql)})
          OR
          (orders.payment_status <> 'pago' AND NOT ${existeResponsavelValido('pagamento')})
        )`,
      );
    }
    if (filtro.clientStatusProductions?.length) {
      condicoes.push(inArray(schema.orders.productionStatus, filtro.clientStatusProductions));
    }
    if (filtro.abandonados) {
      const elegivel = condicaoAbandonadoAtual(filtro.agoraISO ?? new Date().toISOString());
      condicoes.push(filtro.abandonados === 'somente' ? elegivel : sql`NOT (${elegivel})`);
    }
    const where = condicoes.length ? and(...condicoes) : undefined;
    const [totalLinha] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(schema.orders)
      .where(where);
    // Ordenação no SQL (nunca em memória): nome sem diferenciar
    // maiúsculas/acentos simples via COLLATE NOCASE; id como desempate
    // estável p/ a paginação não repetir/pular pedido entre páginas.
    const nome = sql`${schema.orders.clientName} COLLATE NOCASE`;
    const ordenacao =
      filtro.ordenar === 'data_asc'
        ? [asc(schema.orders.createdAt), asc(schema.orders.id)]
        : filtro.ordenar === 'nome_asc'
          ? [asc(nome), asc(schema.orders.id)]
          : filtro.ordenar === 'nome_desc'
            ? [desc(nome), desc(schema.orders.id)]
            : [desc(schema.orders.createdAt), desc(schema.orders.id)];
    const pedidos = await this.db
      .select()
      .from(schema.orders)
      .where(where)
      .orderBy(...ordenacao)
      .limit(filtro.limit)
      .offset(filtro.offset);
    return { pedidos, total: totalLinha?.total ?? 0 };
  }

  async resumoAgregado(hoje: string) {
    // Uma consulta agregada no banco em vez de carregar todos os pedidos:
    // com 100 pessoas abrindo o resumo, a diferença é enorme no D1.
    // A receber: total − pagamentos confirmados da tabela payments
    // (Passo 8, Rodada 2), sem juros; cancelado não recebe nada.
    const linhas = await this.db
      .select({
        status: schema.orders.status,
        productionStatus: schema.orders.productionStatus,
        paymentStatus: schema.orders.paymentStatus,
        customStatusId: schema.orders.customStatusId,
        // Atrasado só com arte aprovada + pagamento confirmado.
        atrasado: sql<number>`CASE WHEN ${schema.orders.approvedAt} IS NOT NULL AND (${schema.orders.paymentConfirmedAt} IS NOT NULL OR ${schema.orders.paymentFinalConfirmedAt} IS NOT NULL OR ${schema.orders.productionStatus} IN ('em_producao','pronto','entregue') OR ${schema.orders.status} IN ('pagamento_confirmado','pagamento_confirmado_final')) AND ${schema.orders.dueDate} IS NOT NULL AND ${schema.orders.dueDate} < ${hoje} AND ${schema.orders.productionStatus} NOT IN ('entregue','cancelado') THEN 1 ELSE 0 END`,
        total: sql<number>`count(*)`,
        vendido: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.productionStatus} <> 'cancelado' THEN ${schema.orders.totalCents} ELSE 0 END),0)`,
        // A receber = total − pagamentos CONFIRMADOS (Rodada 2);
        // pendente/estornado nunca abatem o que falta pagar.
        receber: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.productionStatus} = 'cancelado' THEN 0 WHEN ${schema.orders.totalCents} > COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.order_id = orders.id AND p.status = 'confirmado'), 0) THEN ${schema.orders.totalCents} - COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.order_id = orders.id AND p.status = 'confirmado'), 0) ELSE 0 END),0)`,
      })
      .from(schema.orders)
      .groupBy(
        schema.orders.status,
        schema.orders.productionStatus,
        schema.orders.paymentStatus,
        schema.orders.customStatusId,
        sql`5`,
      );
    const byStatus: Record<string, number> = {};
    const byProductionStatus: Record<string, number> = {};
    const byPaymentStatus: Record<string, number> = {};
    let totalOrders = 0,
      totalSoldCents = 0,
      receivableCents = 0,
      overdue = 0;
    for (const l of linhas) {
      const efetivo = l.atrasado
        ? 'atrasado'
        : l.customStatusId
          ? `custom:${l.customStatusId}`
          : l.status;
      byStatus[efetivo] = (byStatus[efetivo] ?? 0) + l.total;
      byProductionStatus[l.productionStatus] =
        (byProductionStatus[l.productionStatus] ?? 0) + l.total;
      byPaymentStatus[l.paymentStatus] = (byPaymentStatus[l.paymentStatus] ?? 0) + l.total;
      totalOrders += l.total;
      totalSoldCents += l.vendido;
      receivableCents += l.receber;
      if (l.atrasado) overdue += l.total;
    }
    return {
      totalOrders,
      totalSoldCents,
      receivableCents,
      overdue,
      byStatus,
      byProductionStatus,
      byPaymentStatus,
    };
  }

  async agregacaoPorCliente(): Promise<AgregacaoCliente[]> {
    const linhas = await this.db
      .select({
        customerId: schema.orders.customerId,
        clientUserId: schema.orders.clientUserId,
        clientName: schema.orders.clientName,
        whatsapp: schema.orders.whatsapp,
        orders: sql<number>`count(*)`,
        totalCents: sql<number>`COALESCE(SUM(${schema.orders.totalCents}),0)`,
        receivableCents: sql<number>`COALESCE(SUM(CASE WHEN ${schema.orders.productionStatus} = 'cancelado' THEN 0 WHEN ${schema.orders.totalCents} > COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.order_id = orders.id AND p.status = 'confirmado'), 0) THEN ${schema.orders.totalCents} - COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.order_id = orders.id AND p.status = 'confirmado'), 0) ELSE 0 END),0)`,
        lastOrderAt: sql<string>`MAX(${schema.orders.createdAt})`,
      })
      .from(schema.orders)
      .groupBy(
        schema.orders.customerId,
        schema.orders.clientUserId,
        schema.orders.clientName,
        schema.orders.whatsapp,
      );
    return linhas;
  }

  pedidosDoCliente(customerId: number, clientUserId: number | null, limit: number) {
    const condicao =
      clientUserId !== null
        ? or(eq(schema.orders.customerId, customerId), eq(schema.orders.clientUserId, clientUserId))
        : eq(schema.orders.customerId, customerId);
    return this.db
      .select()
      .from(schema.orders)
      .where(condicao)
      .orderBy(desc(schema.orders.id))
      .limit(limit);
  }

  pedidosAtrasados(hoje: string, limit: number) {
    return this.db
      .select()
      .from(schema.orders)
      .where(
        and(
          // Sem arte aprovada + pagamento confirmado, nunca atrasado.
          isNotNull(schema.orders.approvedAt),
          or(
            isNotNull(schema.orders.paymentConfirmedAt),
            sql`(${schema.orders.productionStatus} IN ('em_producao','pronto','entregue') OR ${schema.orders.status} IN ('pagamento_confirmado','pagamento_confirmado_final'))`,
          ),
          isNotNull(schema.orders.dueDate),
          lt(schema.orders.dueDate, hoje),
          ne(schema.orders.productionStatus, 'entregue'),
          ne(schema.orders.productionStatus, 'cancelado'),
        ),
      )
      .orderBy(schema.orders.dueDate)
      .limit(limit);
  }
  async buscarPorId(id: number) {
    const [p] = await this.db.select().from(schema.orders).where(eq(schema.orders.id, id)).limit(1);
    return p;
  }
  buscarPorIds(ids: number[]) {
    return ids.length
      ? this.db.select().from(schema.orders).where(inArray(schema.orders.id, ids))
      : Promise.resolve([]);
  }
  async excluirVarios(ids: number[]) {
    // Lotes de 20 ids: cada DELETE liga 1 variável por id e o D1 limita
    // ~100 variáveis por consulta — 20 fica folgado mesmo com 100
    // pedidos selecionados (uma página cheia).
    const IDS_POR_LOTE = 20;
    for (let i = 0; i < ids.length; i += IDS_POR_LOTE) {
      const lote = ids.slice(i, i + IDS_POR_LOTE);
      await this.db.delete(schema.orderFiles).where(inArray(schema.orderFiles.orderId, lote));
      await this.db
        .delete(schema.orderStageAssignments)
        .where(inArray(schema.orderStageAssignments.orderId, lote));
      await this.db.delete(schema.payments).where(inArray(schema.payments.orderId, lote));
      await this.db
        .delete(schema.orderItemFinishes)
        .where(inArray(schema.orderItemFinishes.orderId, lote));
      await this.db.delete(schema.orderItems).where(inArray(schema.orderItems.orderId, lote));
      await this.db.delete(schema.orders).where(inArray(schema.orders.id, lote));
    }
  }
  async criar(dados: typeof schema.orders.$inferInsert) {
    const [p] = await this.db.insert(schema.orders).values(dados).returning();
    return p;
  }
  async buscarPorChaveIdempotencia(chave: string) {
    const [p] = await this.db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.idempotencyKey, chave))
      .limit(1);
    return p;
  }
  /**
   * Pedido completo num batch só (Passo 9). O D1 executa batch como
   * transação: se qualquer gravação falhar (item inválido, chave de
   * idempotência repetida numa corrida etc.), nada fica gravado —
   * nunca sobra pedido sem itens ou pagamento sem pedido. Localmente
   * os adaptadores SQLite/Postgres fazem o mesmo com BEGIN/COMMIT.
   *
   * Itens/pagamentos apontam para o pedido por subconsulta no código
   * temporário único (o id só existe depois do INSERT, mas tudo vai
   * na mesma transação) e o código final com o prefixo da instalação também nasce dentro
   * do batch. Itens em lotes de 4 pelo limite de variáveis do D1.
   */
  async criarPedidoCompleto(
    pedido: typeof schema.orders.$inferInsert,
    itens: Omit<typeof schema.orderItems.$inferInsert, 'orderId'>[],
    pagamentos: Omit<typeof schema.payments.$inferInsert, 'orderId'>[],
    responsaveis: Omit<typeof schema.orderStageAssignments.$inferInsert, 'orderId'>[] = [],
    acabamentosPorItem: NovoRetratoAcabamento[][] = [],
    prefixoPedido = 'PED',
  ) {
    const idDoPedido = sql`(SELECT id FROM orders WHERE code = ${pedido.code})`;
    const ITENS_POR_LOTE = 4;
    const comandos: unknown[] = [this.db.insert(schema.orders).values(pedido).returning()];
    const temAcabamentos = acabamentosPorItem.some((retratos) => retratos.length > 0);
    if (!temAcabamentos) {
      for (let i = 0; i < itens.length; i += ITENS_POR_LOTE) {
        comandos.push(
          this.db.insert(schema.orderItems).values(
            itens.slice(i, i + ITENS_POR_LOTE).map((item) => ({
              ...item,
              orderId: idDoPedido as unknown as number,
            })),
          ),
        );
      }
    } else {
      // Com acabamentos, cada item grava sozinho e os retratos dele
      // logo em seguida, apontando para o item recém-gravado deste
      // pedido (MAX(id) do pedido, dentro da mesma transação) — assim
      // retrato nunca cai no item errado e tudo desfaz junto se algo
      // falhar. Sem acabamento, vale o lote de 4 de sempre.
      const idDoItemRecemGravado = sql`(SELECT MAX(id) FROM order_items WHERE order_id = (SELECT id FROM orders WHERE code = ${pedido.code}))`;
      itens.forEach((item, indice) => {
        comandos.push(
          this.db
            .insert(schema.orderItems)
            .values({ ...item, orderId: idDoPedido as unknown as number }),
        );
        for (const retrato of acabamentosPorItem[indice] ?? []) {
          comandos.push(
            this.db.insert(schema.orderItemFinishes).values({
              ...retrato,
              orderId: idDoPedido as unknown as number,
              orderItemId: idDoItemRecemGravado as unknown as number,
            }),
          );
        }
      });
    }
    for (const pagamento of pagamentos) {
      comandos.push(
        this.db
          .insert(schema.payments)
          .values({ ...pagamento, orderId: idDoPedido as unknown as number })
          .returning(),
      );
    }
    for (const responsavel of responsaveis) {
      comandos.push(
        this.db.insert(schema.orderStageAssignments).values({
          ...responsavel,
          orderId: idDoPedido as unknown as number,
        }),
      );
    }
    comandos.push(
      this.db
        .update(schema.orders)
        .set({ code: sql`${prefixoPedido} || '-' || printf('%04d', id)` })
        .where(eq(schema.orders.code, pedido.code))
        .returning(),
    );
    const resultados = (await this.db.batch(comandos as [never, ...never[]])) as unknown as Record<
      string,
      unknown
    >[][];
    const pedidoFinal = resultados[resultados.length - 1]?.[0] as unknown as PedidoRegistro;
    const pagamentosCriados = pagamentos.map(
      (_, indice) =>
        resultados[
          resultados.length - 1 - responsaveis.length - pagamentos.length + indice
        ]?.[0] as unknown as PagamentoRegistro,
    );
    return { pedido: pedidoFinal, pagamentos: pagamentosCriados };
  }
  async atualizar(id: number, dados: Partial<typeof schema.orders.$inferInsert>) {
    const [p] = await this.db
      .update(schema.orders)
      .set(dados)
      .where(eq(schema.orders.id, id))
      .returning();
    return p;
  }
  async excluir(id: number) {
    await this.db.delete(schema.orderFiles).where(eq(schema.orderFiles.orderId, id));
    await this.db
      .delete(schema.orderStageAssignments)
      .where(eq(schema.orderStageAssignments.orderId, id));
    await this.db.delete(schema.payments).where(eq(schema.payments.orderId, id));
    await this.db.delete(schema.orderItemFinishes).where(eq(schema.orderItemFinishes.orderId, id));
    await this.db.delete(schema.orderItems).where(eq(schema.orderItems.orderId, id));
    await this.db.delete(schema.orders).where(eq(schema.orders.id, id));
  }
  async inserirItens(itens: (typeof schema.orderItems.$inferInsert)[]) {
    // Lotes pequenos e sequenciais: o D1 limita as variáveis ligadas
    // (bound parameters) por consulta (~100) e cada item tem 16
    // colunas — um insert único com 7+ itens estoura o limite e o
    // pedido inteiro falha em produção (no SQLite local não há esse
    // teto, por isso lá salvava). 4 itens/lote = 64 variáveis, folgado.
    const ITENS_POR_LOTE = 4;
    for (let i = 0; i < itens.length; i += ITENS_POR_LOTE) {
      await this.db.insert(schema.orderItems).values(itens.slice(i, i + ITENS_POR_LOTE));
    }
  }
  async atualizarArteItens(itens: { id: number; artFeeCents: number }[]) {
    for (const item of itens) {
      await this.db
        .update(schema.orderItems)
        .set({ artFeeCents: item.artFeeCents })
        .where(eq(schema.orderItems.id, item.id));
    }
  }
  itensDosPedidos(orderIds: number[]) {
    return orderIds.length
      ? this.db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, orderIds))
      : Promise.resolve([]);
  }
  acabamentosDosPedidos(orderIds: number[]) {
    return orderIds.length
      ? this.db
          .select()
          .from(schema.orderItemFinishes)
          .where(inArray(schema.orderItemFinishes.orderId, orderIds))
          .orderBy(asc(schema.orderItemFinishes.id))
      : Promise.resolve([]);
  }
  acabamentosDosItens(orderItemIds: number[]) {
    return orderItemIds.length
      ? this.db
          .select()
          .from(schema.orderItemFinishes)
          .where(inArray(schema.orderItemFinishes.orderItemId, orderItemIds))
          .orderBy(asc(schema.orderItemFinishes.id))
      : Promise.resolve([]);
  }
  async inserirAcabamentosItens(retratos: (typeof schema.orderItemFinishes.$inferInsert)[]) {
    // Lotes pequenos pelo limite de variáveis do D1, igual aos itens.
    const RETRATOS_POR_LOTE = 4;
    for (let i = 0; i < retratos.length; i += RETRATOS_POR_LOTE) {
      await this.db
        .insert(schema.orderItemFinishes)
        .values(retratos.slice(i, i + RETRATOS_POR_LOTE));
    }
  }
  arquivosDosPedidos(orderIds: number[]) {
    return orderIds.length
      ? this.db.select().from(schema.orderFiles).where(inArray(schema.orderFiles.orderId, orderIds))
      : Promise.resolve([]);
  }
  arquivosDoPedido(orderId: number) {
    return this.db.select().from(schema.orderFiles).where(eq(schema.orderFiles.orderId, orderId));
  }
  responsaveisDosPedidos(orderIds: number[]) {
    return orderIds.length
      ? this.db
          .select()
          .from(schema.orderStageAssignments)
          .where(
            and(
              inArray(schema.orderStageAssignments.orderId, orderIds),
              eq(schema.orderStageAssignments.isCurrent, 1),
            ),
          )
          .orderBy(asc(schema.orderStageAssignments.orderId), asc(schema.orderStageAssignments.id))
      : Promise.resolve([]);
  }
  historicoResponsaveis(orderId: number) {
    return this.db
      .select()
      .from(schema.orderStageAssignments)
      .where(eq(schema.orderStageAssignments.orderId, orderId))
      .orderBy(desc(schema.orderStageAssignments.createdAt), desc(schema.orderStageAssignments.id));
  }
  async atribuirResponsavel(dados: typeof schema.orderStageAssignments.$inferInsert) {
    // Encerra a vigente e grava a nova no mesmo batch transacional:
    // nunca sobram duas atuais nem zero por falha no meio. O índice
    // único parcial da V18 é a segunda trava contra corrida.
    const resultados = (await this.db.batch([
      this.db
        .update(schema.orderStageAssignments)
        .set({ isCurrent: 0, endedAt: dados.createdAt })
        .where(
          and(
            eq(schema.orderStageAssignments.orderId, dados.orderId),
            eq(schema.orderStageAssignments.stage, dados.stage),
            eq(schema.orderStageAssignments.isCurrent, 1),
          ),
        ),
      this.db.insert(schema.orderStageAssignments).values(dados).returning(),
    ] as unknown as [never, ...never[]])) as unknown as Record<string, unknown>[][];
    return resultados[1]?.[0] as unknown as ResponsavelEtapaRegistro;
  }
  async temArquivoDoTipo(orderId: number, kind: string) {
    const [a] = await this.db
      .select({ id: schema.orderFiles.id })
      .from(schema.orderFiles)
      .where(and(eq(schema.orderFiles.orderId, orderId), eq(schema.orderFiles.kind, kind)))
      .limit(1);
    return Boolean(a);
  }
  async registrarArquivo(dados: typeof schema.orderFiles.$inferInsert) {
    const [a] = await this.db.insert(schema.orderFiles).values(dados).returning();
    return a;
  }
  async buscarArquivo(orderId: number, fileId: number) {
    const [a] = await this.db
      .select()
      .from(schema.orderFiles)
      .where(and(eq(schema.orderFiles.id, fileId), eq(schema.orderFiles.orderId, orderId)))
      .limit(1);
    return a;
  }
  async excluirArquivo(fileId: number) {
    await this.db.delete(schema.orderFiles).where(eq(schema.orderFiles.id, fileId));
  }
  pagamentosDosPedidos(orderIds: number[]) {
    return orderIds.length
      ? this.db
          .select()
          .from(schema.payments)
          .where(inArray(schema.payments.orderId, orderIds))
          .orderBy(asc(schema.payments.createdAt), asc(schema.payments.id))
      : Promise.resolve([]);
  }
  async registrarPagamento(dados: typeof schema.payments.$inferInsert) {
    const [p] = await this.db.insert(schema.payments).values(dados).returning();
    return p;
  }
  async atualizarPagamento(id: number, dados: Partial<typeof schema.payments.$inferInsert>) {
    const [p] = await this.db
      .update(schema.payments)
      .set(dados)
      .where(eq(schema.payments.id, id))
      .returning();
    return p;
  }
  async buscarPagamento(orderId: number, paymentId: number) {
    const [p] = await this.db
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.id, paymentId), eq(schema.payments.orderId, orderId)))
      .limit(1);
    return p;
  }
  async contarAbandonados(agoraISO: string) {
    const [linha] = await this.db
      .select({ total: sql<number>`count(*)` })
      .from(schema.orders)
      .where(condicaoAbandonadoAtual(agoraISO));
    return linha?.total ?? 0;
  }
  candidatosAbandono(agoraISO: string, limite: number) {
    return this.db
      .select()
      .from(schema.orders)
      .where(and(condicaoAbandonadoAtual(agoraISO), isNull(schema.orders.abandonedAt)))
      .orderBy(asc(schema.orders.createdAt), asc(schema.orders.id))
      .limit(limite);
  }
  candidatosRecuperacao(agoraISO: string, enabledSinceISO: string, limite: number) {
    const corteUmDia = new Date(new Date(agoraISO).getTime() - 24 * 3600_000).toISOString();
    return this.db
      .select()
      .from(schema.orders)
      .where(
        sql`(${condicaoBaseRecuperacao()}
          AND ${cicloRecuperacaoSql} <= ${corteUmDia}
          AND replace(orders.created_at, ' ', 'T') > ${enabledSinceISO}
          AND NOT EXISTS (
            SELECT 1 FROM external_notifications en
            WHERE en.order_id = orders.id
              AND en.event_type = 'recuperacao_pagamento'
              AND en.dedupe_key LIKE 'recuperacao:' || orders.id || ':' || ${cicloRecuperacaoSql} || ':%'
          ))`,
      )
      .orderBy(asc(schema.orders.createdAt), asc(schema.orders.id))
      .limit(limite);
  }
  async carimbarAbandonado(id: number, agoraISO: string) {
    // UPDATE condicional: dois Crons simultâneos carimbam uma vez só.
    const alteradas = await this.db
      .update(schema.orders)
      .set({ abandonedAt: agoraISO })
      .where(and(eq(schema.orders.id, id), isNull(schema.orders.abandonedAt)))
      .returning();
    return alteradas.length > 0;
  }
  async limparCarimbosAbandonoInvalidos(agoraISO: string) {
    // Sinal confirmado, pendente em conferência ou etapa avançada:
    // o carimbo sai e o pedido volta p/ a lista principal sozinho.
    await this.db
      .update(schema.orders)
      .set({ abandonedAt: null })
      .where(sql`(orders.abandoned_at IS NOT NULL AND NOT ${condicaoAbandonadoAtual(agoraISO)})`);
  }
  async contextosRecuperacao(orderIds: number[]): Promise<ContextoRecuperacaoRegistro[]> {
    if (!orderIds.length) return [];
    // Três consultas em lote, sem JOIN: o mapeamento de colunas com o
    // mesmo nome (id) entre orders/customers/users já deslocou valores
    // no adaptador local — montar o contexto aqui é determinístico.
    const pedidos = await this.db
      .select({
        id: schema.orders.id,
        customerId: schema.orders.customerId,
        clientUserId: schema.orders.clientUserId,
      })
      .from(schema.orders)
      .where(inArray(schema.orders.id, orderIds));
    const customerIds = [
      ...new Set(pedidos.map((p) => p.customerId).filter((id): id is number => id != null)),
    ];
    const fichas = customerIds.length
      ? await this.db
          .select()
          .from(schema.customers)
          .where(inArray(schema.customers.id, customerIds))
      : [];
    const fichaPorId = new Map(fichas.map((f) => [f.id, f]));
    const userIds = [
      ...new Set(
        pedidos
          .map(
            (p) => p.clientUserId ?? (p.customerId ? fichaPorId.get(p.customerId)?.userId : null),
          )
          .filter((id): id is number => id != null),
      ),
    ];
    const contas = userIds.length
      ? await this.db.select().from(schema.users).where(inArray(schema.users.id, userIds))
      : [];
    const contaPorId = new Map(contas.map((u) => [u.id, u]));
    return pedidos.map((pedido) => {
      const ficha = pedido.customerId ? fichaPorId.get(pedido.customerId) : undefined;
      const effectiveUserId = pedido.clientUserId ?? ficha?.userId ?? null;
      const conta = effectiveUserId ? contaPorId.get(effectiveUserId) : undefined;
      return {
        orderId: pedido.id,
        customerId: ficha?.id ?? null,
        customerUserId: ficha?.userId ?? null,
        customerArchivedAt: ficha?.archivedAt ?? null,
        customerOptOutAt: ficha?.recoveryOptOutAt ?? null,
        customerOptOutByName: ficha?.recoveryOptOutByName ?? null,
        effectiveUserId: conta?.id ?? null,
        userRole: conta?.role ?? null,
        userName: conta?.name ?? null,
        userWhatsapp: conta?.whatsapp ?? null,
        userEmail: conta?.email ?? null,
        userEmailVerifiedAt: conta?.emailVerifiedAt ?? null,
        userLgpdAcceptedAt: conta?.lgpdAcceptedAt ?? null,
        userOptOutAt: conta?.recoveryOptOutAt ?? null,
        userOptOutByName: conta?.recoveryOptOutByName ?? null,
      };
    });
  }
  async liberarStatusPersonalizado(customStatusId: number, agora: string) {
    await this.db
      .update(schema.orders)
      .set({
        customStatusId: null,
        status: 'orcamento_enviado',
        productionStatus: 'orcamento_enviado',
        updatedAt: agora,
      })
      .where(eq(schema.orders.customStatusId, customStatusId));
  }
}
