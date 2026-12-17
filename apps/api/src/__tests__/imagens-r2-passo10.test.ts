import { describe, expect, it, vi } from 'vitest';
import { versaoDaImagem } from '../domain/imagem-aparencia';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import { R2Storage, type Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import { ConfigService } from '../services/config.service';

/**
 * Passo 10, Rodada C (manual §45): imagens de aparência no R2, com
 * ponteiro em `settings`, reserva/migração do base64 antigo e coleta
 * segura de órfãs da vitrine. URLs e Personalizar não mudam.
 */
const admin: TokenPayload = { sub: 1, name: 'Suelen', role: 'admin', canDelete: true, exp: 0 };
const atendente: TokenPayload = {
  sub: 2,
  name: 'Atendente',
  role: 'atendente',
  canDelete: false,
  exp: 0,
};
const cliente: TokenPayload = { sub: 3, name: 'Maria', role: 'cliente', canDelete: false, exp: 0 };

const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const dataUrlPng = `data:image/png;base64,${PNG_1X1}`;
const bytesPng = () => new Uint8Array(Buffer.from(PNG_1X1, 'base64'));

function montar(opcoes: { semR2?: boolean; falharPut?: boolean } = {}) {
  const dados = new Map<string, string>();
  const config = {
    lerConfig: vi.fn(async (chave: string) => dados.get(chave) ?? null),
    gravarConfig: vi.fn(async (chave: string, valor: string) => {
      dados.set(chave, valor);
    }),
    listarConfigs: vi.fn(async (prefixo: string) =>
      [...dados.entries()]
        .filter(([chave]) => chave.startsWith(prefixo))
        .map(([key, value]) => ({ key, value })),
    ),
  } as unknown as ConfigRepository;
  const objetos = new Map<string, { bytes: Uint8Array; tipo: string }>();
  const storage: Storage = {
    disponivel: !opcoes.semR2,
    put: vi.fn(async (chave: string, conteudo: ReadableStream | ArrayBuffer, tipo: string) => {
      if (opcoes.falharPut) throw new Error('R2 fora do ar (teste)');
      const bytes =
        conteudo instanceof ArrayBuffer
          ? new Uint8Array(conteudo)
          : new Uint8Array(await new Response(conteudo).arrayBuffer());
      objetos.set(chave, { bytes, tipo });
    }),
    get: vi.fn(async (chave: string) => {
      const achado = objetos.get(chave);
      if (!achado) return null;
      return {
        body: new Response(achado.bytes as BodyInit).body as ReadableStream,
        contentType: achado.tipo,
      };
    }),
    existe: vi.fn(async (chave: string) => objetos.has(chave)),
    delete: vi.fn(async (chave: string) => {
      objetos.delete(chave);
    }),
  };
  const service = new ConfigService(
    config,
    {} as OrdersRepository,
    undefined,
    undefined,
    opcoes.semR2 ? { ...storage, disponivel: false } : storage,
  );
  return { dados, objetos, storage, service };
}

/** Linha antiga (pré-Rodada C): imagem inteira em base64 em settings. */
function semearBase64(
  dados: Map<string, string>,
  destino: string,
  updatedAt = '2026-12-01T12:00:00.000Z',
) {
  dados.set(
    `aparencia_imagem_${destino}`,
    JSON.stringify({
      contentType: 'image/png',
      dataBase64: PNG_1X1,
      sizeBytes: bytesPng().length,
      versao: versaoDaImagem(PNG_1X1),
      updatedAt,
    }),
  );
}

describe('imagens de aparência no R2 (Passo 10, Rodada C)', () => {
  it('upload novo grava o arquivo no R2 e settings guarda só o ponteiro', async () => {
    const { dados, objetos, service } = montar();
    const { appearance, imageUrl } = await service.salvarImagemAparencia(admin, 'logo', dataUrlPng);
    expect(imageUrl).toBe(`/api/appearance/images/logo?v=${versaoDaImagem(PNG_1X1)}`);
    expect(appearance.logoUrl).toBe(imageUrl);
    const linha = JSON.parse(dados.get('aparencia_imagem_logo') ?? '{}');
    expect(linha.dataBase64).toBeUndefined();
    expect(linha.r2Key).toBe(`aparencia/logo/${versaoDaImagem(PNG_1X1)}.png`);
    expect(linha.contentType).toBe('image/png');
    expect(objetos.get(linha.r2Key)?.bytes).toEqual(bytesPng());
    const lida = await service.lerImagemAparencia('logo');
    expect(lida).toMatchObject({ contentType: 'image/png', versao: versaoDaImagem(PNG_1X1) });
    expect('bytes' in (lida ?? {}) && (lida as { bytes: Uint8Array }).bytes).toEqual(bytesPng());
  });

  it('base64 antigo continua exibindo e migra na leitura, sem perda', async () => {
    const { dados, objetos, service } = montar();
    semearBase64(dados, 'banner');
    const lida = await service.lerImagemAparencia('banner');
    expect(lida).toMatchObject({ contentType: 'image/png' });
    // Depois da leitura conferida, settings não carrega mais o base64.
    const linha = JSON.parse(dados.get('aparencia_imagem_banner') ?? '{}');
    expect(linha.dataBase64).toBeUndefined();
    expect(objetos.has(linha.r2Key)).toBe(true);
    // Idempotente: migrar de novo não duplica nem perde.
    expect(await service.migrarImagensAparencia()).toEqual({
      total: 1,
      migradas: 0,
      jaNoR2: 1,
      pendentes: 0,
    });
    expect(await service.lerImagemAparencia('banner')).toMatchObject({
      contentType: 'image/png',
    });
  });

  it('migração em lote conta antes/depois e é idempotente', async () => {
    const { dados, service } = montar();
    semearBase64(dados, 'logo');
    semearBase64(dados, 'banner');
    semearBase64(dados, 'vitrine-banner-1');
    expect(await service.migrarImagensAparencia()).toEqual({
      total: 3,
      migradas: 3,
      jaNoR2: 0,
      pendentes: 0,
    });
    expect(await service.migrarImagensAparencia()).toEqual({
      total: 3,
      migradas: 0,
      jaNoR2: 3,
      pendentes: 0,
    });
    for (const chave of dados.keys()) expect(dados.get(chave)).not.toContain('dataBase64');
  });

  it('falha no R2 não perde imagem: base64 fica e a leitura continua', async () => {
    const { dados, service } = montar({ falharPut: true });
    semearBase64(dados, 'banner');
    expect(await service.migrarImagensAparencia()).toEqual({
      total: 1,
      migradas: 0,
      jaNoR2: 0,
      pendentes: 1,
    });
    expect(dados.get('aparencia_imagem_banner')).toContain('dataBase64');
    expect(await service.lerImagemAparencia('banner')).toMatchObject({
      contentType: 'image/png',
    });
    // Upload novo com R2 falhando cai na reserva, sem quebrar a tela.
    const { imageUrl } = await service.salvarImagemAparencia(admin, 'logo', dataUrlPng);
    expect(imageUrl).toContain('/api/appearance/images/logo?v=');
    expect(dados.get('aparencia_imagem_logo')).toContain('dataBase64');
    expect(await service.lerImagemAparencia('logo')).toMatchObject({ contentType: 'image/png' });
  });

  it('sem binding R2, Personalizar e vitrine seguem na reserva em base64', async () => {
    const { dados, service } = montar({ semR2: true });
    const { appearance } = await service.salvarImagemAparencia(admin, 'banner', dataUrlPng);
    expect(appearance.bannerImagemUrl).toContain('/api/appearance/images/banner?v=');
    expect(dados.get('aparencia_imagem_banner')).toContain('dataBase64');
    expect(await service.lerImagemAparencia('banner')).toMatchObject({
      contentType: 'image/png',
    });
    const salva = await service.salvarAparencia(admin, { corPrimaria: '#123456' });
    expect(salva.corPrimaria).toBe('#123456');
  });

  it('órfã de vitrine fora de uso é coletada; em uso, recente e logo ficam', async () => {
    const { dados, objetos, service } = montar();
    // Em uso: banner da vitrine referenciado na aparência salva.
    const emUso = await service.salvarImagemAparencia(admin, 'vitrine-banner-1', dataUrlPng);
    // Órfã antiga (enviada há dias, fora da aparência).
    semearBase64(dados, 'vitrine-banner-velho');
    await service.migrarImagensAparencia();
    const chaveOrfa = JSON.parse(dados.get('aparencia_imagem_vitrine-banner-velho') ?? '{}').r2Key;
    // Recém-enviada e ainda não referenciada (upload antes de salvar).
    await service.salvarImagemAparencia(admin, 'vitrine-banner-novo', dataUrlPng);
    // Logo fora de uso nunca é coletada pela faxina da vitrine.
    semearBase64(dados, 'logo');

    const atual = await service.aparencia();
    await service.salvarAparencia(admin, {
      vitrine: {
        ...atual.vitrine,
        banners: [
          {
            id: 'banner-1',
            titulo: 'Teste',
            texto: '',
            imagemUrl: emUso.imageUrl,
            animacao: 'deslizar',
            ativa: true,
          },
        ],
      },
    });

    expect(dados.get('aparencia_imagem_vitrine-banner-velho')).toBe('');
    expect(objetos.has(chaveOrfa)).toBe(false);
    expect(await service.lerImagemAparencia('vitrine-banner-1')).toMatchObject({
      contentType: 'image/png',
    });
    expect(await service.lerImagemAparencia('vitrine-banner-novo')).toMatchObject({
      contentType: 'image/png',
    });
    expect(await service.lerImagemAparencia('logo')).toMatchObject({ contentType: 'image/png' });
  });

  it('só a administradora grava/remove; leitura é pública', async () => {
    const { service } = montar();
    await service.salvarImagemAparencia(admin, 'logo', dataUrlPng);
    for (const pessoa of [atendente, cliente]) {
      await expect(service.salvarImagemAparencia(pessoa, 'logo', dataUrlPng)).rejects.toMatchObject(
        { codigo: 'SEM_PERMISSAO' },
      );
      await expect(service.removerImagemAparencia(pessoa, 'logo')).rejects.toMatchObject({
        codigo: 'SEM_PERMISSAO',
      });
    }
    expect(await service.lerImagemAparencia('logo')).toMatchObject({ contentType: 'image/png' });
  });

  it('remover apaga ponteiro e objeto; trocar apaga o objeto antigo', async () => {
    const { dados, objetos, service } = montar();
    await service.salvarImagemAparencia(admin, 'banner', dataUrlPng);
    const chaveAntiga = JSON.parse(dados.get('aparencia_imagem_banner') ?? '{}').r2Key;
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0]);
    await service.salvarImagemAparencia(
      admin,
      'banner',
      `data:image/jpeg;base64,${jpeg.toString('base64')}`,
    );
    expect(objetos.has(chaveAntiga)).toBe(false);
    expect(await service.lerImagemAparencia('banner')).toMatchObject({
      contentType: 'image/jpeg',
    });
    await service.removerImagemAparencia(admin, 'banner');
    expect(dados.get('aparencia_imagem_banner')).toBe('');
    expect(objetos.size).toBe(0);
    expect(await service.lerImagemAparencia('banner')).toBeNull();
  });

  it('ETag igual responde não-modificada sem baixar do R2', async () => {
    const { storage, service } = montar();
    await service.salvarImagemAparencia(admin, 'logo', dataUrlPng);
    const versao = versaoDaImagem(PNG_1X1);
    expect(await service.lerImagemAparencia('logo', `"${versao}"`)).toEqual({
      naoModificada: true,
      versao,
    });
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('teto e validação por conteúdo continuam valendo com R2', async () => {
    const { dados, objetos, service } = montar();
    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`;
    await expect(service.salvarImagemAparencia(admin, 'logo', svg)).rejects.toMatchObject({
      codigo: 'IMAGEM_TIPO_INVALIDO',
    });
    const disfarce = `data:image/png;base64,${Buffer.from('<html>oi</html>').toString('base64')}`;
    await expect(service.salvarImagemAparencia(admin, 'logo', disfarce)).rejects.toMatchObject({
      codigo: 'IMAGEM_TIPO_INVALIDO',
    });
    expect(dados.has('aparencia_imagem_logo')).toBe(false);
    expect(objetos.size).toBe(0);
  });
});

describe('R2Storage.existe/disponivel', () => {
  it('sem bucket: indisponível (reserva honesta, sem fingir)', () => {
    expect(new R2Storage(undefined).disponivel).toBe(false);
  });

  it('usa head quando o bucket tem; sem head, cai para o get', async () => {
    const comHead = {
      head: vi.fn(async (chave: string) => (chave === 'a' ? ({} as R2Object) : null)),
      get: vi.fn(async () => null),
    } as unknown as R2Bucket;
    const storage = new R2Storage(comHead);
    expect(storage.disponivel).toBe(true);
    expect(await storage.existe('a')).toBe(true);
    expect(await storage.existe('b')).toBe(false);
    expect(comHead.get).not.toHaveBeenCalled();

    const semHead = {
      get: vi.fn(async (chave: string) => (chave === 'a' ? ({} as R2ObjectBody) : null)),
    } as unknown as R2Bucket;
    expect(await new R2Storage(semHead).existe('a')).toBe(true);
    expect(await new R2Storage(semHead).existe('b')).toBe(false);
  });
});
