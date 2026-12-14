import { describe, expect, it } from 'vitest';
import { ConfigService } from '../services/config.service';
import type { TokenPayload } from '../security/auth';

const usuario = (role: TokenPayload['role']): TokenPayload => ({
  sub: 1,
  name: 'Teste',
  role,
  canDelete: false,
  exp: 0,
});

/** Repositório em memória só com os métodos de pontos de retirada. */
function servicoComPontos() {
  const pontos: Array<Record<string, unknown>> = [];
  let proximoId = 1;
  const config = {
    async listarPontosRetirada() {
      return pontos;
    },
    async criarPontoRetirada(dados: Record<string, unknown>) {
      const novo = { id: proximoId++, ...dados };
      pontos.push(novo);
      return novo;
    },
    async atualizarPontoRetirada(id: number, dados: Record<string, unknown>) {
      const ponto = pontos.find((p) => p.id === id);
      if (!ponto) return undefined;
      Object.assign(ponto, dados);
      return ponto;
    },
    async buscarPontoRetirada(id: number) {
      return pontos.find((p) => p.id === id);
    },
    async excluirPontoRetirada(id: number) {
      const indice = pontos.findIndex((p) => p.id === id);
      if (indice >= 0) pontos.splice(indice, 1);
    },
  };
  return {
    pontos,
    servico: new ConfigService(config as never, {} as never),
  };
}

describe('pontos de retirada: só a administradora cria/edita/remove/desativa', () => {
  it('adm cria, edita endereço, desativa e exclui', async () => {
    const { servico, pontos } = servicoComPontos();
    const adm = usuario('admin');
    const criado = await servico.criarPontoRetirada(adm, {
      name: 'Retirada no Pina',
      address: 'Rua Antiga, 10',
      notes: 'seg a sex',
    });
    expect(criado.active).toBe(true);

    const editado = await servico.atualizarPontoRetirada(adm, criado.id, {
      address: 'Rua Nova, 200, Pina, Recife/PE',
      notes: 'seg a sáb, 9h às 17h',
    });
    expect(editado.address).toBe('Rua Nova, 200, Pina, Recife/PE');
    expect(editado.notes).toBe('seg a sáb, 9h às 17h');

    const desativado = await servico.atualizarPontoRetirada(adm, criado.id, { active: false });
    expect(desativado.active).toBe(false);
    // Cliente só vê ativos; adm vê todos.
    expect(await servico.listarPontosRetirada(true)).toHaveLength(0);
    expect(await servico.listarPontosRetirada(false)).toHaveLength(1);

    await servico.excluirPontoRetirada(adm, criado.id);
    expect(pontos).toHaveLength(0);
  });

  it.each(['atendente', 'designer', 'cliente'] as const)(
    '%s não cria, edita, desativa nem exclui ponto de retirada',
    async (role) => {
      const { servico } = servicoComPontos();
      const criado = await servico.criarPontoRetirada(usuario('admin'), {
        name: 'Balcão',
        address: 'Rua A, 1',
        notes: '',
      });
      const naoAdmin = usuario(role);
      await expect(
        servico.criarPontoRetirada(naoAdmin, { name: 'Outro', address: 'Rua B, 2', notes: '' }),
      ).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO' });
      await expect(
        servico.atualizarPontoRetirada(naoAdmin, criado.id, { address: 'Rua C, 3' }),
      ).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO' });
      await expect(
        servico.atualizarPontoRetirada(naoAdmin, criado.id, { active: false }),
      ).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO' });
      await expect(servico.excluirPontoRetirada(naoAdmin, criado.id)).rejects.toMatchObject({
        codigo: 'SEM_PERMISSAO',
      });
      // Mas continua vendo/selecionando os pontos ativos.
      expect(await servico.listarPontosRetirada(true)).toHaveLength(1);
    },
  );
});
