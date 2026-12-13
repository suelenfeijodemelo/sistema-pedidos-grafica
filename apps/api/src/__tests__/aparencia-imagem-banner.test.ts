import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { APARENCIA_PADRAO, aparenciaSchema, imagemAparenciaSchema } from '../dto/config.dto';
import {
  TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES,
  detectarTipoImagem,
  validarImagemAparencia,
} from '../domain/imagem-aparencia';
import { tratarErro } from '../http/responses';
import { ehRotaPublica, type AppEnv } from '../middleware/auth';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import { rotasConfig } from '../routes/config.routes';
import type { TokenPayload } from '../security/auth';
import { ConfigService } from '../services/config.service';

const admin: TokenPayload = { sub: 1, name: 'Suelen', role: 'admin', canDelete: true, exp: 0 };
const atendente: TokenPayload = {
  sub: 2,
  name: 'Atendente',
  role: 'atendente',
  canDelete: false,
  exp: 0,
};
const cliente: TokenPayload = { sub: 3, name: 'Maria', role: 'cliente', canDelete: false, exp: 0 };

// PNG 1x1 válido; JPEG/WebP mínimos só com a assinatura (magic bytes),
// que é o que o servidor confere — a tela reencoda no canvas antes.
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const paraBase64 = (bytes: number[]) => Buffer.from(bytes).toString('base64');
const JPEG_MINIMO = paraBase64([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0]);
const WEBP_MINIMO = paraBase64([
  ...Buffer.from('RIFF'),
  0x10,
  0,
  0,
  0,
  ...Buffer.from('WEBPVP8 '),
  0,
  0,
  0,
  0,
]);
const dataUrl = (tipo: string, base64: string) => `data:${tipo};base64,${base64}`;

function configEmMemoria() {
  const dados = new Map<string, string>();
  const config = {
    lerConfig: vi.fn(async (chave: string) => dados.get(chave) ?? null),
    gravarConfig: vi.fn(async (chave: string, valor: string) => {
      dados.set(chave, valor);
    }),
  } as unknown as ConfigRepository;
  return { config, dados, service: new ConfigService(config, {} as OrdersRepository) };
}

describe('tamanho do banner na aparência', () => {
  it('padrão preserva o visual atual: altura automática e largura total', () => {
    expect(APARENCIA_PADRAO.bannerAlturaPx).toBe(0);
    expect(APARENCIA_PADRAO.bannerLarguraPercentual).toBe(100);
  });

  it('aceita altura 0 ou 120–560 e largura 60–100, sempre inteiros', () => {
    expect(aparenciaSchema.safeParse({ bannerAlturaPx: 0 }).success).toBe(true);
    expect(aparenciaSchema.safeParse({ bannerAlturaPx: 120 }).success).toBe(true);
    expect(aparenciaSchema.safeParse({ bannerAlturaPx: 560 }).success).toBe(true);
    expect(aparenciaSchema.safeParse({ bannerAlturaPx: 119 }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ bannerAlturaPx: 561 }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ bannerAlturaPx: 220.5 }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ bannerLarguraPercentual: 60 }).success).toBe(true);
    expect(aparenciaSchema.safeParse({ bannerLarguraPercentual: 59 }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ bannerLarguraPercentual: 101 }).success).toBe(false);
  });

  it('tema antigo salvo ganha os padrões; salvar parcial não reseta o tamanho', async () => {
    const { service, dados } = configEmMemoria();
    dados.set('aparencia_fase2', JSON.stringify({ corPrimaria: '#123456' }));
    const antiga = await service.aparencia();
    expect(antiga.bannerAlturaPx).toBe(0);
    expect(antiga.bannerLarguraPercentual).toBe(100);

    await service.salvarAparencia(admin, { bannerAlturaPx: 320, bannerLarguraPercentual: 80 });
    const depois = await service.salvarAparencia(admin, { aviso: 'Promoção!' });
    expect(depois.bannerAlturaPx).toBe(320);
    expect(depois.bannerLarguraPercentual).toBe(80);
  });

  it('URL de imagem: pública ou rota do aparelho; javascript:/data: recusados', () => {
    expect(aparenciaSchema.safeParse({ logoUrl: 'https://exemplo.com/logo.png' }).success).toBe(
      true,
    );
    expect(aparenciaSchema.safeParse({ logoUrl: '' }).success).toBe(true);
    expect(
      aparenciaSchema.safeParse({ bannerImagemUrl: '/api/appearance/images/banner?v=abc123' })
        .success,
    ).toBe(true);
    expect(aparenciaSchema.safeParse({ logoUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(aparenciaSchema.safeParse({ logoUrl: 'data:image/png;base64,AAAA' }).success).toBe(
      false,
    );
    expect(aparenciaSchema.safeParse({ logoUrl: '/api/orders' }).success).toBe(false);
  });
});

describe('imagem do aparelho — validação (domínio puro)', () => {
  it('aceita PNG/JPEG/WebP conferindo os magic bytes', () => {
    expect(validarImagemAparencia(dataUrl('image/png', PNG_1X1))).toMatchObject({
      contentType: 'image/png',
    });
    expect(validarImagemAparencia(dataUrl('image/jpeg', JPEG_MINIMO)).contentType).toBe(
      'image/jpeg',
    );
    expect(validarImagemAparencia(dataUrl('image/webp', WEBP_MINIMO)).contentType).toBe(
      'image/webp',
    );
    expect(
      detectarTipoImagem(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe('image/png');
  });

  it('recusa SVG/HTML e tipo declarado diferente do conteúdo', () => {
    const svg = paraBase64([...Buffer.from('<svg onload=alert(1)>')]);
    expect(() => validarImagemAparencia(dataUrl('image/svg+xml', svg))).toThrowError(
      expect.objectContaining({ codigo: 'IMAGEM_TIPO_INVALIDO', httpStatus: 400 }),
    );
    // Declarado PNG, mas os bytes são JPEG:
    expect(() => validarImagemAparencia(dataUrl('image/png', JPEG_MINIMO))).toThrowError(
      expect.objectContaining({ codigo: 'IMAGEM_TIPO_INVALIDO' }),
    );
    const html = paraBase64([...Buffer.from('<html><script>alert(1)</script>')]);
    expect(() => validarImagemAparencia(dataUrl('image/png', html))).toThrowError(
      expect.objectContaining({ codigo: 'IMAGEM_TIPO_INVALIDO' }),
    );
  });

  it('recusa data URL quebrada/base64 inválido com IMAGEM_INVALIDA', () => {
    for (const invalida of [
      '',
      'https://exemplo.com/x.png',
      'data:image/png;base64,!!!',
      'data:image/png,abc',
    ]) {
      expect(() => validarImagemAparencia(invalida)).toThrowError(
        expect.objectContaining({ codigo: 'IMAGEM_INVALIDA', httpStatus: 400 }),
      );
    }
  });

  it('teto rígido de 180 KiB mesmo com assinatura válida', () => {
    const grande = Buffer.alloc(TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES + 1);
    grande[0] = 0xff;
    grande[1] = 0xd8;
    grande[2] = 0xff;
    expect(() =>
      validarImagemAparencia(dataUrl('image/jpeg', grande.toString('base64'))),
    ).toThrowError(expect.objectContaining({ codigo: 'IMAGEM_MUITO_GRANDE', httpStatus: 413 }));

    const noLimite = Buffer.alloc(TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES);
    noLimite[0] = 0xff;
    noLimite[1] = 0xd8;
    noLimite[2] = 0xff;
    expect(
      validarImagemAparencia(dataUrl('image/jpeg', noLimite.toString('base64'))).sizeBytes,
    ).toBe(TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES);
  });

  it('DTO limita o corpo enviado', () => {
    expect(imagemAparenciaSchema.safeParse({ dataUrl: 'x'.repeat(260_001) }).success).toBe(false);
    expect(imagemAparenciaSchema.safeParse({ dataUrl: '' }).success).toBe(false);
  });
});

describe('imagem do aparelho — service (guardar/servir/remover)', () => {
  it('admin salva: aparência aponta p/ rota pública versionada, base64 fora do JSON do tema', async () => {
    const { service, dados } = configEmMemoria();
    const { appearance: aparencia } = await service.salvarImagemAparencia(
      admin,
      'logo',
      dataUrl('image/png', PNG_1X1),
    );
    expect(aparencia.logoUrl).toMatch(/^\/api\/appearance\/images\/logo\?v=[0-9a-f]{8}$/);
    expect(dados.get('aparencia_fase2')).not.toContain(PNG_1X1.slice(0, 40));
    expect(dados.get('aparencia_imagem_logo')).toContain('image/png');

    const lida = await service.lerImagemAparencia('logo');
    expect(lida?.contentType).toBe('image/png');
    expect(Buffer.from(lida!.bytes).toString('base64')).toBe(PNG_1X1);
    expect(await service.lerImagemAparencia('banner')).toBeNull();
  });

  it('só admin grava/remove: atendente e cliente recebem SEM_PERMISSAO', async () => {
    const { service } = configEmMemoria();
    for (const usuario of [atendente, cliente]) {
      await expect(
        service.salvarImagemAparencia(usuario, 'banner', dataUrl('image/png', PNG_1X1)),
      ).rejects.toMatchObject({ codigo: 'SEM_PERMISSAO', httpStatus: 403 });
      await expect(service.removerImagemAparencia(usuario, 'banner')).rejects.toMatchObject({
        codigo: 'SEM_PERMISSAO',
      });
    }
  });

  it('remover limpa a URL do aparelho, mas preserva URL externa cadastrada', async () => {
    const { service } = configEmMemoria();
    await service.salvarImagemAparencia(admin, 'banner', dataUrl('image/jpeg', JPEG_MINIMO));
    const { appearance: removida } = await service.removerImagemAparencia(admin, 'banner');
    expect(removida.bannerImagemUrl).toBe('');
    expect(await service.lerImagemAparencia('banner')).toBeNull();

    await service.salvarAparencia(admin, { bannerImagemUrl: 'https://exemplo.com/b.jpg' });
    const { appearance: preservada } = await service.removerImagemAparencia(admin, 'banner');
    expect(preservada.bannerImagemUrl).toBe('https://exemplo.com/b.jpg');
  });

  it('trocar a imagem muda a versão da URL (cache quebra sozinho)', async () => {
    const { service } = configEmMemoria();
    const { appearance: primeira } = await service.salvarImagemAparencia(
      admin,
      'logo',
      dataUrl('image/png', PNG_1X1),
    );
    const { appearance: segunda } = await service.salvarImagemAparencia(
      admin,
      'logo',
      dataUrl('image/jpeg', JPEG_MINIMO),
    );
    expect(segunda.logoUrl).not.toBe(primeira.logoUrl);
  });
});

describe('imagem do aparelho — rotas', () => {
  it('leitura é pública; escrita/remoção exigem login', () => {
    expect(ehRotaPublica('GET', '/api/appearance/images/logo')).toBe(true);
    expect(ehRotaPublica('GET', '/api/appearance/images/banner')).toBe(true);
    expect(ehRotaPublica('PUT', '/api/appearance/images/logo')).toBe(false);
    expect(ehRotaPublica('DELETE', '/api/appearance/images/logo')).toBe(false);
    expect(ehRotaPublica('GET', '/api/appearance/images/outra')).toBe(false);
    expect(ehRotaPublica('GET', '/api/appearance/images/vitrine-banner-1')).toBe(true);
    expect(ehRotaPublica('PUT', '/api/appearance/images/vitrine-banner-1')).toBe(false);
  });

  it('GET serve os bytes com tipo, nosniff e cache; sem imagem = 404 codificado', async () => {
    const { service } = configEmMemoria();
    await service.salvarImagemAparencia(admin, 'logo', dataUrl('image/png', PNG_1X1));
    const app = new Hono<AppEnv>();
    app.use('*', async (c, next) => {
      c.set('servicos', { config: service } as never);
      c.set('user', admin);
      await next();
    });
    app.onError((erro, c) => tratarErro(erro, c));
    app.route('/api', rotasConfig());

    const resposta = await app.request('/api/appearance/images/logo?v=abc');
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('Content-Type')).toBe('image/png');
    expect(resposta.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(resposta.headers.get('Cache-Control')).toContain('immutable');
    expect(Buffer.from(await resposta.arrayBuffer()).toString('base64')).toBe(PNG_1X1);

    const semImagem = await app.request('/api/appearance/images/banner');
    expect(semImagem.status).toBe(404);
    await expect(semImagem.json()).resolves.toMatchObject({ codigo: 'IMAGEM_NAO_ENCONTRADA' });

    const destinoInvalido = await app.request('/api/appearance/images/outra');
    expect(destinoInvalido.status).toBe(404);
  });
});
