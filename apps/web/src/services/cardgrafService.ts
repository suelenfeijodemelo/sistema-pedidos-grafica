import type {
  ClienteResumo,
  Pedido,
  Perfil,
  Produto,
  Resumo,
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
  setup: (dados: { name: string; username: string; password: string }) =>
    api<{ token: string; user: Usuario }>('/api/setup', json(dados)),
  login: (dados: { username: string; password: string; name?: string; whatsapp?: string }) =>
    api<{ token: string; user: Usuario }>('/api/auth/login', json(dados)),
  registrarCliente: (dados: {
    name: string;
    username: string;
    password: string;
    whatsapp?: string;
  }) => api<{ token: string; user: Usuario }>('/api/auth/register-client', json(dados)),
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
  whatsapp: string;
  address: string;
  document: string;
  paymentMethod: string;
  items: { productId: number; size: string; colors: number; quantity: number }[];
  depositPercent: number;
  paidOption: string;
  dueDate: string;
  notes: string;
}

export const ordersService = {
  listar: (busca: string, status: string) => {
    const params = new URLSearchParams({ page: '1', limit: '100' });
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
};
