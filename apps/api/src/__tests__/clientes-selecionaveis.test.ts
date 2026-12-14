import { describe, expect, it } from 'vitest';
import { ConfigService } from '../services/config.service';
import type { TokenPayload } from '../security/auth';

/**
 * Bug relatado pela Suelen (manual §32): em Registrar pedido, a lista
 * "Cliente já cadastrado" mostrava clientes já excluídos do sistema.
 * Causa: a exclusão segura preserva a ficha (histórico) com user_id
 * nulo — igual a um cliente de balcão sem conta — e a lista não tinha
 * como distinguir. Correção: ficha de conta excluída ganha
 * `archived_at` e a seleção (somenteSelecionaveis) só traz ativos.
 */
const admin: TokenPayload = { sub: 1, name: 'Adm', role: 'admin', canDelete: true, exp: 0 };

function montarServico() {
  const fichas = [
    {
      id: 1,
      userId: 10,
      name: 'Cliente Conta',
      whatsapp: '',
      address: '',
      document: '',
      archivedAt: null,
    },
    {
      id: 2,
      userId: null,
      name: 'Cliente Balcão',
      whatsapp: '',
      address: '',
      document: '',
      archivedAt: null,
    },
    {
      id: 3,
      userId: null,
      name: 'Cliente Excluído',
      whatsapp: '',
      address: '',
      document: '',
      archivedAt: '2026-12-14T00:00:00.000Z',
    },
  ];
  const config = {
    listarClientes: async () => fichas,
    buscarCliente: async (id: number) => fichas.find((f) => f.id === id),
    atualizarCliente: async (id: number, dados: Record<string, unknown>) => {
      const ficha = fichas.find((f) => f.id === id)!;
      Object.assign(ficha, dados);
      return ficha;
    },
  };
  const orders = { agregacaoPorCliente: async () => [] };
  const users = { listar: async () => [{ id: 10, role: 'cliente' }] };
  return new ConfigService(config as never, orders as never, undefined, users as never);
}

describe('clientes selecionáveis p/ novo pedido (bug: excluído na lista)', () => {
  it('seleção não mostra ficha arquivada de conta excluída', async () => {
    const lista = await montarServico().clientes(admin, { somenteSelecionaveis: true });
    expect(lista.map((c) => c.name).sort()).toEqual(['Cliente Balcão', 'Cliente Conta']);
    expect(lista.map((c) => c.name)).not.toContain('Cliente Excluído');
  });

  it('lista de Clientes mantém a ficha histórica, sinalizada como arquivada', async () => {
    const lista = await montarServico().clientes(admin);
    const excluido = lista.find((c) => c.name === 'Cliente Excluído');
    expect(excluido).toBeTruthy();
    expect(excluido?.arquivado).toBe(true);
    expect(lista.find((c) => c.name === 'Cliente Balcão')?.arquivado).toBe(false);
  });

  it('só a adm reativa a ficha arquivada, que volta à seleção', async () => {
    const servico = montarServico();
    const atendente: TokenPayload = {
      sub: 2,
      name: 'Atendente',
      role: 'atendente',
      canDelete: false,
      exp: 0,
    };
    await expect(servico.reativarCliente(atendente, 3)).rejects.toThrow();
    const reativado = await servico.reativarCliente(admin, 3);
    expect(reativado.arquivado).toBe(false);
    const lista = await servico.clientes(admin, { somenteSelecionaveis: true });
    expect(lista.map((c) => c.name)).toContain('Cliente Excluído');
  });
});
