import type {
  Aparencia,
  ClienteCadastrado,
  ClienteResumo,
  EnderecoCep,
  Pedido,
  Perfil,
  PontoRetirada,
  Produto,
  Resumo,
  Notificacao,
  StatusPersonalizado,
  Usuario,
} from '../types';
import { api, apiUpload, baixarArquivo } from './apiClient';

/**
 * Services tipados: cada função é uma chamada da API REST.
 * As telas chamam daqui — nunca montam URL/JSON na mão.
 */
const json = (dados: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(dados) });
const jsonPatch = (dados: unknown): RequestInit => ({
  method: 'PATCH',
  body: JSON.stringify(dados),
});

export const authService = {
  statusSetup: () => api<{ needsAdmin: boolean }>('/api/setup/status'),
  setup: (dados: { name: string; username: string; password: string; lgpdAccepted?: boolean }) =>
    api<{ token: string; user: Usuario }>('/api/setup', json(dados)),
  login: (dados: { username: string; password: string; name?: string; whatsapp?: string }) =>
    api<{ token: string; user: Usuario }>('/api/auth/login', json(dados)),
  registrarCliente: (dados: {
    name: string;
    username: string;
    password: string;
    whatsapp?: string;
    address?: string;
    document?: string;
    lgpdAccepted?: boolean;
  }) => api<{ token: string; user: Usuario }>('/api/auth/register-client', json(dados)),
  meuPerfil: () => api<{ user: Usuario }>('/api/me'),
  atualizarMeuPerfil: (dados: unknown) => api<{ user: Usuario }>('/api/me', jsonPatch(dados)),
  aceitarLgpd: () => api('/api/me/lgpd-accept', json({})),
};

export const usersService = {
  listar: () => api<{ users: Perfil[] }>('/api/users'),
  criar: (dados: unknown) => api('/api/users', json(dados)),
  atualizar: (id: number, dados: unknown) => api(`/api/users/${id}`, jsonPatch(dados)),
  excluir: (id: number) => api(`/api/users/${id}`, { method: 'DELETE' }),
};

export const productsService = {
  listar: () => api<{ products: Produto[] }>('/api/products'),
  criar: (dados: unknown) => api('/api/products', json(dados)),
  atualizar: (id: number, dados: unknown) => api(`/api/products/${id}`, jsonPatch(dados)),
  excluir: (id: number) => api(`/api/products/${id}`, { method: 'DELETE' }),
  enviarArquivo: (id: number, tipo: 'photo' | 'template', formulario: FormData) =>
    apiUpload(`/api/products/${id}/${tipo}`, formulario),
  enviarFotoVariacao: (id: number, variationId: string, formulario: FormData) =>
    apiUpload(`/api/products/${id}/variations/${variationId}/photo`, formulario),
  baixarGabarito: (id: number, nome: string) => baixarArquivo(`/api/products/${id}/template`, nome),
};

export const statusesService = {
  listar: () => api<{ statuses: StatusPersonalizado[] }>('/api/statuses'),
  criar: (dados: { name: string; color: string }) => api('/api/statuses', json(dados)),
  atualizar: (id: number, dados: unknown) => api(`/api/statuses/${id}`, jsonPatch(dados)),
  excluir: (id: number) => api(`/api/statuses/${id}`, { method: 'DELETE' }),
};

export interface NovoPedido {
  clientName: string;
  customerId?: number | null;
  whatsapp: string;
  address: string;
  /** CEP/número/referência (o endereço composto continua em address). */
  cep?: string;
  addressNumber?: string;
  addressReference?: string;
  document: string;
  paymentMethod: string;
  items: {
    productId: number;
    size: string;
    colors: number;
    quantity: number;
    variationId?: string;
    variationLabel?: string;
    widthMeters?: number | null;
    heightMeters?: number | null;
    cutOption?: string;
  }[];
  depositPercent: number;
  paidOption: string;
  entry1AmountCents?: number | null;
  entry2AmountCents?: number | null;
  entry1Method?: string;
  entry2Method?: string;
  entry1Installments?: number;
  entry2Installments?: number;
  singlePayment?: boolean;
  deliveryType?: string;
  pickupPointId?: number | null;
  artOption?: string;
  dueDate: string;
  notes: string;
}

export const ordersService = {
  listar: (busca: string, status: string) => {
    const params = new URLSearchParams({ page: '1', limit: '50' });
    if (busca) params.set('busca', busca);
    if (status) params.set('status', status);
    return api<{ orders: Pedido[] }>(`/api/orders?${params.toString()}`);
  },
  criar: (dados: NovoPedido) => api<{ order: Pedido }>('/api/orders', json(dados)),
  atualizarStatus: (id: number, status: string) => api(`/api/orders/${id}`, jsonPatch({ status })),
  aprovarArte: (id: number) => api(`/api/orders/${id}/approve`, json({})),
  excluir: (id: number) => api(`/api/orders/${id}`, { method: 'DELETE' }),
  anexarArquivo: (id: number, formulario: FormData) =>
    apiUpload(`/api/orders/${id}/files`, formulario),
  baixarArquivo: (pedidoId: number, fileId: number, nome: string) =>
    baixarArquivo(`/api/orders/${pedidoId}/files/${fileId}/download`, nome),
  excluirArquivo: (pedidoId: number, fileId: number) =>
    api(`/api/orders/${pedidoId}/files/${fileId}`, { method: 'DELETE' }),
  clientes: () => api<{ clients: ClienteResumo[] }>('/api/clients'),
  resumo: () => api<Resumo>('/api/summary'),
  contratarArte: (id: number) => api<{ order: Pedido }>(`/api/orders/${id}/art-service`, json({})),
  statusArmazenamento: () => api<{ disponivel: boolean }>('/api/storage/status'),
  /** Busca o endereço pelo CEP (8 dígitos); erro vem com código/mensagem. */
  // O envelope { data } já é aberto pelo apiClient: volta o endereço direto.
  buscarCep: (cep: string) => api<EnderecoCep>(`/api/cep/${cep.replace(/\D/g, '')}`),
};

export const configService = {
  buscarCep: ordersService.buscarCep,
  aparencia: () => api<{ appearance: Aparencia }>('/api/appearance'),
  salvarAparencia: (dados: Partial<Aparencia>) =>
    api<{ appearance: Aparencia }>('/api/appearance', {
      method: 'PUT',
      body: JSON.stringify(dados),
    }),
  /** Imagem do aparelho já otimizada (data URL); salva na hora no servidor. */
  enviarImagemAparencia: (destino: 'logo' | 'banner', dataUrl: string) =>
    api<{ appearance: Aparencia }>(`/api/appearance/images/${destino}`, {
      method: 'PUT',
      body: JSON.stringify({ dataUrl }),
    }),
  removerImagemAparencia: (destino: 'logo' | 'banner') =>
    api<{ appearance: Aparencia }>(`/api/appearance/images/${destino}`, { method: 'DELETE' }),
  pontosRetirada: (todos = false) =>
    api<{ pickupPoints: PontoRetirada[] }>(`/api/pickup-points${todos ? '?todos=1' : ''}`),
  criarPontoRetirada: (dados: unknown) => api('/api/pickup-points', json(dados)),
  atualizarPontoRetirada: (id: number, dados: unknown) =>
    api(`/api/pickup-points/${id}`, jsonPatch(dados)),
  excluirPontoRetirada: (id: number) => api(`/api/pickup-points/${id}`, { method: 'DELETE' }),
  clientesCadastrados: () => api<{ customers: ClienteCadastrado[] }>('/api/customers'),
  cliente: (id: number) => api<{ customer: ClienteCadastrado }>(`/api/customers/${id}`),
  criarCliente: (dados: unknown) => api('/api/customers', json(dados)),
  atualizarCliente: (id: number, dados: unknown) => api(`/api/customers/${id}`, jsonPatch(dados)),
};

export const notificationsService = {
  listar: () =>
    api<{ notifications: Notificacao[]; unreadCount: number }>(
      '/api/notifications?page=1&limit=50',
    ),
  contarNaoLidas: () => api<{ unreadCount: number }>('/api/notifications/unread-count'),
  marcarLida: (id: number) =>
    api<{ ok: boolean; unreadCount: number }>(`/api/notifications/${id}/read`, {
      method: 'PATCH',
    }),
  marcarTodasLidas: () =>
    api<{ ok: boolean; marcadas: number; unreadCount: number }>(
      '/api/notifications/read-all',
      json({}),
    ),
};
