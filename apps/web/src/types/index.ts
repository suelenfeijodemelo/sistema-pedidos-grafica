/** Tipos que espelham os DTOs de saída da API (ver apps/api/src/dto). */
export interface SizeOption {
  label: string;
  factor: number;
}
export interface ColorOption {
  colors: number;
  factor: number;
}

export interface Produto {
  id: number;
  name: string;
  category: string;
  description: string;
  basePriceCents: number;
  sizes: SizeOption[];
  colorOptions: ColorOption[];
  photoUrl: string | null;
  hasTemplate: boolean;
  templateName: string | null;
  simulated: boolean;
}

export interface StatusPersonalizado {
  id: number;
  name: string;
  color: string;
}

export interface ItemPedido {
  id: number;
  productId: number | null;
  productName: string;
  size: string;
  colors: number;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
}

export interface ArquivoPedido {
  id: number;
  kind: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: string;
}

export interface Pedido {
  id: number;
  code: string;
  clientName: string;
  whatsapp: string;
  address: string;
  document: string;
  paymentMethod: string;
  status: string;
  customStatusId: number | null;
  effectiveStatus: string;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  depositPercent: number;
  paidOption: string;
  dueDate: string | null;
  notes: string;
  attendantName: string;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  items: ItemPedido[];
  files: ArquivoPedido[];
}

export interface Perfil {
  id: number;
  name: string;
  username: string;
  role: string;
  canDelete: boolean;
  whatsapp: string | null;
}

export interface Usuario {
  id: number;
  name: string;
  role: 'admin' | 'atendente' | 'cliente';
  canDelete: boolean;
}

export interface ClienteResumo {
  name: string;
  whatsapp: string;
  orders: number;
  totalCents: number;
  receivableCents: number;
  lastOrderAt: string;
}

export interface Resumo {
  totalOrders: number;
  totalSoldCents: number;
  receivableCents: number;
  overdue: number;
  byStatus: Record<string, number>;
}
