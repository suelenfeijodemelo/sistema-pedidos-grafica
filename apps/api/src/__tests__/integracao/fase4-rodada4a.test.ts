import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 4, Rodada 4A (manual §66): editor visual do
 * Personalizar com rascunho × publicado e histórico das últimas 20
 * versões. Esperado vem das decisões A da Suelen: clicar na área da
 * prévia, rascunho + publicar com confirmação por área, histórico de
 * 20. Rascunho nunca vaza para visitante/cliente; avisos, recuperação
 * e pontos são operação fora do rascunho.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;
const dados = (r: RespostaTeste): Dados => (r.corpo.data ?? {}) as Dados;

async function ambienteComEquipe() {
  const amb = criarAmbiente();
  const admin = await amb.criarAdmin();
  const atendente = await amb.criarPerfil(admin.token, 'atendente');
  const cliente = await amb.criarPerfil(admin.token, 'cliente');
  return { amb, admin, atendente, cliente };
}

async function aparenciaPublica(amb: AmbienteTeste): Promise<Dados> {
  const r = await amb.chamar('GET', '/api/appearance');
  expect(r.status).toBe(200);
  return dados(r).appearance as Dados;
}

const pngDataUrl = (preenchimento: number) => {
  const bytes = Buffer.alloc(64, preenchimento);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  return `data:image/png;base64,${bytes.toString('base64')}`;
};

describe('editor visual — rascunho, publicação e histórico (4A)', () => {
  it('rascunho não vaza, publicar mostra áreas alteradas e voltar versão restaura', async () => {
    const { amb, admin, atendente, cliente } = await ambienteComEquipe();
    const base = await aparenciaPublica(amb);

    // Sem permissão: atendente/cliente não abrem o editor nem o rascunho.
    for (const pessoa of [atendente, cliente]) {
      expect((await amb.chamar('GET', '/api/appearance/editor', { token: pessoa.token })).status).toBe(403);
      expect((await amb.chamar('PUT', '/api/appearance/draft', { token: pessoa.token, corpo: { appearance: base } })).status).toBe(403);
      expect((await amb.chamar('POST', '/api/appearance/draft/publish', { token: pessoa.token, corpo: {} })).status).toBe(403);
      expect((await amb.chamar('GET', '/api/appearance/versions', { token: pessoa.token })).status).toBe(403);
    }
    expect((await amb.chamar('GET', '/api/appearance/editor')).status).toBe(401);
    // Publicar sem rascunho: erro claro, nada muda.
    const semRascunho = await amb.chamar('POST', '/api/appearance/draft/publish', {
      token: admin.token,
      corpo: {},
    });
    expect(semRascunho.status).toBe(409);
    expect(semRascunho.corpo.codigo).toBe('APARENCIA_SEM_RASCUNHO');

    const rascunho = {
      ...base,
      aviso: 'Aviso só do rascunho',
      bannerTitulo: 'Banner do rascunho',
      corPrimaria: '#123456',
      rodape: { ...base.rodape, nomeMarca: 'Marca do rascunho' },
    };
    const salvo = await amb.chamar('PUT', '/api/appearance/draft', {
      token: admin.token,
      corpo: { appearance: rascunho },
    });
    expect(salvo.status).toBe(200);
    const alteradas = (dados(salvo).alteracoes as Dados[])
      .filter((item) => item.alterada)
      .map((item) => item.area);
    expect(alteradas).toEqual(expect.arrayContaining(['topo', 'banner', 'tema', 'rodape']));

    // Visitante e cliente continuam vendo o publicado.
    const publica = await aparenciaPublica(amb);
    expect(publica.aviso).toBe(base.aviso);
    expect(publica.bannerTitulo).toBe(base.bannerTitulo);
    expect(JSON.stringify(publica)).not.toContain('rascunho');

    const publicado = await amb.chamar('POST', '/api/appearance/draft/publish', {
      token: admin.token,
      corpo: {},
    });
    expect(publicado.status).toBe(200);
    expect(dados(publicado).draft).toBeNull();
    const depois = await aparenciaPublica(amb);
    expect(depois.aviso).toBe('Aviso só do rascunho');
    expect(depois.rodape.nomeMarca).toBe('Marca do rascunho');

    // Histórico: versão anterior + publicação; atual marcada.
    const versoes = dados(publicado).versions as Dados[];
    expect(versoes.length).toBeGreaterThanOrEqual(2);
    expect(versoes[0]).toMatchObject({ origin: 'publicacao', atual: true });
    const anterior = versoes.find((v) => v.origin === 'anterior_publicacao') as Dados;
    expect(anterior).toBeTruthy();

    // Voltar exige site.restaurar_padrao: atendente não volta.
    expect(
      (await amb.chamar('POST', `/api/appearance/versions/${anterior.id}/restore`, {
        token: atendente.token,
        corpo: {},
      })).status,
    ).toBe(403);
    const volta = await amb.chamar('POST', `/api/appearance/versions/${anterior.id}/restore`, {
      token: admin.token,
      corpo: {},
    });
    expect(volta.status).toBe(200);
    expect((await aparenciaPublica(amb)).aviso).toBe(base.aviso);
    expect((dados(volta).versions as Dados[])[0]).toMatchObject({ origin: 'volta_versao', atual: true });
    // Versão inexistente: 404 claro.
    const inexistente = await amb.chamar('POST', '/api/appearance/versions/999999/restore', {
      token: admin.token,
      corpo: {},
    });
    expect(inexistente.status).toBe(404);
    expect(inexistente.corpo.codigo).toBe('APARENCIA_VERSAO_NAO_ENCONTRADA');
  });

  it('descartar volta ao publicado; avisos/pontos/recuperação ficam fora do rascunho', async () => {
    const { amb, admin } = await ambienteComEquipe();
    await amb.chamar('POST', '/api/pickup-points', {
      token: admin.token,
      corpo: { name: 'Balcão 4A', address: 'Rua Teste, 4' },
    });
    const base = await aparenciaPublica(amb);
    await amb.chamar('PUT', '/api/appearance/draft', {
      token: admin.token,
      corpo: { appearance: { ...base, aviso: 'Não vai publicar', notificacoesEmailAtivas: false } },
    });
    // Avisos salvam direto sem apagar o rascunho nem criar versão.
    const avisos = await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { notificacoesEmailAtivas: false },
    });
    expect(avisos.status).toBe(200);
    const editor = dados(await amb.chamar('GET', '/api/appearance/editor', { token: admin.token }));
    expect(editor.draft.appearance.aviso).toBe('Não vai publicar');
    expect(editor.versions).toEqual([]);
    expect(editor.published.notificacoesEmailAtivas).toBe(false);

    const descartado = await amb.chamar('DELETE', '/api/appearance/draft', { token: admin.token });
    expect(descartado.status).toBe(200);
    expect(dados(descartado).draft).toBeNull();
    const publica = await aparenciaPublica(amb);
    expect(publica.aviso).toBe(base.aviso);
    expect(publica.notificacoesEmailAtivas).toBe(false);
    const pontos = dados(await amb.chamar('GET', '/api/pickup-points')).pickupPoints as Dados[];
    expect(pontos.map((p) => p.name)).toContain('Balcão 4A');
    const recuperacao = dados(
      await amb.chamar('GET', '/api/recovery-settings', { token: admin.token }),
    ).recovery as Dados;
    expect(recuperacao.enabled).toBe(true);
  });

  it('imagem do rascunho só aparece com token de prévia e publica com URL pública', async () => {
    const { amb, admin } = await ambienteComEquipe();
    // Logo publicada primeiro (caminho legado continua valendo).
    const logoPublica = await amb.chamar('PUT', '/api/appearance/images/logo', {
      token: admin.token,
      corpo: { dataUrl: pngDataUrl(1) },
    });
    expect(logoPublica.status).toBe(200);
    const urlPublicaAntiga = dados(logoPublica).imageUrl as string;
    expect((await aparenciaPublica(amb)).logoUrl).toBe(urlPublicaAntiga);

    const envio = await amb.chamar('PUT', '/api/appearance/images/logo', {
      token: admin.token,
      corpo: { dataUrl: pngDataUrl(2), rascunho: true },
    });
    expect(envio.status).toBe(200);
    const urlPrevia = dados(envio).imageUrl as string;
    expect(urlPrevia).toMatch(/^\/api\/appearance\/draft\/images\/logo\?v=[a-z0-9]+&preview=[a-f0-9]{32}$/);
    // Publicado não mudou; prévia sem token não entrega.
    expect((await aparenciaPublica(amb)).logoUrl).toBe(urlPublicaAntiga);
    expect((await amb.chamar('GET', '/api/appearance/draft/images/logo')).status).toBe(404);
    expect((await amb.chamar('GET', urlPrevia.replace(/preview=[a-f0-9]+/, 'preview=errado'))).status).toBe(404);
    const previa = await amb.chamar('GET', urlPrevia);
    expect(previa.status).toBe(200);
    expect(previa.cabecalhos.get('content-type')).toContain('image/png');

    // Salvar rascunho com a URL de prévia e publicar: vira URL pública.
    const editor = dados(await amb.chamar('GET', '/api/appearance/editor', { token: admin.token }));
    expect(editor.draft.appearance.logoUrl).toBe(urlPrevia);
    const publicado = await amb.chamar('POST', '/api/appearance/draft/publish', {
      token: admin.token,
      corpo: {},
    });
    expect(publicado.status).toBe(200);
    const logoNova = (await aparenciaPublica(amb)).logoUrl as string;
    expect(logoNova).toMatch(/^\/api\/appearance\/images\/logo\?v=/);
    expect(logoNova).not.toBe(urlPublicaAntiga);
    expect((await amb.chamar('GET', logoNova)).status).toBe(200);
    // Token de prévia não vale mais depois de publicar.
    expect((await amb.chamar('GET', urlPrevia)).status).toBe(404);

    // Voltar à versão anterior restaura a logo antiga.
    const versoes = dados(publicado).versions as Dados[];
    const anterior = versoes.find((v) => !v.atual) as Dados;
    const volta = await amb.chamar('POST', `/api/appearance/versions/${anterior.id}/restore`, {
      token: admin.token,
      corpo: {},
    });
    expect(volta.status).toBe(200);
    expect((await aparenciaPublica(amb)).logoUrl).toBe(urlPublicaAntiga);
    expect((await amb.chamar('GET', urlPublicaAntiga)).status).toBe(200);
  });

  it('histórico guarda só as últimas 20 versões publicadas', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const base = await aparenciaPublica(amb);
    for (let i = 0; i < 24; i += 1) {
      const cor = i % 2 === 0 ? '#111111' : '#222222';
      const salvo = await amb.chamar('PUT', '/api/appearance/draft', {
        token: admin.token,
        corpo: { appearance: { ...base, corPrimaria: cor, aviso: `Versão ${i}` } },
      });
      expect(salvo.status).toBe(200);
      const publicado = await amb.chamar('POST', '/api/appearance/draft/publish', {
        token: admin.token,
        corpo: {},
      });
      expect(publicado.status).toBe(200);
    }
    const versoes = dados(
      await amb.chamar('GET', '/api/appearance/versions', { token: admin.token }),
    ).versions as Dados[];
    expect(versoes).toHaveLength(20);
    expect(versoes[0].atual).toBe(true);
    const linhas = await amb.consultar(
      "SELECT COUNT(*) AS total FROM appearance_versions WHERE kind = 'published'",
    );
    expect(Number(linhas[0].total)).toBe(20);
  });

  it('perfil personalizado com site.personalizar edita/publica, mas não volta versão', async () => {
    const { amb, admin, atendente } = await ambienteComEquipe();
    const criado = await amb.chamar('POST', '/api/access-profiles', {
      token: admin.token,
      corpo: { name: 'Editor visual', description: 'Teste 4A', cloneFromId: 2 },
    });
    const perfil = dados(criado).profile as Dados;
    const permissoes = [...(perfil.permissions as string[]), 'site.personalizar'];
    await amb.chamar('PATCH', `/api/access-profiles/${perfil.id}`, {
      token: admin.token,
      corpo: { permissions: permissoes },
    });
    await amb.chamar('PATCH', `/api/users/${atendente.user.id}`, {
      token: admin.token,
      corpo: { accessProfileId: perfil.id },
    });
    const base = await aparenciaPublica(amb);
    expect(
      (await amb.chamar('PUT', '/api/appearance/draft', {
        token: atendente.token,
        corpo: { appearance: { ...base, aviso: 'Pelo perfil personalizado' } },
      })).status,
    ).toBe(200);
    const publicado = await amb.chamar('POST', '/api/appearance/draft/publish', {
      token: atendente.token,
      corpo: {},
    });
    expect(publicado.status).toBe(200);
    const anterior = (dados(publicado).versions as Dados[]).find((v) => !v.atual) as Dados;
    expect(
      (await amb.chamar('POST', `/api/appearance/versions/${anterior.id}/restore`, {
        token: atendente.token,
        corpo: {},
      })).status,
    ).toBe(403);
  });

  it('restaurar padrão descarta o rascunho e registra versão', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const base = await aparenciaPublica(amb);
    await amb.chamar('PUT', '/api/appearance/draft', {
      token: admin.token,
      corpo: { appearance: { ...base, aviso: 'Rascunho que será descartado' } },
    });
    const restaurada = await amb.chamar('POST', '/api/appearance/restore-default', {
      token: admin.token,
      corpo: { aparenciaAtual: { ...base, aviso: 'Tela atual' } },
    });
    expect(restaurada.status).toBe(200);
    const editor = dados(await amb.chamar('GET', '/api/appearance/editor', { token: admin.token }));
    expect(editor.draft).toBeNull();
    expect((editor.versions as Dados[])[0]).toMatchObject({ origin: 'restauracao', atual: true });
    expect((await aparenciaPublica(amb)).aviso).toBe('');
  });
});
