/**
 * schema.ts — definição das tabelas do banco (Drizzle ORM + D1/SQLite).
 *
 * O Drizzle permite escrever consultas em TypeScript com segurança de tipos,
 * em vez de montar SQL na mão. A estrutura física das tabelas é criada pela
 * migration em ../migrations/0001_inicial.sql — os dois arquivos precisam
 * estar sempre de acordo.
 */
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    // 'admin' | 'atendente' | 'designer' | 'cliente' (designer = funcionário, permissões de atendente)
    role: text('role').notNull(),
    canDelete: integer('can_delete').notNull().default(0),
    // Permissões por perfil (V22): role é o tipo-base; este vínculo
    // escolhe o perfil de acesso editável da equipe.
    accessProfileId: integer('access_profile_id'),
    isPrimaryAdmin: integer('is_primary_admin').notNull().default(0),
    whatsapp: text('whatsapp'),
    document: text('document'),
    address: text('address'),
    birthDate: text('birth_date'),
    maritalStatus: text('marital_status'),
    personType: text('person_type'),
    lgpdAcceptedAt: text('lgpd_accepted_at'),
    lgpdVersion: text('lgpd_version'),
    // E-mail + verificação/recuperação (migration V7). Contas antigas têm
    // email nulo e continuam entrando; conta nova com e-mail só entra
    // depois de confirmar o código. Guardamos só o HASH do código
    // (HMAC), nunca o código em si — e nenhum desses campos sai em DTO.
    email: text('email'),
    emailVerifiedAt: text('email_verified_at'),
    emailVerificationCodeHash: text('email_verification_code_hash'),
    emailVerificationExpiresAt: text('email_verification_expires_at'),
    emailVerificationAttempts: integer('email_verification_attempts').notNull().default(0),
    emailCodeLastSentAt: text('email_code_last_sent_at'),
    passwordResetCodeHash: text('password_reset_code_hash'),
    passwordResetExpiresAt: text('password_reset_expires_at'),
    passwordResetAttempts: integer('password_reset_attempts').notNull().default(0),
    passwordResetLastSentAt: text('password_reset_last_sent_at'),
    // Versão da sessão: trocar/redefinir a senha incrementa e revoga os
    // tokens antigos (claim `sv` do JWT). Contas existentes = 0, e token
    // antigo sem `sv` também vale 0 — ninguém é deslogado na migração.
    sessionVersion: integer('session_version').notNull().default(0),
    // Senha temporária (V23, Rodada 3B): senha definida por outra
    // pessoa (criação administrativa/redefinição no painel) obriga a
    // troca no primeiro acesso — o middleware só libera GET /api/me e
    // POST /api/auth/change-password até trocar. passwordChangedAt é
    // quando a senha atual foi definida (nulo nas contas antigas).
    mustChangePassword: integer('must_change_password').notNull().default(0),
    passwordChangedAt: text('password_changed_at'),
    // Perfil com edição única (V9): nascimento/estado civil/tipo de
    // pessoa travam após a 1ª definição pelo usuário; troca de e-mail
    // pelo usuário é única e com reverificação (pending_email até o
    // código confirmar). Nenhum hash sai em DTO.
    birthDateLockedAt: text('birth_date_locked_at'),
    maritalStatusLockedAt: text('marital_status_locked_at'),
    personTypeLockedAt: text('person_type_locked_at'),
    emailChangeUsedAt: text('email_change_used_at'),
    pendingEmail: text('pending_email'),
    pendingEmailCodeHash: text('pending_email_code_hash'),
    pendingEmailExpiresAt: text('pending_email_expires_at'),
    pendingEmailAttempts: integer('pending_email_attempts').notNull().default(0),
    pendingEmailLastSentAt: text('pending_email_last_sent_at'),
    lastEditedBy: text('last_edited_by'),
    lastEditedAt: text('last_edited_at'),
    // Opt-out da recuperação de pedidos (V21): registrado pela equipe
    // a pedido da pessoa; nunca sai em DTO público/de cliente.
    recoveryOptOutAt: text('recovery_opt_out_at'),
    recoveryOptOutById: integer('recovery_opt_out_by_id'),
    recoveryOptOutByName: text('recovery_opt_out_by_name'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_users_role').on(t.role),
    index('idx_users_access_profile').on(t.accessProfileId),
    index('idx_users_primary_admin').on(t.isPrimaryAdmin),
  ],
);

export const products = sqliteTable(
  'products',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    category: text('category').notNull().default('Geral'),
    description: text('description').notNull().default(''),
    basePriceCents: integer('base_price_cents').notNull().default(0),
    // JSON: [{ label: 'PP', factor: 0.85 }, ...]
    sizes: text('sizes').notNull().default('[]'),
    // JSON: [{ colors: 1, factor: 1 }, { colors: 2, factor: 1.25 }, ...]
    colorOptions: text('color_options').notNull().default('[]'),
    photoKey: text('photo_key'),
    templateKey: text('template_key'),
    templateName: text('template_name'),
    active: integer('active').notNull().default(1),
    simulated: integer('simulated').notNull().default(0),
    productionDays: integer('production_days').notNull().default(7),
    // JSON: variações [{id,label,description,photoKey,productionDays,factor}]
    variations: text('variations').notNull().default('[]'),
    // Cobrança: 'unidade' (unitário × quantidade) ou 'm2' (banner/adesivo:
    // largura × altura × preço do m²). Migration V4.
    pricingMode: text('pricing_mode').notNull().default('unidade'),
    pricePerM2Cents: integer('price_per_m2_cents').notNull().default(0),
    // Adesivo com/sem recorte: adicional por m² (padrão R$ 20,00/m²).
    supportsCut: integer('supports_cut').notNull().default(0),
    cutExtraPerM2Cents: integer('cut_extra_per_m2_cents').notNull().default(2000),
    // Criação de arte deste produto (V17): editável no painel/cadastro
    // pela administradora; existentes nascem em R$ 40,00 e 0 = grátis.
    artFeeCents: integer('art_fee_cents').notNull().default(4000),
    // Área mínima de cobrança por peça (V19, Rodada 8A): nulo/0 = sem
    // mínimo. Área ×10.000 e medidas em milímetros, sempre inteiros.
    minAreaM2X10000: integer('min_area_m2_x10000'),
    minWidthMm: integer('min_width_mm'),
    minHeightMm: integer('min_height_mm'),
    // Item com faixa aplicada só entra também no desconto geral se a
    // administradora ligar este interruptor (padrão desligado).
    globalDiscountWithPriceTiers: integer('global_discount_with_price_tiers').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_products_active_category').on(t.active, t.category),
    // V8: vitrine/seletor de produtos por categoria ordenado por nome.
    index('idx_products_active_category_name').on(t.active, t.category, t.name),
    index('idx_products_name').on(t.name),
  ],
);

export const customStatuses = sqliteTable('custom_statuses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  color: text('color').notNull().default('#7c3aed'),
  createdAt: text('created_at').notNull(),
});

export const orders = sqliteTable(
  'orders',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    code: text('code').notNull().unique(),
    clientUserId: integer('client_user_id'),
    // Retrato do e-mail informado/selecionado na criação (V24).
    // Pedido antigo = '' e a leitura resolve pela ficha/conta.
    clientEmail: text('client_email').notNull().default(''),
    clientName: text('client_name').notNull(),
    whatsapp: text('whatsapp').notNull().default(''),
    address: text('address').notNull().default(''),
    // Endereço estruturado (migration V6): CEP formatado "00000-000" (ou ''
    // quando não informado), número e ponto de referência separados do
    // texto livre de `address` (rua/bairro/cidade/UF vindos do ViaCEP).
    cep: text('cep').notNull().default(''),
    addressNumber: text('address_number').notNull().default(''),
    addressReference: text('address_reference').notNull().default(''),
    document: text('document').notNull().default(''),
    paymentMethod: text('payment_method').notNull().default('A combinar'),
    status: text('status').notNull().default('arte_em_aprovacao'),
    // Passo 8 (V13): produção e pagamento independentes. `status` é a
    // projeção legada de compatibilidade; os eixos são a verdade.
    productionStatus: text('production_status').notNull().default('orcamento_enviado'),
    paymentStatus: text('payment_status').notNull().default('aguardando_pagamento'),
    customStatusId: integer('custom_status_id'),
    subtotalCents: integer('subtotal_cents').notNull().default(0),
    discountCents: integer('discount_cents').notNull().default(0),
    // Separação do desconto (V19): faixas + geral = discountCents.
    // Pedido antigo: tudo no geral, como era calculado antes.
    tierDiscountCents: integer('tier_discount_cents').notNull().default(0),
    globalDiscountCents: integer('global_discount_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull().default(0),
    depositPercent: integer('deposit_percent').notNull().default(50),
    paidOption: text('paid_option').notNull().default(''),
    dueDate: text('due_date'),
    notes: text('notes').notNull().default(''),
    customerId: integer('customer_id'),
    entry1AmountCents: integer('entry1_amount_cents').notNull().default(0),
    entry1Method: text('entry1_method').notNull().default(''),
    entry1Installments: integer('entry1_installments').notNull().default(1),
    entry1InterestCents: integer('entry1_interest_cents').notNull().default(0),
    entry2AmountCents: integer('entry2_amount_cents').notNull().default(0),
    entry2Method: text('entry2_method').notNull().default(''),
    entry2Installments: integer('entry2_installments').notNull().default(1),
    entry2InterestCents: integer('entry2_interest_cents').notNull().default(0),
    interestCents: integer('interest_cents').notNull().default(0),
    amountDueCents: integer('amount_due_cents').notNull().default(0),
    deliveryType: text('delivery_type').notNull().default('entrega'),
    pickupPointId: integer('pickup_point_id'),
    pickupPointName: text('pickup_point_name').notNull().default(''),
    artOption: text('art_option').notNull().default(''),
    artFeeCents: integer('art_fee_cents').notNull().default(0),
    // Total dos acabamentos do pedido (V20, Rodada 8B): fora da faixa
    // e do desconto geral; total = subtotal − desconto + acabamentos
    // + arte. Pedido antigo = 0, sem retrato de acabamento.
    finishesTotalCents: integer('finishes_total_cents').notNull().default(0),
    productionDays: integer('production_days'),
    attendantId: integer('attendant_id'),
    attendantName: text('attendant_name').notNull().default(''),
    approvedBy: text('approved_by'),
    approvedAt: text('approved_at'),
    // Confirmação de pagamento pela equipe (V9): sinal (mín. 50%) e
    // total. Prazo de produção só conta com arte aprovada + sinal
    // confirmado.
    paymentConfirmedAt: text('payment_confirmed_at'),
    paymentConfirmedBy: text('payment_confirmed_by'),
    paymentFinalConfirmedAt: text('payment_final_confirmed_at'),
    paymentFinalConfirmedBy: text('payment_final_confirmed_by'),
    // Passo 9 (V15): chave de idempotência da tentativa de finalizar,
    // com escopo de quem registrou ("u<id>:<chave>"). Índice único
    // parcial no banco: reenvio da mesma tentativa devolve o pedido já
    // criado em vez de duplicar. Nunca sai em DTO.
    idempotencyKey: text('idempotency_key'),
    // Abandonados/recuperação (V21, Fase 2 4.5/4.6): carimbo uma vez
    // pelo Cron, recuperação manual da administradora reinicia o
    // relógio e opt-out pode ser só deste pedido. Campos internos da
    // equipe; o DTO do cliente nunca os expõe.
    abandonedAt: text('abandoned_at'),
    abandonedRecoveredAt: text('abandoned_recovered_at'),
    abandonedRecoveredById: integer('abandoned_recovered_by_id'),
    abandonedRecoveredByName: text('abandoned_recovered_by_name'),
    recoveryOptOutAt: text('recovery_opt_out_at'),
    recoveryOptOutById: integer('recovery_opt_out_by_id'),
    recoveryOptOutByName: text('recovery_opt_out_by_name'),
    // Entrega/recibo vigente (V23, Rodada 3B): retrato da entrega
    // para leitura rápida; a prova completa é a versão vigente em
    // order_receipts. Documento do recebedor só mascarado, nunca o
    // documento inteiro. Pedido antigo nasce nulo (sem backfill).
    deliveredAt: text('delivered_at'),
    deliveredById: integer('delivered_by_id'),
    deliveredByName: text('delivered_by_name'),
    receiverName: text('receiver_name'),
    receiverDocumentMasked: text('receiver_document_masked'),
    deliveryReceiptCurrentId: integer('delivery_receipt_current_id'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_orders_status').on(t.status),
    index('idx_orders_client').on(t.clientUserId),
    index('idx_orders_created_at').on(t.createdAt),
    index('idx_orders_due_date').on(t.dueDate),
    index('idx_orders_client_name').on(t.clientName),
    index('idx_orders_custom_status').on(t.customStatusId),
    index('idx_orders_status_due').on(t.status, t.dueDate),
    index('idx_orders_production_status').on(t.productionStatus),
    index('idx_orders_payment_status').on(t.paymentStatus),
    index('idx_orders_production_payment').on(t.productionStatus, t.paymentStatus),
    index('idx_orders_abandoned_recovery').on(t.abandonedAt, t.productionStatus, t.createdAt),
    index('idx_orders_recovery_candidates').on(t.productionStatus, t.paymentStatus, t.createdAt),
    index('idx_orders_delivered_at').on(t.deliveredAt),
  ],
);

/**
 * Recibo de entrega/retirada (V23, Rodada 3B): cada versão é um
 * retrato imutável do pedido na entrega (snapshotJson + hash), com
 * assinatura e PDF por referência (R2; a chave nunca sai em DTO).
 * Correção gera nova versão apontando supersedesId; só uma versão
 * fica 'vigente' por pedido (índice único parcial, igual à
 * migration) e idempotencyKey única impede duplicar no reenvio.
 * Documento do recebedor só mascarado.
 */
export const orderReceipts = sqliteTable(
  'order_receipts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id').notNull(),
    version: integer('version').notNull(),
    // 'vigente' | 'substituido' | ... (só uma vigente por pedido)
    status: text('status').notNull(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    requestHash: text('request_hash').notNull(),
    snapshotJson: text('snapshot_json').notNull(),
    snapshotHash: text('snapshot_hash').notNull(),
    verificationCode: text('verification_code').notNull(),
    signatureJson: text('signature_json'),
    signatureHash: text('signature_hash'),
    pdfR2Key: text('pdf_r2_key'),
    pdfHash: text('pdf_hash'),
    pdfSizeBytes: integer('pdf_size_bytes'),
    // Nulo = não registrado (recibo retroativo sem data/recebedor
    // informados; nunca inventar dado antigo).
    deliveredAt: text('delivered_at'),
    deliveredById: integer('delivered_by_id'),
    deliveredByName: text('delivered_by_name').notNull().default(''),
    receiverName: text('receiver_name'),
    receiverDocumentMasked: text('receiver_document_masked'),
    deliveryType: text('delivery_type').notNull(),
    pickupPointName: text('pickup_point_name'),
    pickupPointAddress: text('pickup_point_address'),
    signedAt: text('signed_at'),
    generatedAt: text('generated_at').notNull(),
    supersedesId: integer('supersedes_id'),
    correctionReason: text('correction_reason'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('idx_order_receipts_order_version').on(t.orderId, t.version),
    uniqueIndex('idx_order_receipts_vigente')
      .on(t.orderId)
      .where(sql`${t.status} = 'vigente'`),
    index('idx_order_receipts_order_status').on(t.orderId, t.status),
    index('idx_order_receipts_verification_code').on(t.verificationCode),
  ],
);

/**
 * Pagamentos do pedido (Passo 8, Rodada 2, migration V14): cada linha
 * é uma parcela/forma. Só `confirmado` conta como pago/a receber;
 * `pendente` é o que o cliente informou aguardando a equipe conferir;
 * `estornado` sai da conta sem apagar o histórico. As colunas legadas
 * entry1/entry2 do pedido continuam como projeção p/ a tela atual.
 */
export const payments = sqliteTable(
  'payments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id').notNull(),
    amountCents: integer('amount_cents').notNull(),
    method: text('method').notNull().default('Pix'),
    installments: integer('installments').notNull().default(1),
    interestCents: integer('interest_cents').notNull().default(0),
    // 'pendente' | 'confirmado' | 'estornado'
    status: text('status').notNull().default('pendente'),
    // De onde veio: entrada1/entrada2 (legado), cliente, equipe, migracao.
    origin: text('origin').notNull().default('equipe'),
    // 1 ou 2 quando representa a entrada legada; nulo nas demais.
    legacyEntry: integer('legacy_entry'),
    notes: text('notes').notNull().default(''),
    createdById: integer('created_by_id'),
    createdByName: text('created_by_name').notNull().default(''),
    confirmedById: integer('confirmed_by_id'),
    confirmedByName: text('confirmed_by_name'),
    confirmedAt: text('confirmed_at'),
    reversedById: integer('reversed_by_id'),
    reversedByName: text('reversed_by_name'),
    reversedAt: text('reversed_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_payments_order_status').on(t.orderId, t.status),
    index('idx_payments_order_created').on(t.orderId, t.createdAt),
    index('idx_payments_status').on(t.status),
  ],
);

export const orderItems = sqliteTable(
  'order_items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id').notNull(),
    productId: integer('product_id'),
    productName: text('product_name').notNull(),
    size: text('size').notNull().default(''),
    colors: integer('colors').notNull().default(1),
    quantity: integer('quantity').notNull().default(1),
    unitPriceCents: integer('unit_price_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull().default(0),
    variationLabel: text('variation_label').notNull().default(''),
    productionDays: integer('production_days'),
    // Snapshot do item por m² (banner/adesivo); nulo em item por unidade.
    // Medidas em milímetros e área ×10.000: inteiros, sem erro de float.
    widthMm: integer('width_mm'),
    heightMm: integer('height_mm'),
    areaM2X10000: integer('area_m2_x10000'),
    // Preço do m² sem recorte + adicional aplicado (0 = sem recorte).
    pricePerM2Cents: integer('price_per_m2_cents'),
    cutExtraPerM2Cents: integer('cut_extra_per_m2_cents'),
    // '' | 'com_recorte' | 'sem_recorte'
    cutOption: text('cut_option').notNull().default(''),
    // Retrato da arte cobrada nesta linha do carrinho (V17): uma vez por
    // item, sem multiplicar pela quantidade. Pedido antigo = 0 e o
    // total antigo continua em orders.art_fee_cents.
    artFeeCents: integer('art_fee_cents').notNull().default(0),
    // Retrato da faixa de preço (V19): unitário antes/depois, faixa,
    // quantidade somada das linhas iguais e desconto desta linha.
    baseUnitPriceCents: integer('base_unit_price_cents'),
    priceTierMinQuantity: integer('price_tier_min_quantity'),
    priceTierDiscountPercentX100: integer('price_tier_discount_percent_x100').notNull().default(0),
    priceTierCountedQuantity: integer('price_tier_counted_quantity'),
    priceTierDiscountCents: integer('price_tier_discount_cents').notNull().default(0),
    // Retrato da área cobrada e dos mínimos do produto (V19).
    chargedAreaM2X10000: integer('charged_area_m2_x10000'),
    minAreaM2X10000: integer('min_area_m2_x10000'),
    minWidthMm: integer('min_width_mm'),
    minHeightMm: integer('min_height_mm'),
    // Soma dos retratos de acabamento alocados nesta linha (V20).
    // O total do item continua sendo só a base após a faixa; os
    // acabamentos são linhas separadas do orçamento.
    finishesTotalCents: integer('finishes_total_cents').notNull().default(0),
  },
  (t) => [index('idx_order_items_order').on(t.orderId)],
);

/**
 * Faixas de preço por quantidade (V19, Rodada 8A): percentual sobre o
 * unitário/peça configurado, por produto ou variação, com ativação e
 * vigência opcional no fuso da loja. Sem faixa, nada muda.
 */
export const productPriceTiers = sqliteTable(
  'product_price_tiers',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    productId: integer('product_id').notNull(),
    variationId: text('variation_id').notNull().default(''),
    minQuantity: integer('min_quantity').notNull(),
    discountPercentX100: integer('discount_percent_x100').notNull(),
    active: integer('active').notNull().default(1),
    startsOn: text('starts_on'),
    endsOn: text('ends_on'),
    createdById: integer('created_by_id'),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_product_price_tiers_product_variation_quantity').on(
      t.productId,
      t.variationId,
      t.minQuantity,
    ),
    index('idx_product_price_tiers_active_validity').on(t.active, t.startsOn, t.endsOn),
  ],
);

/**
 * Acabamentos (V20, Rodada 8B): cadastro da administradora, nasce
 * VAZIO (decisão 6A, sem seed) e preço só existe se ela cadastrar
 * (decisão 7A; zero só se ela cadastrar zero). Excluir é desativação
 * segura (`active = 0`), nunca apagar o histórico dos pedidos.
 * `photoKey` é interno (R2) e nunca sai em DTO; `photoUrl` guarda uma
 * URL externa opcional informada no painel.
 */
export const finishes = sqliteTable(
  'finishes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    photoKey: text('photo_key'),
    photoUrl: text('photo_url'),
    active: integer('active').notNull().default(1),
    sortOrder: integer('sort_order').notNull().default(0),
    // 'linha' | 'unidade' | 'm2' | 'pedido' (ver @cardgraf/regras/pricing).
    pricingMode: text('pricing_mode').notNull().default('linha'),
    priceCents: integer('price_cents').notNull(),
    additionalDays: integer('additional_days').notNull().default(0),
    quantityEnabled: integer('quantity_enabled').notNull().default(0),
    minQuantityPerUnit: integer('min_quantity_per_unit'),
    maxQuantityPerUnit: integer('max_quantity_per_unit'),
    defaultQuantityPerUnit: integer('default_quantity_per_unit'),
    createdById: integer('created_by_id'),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_finishes_active_sort_name').on(t.active, t.sortOrder, t.name)],
);

/**
 * Vínculo acabamento × produto (V20): `variationId` vazio = produto
 * inteiro; preenchido = só aquela variação e substitui o vínculo do
 * produto inteiro para o mesmo acabamento. `priceOverrideCents` nulo
 * = vale o preço do acabamento. Seleção única com `groupKey` forma um
 * grupo (no máximo um; obrigatório exige ao menos um do grupo).
 */
export const productFinishes = sqliteTable(
  'product_finishes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    productId: integer('product_id').notNull(),
    finishId: integer('finish_id').notNull(),
    variationId: text('variation_id').notNull().default(''),
    priceOverrideCents: integer('price_override_cents'),
    required: integer('required').notNull().default(0),
    // 'unica' | 'multipla'
    selectionMode: text('selection_mode').notNull().default('multipla'),
    groupKey: text('group_key').notNull().default(''),
    active: integer('active').notNull().default(1),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('idx_product_finishes_product_finish_variation').on(
      t.productId,
      t.finishId,
      t.variationId,
    ),
    index('idx_product_finishes_product_variation_sort').on(
      t.productId,
      t.variationId,
      t.sortOrder,
    ),
    index('idx_product_finishes_finish').on(t.finishId),
    index('idx_product_finishes_active').on(t.active),
  ],
);

/**
 * Retrato do acabamento no item do pedido (V20): nome, modo, preço,
 * quantidades, área cobrada, total e prazo adicional do momento da
 * compra. Mudar/desativar acabamento ou vínculo depois NUNCA altera
 * este retrato — por isso `finishId`/`productFinishId` são referências
 * históricas SEM chave estrangeira: excluir produto/acabamento não
 * apaga nem trava o histórico. `chargedOnce` marca a ocorrência que
 * carrega a cobrança única "por pedido" (as demais têm total zero).
 */
export const orderItemFinishes = sqliteTable(
  'order_item_finishes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id').notNull(),
    orderItemId: integer('order_item_id').notNull(),
    finishId: integer('finish_id').notNull(),
    productFinishId: integer('product_finish_id'),
    name: text('name').notNull(),
    pricingMode: text('pricing_mode').notNull(),
    priceCents: integer('price_cents').notNull(),
    quantityPerUnit: integer('quantity_per_unit').notNull().default(1),
    totalQuantity: integer('total_quantity').notNull().default(1),
    chargedAreaM2X10000: integer('charged_area_m2_x10000'),
    totalCents: integer('total_cents').notNull().default(0),
    additionalDays: integer('additional_days').notNull().default(0),
    chargedOnce: integer('charged_once').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_order_item_finishes_item').on(t.orderItemId),
    index('idx_order_item_finishes_order').on(t.orderId),
    index('idx_order_item_finishes_finish').on(t.finishId),
  ],
);

/**
 * Responsáveis por etapa (V18): histórico de atribuição/troca/remoção.
 * `isCurrent = 1` marca a atribuição vigente de cada etapa; nome/papel
 * são retratos para o histórico sobreviver à exclusão/mudança de perfil.
 */
export const orderStageAssignments = sqliteTable(
  'order_stage_assignments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id').notNull(),
    stage: text('stage').notNull(),
    responsibleUserId: integer('responsible_user_id'),
    responsibleName: text('responsible_name').notNull().default(''),
    responsibleRole: text('responsible_role').notNull().default(''),
    previousUserId: integer('previous_user_id'),
    previousName: text('previous_name').notNull().default(''),
    previousRole: text('previous_role').notNull().default(''),
    assignedById: integer('assigned_by_id'),
    assignedByName: text('assigned_by_name').notNull().default(''),
    action: text('action').notNull().default('atribuicao'),
    isCurrent: integer('is_current').notNull().default(1),
    createdAt: text('created_at').notNull(),
    endedAt: text('ended_at'),
  },
  (t) => [
    index('idx_order_stage_assignments_order_stage_current').on(t.orderId, t.stage, t.isCurrent),
    index('idx_order_stage_assignments_responsible_current').on(
      t.responsibleUserId,
      t.isCurrent,
      t.stage,
    ),
    index('idx_order_stage_assignments_order_created').on(t.orderId, t.createdAt, t.id),
  ],
);

export const orderFiles = sqliteTable(
  'order_files',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id').notNull(),
    kind: text('kind').notNull(),
    r2Key: text('r2_key').notNull(),
    fileName: text('file_name').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    uploadedBy: text('uploaded_by').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_order_files_order').on(t.orderId),
    index('idx_order_files_order_kind').on(t.orderId, t.kind),
  ],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const customers = sqliteTable('customers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  name: text('name').notNull(),
  whatsapp: text('whatsapp').notNull().default(''),
  address: text('address').notNull().default(''),
  document: text('document').notNull().default(''),
  birthDate: text('birth_date'),
  maritalStatus: text('marital_status'),
  personType: text('person_type'),
  // Ficha arquivada = conta excluída (histórico preservado, fora das
  // listas de seleção p/ novo pedido — manual §32). Nulo = ativa.
  archivedAt: text('archived_at'),
  // Opt-out da recuperação nesta ficha (V21), mesmo sem conta.
  recoveryOptOutAt: text('recovery_opt_out_at'),
  recoveryOptOutById: integer('recovery_opt_out_by_id'),
  recoveryOptOutByName: text('recovery_opt_out_by_name'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});
export const pickupPoints = sqliteTable('pickup_points', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  address: text('address').notNull().default(''),
  notes: text('notes').notNull().default(''),
  active: integer('active').notNull().default(1),
  createdAt: text('created_at').notNull(),
});
export const notifications = sqliteTable(
  'notifications',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    type: text('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    orderId: integer('order_id'),
    actorName: text('actor_name').notNull().default(''),
    dedupeKey: text('dedupe_key').notNull(),
    isRead: integer('is_read').notNull().default(0),
    createdAt: text('created_at').notNull(),
    readAt: text('read_at'),
  },
  (t) => [
    index('idx_notifications_user_read_created').on(t.userId, t.isRead, t.createdAt),
    index('idx_notifications_order').on(t.orderId),
  ],
);

export const lgpdAcceptances = sqliteTable('lgpd_acceptances', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  version: text('version').notNull(),
  acceptedAt: text('accepted_at').notNull(),
});

/** Até 2 endereços por usuário (V9); users.address espelha o principal. */
export const userAddresses = sqliteTable(
  'user_addresses',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    label: text('label').notNull().default(''),
    address: text('address').notNull().default(''),
    cep: text('cep').notNull().default(''),
    number: text('number').notNull().default(''),
    reference: text('reference').notNull().default(''),
    isPrimary: integer('is_primary').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_user_addresses_user').on(t.userId)],
);

/** Auditoria básica de edição de perfil (V9): quem alterou quais campos. */
export const userAuditLog = sqliteTable(
  'user_audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    actorId: integer('actor_id'),
    actorName: text('actor_name').notNull().default(''),
    fields: text('fields').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_user_audit_user').on(t.userId, t.createdAt)],
);

/**
 * Fila/registro de notificações externas ao cliente (V11): e-mail
 * (Brevo) e WhatsApp (WAHA). dedupe_key único = anti-duplicação por
 * evento; status registra honestamente enviado/pendente/falhou/
 * nao_enviado (canal inativo, sem destinatário, desligado). Sem FK:
 * excluir pedido/conta não trava nem apaga o histórico de envio.
 */
export const externalNotifications = sqliteTable(
  'external_notifications',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id'),
    channel: text('channel').notNull(),
    eventType: text('event_type').notNull(),
    dedupeKey: text('dedupe_key').notNull(),
    recipientUserId: integer('recipient_user_id'),
    destination: text('destination').notNull().default(''),
    status: text('status').notNull().default('pendente'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    nextAttemptAt: text('next_attempt_at'),
    payload: text('payload').notNull().default('{}'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    sentAt: text('sent_at'),
  },
  (t) => [
    uniqueIndex('idx_external_notifications_dedupe').on(t.dedupeKey),
    index('idx_external_notifications_fila').on(t.status, t.nextAttemptAt),
    index('idx_external_notifications_order').on(t.orderId, t.createdAt),
    index('idx_external_notifications_canal_enviado').on(t.channel, t.status, t.sentAt),
  ],
);

/**
 * Contador persistente de falhas de login (migration V16, Passo 10
 * Rodada D). Uma linha por balde (`conta:<id>`, `ident:<hash>` ou
 * `ip:<hash>` — identificador/IP só como HMAC, nunca em claro), criada
 * SOMENTE depois de falha: login certo não grava nada aqui e limpa a
 * linha da conta. Sem FK de propósito (baldes de identificador/IP não
 * têm conta; excluir a conta apaga o balde dela em users.repository).
 * `expires_at` + limpeza no Cron impedem crescimento sem limite.
 * Regras/parâmetros em domain/login-tentativas.ts.
 */
export const loginAttemptCounters = sqliteTable(
  'login_attempt_counters',
  {
    bucketKey: text('bucket_key').primaryKey(),
    failureCount: integer('failure_count').notNull().default(0),
    windowStartedAt: text('window_started_at').notNull(),
    lastFailureAt: text('last_failure_at').notNull(),
    nextAllowedAt: text('next_allowed_at'),
    expiresAt: text('expires_at').notNull(),
  },
  (t) => [index('idx_login_attempt_counters_expires').on(t.expiresAt)],
);

/** Perfis de acesso editáveis da equipe (V22, Fase 3 Rodada 3A). */
export const accessProfiles = sqliteTable(
  'access_profiles',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    systemKey: text('system_key'),
    active: integer('active').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('idx_access_profiles_system_key').on(t.systemKey),
    index('idx_access_profiles_active_name').on(t.active, t.name),
  ],
);

export const accessProfilePermissions = sqliteTable(
  'access_profile_permissions',
  {
    profileId: integer('profile_id').notNull(),
    permissionKey: text('permission_key').notNull(),
  },
  (t) => [index('idx_access_profile_permissions_key').on(t.permissionKey, t.profileId)],
);

/** Exceção individual migrada do antigo canDelete (V22). */
export const userPermissionOverrides = sqliteTable('user_permission_overrides', {
  userId: integer('user_id').notNull(),
  permissionKey: text('permission_key').notNull(),
  allowed: integer('allowed').notNull(),
});

/** Auditoria antes/depois de perfis/permissões, sem segredo (V22). */
export const permissionAuditLog = sqliteTable(
  'permission_audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    actorUserId: integer('actor_user_id'),
    actorName: text('actor_name').notNull().default(''),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: integer('target_id'),
    targetName: text('target_name').notNull().default(''),
    beforeJson: text('before_json').notNull().default('{}'),
    afterJson: text('after_json').notNull().default('{}'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_permission_audit_created').on(t.createdAt, t.id),
    index('idx_permission_audit_target').on(t.targetType, t.targetId, t.createdAt),
  ],
);

/**
 * Auditoria de segurança (V23, Rodada 3B): redefinição de senha pela
 * administradora e eventos sensíveis futuros. SEM chave estrangeira
 * de propósito (histórico sobrevive à exclusão de contas) e NUNCA
 * guarda senha nem documento — só ator, alvo, método de confirmação
 * de identidade, motivo e detalhes seguros em JSON.
 */
export const securityAuditLog = sqliteTable(
  'security_audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    actorId: integer('actor_id'),
    actorName: text('actor_name').notNull().default(''),
    targetId: integer('target_id'),
    targetName: text('target_name').notNull().default(''),
    action: text('action').notNull(),
    identityMethod: text('identity_method'),
    reason: text('reason'),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_security_audit_created').on(t.createdAt, t.id),
    index('idx_security_audit_target').on(t.targetId, t.createdAt),
    index('idx_security_audit_action').on(t.action, t.createdAt),
  ],
);

/**
 * Editor visual do Personalizar (V25, Fase 4 Rodada 4A): rascunho
 * único (`kind='draft'`, índice único parcial) + histórico das
 * últimas 20 versões publicadas (`kind='published'`). A aparência
 * publicada continua em `settings.aparencia_fase2`; esta tabela nunca
 * é lida por visitante/cliente. `imageRecordsJson` é o retrato dos
 * ponteiros das imagens do retrato (null = removida no rascunho).
 */
export const appearanceVersions = sqliteTable(
  'appearance_versions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind').notNull(),
    appearanceJson: text('appearance_json').notNull(),
    imageRecordsJson: text('image_records_json').notNull().default('{}'),
    authorId: integer('author_id'),
    authorName: text('author_name').notNull().default(''),
    origin: text('origin').notNull().default('publicacao'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('idx_appearance_versions_draft')
      .on(t.kind)
      .where(sql`${t.kind} = 'draft'`),
    index('idx_appearance_versions_kind_created').on(t.kind, t.createdAt, t.id),
  ],
);

/**
 * Registro de exportação/importação (V26, Fase 4 Rodada 4B): quem,
 * quando, entidade/formato, filtros/colunas e contagens. O conteúdo
 * do arquivo NUNCA é guardado — baixou, a responsabilidade é de quem
 * baixou (aviso LGPD na tela). Sem FK: histórico sobrevive à conta.
 */
export const dataTransferLog = sqliteTable(
  'data_transfer_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    direction: text('direction').notNull(),
    entity: text('entity').notNull(),
    format: text('format').notNull(),
    actorId: integer('actor_id'),
    actorName: text('actor_name').notNull().default(''),
    filtersJson: text('filters_json').notNull().default('{}'),
    columnsJson: text('columns_json').notNull().default('[]'),
    rowCount: integer('row_count').notNull().default(0),
    createdCount: integer('created_count').notNull().default(0),
    updatedCount: integer('updated_count').notNull().default(0),
    rejectedCount: integer('rejected_count').notNull().default(0),
    fileName: text('file_name').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_data_transfer_log_created').on(t.createdAt, t.id),
    index('idx_data_transfer_log_actor').on(t.actorId, t.createdAt),
  ],
);

/**
 * Integrações (V27, Fase 4 Rodada 4C): webhooks de saída com segredo
 * cifrado (nunca sai em DTO depois da criação), fila de entregas com
 * dedupe/retry e chaves de API somente leitura guardadas como hash.
 */
export const webhookEndpoints = sqliteTable(
  'webhook_endpoints',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    url: text('url').notNull(),
    eventsJson: text('events_json').notNull().default('[]'),
    secretCiphertext: text('secret_ciphertext').notNull(),
    active: integer('active').notNull().default(1),
    createdById: integer('created_by_id'),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_webhook_endpoints_active').on(t.active, t.id)],
);

export const webhookDeliveries = sqliteTable(
  'webhook_deliveries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    endpointId: integer('endpoint_id').notNull(),
    orderId: integer('order_id'),
    eventType: text('event_type').notNull(),
    eventId: text('event_id').notNull(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    payloadJson: text('payload_json').notNull(),
    status: text('status').notNull().default('pendente'),
    attempts: integer('attempts').notNull().default(0),
    responseStatus: integer('response_status'),
    lastError: text('last_error'),
    nextAttemptAt: text('next_attempt_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    sentAt: text('sent_at'),
  },
  (t) => [
    index('idx_webhook_deliveries_fila').on(t.status, t.nextAttemptAt, t.id),
    index('idx_webhook_deliveries_endpoint').on(t.endpointId, t.createdAt, t.id),
    index('idx_webhook_deliveries_order').on(t.orderId, t.createdAt, t.id),
  ],
);

export const apiKeys = sqliteTable(
  'api_keys',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    prefix: text('prefix').notNull().unique(),
    keyHash: text('key_hash').notNull().unique(),
    scopesJson: text('scopes_json').notNull().default('[]'),
    rateWindowStartedAt: text('rate_window_started_at'),
    rateWindowCount: integer('rate_window_count').notNull().default(0),
    lastUsedAt: text('last_used_at'),
    revokedAt: text('revoked_at'),
    createdById: integer('created_by_id'),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_api_keys_revoked').on(t.revokedAt, t.id)],
);

/**
 * Identidade da instalação (V28, Fase 5 Rodada 5A): linha única com
 * quem é a gráfica dona, versão do sistema, modo de catálogo escolhido
 * no setup e o token temporário de instalação SOMENTE como hash.
 * Token em claro nunca mora no banco nem sai em DTO.
 */
export const installationIdentity = sqliteTable('installation_identity', {
  id: integer('id').primaryKey(),
  installationId: text('installation_id').notNull(),
  systemVersion: text('system_version').notNull().default('1.0.0'),
  businessName: text('business_name').notNull().default('Minha Gráfica'),
  shortName: text('short_name').notNull().default('Minha Gráfica'),
  publicUrl: text('public_url').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  instagram: text('instagram').notNull().default(''),
  senderName: text('sender_name').notNull().default('Minha Gráfica'),
  senderEmail: text('sender_email').notNull().default(''),
  city: text('city').notNull().default(''),
  state: text('state').notNull().default(''),
  timezone: text('timezone').notNull().default('America/Sao_Paulo'),
  orderPrefix: text('order_prefix').notNull().default('PED'),
  legalName: text('legal_name').notNull().default(''),
  document: text('document').notNull().default(''),
  address: text('address').notNull().default(''),
  termsNotes: text('terms_notes').notNull().default(''),
  catalogMode: text('catalog_mode').notNull().default('vazio'),
  setupCompletedAt: text('setup_completed_at'),
  setupTokenHash: text('setup_token_hash'),
  setupTokenExpiresAt: text('setup_token_expires_at'),
  setupTokenUsedAt: text('setup_token_used_at'),
  setupClaimId: text('setup_claim_id'),
  setupClaimExpiresAt: text('setup_claim_expires_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Planos/licença local (V29, Rodada 5C): token assinado reconferível. */
export const installationLicense = sqliteTable('installation_license', {
  id: integer('id').primaryKey(),
  baseMode: text('base_mode').notNull().default('gratuito'),
  licenseId: text('license_id'),
  plan: text('plan'),
  payloadJson: text('payload_json'),
  token: text('token'),
  issuedAt: text('issued_at'),
  startsAt: text('starts_at'),
  expiresAt: text('expires_at'),
  graceDays: integer('grace_days').notNull().default(30),
  importedAt: text('imported_at'),
  importedById: integer('imported_by_id'),
  importedByName: text('imported_by_name').notNull().default(''),
  lastSeenAt: text('last_seen_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const licenseHistory = sqliteTable(
  'license_history',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    licenseId: text('license_id'),
    plan: text('plan'),
    action: text('action').notNull(),
    payloadHash: text('payload_hash').notNull().default(''),
    actorId: integer('actor_id'),
    actorName: text('actor_name').notNull().default(''),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_license_history_created').on(t.createdAt, t.id)],
);

export const usageCounters = sqliteTable('usage_counters', {
  periodKey: text('period_key').primaryKey(),
  teamUsers: integer('team_users').notNull().default(0),
  ordersThisMonth: integer('orders_this_month').notNull().default(0),
  ordersTotal: integer('orders_total').notNull().default(0),
  storageBytesApprox: integer('storage_bytes_approx').notNull().default(0),
  integrations: integer('integrations').notNull().default(0),
  products: integer('products').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

/** Operação/suporte/saída (V30, Rodada 5E): só hash e metadados. */
export const supportGrants = sqliteTable(
  'support_grants',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    supportName: text('support_name').notNull(),
    supportContact: text('support_contact').notNull().default(''),
    scope: text('scope').notNull(),
    reason: text('reason').notNull(),
    codeHash: text('code_hash').notNull(),
    startsAt: text('starts_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    revokedAt: text('revoked_at'),
    revokedById: integer('revoked_by_id'),
    revokedByName: text('revoked_by_name').notNull().default(''),
    lastUsedAt: text('last_used_at'),
    useCount: integer('use_count').notNull().default(0),
    grantedById: integer('granted_by_id').notNull(),
    grantedByName: text('granted_by_name').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_support_grants_expires').on(t.expiresAt, t.revokedAt)],
);

export const exitRequests = sqliteTable(
  'exit_requests',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    status: text('status').notNull().default('aberta'),
    reason: text('reason').notNull().default(''),
    requestedById: integer('requested_by_id').notNull(),
    requestedByName: text('requested_by_name').notNull().default(''),
    requestedAt: text('requested_at').notNull(),
    downloadUntil: text('download_until').notNull(),
    deletionNotBefore: text('deletion_not_before').notNull(),
    exportedAt: text('exported_at'),
    exportCountsJson: text('export_counts_json').notNull().default('{}'),
    exportSha256: text('export_sha256').notNull().default(''),
    checklistJson: text('checklist_json').notNull().default('{}'),
    deletionConfirmedAt: text('deletion_confirmed_at'),
    deletionConfirmedById: integer('deletion_confirmed_by_id'),
    deletionConfirmedByName: text('deletion_confirmed_by_name').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_exit_requests_status').on(t.status, t.requestedAt)],
);

export const operationAuditLog = sqliteTable(
  'operation_audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    action: text('action').notNull(),
    actorId: integer('actor_id'),
    actorName: text('actor_name').notNull().default(''),
    subjectId: integer('subject_id'),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_operation_audit_created').on(t.createdAt, t.id)],
);
