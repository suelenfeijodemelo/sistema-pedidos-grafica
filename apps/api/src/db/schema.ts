/**
 * schema.ts — definição das tabelas do banco (Drizzle ORM + D1/SQLite).
 *
 * O Drizzle permite escrever consultas em TypeScript com segurança de tipos,
 * em vez de montar SQL na mão. A estrutura física das tabelas é criada pela
 * migration em ../migrations/0001_inicial.sql — os dois arquivos precisam
 * estar sempre de acordo.
 */
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    // 'admin' | 'atendente' | 'cliente'
    role: text('role').notNull(),
    canDelete: integer('can_delete').notNull().default(0),
    whatsapp: text('whatsapp'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_users_role').on(t.role)],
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
    simulated: integer('simulated').notNull().default(1),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_products_active_category').on(t.active, t.category),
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
    clientName: text('client_name').notNull(),
    whatsapp: text('whatsapp').notNull().default(''),
    address: text('address').notNull().default(''),
    document: text('document').notNull().default(''),
    paymentMethod: text('payment_method').notNull().default('A combinar'),
    status: text('status').notNull().default('arte_em_aprovacao'),
    customStatusId: integer('custom_status_id'),
    subtotalCents: integer('subtotal_cents').notNull().default(0),
    discountCents: integer('discount_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull().default(0),
    depositPercent: integer('deposit_percent').notNull().default(50),
    paidOption: text('paid_option').notNull().default(''),
    dueDate: text('due_date'),
    notes: text('notes').notNull().default(''),
    attendantId: integer('attendant_id'),
    attendantName: text('attendant_name').notNull().default(''),
    approvedBy: text('approved_by'),
    approvedAt: text('approved_at'),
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
  },
  (t) => [index('idx_order_items_order').on(t.orderId)],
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
