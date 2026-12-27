import { z } from 'zod';
import type {
  orderFiles,
  orderItemFinishes,
  orderItems,
  orderReceipts,
  orders,
  payments,
} from '../db/schema';
import { ASSINATURA_LIMITES } from '../domain/recibo';
import { orderItemFinishDto, type OrderItemFinishDto } from './finishes.dto';

export type { OrderItemFinishDto } from './finishes.dto';
export type { StatusCliente } from '@cardgraf/regras/status';
import { formatarCep, normalizarCep } from '../domain/cep';
import {
  ETAPAS_RESPONSAVEL_PEDIDO,
  STATUS_CLIENTE,
  STATUS_PAGAMENTO,
  STATUS_PRODUCAO,
  type EtapaResponsavelPedido,
  eixosDoPedido,
  estadoPrazo,
  fluxoPedido,
  pagamentoConfirmado,
  rotuloStatusFixo,
  statusCliente,
  statusEfetivo,
  type StatusCliente,
  type EstadoPrazo,
  type FluxoPedido,
} from '@cardgraf/regras/status';
import { dataPrevistaEntrega, resumirPagamentos } from '@cardgraf/regras/pagamento';
import { hojeISO } from '@cardgraf/regras/status';
import { paginacaoSchema } from '../http/pagination';
import { whatsappBrValido } from '../domain/whatsapp';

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
  // Acabamentos escolhidos nesta linha (Rodada 8B): só o acabamento e
  // a quantidade por peça. Preço NUNCA vem da tela — o servidor busca
  // o vínculo do produto/variação e recalcula tudo.
  finishes: z
    .array(
      z.object({
        finishId: z
          .number({ message: 'Escolha o acabamento do item (campo finishId).' })
          .int('O acabamento do item precisa ser um identificador inteiro.')
          .positive('Escolha um acabamento válido para o item.'),
        quantityPerUnit: z
          .number({ message: 'Informe a quantidade do acabamento por peça.' })
          .int('A quantidade do acabamento por peça precisa ser um número inteiro.')
          .min(1, 'A quantidade do acabamento por peça precisa ser pelo menos 1.')
          .max(1_000_000, 'A quantidade do acabamento por peça está alta demais.')
          .nullable()
          .optional(),
      }),
      { message: 'Confira os acabamentos do item (campo finishes).' },
    )
    .max(50, 'O item pode ter no máximo 50 acabamentos.')
    .optional(),
});
const formaPagamento = z.string().trim().max(60);
export const criarPedidoSchema = z.object({
  // Passo 9: chave de idempotência da tentativa de finalizar. A tela
  // gera uma por tentativa e reenvia a MESMA em toque duplo/retry —
  // o servidor devolve o pedido já criado em vez de duplicar.
  // Também aceita o cabeçalho Idempotency-Key (a rota preenche aqui).
  idempotencyKey: z
    .string()
    .trim()
    .min(8)
    .max(128)
    .regex(/^[A-Za-z0-9._-]+$/, 'Chave de idempotência inválida.')
    .optional(),
  clientName: z.string().trim().max(120).optional(),
  // Retrato do e-mail do cliente (V24): a tela preenche ao selecionar
  // cadastrado; vazio é completado no servidor pela conta vinculada.
  clientEmail: z
    .string()
    .trim()
    .max(160)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), {
      message: 'Informe um e-mail válido do cliente ou deixe o campo vazio.',
    })
    .optional()
    .default(''),
  customerId: z.number().int().positive().nullable().optional(),
  // Contato obrigatório no pedido (Fase 1, Rodada 1): vazio aqui pode
  // ser completado pelo perfil/ficha no service; preenchido precisa
  // ser WhatsApp/telefone brasileiro válido. A trava final (sem
  // contato nenhum) é do servidor: CONTATO_PEDIDO_OBRIGATORIO.
  whatsapp: z
    .string()
    .trim()
    .max(30)
    .refine(whatsappBrValido, 'Informe um WhatsApp/telefone válido com DDD, ex.: (81) 99999-9999.')
    .optional()
    .default(''),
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
  // Editar não pode apagar nem invalidar o contato do pedido.
  whatsapp: z
    .string()
    .trim()
    .max(30)
    .refine(
      (valor) => valor !== '' && whatsappBrValido(valor),
      'Informe um WhatsApp/telefone válido com DDD, ex.: (81) 99999-9999.',
    )
    .optional(),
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
  // Responsáveis por etapa (Rodada 7), só equipe: combináveis com
  // busca/status/ordenação/paginação. Para cliente são ignorados.
  meusPedidos: z.preprocess(
    (v) => v === true || v === '1' || v === 'true',
    z.boolean().optional().default(false),
  ),
  semResponsavel: z.preprocess(
    (v) => v === true || v === '1' || v === 'true',
    z.boolean().optional().default(false),
  ),
  // Status simplificado do cliente (4.3): grupo resolvido no servidor.
  clientStatus: z.enum(STATUS_CLIENTE).optional().or(z.literal('')),
  // Aba de abandonados (4.5), só equipe: fora da lista principal.
  abandonados: z.preprocess(
    (v) => v === true || v === '1' || v === 'true',
    z.boolean().optional().default(false),
  ),
});
/** Atribuir/trocar/remover responsável de uma etapa (Rodada 7). */
export const atribuirResponsavelSchema = z.object({
  // null = sem responsável (remoção registrada no histórico).
  responsibleUserId: z.number().int().positive().nullable(),
});
export type AtribuirResponsavelDto = z.infer<typeof atribuirResponsavelSchema>;
/** Opt-out de recuperação (4.6): só este pedido ou o cliente inteiro. */
export const optOutRecuperacaoSchema = z.object({
  scope: z.enum(['pedido', 'cliente'], {
    message: 'Escolha se o opt-out vale só para este pedido ou para o cliente.',
  }),
  optOut: z.boolean({ message: 'Informe se é para não enviar (true) ou voltar a enviar (false).' }),
});
export type OptOutRecuperacaoDto = z.infer<typeof optOutRecuperacaoSchema>;
export { ETAPAS_RESPONSAVEL_PEDIDO, type EtapaResponsavelPedido };
export type CriarPedidoDto = z.infer<typeof criarPedidoSchema>;
export type AtualizarPedidoDto = z.infer<typeof atualizarPedidoSchema>;
export type OrdenacaoPedidos = 'data_desc' | 'data_asc' | 'nome_asc' | 'nome_desc';
// ordenar é opcional p/ quem chama o service direto (a rota já aplica o padrão).
export type ListarPedidosQuery = Omit<
  z.infer<typeof listarPedidosQuerySchema>,
  'ordenar' | 'meusPedidos' | 'semResponsavel' | 'abandonados'
> & {
  ordenar?: OrdenacaoPedidos;
  meusPedidos?: boolean;
  semResponsavel?: boolean;
  abandonados?: boolean;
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

/**
 * Registrar pagamento (Passo 8, Rodadas 2–3 — tabela e tela):
 * cliente informa valor/forma e fica pendente; equipe registra já
 * confirmado. Valor sempre em centavos, calculado/conferido no servidor.
 */
export const registrarPagamentoSchema = z.object({
  amountCents: z.number().int().positive('Informe um valor maior que R$ 0,00.'),
  method: formaPagamento.min(1, 'Informe a forma de pagamento.'),
  installments: z.number().int().min(1).max(12).optional().default(1),
  notes: z.string().max(300).optional().default(''),
});
export type RegistrarPagamentoDto = z.infer<typeof registrarPagamentoSchema>;
export const estornarPagamentoSchema = z.object({
  notes: z.string().max(300).optional().default(''),
});
export type EstornarPagamentoDto = z.infer<typeof estornarPagamentoSchema>;

/**
 * Entrega com recibo assinado (Rodada 3B). A assinatura é vetor:
 * traços de pontos normalizados 0..1 desenhados na tela. O servidor
 * valida tetos/comprimento, canonicaliza e resume em hash — imagem
 * de assinatura nunca é aceita nem gravada. Documento do recebedor
 * é opcional e só o mascarado é gravado/exibido.
 */
const pontoAssinaturaSchema = z.object({
  x: z
    .number({ message: 'Assinatura inválida: ponto sem coordenada x.' })
    .finite('Assinatura inválida: coordenada fora do desenho.')
    .min(0, 'Assinatura inválida: coordenada fora do desenho.')
    .max(1, 'Assinatura inválida: coordenada fora do desenho.'),
  y: z
    .number({ message: 'Assinatura inválida: ponto sem coordenada y.' })
    .finite('Assinatura inválida: coordenada fora do desenho.')
    .min(0, 'Assinatura inválida: coordenada fora do desenho.')
    .max(1, 'Assinatura inválida: coordenada fora do desenho.'),
});
export const assinaturaReciboSchema = z
  .object({
    strokes: z
      .array(
        z
          .array(pontoAssinaturaSchema, {
            message: 'Assinatura inválida: traço sem pontos.',
          })
          .min(1, 'Assinatura inválida: traço vazio.')
          .max(
            ASSINATURA_LIMITES.maxPontosPorTraco,
            'Assinatura grande demais. Assine de novo, com traço mais simples.',
          ),
        { message: 'Peça para o recebedor assinar para gerar o recibo.' },
      )
      .min(1, 'Peça para o recebedor assinar para gerar o recibo.')
      .max(
        ASSINATURA_LIMITES.maxTracos,
        'Assinatura com traços demais. Assine de novo, com traço mais simples.',
      ),
  })
  .refine(
    (assinatura) =>
      assinatura.strokes.reduce((soma, traco) => soma + traco.length, 0) <=
      ASSINATURA_LIMITES.maxPontosTotal,
    'Assinatura grande demais. Assine de novo, com traço mais simples.',
  );
const baseReciboSchema = {
  // Obrigatório na entrega normal e na correção; no retroativo de
  // pedido antigo já entregue pode vir vazio (não inventar recebedor)
  // — quem decide é o service, que conhece o estado do pedido.
  receiverName: z.string().trim().max(120).optional().default(''),
  receiverDocument: z.string().trim().max(30).optional(),
  signature: assinaturaReciboSchema,
  idempotencyKey: z
    .string({ message: 'Chave de idempotência da entrega é obrigatória.' })
    .trim()
    .min(8, 'Chave de idempotência da entrega é obrigatória.')
    .max(128)
    .regex(/^[A-Za-z0-9._-]+$/, 'Chave de idempotência inválida.'),
  deliveredAt: z.iso
    .datetime({ offset: true, message: 'Data/hora da entrega inválida. Use o formato ISO.' })
    .optional(),
};
export const entregarPedidoSchema = z.object({
  ...baseReciboSchema,
  correctionReason: z.string().trim().max(500).optional(),
});
export type EntregarPedidoDto = z.infer<typeof entregarPedidoSchema>;
/** Correção = nova versão: motivo + nova assinatura/recebedor. */
export const novaVersaoReciboSchema = z.object({
  ...baseReciboSchema,
  correctionReason: z
    .string({ message: 'Informe o motivo da correção do recibo.' })
    .trim()
    .min(3, 'Informe o motivo da correção do recibo.')
    .max(500),
});
export type NovaVersaoReciboDto = z.infer<typeof novaVersaoReciboSchema>;

/** Registro do e-mail do recibo (fila externa) + destino usado. */
export interface EmailReciboDto {
  status: string;
  reason: string | null;
  destination: string | null;
  attempts: number;
  sentAt: string | null;
  nextAttemptAt: string | null;
}
/**
 * Resumo do recibo vigente (ou de uma versão do histórico). Nunca
 * expõe chave do R2, assinatura crua nem documento completo.
 */
export interface ReciboResumoDto {
  id: number;
  orderId: number;
  version: number;
  status: string;
  verificationCode: string;
  /** Null = entrega antiga sem data registrada (retroativo). */
  deliveredAt: string | null;
  deliveredByName: string;
  /** Null = recebedor não registrado (retroativo sem nome). */
  receiverName: string | null;
  receiverDocumentMasked: string | null;
  deliveryType: string;
  pickupPointName: string | null;
  pickupPointAddress: string | null;
  signedAt: string | null;
  generatedAt: string;
  correctionReason: string | null;
  email: EmailReciboDto | null;
}
export function reciboResumoDto(
  recibo: typeof orderReceipts.$inferSelect,
  email: EmailReciboDto | null = null,
): ReciboResumoDto {
  return {
    id: recibo.id,
    orderId: recibo.orderId,
    version: recibo.version,
    status: recibo.status,
    verificationCode: recibo.verificationCode,
    // A coluna é NOT NULL (V23); '' é o "não registrado" do
    // retroativo e sai como null, sem inventar data/recebedor.
    deliveredAt: recibo.deliveredAt || null,
    deliveredByName: recibo.deliveredByName,
    receiverName: recibo.receiverName || null,
    receiverDocumentMasked: recibo.receiverDocumentMasked,
    deliveryType: recibo.deliveryType,
    pickupPointName: recibo.pickupPointName,
    pickupPointAddress: recibo.pickupPointAddress,
    signedAt: recibo.signedAt,
    generatedAt: recibo.generatedAt,
    correctionReason: recibo.correctionReason,
    email,
  };
}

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
  chargedAreaM2: number | null;
  /**
   * Retratos dos acabamentos desta linha (Rodada 8B). O total do item
   * continua sendo só a base após a faixa; acabamentos são linhas
   * separadas, somadas em `finishesTotalCents`. Pedido antigo: [] e 0.
   */
  finishes: OrderItemFinishDto[];
  finishesTotalCents: number;
}
export function itemDto(
  i: typeof orderItems.$inferSelect,
  retratosAcabamentos: (typeof orderItemFinishes.$inferSelect)[] = [],
): ItemPedidoDto {
  const finishes = retratosAcabamentos
    .filter((retrato) => retrato.orderItemId === i.id)
    .sort((a, b) => a.id - b.id)
    .map(orderItemFinishDto);
  return {
    ...i,
    finishes,
    finishesTotalCents:
      i.finishesTotalCents ?? finishes.reduce((soma, f) => soma + f.totalCents, 0),
    cutOption: i.cutOption ?? '',
    widthMeters: i.widthMm != null ? i.widthMm / 1000 : null,
    heightMeters: i.heightMm != null ? i.heightMm / 1000 : null,
    areaM2: i.areaM2X10000 != null ? i.areaM2X10000 / 10_000 : null,
    chargedAreaM2:
      i.chargedAreaM2X10000 != null
        ? i.chargedAreaM2X10000 / 10_000
        : i.areaM2X10000 != null
          ? i.areaM2X10000 / 10_000
          : null,
  };
}
export type DeadlineState = EstadoPrazo;

/** Pagamento do pedido (tabela payments) — histórico completo. */
export type PagamentoPedidoDto = typeof payments.$inferSelect;
export function pagamentoDto(p: typeof payments.$inferSelect): PagamentoPedidoDto {
  return p;
}

/**
 * Responsável vigente de uma etapa interna (Rodada 7) — SÓ equipe.
 * `isValid=false` quando a conta foi excluída ou deixou de ser
 * funcionária: o nome retratado continua visível e a etapa aparece
 * precisando de novo responsável, sem sumir silenciosamente.
 */
export interface ResponsavelEtapaDto {
  stage: EtapaResponsavelPedido;
  label: string;
  responsibleUserId: number | null;
  responsibleName: string;
  responsibleRole: string;
  isValid: boolean;
  isCurrentStage: boolean;
  needsResponsible: boolean;
  assignedByName: string;
  assignedAt: string | null;
  action: string;
}
export interface HistoricoResponsavelDto {
  id: number;
  stage: EtapaResponsavelPedido;
  label: string;
  action: string;
  previousUserId: number | null;
  previousName: string;
  previousRole: string;
  responsibleUserId: number | null;
  responsibleName: string;
  responsibleRole: string;
  assignedById: number | null;
  assignedByName: string;
  isCurrent: boolean;
  createdAt: string;
  endedAt: string | null;
}
export interface FuncionarioResponsavelDto {
  id: number;
  name: string;
  role: string;
  roleLabel: string;
}
export interface ResponsaveisPedidoDto {
  orderId: number;
  currentStage: EtapaResponsavelPedido | null;
  assignments: ResponsavelEtapaDto[];
  history: HistoricoResponsavelDto[];
  employees: FuncionarioResponsavelDto[];
}

/** Registro da mensagem de recuperação (só equipe, detalhe do pedido). */
export interface MensagemRecuperacaoDto {
  channel: string;
  status: string;
  reason: string | null;
  attempts: number;
  createdAt: string;
  sentAt: string | null;
  nextAttemptAt: string | null;
}
/**
 * Abandonado/recuperação (4.5/4.6) — SÓ equipe. Cliente nunca recebe
 * carimbo, opt-out nem registro de mensagem; ele vê o pedido normal.
 */
export interface RecuperacaoPedidoDto {
  isAbandoned: boolean;
  abandonedAt: string | null;
  cycleStartedAt: string;
  recoveredAt: string | null;
  recoveredByName: string | null;
  orderOptOutAt: string | null;
  orderOptOutByName: string | null;
  customerOptOutAt: string | null;
  customerOptOutByName: string | null;
  accountOptOutAt: string | null;
  accountOptOutByName: string | null;
  message: MensagemRecuperacaoDto | null;
}

export interface PedidoDto extends Omit<
  typeof orders.$inferSelect,
  | 'dueDate'
  | 'clientEmail'
  | 'idempotencyKey'
  | 'abandonedAt'
  | 'abandonedRecoveredAt'
  | 'abandonedRecoveredById'
  | 'abandonedRecoveredByName'
  | 'recoveryOptOutAt'
  | 'recoveryOptOutById'
  | 'recoveryOptOutByName'
  // Entrega (V23): ids internos não saem; o resumo do recibo
  // vigente vai em `receipt` e os nomes/datas nos campos abaixo.
  | 'deliveredById'
  | 'deliveryReceiptCurrentId'
> {
  /** Recibo vigente resumido (Rodada 3B); null sem recibo. */
  receipt: ReciboResumoDto | null;
  /** Status simplificado do cliente (4.3), sempre presente. */
  clientStatus: StatusCliente;
  /** Interno da equipe (4.5/4.6); ausente p/ cliente/visitante. */
  recovery?: RecuperacaoPedidoDto;
  /**
   * Internos da equipe (Rodada 7): presentes só quando quem vê é
   * admin/atendente/designer. Cliente/visitante e mensagens externas
   * nunca recebem responsáveis nem histórico.
   */
  stageAssignments?: ResponsavelEtapaDto[];
  currentStage?: EtapaResponsavelPedido | null;
  currentStageResponsible?: ResponsavelEtapaDto | null;
  paymentStageResponsible?: ResponsavelEtapaDto | null;
  needsResponsible?: boolean;
  effectiveStatus: string;
  /**
   * E-mail do cliente no pedido (V24): retrato informado/selecionado
   * na criação; pedido antigo sem retrato resolve pela ficha/conta
   * vinculada. Null só quando não há e-mail em nenhum dos dois.
   */
  clientEmail: string | null;
  /** Destino válido p/ e-mail do recibo: conta verificada + LGPD. */
  receiptEmailDestination: string | null;
  /** Motivo amigável quando o recibo não pode ir por e-mail. */
  receiptEmailBlockedReason: string | null;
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
   * Falta pagar/a receber, em centavos e SEM juros: total − soma dos
   * pagamentos CONFIRMADOS (Passo 8, Rodada 2). Pendente informado
   * pelo cliente e estornado não abatem. Nunca negativo nem zerado
   * enquanto houver valor devido.
   */
  remainingCents: number;
  /** Soma dos pagamentos confirmados (o que está pago de verdade). */
  paidCents: number;
  /** Informado aguardando confirmação da equipe (não conta como pago). */
  pendingPaymentCents: number;
  /** Histórico de pagamentos (pendente/confirmado/estornado). */
  payments: PagamentoPedidoDto[];
  /**
   * Prazos da criação de arte contratada (derivados na saída, sem
   * coluna nova): aprovação da arte até createdAt + 4 dias ÚTEIS e
   * contato do designer até createdAt + 1 dia útil. Null quando a arte
   * não foi contratada (artOption != 'contratar').
   */
  artApprovalDueDate: string | null;
  designerContactDueDate: string | null;
  /**
   * Total dos acabamentos (Rodada 8B), fora da faixa e do desconto
   * geral: total = subtotal − desconto + acabamentos + arte.
   * Pedido antigo sem retrato: 0.
   */
  finishesTotalCents: number;
  items: ItemPedidoDto[];
  files: ArquivoPedidoDto[];
}
export function pedidoDto(
  pedido: typeof orders.$inferSelect,
  items: (typeof orderItems.$inferSelect)[],
  files: (typeof orderFiles.$inferSelect)[],
  pagamentos?: (typeof payments.$inferSelect)[],
  clientEmail: string | null = null,
  destinoRecibo: { destination: string | null; blockedReason: string | null } = {
    destination: null,
    blockedReason: null,
  },
  retratosAcabamentos: (typeof orderItemFinishes.$inferSelect)[] = [],
  recibo: ReciboResumoDto | null = null,
  fusoInstalacao?: string,
): PedidoDto {
  const criadoEm = new Date(pedido.createdAt);
  const arteContratada = pedido.artOption === 'contratar' && !Number.isNaN(criadoEm.getTime());
  const deadlineState: DeadlineState = estadoPrazo(pedido);
  const confirmado = pagamentoConfirmado(pedido);
  // Eixos sempre presentes na saída (linha antiga sem os campos deriva
  // do status legado, igual à migration V13).
  const eixos = eixosDoPedido(pedido);
  const comEixos = { ...pedido, ...eixos };
  // Sem a lista de pagamentos (teste unitário antigo/repositório falso),
  // deriva das entradas legadas; com a lista (mesmo vazia), só a tabela
  // payments manda — estornar tudo volta a dever o total inteiro.
  const resumoPagamentos =
    pagamentos !== undefined
      ? resumirPagamentos(pagamentos, pedido.totalCents)
      : resumirPagamentos(
          [
            { amountCents: pedido.entry1AmountCents, status: 'confirmado' },
            { amountCents: pedido.entry2AmountCents, status: 'confirmado' },
          ],
          pedido.totalCents,
        );
  const {
    idempotencyKey: _chaveInterna,
    abandonedAt: _abandonadoInterno,
    abandonedRecoveredAt: _recuperadoInterno,
    abandonedRecoveredById: _recuperadoPorInterno,
    abandonedRecoveredByName: _recuperadoNomeInterno,
    recoveryOptOutAt: _optOutInterno,
    recoveryOptOutById: _optOutPorInterno,
    recoveryOptOutByName: _optOutNomeInterno,
    deliveredById: _entreguePorInterno,
    deliveryReceiptCurrentId: _reciboAtualInterno,
    ...pedidoPublico
  } = comEixos;
  return {
    ...pedidoPublico,
    // Entrega (V23): pedido antigo/fixture sem os campos = null.
    deliveredAt: pedido.deliveredAt ?? null,
    deliveredByName: pedido.deliveredByName ?? null,
    receiverName: pedido.receiverName ?? null,
    receiverDocumentMasked: pedido.receiverDocumentMasked ?? null,
    receipt: recibo,
    clientStatus: statusCliente(
      {
        ...comEixos,
        totalCents: pedido.totalCents,
        confirmedCents: resumoPagamentos.confirmedCents,
        pendingCents: resumoPagamentos.pendingCents,
      },
      hojeISO(new Date(), fusoInstalacao),
    ),
    // Pedido antigo/fixture sem a separação: desconto era só o geral.
    tierDiscountCents: pedido.tierDiscountCents ?? 0,
    globalDiscountCents: pedido.globalDiscountCents ?? pedido.discountCents,
    // Pedido antigo/fixture sem acabamentos: total zero, sem retrato.
    finishesTotalCents:
      pedido.finishesTotalCents ??
      retratosAcabamentos.reduce((soma, retrato) => soma + (retrato.totalCents ?? 0), 0),
    clientEmail,
    receiptEmailDestination: destinoRecibo.destination,
    receiptEmailBlockedReason: destinoRecibo.blockedReason,
    productionStatusLabel: rotuloStatusFixo(eixos.productionStatus),
    paymentStatusLabel: rotuloStatusFixo(eixos.paymentStatus),
    // Prazo só com arte aprovada + pagamento confirmado (ver dueDate).
    dueDate: deadlineState === 'contando' || deadlineState === 'entregue' ? pedido.dueDate : null,
    artApprovedAt: pedido.approvedAt ?? null,
    paymentConfirmed: confirmado,
    deadlineState,
    flow: fluxoPedido(comEixos),
    effectiveStatus: statusEfetivo(comEixos, hojeISO(new Date(), fusoInstalacao)),
    remainingCents: resumoPagamentos.remainingCents,
    paidCents: resumoPagamentos.confirmedCents,
    pendingPaymentCents: resumoPagamentos.pendingCents,
    payments: (pagamentos ?? []).map(pagamentoDto),
    artApprovalDueDate: arteContratada ? dataPrevistaEntrega(4, criadoEm, fusoInstalacao) : null,
    designerContactDueDate: arteContratada ? dataPrevistaEntrega(1, criadoEm, fusoInstalacao) : null,
    items: items.map((item) => itemDto(item, retratosAcabamentos)),
    files: files.map(arquivoDto),
  };
}
