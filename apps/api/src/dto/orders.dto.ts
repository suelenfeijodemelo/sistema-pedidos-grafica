import { z } from 'zod';
import type { orderFiles, orderItems, orders } from '../db/schema';
import { formatarCep, normalizarCep } from '../domain/cep';
import {
  STATUS_PAGAMENTO,
  STATUS_PRODUCAO,
  eixosDoPedido,
  estadoPrazo,
  fluxoPedido,
  pagamentoConfirmado,
  rotuloStatusFixo,
  statusEfetivo,
  type EstadoPrazo,
  type FluxoPedido,
} from '../domain/status';
import { dataPrevistaEntrega } from '../domain/pagamento';
import { paginacaoSchema } from '../http/pagination';

/**
 * CEP do pedido: opcional; quando informado precisa ter 8 dígitos (com ou
 * sem hífen) e é normalizado para "00000-000" antes de gravar. String
 * vazia = sem CEP (no PATCH, limpa o CEP salvo).
 */
const cepPedidoSchema = z
  .string()
  .trim()
  .refine((valor) => valor === '' || normalizarCep(valor) !== null, {
    message: 'CEP inválido. Informe os 8 dígitos do CEP (com ou sem hífen).',
  })
  .transform((valor) => (valor === '' ? '' : formatarCep(valor)));

export const itemPedidoSchema = z.object({
  productId: z.number().int().positive(),
  size: z.string().max(40).optional().default(''),
  colors: z.number().int().min(1).max(4).optional().default(1),
  quantity: z.number().int().min(1).max(1_000_000),
  variationId: z.string().max(60).optional().default(''),
  variationLabel: z.string().max(80).optional().default(''),
  // Produto por m² (banner/adesivo): medidas em metros. Obrigatórias
  // quando o produto é por m² (regra conferida no service, que conhece
  // o produto); ignoradas em produto por unidade.
  widthMeters: z.number().positive().max(50).nullable().optional(),
  heightMeters: z.number().positive().max(50).nullable().optional(),
  // Adesivo: 'com_recorte' soma o adicional por m² do produto.
  cutOption: z.enum(['', 'com_recorte', 'sem_recorte']).optional().default(''),
});
const formaPagamento = z.string().trim().max(60);
export const criarPedidoSchema = z.object({
  clientName: z.string().trim().max(120).optional(),
  customerId: z.number().int().positive().nullable().optional(),
  whatsapp: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  // Endereço estruturado (V6): CEP + número + referência, separados do
  // texto livre de `address`.
  cep: cepPedidoSchema.optional().default(''),
  addressNumber: z.string().trim().max(20).optional().default(''),
  addressReference: z.string().trim().max(120).optional().default(''),
  document: z.string().trim().max(30).optional().default(''),
  paymentMethod: formaPagamento.optional().default('Pix'),
  items: z.array(itemPedidoSchema).min(1, 'Adicione pelo menos um produto ao pedido.').max(50),
  depositPercent: z.number().min(0).max(100).optional().default(50),
  // 'manual' é mantido p/ o servidor recusar valor manual de cliente
  // (só adm/atendente); para a equipe, vale como '' (manual zerado).
  paidOption: z.enum(['', 'manual', 'pago_50', 'pago']).optional().default(''),
  // Duas entradas (Fase 2): valores manuais opcionais + forma/parcelas de cada uma.
  entry1AmountCents: z.number().int().min(0).nullable().optional(),
  entry2AmountCents: z.number().int().min(0).nullable().optional(),
  entry1Method: formaPagamento.optional(),
  entry2Method: formaPagamento.optional(),
  entry1Installments: z.number().int().min(1).max(12).optional().default(1),
  entry2Installments: z.number().int().min(1).max(12).optional().default(1),
  singlePayment: z.boolean().optional().default(false),
  deliveryType: z.enum(['entrega', 'retirada']).optional().default('entrega'),
  pickupPointId: z.number().int().positive().nullable().optional(),
  artOption: z.enum(['', 'enviar', 'contratar']).optional().default(''),
  // Aceito por compatibilidade, mas IGNORADO na criação: o prazo de
  // produção só conta após a aprovação da arte e a confirmação de
  // pagamento (dias úteis a partir da última das duas).
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
  notes: z.string().max(1000).optional().default(''),
});
export const atualizarPedidoSchema = z.object({
  // Legado: um status só (produção, pagamento, confirmação ou
  // custom:<id>). Continua aceito e é traduzido para o eixo certo.
  status: z.string().max(40).optional(),
  // Passo 8: eixos independentes. Podem vir juntos (ex.: em produção +
  // pago 50%) e vencem o legado no eixo correspondente.
  productionStatus: z.enum(STATUS_PRODUCAO).optional(),
  paymentStatus: z.enum(STATUS_PAGAMENTO).optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
  paymentMethod: formaPagamento.optional(),
  paidOption: z
    .enum(['', 'manual', 'pago_50', 'pago'])
    .optional()
    .transform((v) => (v === 'manual' ? '' : v)),
  depositPercent: z.number().min(0).max(100).optional(),
  entry1AmountCents: z.number().int().min(0).nullable().optional(),
  entry2AmountCents: z.number().int().min(0).nullable().optional(),
  entry1Method: formaPagamento.optional(),
  entry2Method: formaPagamento.optional(),
  entry1Installments: z.number().int().min(1).max(12).optional(),
  entry2Installments: z.number().int().min(1).max(12).optional(),
  singlePayment: z.boolean().optional(),
  deliveryType: z.enum(['entrega', 'retirada']).optional(),
  pickupPointId: z.number().int().positive().nullable().optional(),
  notes: z.string().max(1000).optional(),
  address: z.string().max(300).optional(),
  // Ausente = não mexe; '' = limpa. CEP é normalizado p/ "00000-000".
  cep: cepPedidoSchema.optional(),
  addressNumber: z.string().trim().max(20).optional(),
  addressReference: z.string().trim().max(120).optional(),
  whatsapp: z.string().max(30).optional(),
});
export const listarPedidosQuerySchema = paginacaoSchema.extend({
  busca: z.string().trim().max(120).optional().default(''),
  status: z.string().max(40).optional().default(''),
  // Filtros por eixo (Passo 8), combináveis entre si e com a busca.
  productionStatus: z.enum(STATUS_PRODUCAO).optional().or(z.literal('')),
  paymentStatus: z.enum(STATUS_PAGAMENTO).optional().or(z.literal('')),
  // Ordenação da lista (pedido da Suelen): por data ou por nome do
  // cliente, crescente/decrescente — resolvida no servidor (SQL),
  // combinando com busca/filtro/paginação. Padrão: mais recentes.
  ordenar: z
    .enum(['data_desc', 'data_asc', 'nome_asc', 'nome_desc'])
    .optional()
    .default('data_desc'),
  // Filtro por cliente (equipe, ao clicar num cliente da lista): id do
  // cadastro de clientes e/ou id do login do cliente. Para o próprio
  // cliente logado são ignorados — ele sempre só vê os pedidos dele.
  customerId: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
  clientUserId: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
});
export type CriarPedidoDto = z.infer<typeof criarPedidoSchema>;
export type AtualizarPedidoDto = z.infer<typeof atualizarPedidoSchema>;
export type OrdenacaoPedidos = 'data_desc' | 'data_asc' | 'nome_asc' | 'nome_desc';
// ordenar é opcional p/ quem chama o service direto (a rota já aplica o padrão).
export type ListarPedidosQuery = Omit<z.infer<typeof listarPedidosQuerySchema>, 'ordenar'> & {
  ordenar?: OrdenacaoPedidos;
};

/**
 * Exclusão em massa (seleção na lista): ids dos pedidos marcados.
 * Teto de 100 (uma página cheia) p/ não estourar limites do D1;
 * duplicados são removidos no service.
 */
export const excluirPedidosLoteSchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1, 'Selecione pelo menos um pedido para excluir.')
    .max(100, 'Selecione no máximo 100 pedidos por vez.'),
});
export type ExcluirPedidosLoteDto = z.infer<typeof excluirPedidosLoteSchema>;

export const TIPOS_ARQUIVO_PEDIDO = ['layout_aprovacao', 'producao', 'comprovante'] as const;
export type TipoArquivoPedido = (typeof TIPOS_ARQUIVO_PEDIDO)[number];

/** DTOs de saída — sem r2Key nem campos internos de armazenamento. */
export interface ArquivoPedidoDto {
  id: number;
  orderId: number;
  kind: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
}
export function arquivoDto(f: typeof orderFiles.$inferSelect): ArquivoPedidoDto {
  const { r2Key: _interno, ...publico } = f;
  return publico;
}
/** Item do pedido com medidas/área já convertidas p/ metros e m². */
export interface ItemPedidoDto extends Omit<typeof orderItems.$inferSelect, never> {
  widthMeters: number | null;
  heightMeters: number | null;
  areaM2: number | null;
}
export function itemDto(i: typeof orderItems.$inferSelect): ItemPedidoDto {
  return {
    ...i,
    cutOption: i.cutOption ?? '',
    widthMeters: i.widthMm != null ? i.widthMm / 1000 : null,
    heightMeters: i.heightMm != null ? i.heightMm / 1000 : null,
    areaM2: i.areaM2X10000 != null ? i.areaM2X10000 / 10_000 : null,
  };
}
export type DeadlineState = EstadoPrazo;

export interface PedidoDto extends Omit<typeof orders.$inferSelect, 'dueDate'> {
  effectiveStatus: string;
  /** Rótulos pt-BR dos dois eixos (Passo 8), p/ tela/orçamento/e-mail. */
  productionStatusLabel: string;
  paymentStatusLabel: string;
  /**
   * Prazo de produção: só existe com arte aprovada E pagamento
   * confirmado (mín. 50%). Antes disso é null — inclusive em pedido
   * antigo com dueDate gravado sem as duas confirmações, para não
   * mostrar uma data enganosa que ainda não está contando.
   */
  dueDate: string | null;
  /** Quando a arte foi aprovada (= approvedAt); null enquanto não aprovada. */
  artApprovedAt: string | null;
  /** Pagamento (sinal) já confirmado pela equipe? */
  paymentConfirmed: boolean;
  /** Estado do prazo: aguardando arte/pagamento, contando, entregue ou cancelado. */
  deadlineState: DeadlineState;
  /** Fluxo do pedido: etapas (com/sem criação de arte) e etapa atual. */
  flow: FluxoPedido;
  /**
   * Restante a pagar na retirada/antes da entrega, em centavos e SEM
   * juros: total − 1ª entrada. No "pago 50%" é a outra metade (a 2ª
   * entrada fica zerada); em "pago"/pagamento único é 0; sem opção de
   * pagamento inclui a 2ª entrada planejada. Derivado na saída (sem
   * coluna nova), então pedido antigo "pago 50%" com a metade gravada na
   * 2ª entrada também mostra o restante certo.
   */
  remainingCents: number;
  /**
   * Prazos da criação de arte contratada (derivados na saída, sem
   * coluna nova): aprovação da arte até createdAt + 4 dias ÚTEIS e
   * contato do designer até createdAt + 1 dia útil. Null quando a arte
   * não foi contratada (artOption != 'contratar').
   */
  artApprovalDueDate: string | null;
  designerContactDueDate: string | null;
  items: ItemPedidoDto[];
  files: ArquivoPedidoDto[];
}
export function pedidoDto(
  pedido: typeof orders.$inferSelect,
  items: (typeof orderItems.$inferSelect)[],
  files: (typeof orderFiles.$inferSelect)[],
): PedidoDto {
  const criadoEm = new Date(pedido.createdAt);
  const arteContratada = pedido.artOption === 'contratar' && !Number.isNaN(criadoEm.getTime());
  const deadlineState: DeadlineState = estadoPrazo(pedido);
  const confirmado = pagamentoConfirmado(pedido);
  // Eixos sempre presentes na saída (linha antiga sem os campos deriva
  // do status legado, igual à migration V13).
  const eixos = eixosDoPedido(pedido);
  const comEixos = { ...pedido, ...eixos };
  return {
    ...comEixos,
    productionStatusLabel: rotuloStatusFixo(eixos.productionStatus),
    paymentStatusLabel: rotuloStatusFixo(eixos.paymentStatus),
    // Prazo só com arte aprovada + pagamento confirmado (ver dueDate).
    dueDate: deadlineState === 'contando' || deadlineState === 'entregue' ? pedido.dueDate : null,
    artApprovedAt: pedido.approvedAt ?? null,
    paymentConfirmed: confirmado,
    deadlineState,
    flow: fluxoPedido(comEixos),
    effectiveStatus: statusEfetivo(comEixos),
    remainingCents: Math.max(0, pedido.totalCents - pedido.entry1AmountCents),
    artApprovalDueDate: arteContratada ? dataPrevistaEntrega(4, criadoEm) : null,
    designerContactDueDate: arteContratada ? dataPrevistaEntrega(1, criadoEm) : null,
    items: items.map(itemDto),
    files: files.map(arquivoDto),
  };
}
