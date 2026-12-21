import { describe, expect, it } from 'vitest';
import { criarAmbiente, type AmbienteTeste, type RespostaTeste } from './ajuda';

/**
 * Integração — Fase 1, Rodada 6 (manual §56): restaurar tudo do visual
 * do Personalizar com confirmação na tela, cópia de segurança no
 * servidor e desfazer. Esperado vem da decisão da Suelen: volta tema,
 * aviso, banner, logo, vitrine e rodapé; interruptores de avisos e
 * pontos de retirada não mudam; só a administradora restaura/desfaz.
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

async function aparenciaAtual(amb: AmbienteTeste): Promise<Dados> {
  const r = await amb.chamar('GET', '/api/appearance');
  expect(r.status).toBe(200);
  return dados(r).appearance as Dados;
}

/** PNG mínimo de verdade (magic bytes certos), variando o conteúdo. */
const pngDataUrl = (preenchimento: number) => {
  const bytes = Buffer.alloc(64, preenchimento);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  return `data:image/png;base64,${bytes.toString('base64')}`;
};
const jpegDataUrl = () => {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
};

describe('restaurar padrão do Personalizar (Rodada 6)', () => {
  it('restaura o visual completo da tela, preserva avisos/pontos e desfaz exato', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const ponto = await amb.chamar('POST', '/api/pickup-points', {
      token: admin.token,
      corpo: { name: 'Balcão Rodada 6', address: 'Rua Teste, 6' },
    });
    expect(ponto.status).toBe(201);

    const base = await aparenciaAtual(amb);
    const salva = await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: {
        corPrimaria: '#123456',
        corMenu: '#222222',
        corTopo: '#222222',
        aviso: 'Aviso salvo',
        bannerTitulo: 'Banner salvo',
        bannerTexto: 'Texto salvo',
        bannerImagemUrl: 'https://exemplo.test/banner.png',
        bannerAnimacao: 'pulso',
        bannerAlturaPx: 320,
        bannerLarguraPercentual: 80,
        logoUrl: 'https://exemplo.test/logo.png',
        vitrine: {
          ...base.vitrine,
          faixaMensagens: ['Mensagem salva'],
          banners: [
            {
              id: 'banner-salvo',
              titulo: 'Vitrine salva',
              texto: '',
              imagemUrl: '',
              animacao: 'deslizar',
              ativa: true,
            },
          ],
        },
        rodape: { ...base.rodape, nomeMarca: 'Marca salva', endereco: 'Rua Salva, 1' },
        notificacoesEmailAtivas: false,
        notificacoesWhatsappAtivas: true,
      },
    });
    expect(salva.status).toBe(200);

    // O que está na tela, ainda não salvo: é isso que a cópia guarda.
    const tela = await aparenciaAtual(amb);
    tela.corPrimaria = '#abcdef';
    tela.bannerTitulo = 'Banner ainda não salvo';
    tela.vitrine.faixaMensagens = ['Mensagem ainda não salva'];
    tela.rodape.nomeMarca = 'Marca ainda não salva';
    tela.notificacoesEmailAtivas = true;
    tela.notificacoesWhatsappAtivas = false;

    const restaurada = await amb.chamar('POST', '/api/appearance/restore-default', {
      token: admin.token,
      corpo: { aparenciaAtual: tela },
    });
    expect(restaurada.status).toBe(200);
    expect(dados(restaurada).backupDisponivel).toBe(true);
    expect(dados(restaurada).backupCriadoEm).toBeTruthy();
    expect(dados(restaurada).appearance).toMatchObject({
      corPrimaria: '#ff2e88',
      corMenu: '#111111',
      aviso: '',
      bannerTitulo: '',
      bannerTexto: '',
      bannerImagemUrl: '',
      bannerAnimacao: 'deslizar',
      bannerAlturaPx: 0,
      bannerLarguraPercentual: 100,
      logoUrl: '',
      // Interruptores salvos preservados; os não salvos da tela não entram.
      notificacoesEmailAtivas: false,
      notificacoesWhatsappAtivas: true,
    });
    expect(dados(restaurada).appearance.vitrine.banners).toEqual([]);
    expect(dados(restaurada).appearance.vitrine.faixaMensagens).not.toContain(
      'Mensagem ainda não salva',
    );
    expect(dados(restaurada).appearance.rodape.nomeMarca).not.toBe('Marca ainda não salva');
    expect(dados(restaurada).appearance.rodape.endereco).toBe('');

    const status = await amb.chamar('GET', '/api/appearance/restore-backup', {
      token: admin.token,
    });
    expect(dados(status)).toMatchObject({ backupDisponivel: true });
    expect(JSON.stringify(dados(status))).not.toContain('Marca ainda não salva');

    const pontos = await amb.chamar('GET', '/api/pickup-points?todos=1', {
      token: admin.token,
    });
    expect(dados(pontos).pickupPoints.map((p: Dados) => p.name)).toContain('Balcão Rodada 6');

    // Edição posterior à restauração é substituída pelo desfazer, mas o
    // interruptor de aviso atual continua valendo.
    await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { corPrimaria: '#654321', notificacoesWhatsappAtivas: false },
    });
    const desfeita = await amb.chamar('POST', '/api/appearance/restore-backup', {
      token: admin.token,
      corpo: {},
    });
    expect(desfeita.status).toBe(200);
    expect(dados(desfeita)).toMatchObject({ backupDisponivel: false, backupCriadoEm: null });
    expect(dados(desfeita).appearance).toMatchObject({
      corPrimaria: '#abcdef',
      bannerTitulo: 'Banner ainda não salvo',
      notificacoesEmailAtivas: false,
      notificacoesWhatsappAtivas: false,
    });
    expect(dados(desfeita).appearance.vitrine.faixaMensagens).toEqual(['Mensagem ainda não salva']);
    expect(dados(desfeita).appearance.rodape.nomeMarca).toBe('Marca ainda não salva');

    const semCopia = await amb.chamar('POST', '/api/appearance/restore-backup', {
      token: admin.token,
      corpo: {},
    });
    expect(semCopia.status).toBe(409);
    expect(semCopia.corpo.codigo).toBe('APARENCIA_SEM_COPIA_RESTAURACAO');
    expect(semCopia.corpo.mensagem).toContain('cópia de segurança');
  });

  it('só a administradora consulta/restaura/desfaz; inválido não muda nada', async () => {
    const { amb, admin, atendente, designer, cliente } = await ambienteComEquipe();
    await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { corPrimaria: '#123456' },
    });

    for (const [metodo, caminho] of [
      ['GET', '/api/appearance/restore-backup'],
      ['POST', '/api/appearance/restore-default'],
      ['POST', '/api/appearance/restore-backup'],
    ] as const) {
      const visitante = await amb.chamar(metodo, caminho, {
        corpo: metodo === 'POST' ? {} : undefined,
      });
      expect(visitante.status).toBe(401);
      for (const perfil of [atendente, designer, cliente]) {
        const r = await amb.chamar(metodo, caminho, {
          token: perfil.token,
          corpo: metodo === 'POST' ? {} : undefined,
        });
        expect(r.status).toBe(403);
        expect(r.corpo.codigo).toBe('SEM_PERMISSAO');
      }
    }

    // Aparência da tela incompleta/inválida não restaura nem cria cópia.
    for (const corpo of [
      { aparenciaAtual: { corPrimaria: '#123456' } },
      { aparenciaAtual: { ...(await aparenciaAtual(amb)), corPrimaria: 'rosa' } },
      { campoInventado: true },
    ]) {
      const r = await amb.chamar('POST', '/api/appearance/restore-default', {
        token: admin.token,
        corpo,
      });
      expect(r.status).toBe(400);
      expect(r.corpo.codigo).toBe('VALIDACAO');
    }
    expect((await aparenciaAtual(amb)).corPrimaria).toBe('#123456');
    const status = await amb.chamar('GET', '/api/appearance/restore-backup', {
      token: admin.token,
    });
    expect(dados(status)).toEqual({ backupDisponivel: false, backupCriadoEm: null });
  });

  it('nova restauração substitui a cópia anterior', async () => {
    const { amb, admin } = await ambienteComEquipe();
    await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { corPrimaria: '#111111', bannerTitulo: 'Primeira personalização' },
    });
    await amb.chamar('POST', '/api/appearance/restore-default', {
      token: admin.token,
      corpo: {},
    });
    await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { corPrimaria: '#222222', bannerTitulo: 'Segunda personalização' },
    });
    await amb.chamar('POST', '/api/appearance/restore-default', {
      token: admin.token,
      corpo: {},
    });

    const desfeita = await amb.chamar('POST', '/api/appearance/restore-backup', {
      token: admin.token,
      corpo: {},
    });
    expect(dados(desfeita).appearance).toMatchObject({
      corPrimaria: '#222222',
      bannerTitulo: 'Segunda personalização',
    });
  });

  it('imagens da cópia sobrevivem à faxina, troca e remoção até o desfazer', async () => {
    const { amb, admin } = await ambienteComEquipe();
    const logo = await amb.chamar('PUT', '/api/appearance/images/logo', {
      token: admin.token,
      corpo: { dataUrl: pngDataUrl(11) },
    });
    const banner = await amb.chamar('PUT', '/api/appearance/images/banner', {
      token: admin.token,
      corpo: { dataUrl: pngDataUrl(22) },
    });
    const vitrine = await amb.chamar('PUT', '/api/appearance/images/vitrine-banner-1', {
      token: admin.token,
      corpo: { dataUrl: pngDataUrl(33) },
    });
    const atual = await aparenciaAtual(amb);
    await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: {
        vitrine: {
          ...atual.vitrine,
          banners: [
            {
              id: 'banner-1',
              titulo: 'Com imagem do aparelho',
              texto: '',
              imagemUrl: dados(vitrine).imageUrl,
              animacao: 'deslizar',
              ativa: true,
            },
          ],
        },
      },
    });

    // Imagens "antigas": sem a proteção da cópia, a faxina de órfãs da
    // vitrine coletaria a imagem fora da aparência restaurada.
    const linhas = await amb.consultar(
      "SELECT key, value FROM settings WHERE key LIKE 'aparencia_imagem_%'",
    );
    for (const linha of linhas) {
      const registro = JSON.parse(String(linha.value)) as Dados;
      registro.updatedAt = '2026-12-01T12:00:00.000Z';
      const valor = JSON.stringify(registro).replaceAll("'", "''");
      amb.db.executarScript(
        `UPDATE settings SET value = '${valor}' WHERE key = '${String(linha.key)}'`,
      );
    }

    const restaurada = await amb.chamar('POST', '/api/appearance/restore-default', {
      token: admin.token,
      corpo: {},
    });
    expect(dados(restaurada).appearance.logoUrl).toBe('');
    expect(dados(restaurada).appearance.vitrine.banners).toEqual([]);

    // Salvar de novo dispara a faxina; trocar/remover imagem também não
    // pode apagar o arquivo que o desfazer vai mostrar.
    await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { corPrimaria: '#654321' },
    });
    await amb.chamar('PUT', '/api/appearance/images/logo', {
      token: admin.token,
      corpo: { dataUrl: jpegDataUrl() },
    });
    await amb.chamar('DELETE', '/api/appearance/images/banner', { token: admin.token });
    await amb.chamar('PUT', '/api/appearance/images/vitrine-banner-1', {
      token: admin.token,
      corpo: { dataUrl: jpegDataUrl() },
    });
    expect((await amb.chamar('GET', '/api/appearance/images/vitrine-banner-1')).status).toBe(200);

    const desfeita = await amb.chamar('POST', '/api/appearance/restore-backup', {
      token: admin.token,
      corpo: {},
    });
    expect(dados(desfeita).appearance.logoUrl).toBe(dados(logo).imageUrl);
    expect(dados(desfeita).appearance.bannerImagemUrl).toBe(dados(banner).imageUrl);
    expect(dados(desfeita).appearance.vitrine.banners[0].imagemUrl).toBe(dados(vitrine).imageUrl);
    for (const destino of ['logo', 'banner', 'vitrine-banner-1']) {
      const imagem = await amb.chamar('GET', `/api/appearance/images/${destino}`);
      expect(imagem.status).toBe(200);
      expect(imagem.cabecalhos.get('content-type')).toBe('image/png');
    }
  });

  it('cópia ilegível não é exposta e para a faxina de imagens', async () => {
    const { amb, admin } = await ambienteComEquipe();
    await amb.chamar('PUT', '/api/appearance/images/vitrine-banner-velho', {
      token: admin.token,
      corpo: { dataUrl: pngDataUrl(44) },
    });
    const [linha] = await amb.consultar(
      "SELECT value FROM settings WHERE key = 'aparencia_imagem_vitrine-banner-velho'",
    );
    const registro = JSON.parse(String(linha.value)) as Dados;
    registro.updatedAt = '2026-12-01T12:00:00.000Z';
    amb.db.executarScript(
      `UPDATE settings SET value = '${JSON.stringify(registro).replaceAll("'", "''")}' ` +
        "WHERE key = 'aparencia_imagem_vitrine-banner-velho'",
    );
    amb.db.executarScript(
      "INSERT INTO settings (key, value) VALUES ('aparencia_copia_restauracao', '{quebrado') " +
        'ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    );

    const status = await amb.chamar('GET', '/api/appearance/restore-backup', {
      token: admin.token,
    });
    expect(dados(status)).toEqual({ backupDisponivel: false, backupCriadoEm: null });
    const desfazer = await amb.chamar('POST', '/api/appearance/restore-backup', {
      token: admin.token,
      corpo: {},
    });
    expect(desfazer.status).toBe(409);
    expect(desfazer.corpo.codigo).toBe('APARENCIA_SEM_COPIA_RESTAURACAO');

    await amb.chamar('PUT', '/api/appearance', {
      token: admin.token,
      corpo: { corPrimaria: '#123456' },
    });
    expect((await amb.chamar('GET', '/api/appearance/images/vitrine-banner-velho')).status).toBe(
      200,
    );
  });
});
