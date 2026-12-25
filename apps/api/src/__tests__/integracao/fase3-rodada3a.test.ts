import { describe, expect, it } from 'vitest';
import { CHAVES_PERMISSAO, PERMISSOES_EQUIPE_PADRAO } from '@cardgraf/regras/permissoes';
import { criarAmbiente, type RespostaTeste } from './ajuda';
import { PERMISSAO_POR_ROTA } from './permissoes-rotas';
import { TODAS_ROTAS_API } from './rotas';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

describe('Fase 3 Rodada 3A — matriz de rotas', () => {
  it('toda rota tem permissão ou regra fixa; rota sem mapa falha', () => {
    const inventario = TODAS_ROTAS_API.map((rota) => `${rota.metodo} ${rota.rota}`).sort();
    expect(inventario).toHaveLength(92);
    expect(Object.keys(PERMISSAO_POR_ROTA).sort()).toEqual(inventario);
  });
});

describe('Fase 3 Rodada 3A — seed e equivalência inicial', () => {
  it('perfis nascem iguais ao comportamento anterior e canDelete migra individual', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente', { canDelete: true });
    const designer = await amb.criarPerfil(admin.token, 'designer');
    const cliente = await amb.criarPerfil(admin.token, 'cliente');

    const perfis = dados(await amb.chamar('GET', '/api/access-profiles', { token: admin.token }))
      .profiles as Dados[];
    expect(perfis.map((p) => [p.systemKey, p.permissions.length])).toEqual([
      ['admin', CHAVES_PERMISSAO.length],
      ['atendente', PERMISSOES_EQUIPE_PADRAO.length],
      ['designer', PERMISSOES_EQUIPE_PADRAO.length],
      ['cliente', 0],
    ]);
    expect(perfis[1].permissions).toEqual(perfis[2].permissions);

    const usuarios = dados(await amb.chamar('GET', '/api/users', { token: admin.token }))
      .users as Dados[];
    const porId = new Map(usuarios.map((u) => [u.id, u]));
    expect(porId.get(admin.user.id)).toMatchObject({
      isPrimaryAdmin: true,
      accessProfileName: 'Administradora',
    });
    expect(porId.get(atendente.user.id)?.permissions).toContain('pedidos.excluir_cancelado');
    expect(porId.get(designer.user.id)?.permissions).not.toContain('pedidos.excluir_cancelado');
    expect(porId.get(cliente.user.id)?.permissions).toEqual([]);

    // Equivalência: equipe vê pedidos/clientes/resumo; não gerencia
    // usuários, produtos, acabamentos nem recuperação.
    for (const pessoa of [atendente, designer]) {
      expect((await amb.chamar('GET', '/api/orders', { token: pessoa.token })).status).toBe(200);
      expect((await amb.chamar('GET', '/api/customers', { token: pessoa.token })).status).toBe(200);
      expect((await amb.chamar('GET', '/api/summary', { token: pessoa.token })).status).toBe(200);
      expect((await amb.chamar('GET', '/api/users', { token: pessoa.token })).status).toBe(403);
      expect(
        (await amb.chamar('GET', '/api/access-profiles', { token: pessoa.token })).status,
      ).toBe(403);
      expect(
        (
          await amb.chamar('POST', '/api/products', {
            token: pessoa.token,
            corpo: { name: 'Não pode', basePriceCents: 100 },
          })
        ).status,
      ).toBe(403);
      expect((await amb.chamar('GET', '/api/finishes', { token: pessoa.token })).status).toBe(403);
      expect(
        (await amb.chamar('GET', '/api/recovery-settings', { token: pessoa.token })).status,
      ).toBe(403);
    }
    expect((await amb.chamar('GET', '/api/orders', { token: cliente.token })).status).toBe(200);
    expect((await amb.chamar('GET', '/api/summary', { token: cliente.token })).status).toBe(403);
    expect((await amb.chamar('GET', '/api/products')).status).toBe(200);
    expect((await amb.chamar('GET', '/api/users')).status).toBe(401);
  });
});

describe('Fase 3 Rodada 3A — perfil personalizado', () => {
  it('libera preço, barra resumo/geral e tirar permissão vale com token antigo', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const atendente = await amb.criarPerfil(admin.token, 'atendente');
    const produto = dados(
      await amb.chamar('POST', '/api/products', {
        token: admin.token,
        corpo: { name: 'Cartão 3A', basePriceCents: 10000, productionDays: 3 },
      }),
    ).product as Dados;

    const criado = await amb.chamar('POST', '/api/access-profiles', {
      token: admin.token,
      corpo: { name: 'Só preços', description: 'Teste', cloneFromId: 2 },
    });
    expect(criado.status).toBe(201);
    const perfil = dados(criado).profile as Dados;
    const permissoes = (perfil.permissions as string[]).filter(
      (chave) => chave !== 'resumo.ver',
    );
    permissoes.push('produtos.precos', 'pessoas.gerenciar_permissoes');
    const editado = await amb.chamar('PATCH', `/api/access-profiles/${perfil.id}`, {
      token: admin.token,
      corpo: { permissions: permissoes },
    });
    expect(editado.status).toBe(200);
    expect(
      (
        await amb.chamar('PATCH', `/api/users/${atendente.user.id}`, {
          token: admin.token,
          corpo: { accessProfileId: perfil.id },
        })
      ).status,
    ).toBe(200);

    // Token antigo, permissão nova do banco.
    expect((await amb.chamar('GET', '/api/summary', { token: atendente.token })).status).toBe(403);
    expect(
      (
        await amb.chamar('PATCH', `/api/products/${produto.id}`, {
          token: atendente.token,
          corpo: { basePriceCents: 11000 },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await amb.chamar('PATCH', `/api/products/${produto.id}`, {
          token: atendente.token,
          corpo: { name: 'Nome sem permissão' },
        })
      ).status,
    ).toBe(403);
    // Sensível gravada no perfil não delega para atendente.
    expect(
      (await amb.chamar('GET', '/api/access-profiles', { token: atendente.token })).status,
    ).toBe(403);

    const semClientes = permissoes.filter((chave) => chave !== 'clientes.ver');
    await amb.chamar('PATCH', `/api/access-profiles/${perfil.id}`, {
      token: admin.token,
      corpo: { permissions: semClientes },
    });
    expect(
      (await amb.chamar('GET', '/api/customers', { token: atendente.token })).status,
    ).toBe(403);

    const historico = dados(
      await amb.chamar('GET', '/api/access-profiles/audit', { token: admin.token }),
    ).audit as Dados[];
    expect(historico.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(historico)).not.toContain('senha-falsa');
  });
});

describe('Fase 3 Rodada 3A — anti-lockout', () => {
  it('administradora principal não é excluída, rebaixada nem perde controle', async () => {
    const amb = criarAmbiente();
    const admin = await amb.criarAdmin();
    const outra = await amb.criarPerfil(admin.token, 'admin');

    expect(
      (await amb.chamar('DELETE', `/api/users/${admin.user.id}`, { token: outra.token })).status,
    ).toBe(403);
    expect(
      (
        await amb.chamar('PATCH', `/api/users/${admin.user.id}`, {
          token: outra.token,
          corpo: { role: 'atendente' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await amb.chamar('PATCH', `/api/users/${admin.user.id}`, {
          token: outra.token,
          corpo: { accessProfileId: 2 },
        })
      ).status,
    ).toBe(403);
    // Cliente fixo não vira perfil de equipe.
    expect(
      (
        await amb.chamar('PATCH', '/api/access-profiles/4', {
          token: admin.token,
          corpo: { permissions: ['pedidos.ver_todos'] },
        })
      ).status,
    ).toBe(400);
    // Mesmo editando o perfil Administradora, a principal continua no controle.
    const semGerenciar = CHAVES_PERMISSAO.filter(
      (chave) => chave !== 'pessoas.gerenciar_permissoes',
    );
    expect(
      (
        await amb.chamar('PATCH', '/api/access-profiles/1', {
          token: admin.token,
          corpo: { permissions: semGerenciar },
        })
      ).status,
    ).toBe(200);
    expect(
      (await amb.chamar('GET', '/api/access-profiles', { token: admin.token })).status,
    ).toBe(200);
  });
});
