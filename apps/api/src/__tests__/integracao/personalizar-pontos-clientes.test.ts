import { describe, expect, it } from 'vitest';
import { criarAmbiente, type RespostaTeste } from './ajuda';

/**
 * Integração — personalização/aparência, pontos de retirada e clientes
 * (Rodada 3): config.routes.ts (14 rotas).
 *
 * Esperado vem de AGENTS.md/manual/TESTES.md: Personalizar só a
 * administradora edita (e nunca pode quebrar — REGRAS.md regra 2),
 * visitante só lê a vitrine, ponto de retirada só adm gerencia
 * (regra 29) e ficha de cliente é da equipe, com arquivado fora da
 * seleção (regras 25/32). A dúvida 7 do TESTES.md §9 (destino de
 * imagem não público) não é fixada: todo destino válido
 * (logo/banner/vitrine-*) é de leitura pública.
 */

// Resposta JSON dinâmica da API, conferida campo a campo nos expects.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambienteComEquipe() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const designer = await amb.criarPerfil(admin.token, 'designer');
  const cliente = await amb.criarPerfil(admin.token, 'cliente');
  return { amb, admin, atendente, designer, cliente };
}

/** PNG mínimo de verdade (magic bytes certos), como o aparelho enviaria. */
const pngDataUrl = (bytesExtras = 32) => {
  const bytes = Buffer.alloc(8 + bytesExtras, 7);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  return `data:image/png;base64,${bytes.toString('base64')}`;
};

describe('aparência (GET/PUT /api/appearance)', () => {
  it('visitante e logado veem a aparência com padrões, sem campo interno', async () => {
    const { amb, cliente } = await ambienteComEquipe();
    for (const token of [undefined, cliente.token]) {
      const r = await amb.chamar('GET', '/api/appearance', { token });
      expect(r.status).toBe(200);
      const aparencia = dados(r).appearance as Dados;
      expect(aparencia.corPrimaria).toMatch(/^#[0-9a-f]{6}$/i);
      expect(aparencia.vitrine).toBeTruthy();
      expect(aparencia.rodape).toBeTruthy();
      expect(aparencia.notificacoesEmailAtivas).toBe(true);
      expect(JSON.stringify(aparencia)).not.toContain('passwordHash');
    }
    // Token inválido numa rota pública é visitante, não 401.
    const invalido = await amb.chamar('GET', '/api/appearance', { token: 'token-invalido' });
    expect(invalido.status).toBe(200);
  });

  it('só adm salva; PUT parcial mantém o resto (Personalizar não quebra)', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();

    const salva = await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { corPrimaria: '#123456', bannerTitulo: 'Título teste' },
    });
    expect(salva.status).toBe(200);
    expect(dados(salva).appearance).toMatchObject({
      corPrimaria: '#123456',
      bannerTitulo: 'Título teste',
    });

    // Segundo salvamento parcial não apaga o primeiro.
    const parcial = await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { notificacoesWhatsappAtivas: false },
    });
    expect(dados(parcial).appearance).toMatchObject({
      corPrimaria: '#123456',
      bannerTitulo: 'Título teste',
      notificacoesWhatsappAtivas: false,
      notificacoesEmailAtivas: true,
    });

    const visitante = await amb.chamar('PUT', '/api/appearance', {
      corpo: { corPrimaria: '#000000' },
    });
    expect(visitante.status).toBe(401);
    expect(visitante.corpo.codigo).toBe('NAO_AUTENTICADO');
    for (const perfil of [atendente, designer, cliente]) {
      const r = await amb.chamar('PUT', '/api/appearance', {
        token: perfil.token,
        corpo: { corPrimaria: '#000000' },
      });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }

    // Inválido não apaga o que estava salvo.
    for (const corpo of [
      { corPrimaria: 'rosa' },
      { bannerAlturaPx: 50 },
      { bannerLarguraPercentual: 10 },
      { logoUrl: 'javascript:alert(1)' },
      { vitrine: { faixaAtiva: true } },
    ]) {
      const r = await amb.chamar('PUT', '/api/appearance', { token: admin.token, corpo });
      expect(r.status).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }
    const depois = await amb.chamar('GET', '/api/appearance');
    expect(dados(depois).appearance).toMatchObject({
      corPrimaria: '#123456',
      bannerTitulo: 'Título teste',
    });
  });
});

describe('imagem da aparência (/api/appearance/images/:destino)', () => {
  it('adm envia logo, visitante lê com ETag/304 e adm remove', async () => {
    const { amb, admin } = await ambienteComEquipe();

    const semImagem = await amb.chamar('GET', '/api/appearance/images/logo');
    expect(semImagem.status).toBe(404);
    expect(semImagem.corpo.codigo).toBe('IMAGEM_NAO_ENCONTRADA');

    const envio = await amb.chamar('PUT', '/api/appearance/images/logo', {
      token: admin.token,
      corpo: { dataUrl: pngDataUrl() },
    });
    expect(envio.status).toBe(200);
    expect(dados(envio).imageUrl).toMatch(/^\/api\/appearance\/images\/logo\?v=/);
    expect(dados(envio).appearance.logoUrl).toBe(dados(envio).imageUrl);

    const leitura = await amb.chamar('GET', '/api/appearance/images/logo');
    expect(leitura.status).toBe(200);
    expect(leitura.cabecalhos.get('content-type')).toBe('image/png');
    const etag = leitura.cabecalhos.get('etag');
    expect(etag).toBeTruthy();
    const cache = await amb.chamar('GET', '/api/appearance/images/logo', {
      cabecalhos: { 'If-None-Match': etag as string },
    });
    expect(cache.status).toBe(304);

    const remocao = await amb.chamar('DELETE', '/api/appearance/images/logo', {
      token: admin.token,
    });
    expect(remocao.status).toBe(200);
    expect(dados(remocao).imageUrl).toBe('');
    expect(dados(remocao).appearance.logoUrl).toBe('');
    expect((await amb.chamar('GET', '/api/appearance/images/logo')).status).toBe(404);
  });

  it('imagem da vitrine é pública e não mexe em logo/banner', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const envio = await amb.chamar('PUT', '/api/appearance/images/vitrine-banner-1', {
      token: admin.token,
      corpo: { dataUrl: pngDataUrl() },
    });
    expect(envio.status).toBe(200);
    expect(dados(envio).imageUrl).toMatch(/^\/api\/appearance\/images\/vitrine-banner-1\?v=/);
    expect(dados(envio).appearance.logoUrl).toBe('');
    expect(dados(envio).appearance.bannerImagemUrl).toBe('');
    expect((await amb.chamar('GET', '/api/appearance/images/vitrine-banner-1')).status).toBe(200);
  });

  it('só adm grava/remove; destino e imagem inválidos têm código próprio', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();

    expect(
      (await amb.chamar('PUT', '/api/appearance/images/logo', { corpo: { dataUrl: pngDataUrl() } }))
        .status,
    ).toBe(401);
    expect((await amb.chamar('DELETE', '/api/appearance/images/logo')).status).toBe(401);
    for (const perfil of [atendente, designer, cliente]) {
      const put = await amb.chamar('PUT', '/api/appearance/images/logo', {
        token: perfil.token,
        corpo: { dataUrl: pngDataUrl() },
      });
      expect(put.status).toBe(403);
      expect(put.corpo.codigo).toBe('SEM_PERMISSAO');
      const del = await amb.chamar('DELETE', '/api/appearance/images/logo', {
        token: perfil.token,
      });
      expect(del.status).toBe(403);
    }

    // Destino fora do padrão: logado recebe 404 nomeado; visitante nem
    // chega lá (não é rota pública) e recebe 401.
    for (const metodo of ['GET', 'PUT', 'DELETE'] as const) {
      const r = await amb.chamar(metodo, '/api/appearance/images/invalido', {
        token: admin.token,
        corpo: metodo === 'PUT' ? { dataUrl: pngDataUrl() } : undefined,
      });
      expect(r.status).toBe(404);
      expect(r.corpo.codigo).toBe('IMAGEM_NAO_ENCONTRADA');
    }
    expect((await amb.chamar('GET', '/api/appearance/images/invalido')).status).toBe(401);

    const casos: Array<[string, string, number]> = [
      ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'IMAGEM_TIPO_INVALIDO', 400],
      ['nao-e-data-url', 'IMAGEM_INVALIDA', 400],
      // Declarado PNG, bytes de outra coisa: o conteúdo manda.
      [`data:image/png;base64,${Buffer.from('texto puro').toString('base64')}`, 'IMAGEM_TIPO_INVALIDO',
        400,
      ],
      [pngDataUrl(181 * 1024), 'IMAGEM_MUITO_GRANDE', 413],
    ];
    for (const [dataUrl, codigo, status] of casos) {
      const r = await amb.chamar('PUT', '/api/appearance/images/logo', {
        token: admin.token,
        corpo: { dataUrl },
      });
      expect(r.status).toBe(status);
      expect(r.corpo.codigo).toBe(codigo);
    }
    const vazia = await amb.chamar('PUT', '/api/appearance/images/logo', {
      token: admin.token,
      corpo: { dataUrl: '' },
    });
    expect(vazia.status).toBe(400);
    expect(vazia.corpo.codigo).toBe('VALIDACAO');
    // Nada inválido foi gravado.
    expect((await amb.chamar('GET', '/api/appearance/images/logo')).status).toBe(404);
  });
});

describe('pontos de retirada (/api/pickup-points)', () => {
  it('visitante vê só ativos; todos=1 só vale para a adm', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const ativo = await amb.chamar('POST', '/api/pickup-points', {
      token: admin.token,
      corpo: { name: 'Balcão ativo', address: 'Rua Teste, 1' },
    });
    expect(ativo.status).toBe(201);
    expect(dados(ativo).pickupPoint).toMatchObject({ name: 'Balcão ativo', active: true });
    const inativo = await amb.chamar('POST', '/api/pickup-points', {
      token: admin.token,
      corpo: { name: 'Balcão inativo', active: false },
    });
    expect(dados(inativo).pickupPoint.active).toBe(false);

    const nomes = (r: RespostaTeste) =>
      (dados(r).pickupPoints as Dados[]).map((p) => p.name).sort();
    expect(nomes(await amb.chamar('GET', '/api/pickup-points'))).toEqual(['Balcão ativo']);
    expect(nomes(await amb.chamar('GET', '/api/pickup-points?todos=1'))).toEqual(['Balcão ativo']);
    for (const perfil of [atendente, designer, cliente]) {
      const r = await amb.chamar('GET', '/api/pickup-points?todos=1', { token: perfil.token });
      expect(nomes(r)).toEqual(['Balcão ativo']);
    }
    const completa = await amb.chamar('GET', '/api/pickup-points?todos=1', {
      token: admin.token,
    });
    expect(nomes(completa)).toEqual(['Balcão ativo', 'Balcão inativo']);
    // Token inválido é visitante: só ativos, sem 401.
    expect(
      nomes(await amb.chamar('GET', '/api/pickup-points?todos=1', { token: 'token-invalido' })),
    ).toEqual(['Balcão ativo']);
  });

  it('criar/editar/excluir é só da adm; inválido e inexistente não quebram', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const criado = await amb.chamar('POST', '/api/pickup-points', {
      token: admin.token,
      corpo: { name: 'Balcão teste' },
    });
    const id = dados(criado).pickupPoint.id as number;

    expect(
      (await amb.chamar('POST', '/api/pickup-points', { corpo: { name: 'X' } })).status,
    ).toBe(401);
    for (const perfil of [atendente, designer, cliente]) {
      for (const [metodo, caminho, corpo] of [
        ['POST', '/api/pickup-points', { name: 'X' }],
        ['PATCH', `/api/pickup-points/${id}`, { name: 'Y' }],
        ['DELETE', `/api/pickup-points/${id}`, undefined],
      ] as const) {
        const r = await amb.chamar(metodo, caminho, { token: perfil.token, corpo });
        expect(r.status).toBe(403);
        expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
      }
    }
    expect((await amb.chamar('PATCH', `/api/pickup-points/${id}`, { corpo: {} })).status).toBe(401);
    expect((await amb.chamar('DELETE', `/api/pickup-points/${id}`)).status).toBe(401);

    const invalido = await amb.chamar('POST', '/api/pickup-points', {
      token: admin.token,
      corpo: { name: '   ' },
    });
    expect(invalido.status).toBe(400);
    expect(invalido.corpo.codigo).toBe('VALIDACAO');

    const edicao = await amb.chamar('PATCH', `/api/pickup-points/${id}`, {
      token: admin.token,
      corpo: { name: 'Balcão editado', active: false },
    });
    expect(edicao.status).toBe(200);
    expect(dados(edicao).pickupPoint).toMatchObject({ name: 'Balcão editado', active: false });
    // Desativado some da vitrine pública.
    expect(dados(await amb.chamar('GET', '/api/pickup-points')).pickupPoints).toEqual([]);

    const edicaoInvalida = await amb.chamar('PATCH', `/api/pickup-points/${id}`, {
      token: admin.token,
      corpo: { name: '' },
    });
    expect(edicaoInvalida.status).toBe(400);

    for (const [metodo, corpo] of [
      ['PATCH', { name: 'Z' }],
      ['DELETE', undefined],
    ] as const) {
      const r = await amb.chamar(metodo, '/api/pickup-points/999999', {
        token: admin.token,
        corpo,
      });
      expect(r.status).toBe(404);
    }

    const exclusao = await amb.chamar('DELETE', `/api/pickup-points/${id}`, {
      token: admin.token,
    });
    expect(exclusao.status).toBe(200);
    const completa = await amb.chamar('GET', '/api/pickup-points?todos=1', {
      token: admin.token,
    });
    expect(dados(completa).pickupPoints).toEqual([]);
  });
});

describe('clientes — fichas (/api/customers)', () => {
  it('equipe cadastra/lista/edita; cliente e visitante são barrados', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();

    const fichas: Dados[] = [];
    // WhatsApp distinto por ficha: mesmo número = duplicidade (Rodada 2).
    for (const [indice, perfil] of [admin, atendente, designer].entries()) {
      const r = await amb.chamar('POST', '/api/customers', {
        token: perfil.token,
        corpo: { name: `Cliente de ${perfil.user.role}`, whatsapp: `(81) 99999-000${indice}` },
      });
      expect(r.status).toBe(201);
      fichas.push(dados(r).customer as Dados);
    }
    expect(
      (await amb.chamar('POST', '/api/customers', { corpo: { name: 'X' } })).status,
    ).toBe(401);
    const clienteCriando = await amb.chamar('POST', '/api/customers', {
      token: cliente.token,
      corpo: { name: 'Cliente tentando' },
    });
    expect(clienteCriando.status).toBe(403);
    expect(clienteCriando.corpo.codigo).toBe('SEM_PERMISSAO');
    const invalido = await amb.chamar('POST', '/api/customers', {
      token: atendente.token,
      corpo: { name: '' },
    });
    expect(invalido.status).toBe(400);
    expect(invalido.corpo.codigo).toBe('VALIDACAO');

    for (const perfil of [admin, atendente, designer]) {
      const lista = await amb.chamar('GET', '/api/customers', { token: perfil.token });
      expect(lista.status).toBe(200);
      expect(dados(lista).customers).toHaveLength(3);
    }
    expect((await amb.chamar('GET', '/api/customers')).status).toBe(401);
    expect((await amb.chamar('GET', '/api/customers', { token: cliente.token })).status).toBe(403);

    const detalhe = await amb.chamar('GET', `/api/customers/${fichas[0].id}`, {
      token: atendente.token,
    });
    expect(detalhe.status).toBe(200);
    expect(dados(detalhe).customer).toMatchObject({ id: fichas[0].id, pedidos: [] });
    expect((await amb.chamar('GET', `/api/customers/${fichas[0].id}`)).status).toBe(401);
    // Nem o próprio cliente da ficha lê o detalhe: é tela da equipe.
    expect(
      (await amb.chamar('GET', `/api/customers/${fichas[0].id}`, { token: cliente.token }))
        .status,
    ).toBe(403);
    expect(
      (await amb.chamar('GET', '/api/customers/999999', { token: admin.token })).status,
    ).toBe(404);

    const edicao = await amb.chamar('PATCH', `/api/customers/${fichas[0].id}`, {
      token: designer.token,
      corpo: { address: 'Rua Editada, 2' },
    });
    expect(edicao.status).toBe(200);
    expect(dados(edicao).customer.address).toBe('Rua Editada, 2');
    expect(
      (await amb.chamar('PATCH', `/api/customers/${fichas[0].id}`, { corpo: {} })).status,
    ).toBe(401);
    expect(
      (
        await amb.chamar('PATCH', `/api/customers/${fichas[0].id}`, {
          token: cliente.token,
          corpo: { address: 'Rua do cliente' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await amb.chamar('PATCH', '/api/customers/999999', {
          token: admin.token,
          corpo: { address: 'X' },
        })
      ).status,
    ).toBe(404);
    const edicaoInvalida = await amb.chamar('PATCH', `/api/customers/${fichas[0].id}`, {
      token: admin.token,
      corpo: { birthDate: 'ontem' },
    });
    expect(edicaoInvalida.status).toBe(400);
    expect(edicaoInvalida.corpo.codigo).toBe('VALIDACAO');
  });

  it('ficha de funcionário não aparece; arquivada sai da seleção e adm reativa', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    const criada = await amb.chamar('POST', '/api/customers', {
      token: admin.token,
      corpo: { name: 'Cliente arquivável' },
    });
    const ficha = dados(criada).customer as Dados;

    // Ficha ligada a conta de funcionário (dado legado) fica fora da lista.
    amb.db.executarScript(
      `INSERT INTO customers (user_id, name, whatsapp, address, document, created_at, updated_at)
       VALUES (${Number(atendente.user.id)}, 'Funcionário disfarçado', '', '', '', '2026-12-14', '2026-12-14')`,
    );
    let lista = await amb.chamar('GET', '/api/customers', { token: admin.token });
    expect((dados(lista).customers as Dados[]).map((c) => c.name)).toEqual([
      'Cliente arquivável',
    ]);

    // Arquiva como a exclusão de conta faz (manual §32).
    amb.db.executarScript(
      `UPDATE customers SET archived_at = '2026-12-14T00:00:00.000Z' WHERE id = ${ficha.id}`,
    );
    lista = await amb.chamar('GET', '/api/customers', { token: admin.token });
    expect(dados(lista).customers[0]).toMatchObject({ id: ficha.id, arquivado: true });
    const selecionaveis = await amb.chamar('GET', '/api/customers?selecionavel=1', {
      token: atendente.token,
    });
    expect(dados(selecionaveis).customers).toEqual([]);

    expect(
      (await amb.chamar('POST', `/api/customers/${ficha.id}/reativar`)).status,
    ).toBe(401);
    for (const perfil of [atendente, designer, cliente]) {
      const r = await amb.chamar('POST', `/api/customers/${ficha.id}/reativar`, {
        token: perfil.token,
      });
      expect(r.status).toBe(403);
      expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
    }
    expect(
      (await amb.chamar('POST', '/api/customers/999999/reativar', { token: admin.token }))
        .status,
    ).toBe(404);

    const reativada = await amb.chamar('POST', `/api/customers/${ficha.id}/reativar`, {
      token: admin.token,
    });
    expect(reativada.status).toBe(200);
    expect(dados(reativada).customer).toMatchObject({ id: ficha.id, arquivado: false });
    const depois = await amb.chamar('GET', '/api/customers?selecionavel=1', {
      token: admin.token,
    });
    expect(dados(depois).customers).toHaveLength(1);
  });
});
