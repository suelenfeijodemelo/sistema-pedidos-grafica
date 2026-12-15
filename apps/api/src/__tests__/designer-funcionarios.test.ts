import { describe, expect, it } from 'vitest';
import {
  ehEquipe,
  ehFuncionario,
  grupoDoPerfil,
  podeAcessarPedido,
  podeExcluirPedido,
  podeGerenciarPerfis,
  podeGerenciarProdutos,
  rotuloPerfil,
} from '../domain/permissions';
import { destinatariosDoPedido, destinatariosEquipe } from '../domain/notifications';
import { criarUsuarioSchema, perfilDto } from '../dto/users.dto';
import { UsersService } from '../services/users.service';
import { ConfigService } from '../services/config.service';
import type { TokenPayload } from '../security/auth';

const usuario = (role: TokenPayload['role'], canDelete = false, sub = 1): TokenPayload => ({
  sub,
  name: 'Teste',
  role,
  canDelete,
  exp: 0,
});

describe('perfil designer gráfico = permissões do atendente', () => {
  it('designer é funcionário/equipe, cliente não', () => {
    expect(ehFuncionario('designer')).toBe(true);
    expect(ehFuncionario('atendente')).toBe(true);
    expect(ehFuncionario('admin')).toBe(true);
    expect(ehFuncionario('cliente')).toBe(false);
    expect(grupoDoPerfil('designer')).toBe('funcionario');
    expect(grupoDoPerfil('cliente')).toBe('cliente');
    expect(rotuloPerfil('designer')).toBe('Designer gráfico');
    expect(ehEquipe(usuario('designer'))).toBe(true);
    expect(ehEquipe(usuario('cliente'))).toBe(false);
  });

  it('designer acessa pedidos como atendente, sem virar admin', () => {
    expect(podeAcessarPedido(usuario('designer'), { clientUserId: 99 })).toBe(true);
    expect(podeGerenciarProdutos(usuario('designer'))).toBe(false);
    expect(podeGerenciarPerfis(usuario('designer'))).toBe(false);
  });

  it('excluir pedido: designer com permissão só cancelado, igual ao atendente', () => {
    const cancelado = { status: 'cancelado', customStatusId: null };
    const producao = { status: 'em_producao', customStatusId: null };
    expect(podeExcluirPedido(usuario('designer', true), cancelado)).toBe(true);
    expect(podeExcluirPedido(usuario('designer', true), producao)).toBe(false);
    expect(podeExcluirPedido(usuario('designer', false), cancelado)).toBe(false);
  });

  it('DTO aceita designer e perfilDto separa grupo/rótulo', () => {
    const dto = criarUsuarioSchema.parse({
      name: 'Desenho',
      username: 'desenho',
      email: 'desenho@exemplo.com',
      password: '123456',
      role: 'designer',
      canDelete: true,
    });
    expect(dto.role).toBe('designer');
    const perfil = perfilDto({
      id: 7,
      name: 'Desenho',
      username: 'desenho',
      role: 'designer',
      canDelete: 1,
      createdAt: '2026-12-13T00:00:00.000Z',
    });
    expect(perfil.grupo).toBe('funcionario');
    expect(perfil.rotuloPerfil).toBe('Designer gráfico');
  });

  it('notificações de pedido/equipe incluem designer, não outro cliente', () => {
    const usuarios = [
      { id: 1, role: 'admin' },
      { id: 2, role: 'atendente' },
      { id: 3, role: 'designer' },
      { id: 4, role: 'cliente' },
      { id: 5, role: 'cliente' },
    ];
    const pedido = { id: 10, code: 'CG-0010', clientUserId: 4, attendantId: null };
    expect(destinatariosDoPedido(usuarios, pedido, 4).sort()).toEqual([1, 2, 3]);
    expect(destinatariosEquipe(usuarios, 1).sort()).toEqual([2, 3]);
  });
});

describe('separação funcionários × clientes nos serviços', () => {
  it('adm cria designer com canDelete; cliente criado não exclui', async () => {
    const criados: Record<string, unknown>[] = [];
    const repo = {
      buscarPorUsername: async () => undefined,
      buscarPorEmail: async () => undefined,
      criar: async (dados: Record<string, unknown>) => {
        criados.push(dados);
        return { id: criados.length, createdAt: '2026-12-13', ...dados };
      },
      buscarPorId: async (id: number) => ({ id, createdAt: '2026-12-13', ...criados[id - 1] }),
      registrarAuditoria: async () => undefined,
    };
    const servico = new UsersService(repo as never);
    const designer = await servico.criar(usuario('admin'), {
      name: 'Desenho',
      username: 'desenho',
      email: 'desenho@exemplo.com',
      password: '123456',
      role: 'designer',
      canDelete: true,
    });
    expect(designer.grupo).toBe('funcionario');
    expect(designer.canDelete).toBe(true);
    const cliente = await servico.criar(usuario('admin'), {
      name: 'Compra',
      username: 'compra',
      email: 'compra@exemplo.com',
      password: '123456',
      role: 'cliente',
      canDelete: true,
    });
    expect(cliente.grupo).toBe('cliente');
    expect(cliente.canDelete).toBe(false);
  });

  it('designer NÃO edita e-mail de cliente (só a adm altera e-mail)', async () => {
    const existente = {
      id: 4,
      name: 'Compra',
      username: 'compra',
      email: 'antes@exemplo.com',
      emailVerifiedAt: null,
      role: 'cliente',
      canDelete: 0,
      sessionVersion: 0,
    };
    let atualizado: Record<string, unknown> | undefined;
    const repo = {
      buscarPorId: async () => existente,
      buscarPorEmail: async () => undefined,
      atualizar: async (_id: number, dados: Record<string, unknown>) => {
        atualizado = dados;
      },
      registrarAuditoria: async () => undefined,
    };
    const servico = new UsersService(repo as never);
    await expect(
      servico.atualizar(usuario('designer', false, 3), 4, { email: 'novo@exemplo.com' }),
    ).rejects.toMatchObject({ codigo: 'EMAIL_SOMENTE_ADMIN', httpStatus: 403 });
    expect(atualizado).toBeUndefined();
    await expect(
      servico.atualizar(usuario('designer', false, 3), 4, { name: 'Outro nome' }),
    ).rejects.toThrow();
  });

  it('lista de clientes não mistura ficha ligada a funcionário', async () => {
    const config = {
      listarClientes: async () => [
        { id: 1, userId: 3, name: 'Designer', whatsapp: '', address: '', document: '' },
        { id: 2, userId: 4, name: 'Cliente Conta', whatsapp: '', address: '', document: '' },
        { id: 3, userId: null, name: 'Cliente Balcão', whatsapp: '', address: '', document: '' },
      ],
    };
    const orders = { agregacaoPorCliente: async () => [] };
    const users = {
      listar: async () => [
        { id: 3, role: 'designer' },
        { id: 4, role: 'cliente' },
      ],
    };
    const servico = new ConfigService(config as never, orders as never, undefined, users as never);
    const lista = await servico.clientes(usuario('designer', false, 3));
    expect(lista.map((c) => c.name)).toEqual(['Cliente Conta', 'Cliente Balcão']);
    await expect(servico.clientes(usuario('cliente', false, 4))).rejects.toThrow();
  });
});
