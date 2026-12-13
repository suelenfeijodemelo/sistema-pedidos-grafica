import { describe, expect, it, vi } from 'vitest';
import { APARENCIA_PADRAO, aparenciaSchema, vitrineSchema } from '../dto/config.dto';
import { destinoImagemValido } from '../domain/imagem-aparencia';
import { VITRINE_PADRAO, normalizarVitrine, type VitrineConfig } from '../domain/vitrine';
import { ehRotaPublica } from '../middleware/auth';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { TokenPayload } from '../security/auth';
import { ConfigService } from '../services/config.service';

const admin: TokenPayload = { sub: 1, name: 'Suelen', role: 'admin', canDelete: true, exp: 0 };
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const dataUrlPng = `data:image/png;base64,${PNG_1X1}`;

function configEmMemoria() {
  const dados = new Map<string, string>();
  const config = {
    lerConfig: vi.fn(async (chave: string) => dados.get(chave) ?? null),
    gravarConfig: vi.fn(async (chave: string, valor: string) => {
      dados.set(chave, valor);
    }),
  } as unknown as ConfigRepository;
  return { dados, service: new ConfigService(config, {} as OrdersRepository) };
}

const vitrineValida = (): VitrineConfig => ({
  faixaAtiva: true,
  faixaMensagens: ['Promoção da semana'],
  banners: [
    {
      id: 'banner-1',
      titulo: 'Sacolas',
      texto: 'Personalize a sua',
      imagemUrl: '/api/appearance/images/vitrine-banner-1?v=abc123',
      animacao: 'deslizar',
      ativa: true,
    },
  ],
  secoes: [
    {
      id: 'mais-vendidos',
      titulo: 'Mais vendidos',
      produtoIds: [3, 1, 2],
      direcao: 'direita',
      animacao: 'rolagem',
      quantidade: 12,
      ativa: true,
    },
  ],
  categoriasRedondasAtiva: true,
  categorias: [{ categoria: 'Sacolas', imagemUrl: 'https://exemplo.com/sacolas.jpg', ativa: true }],
  selosAtivos: true,
  selos: [
    {
      id: 'entrega',
      titulo: 'Entrega garantida',
      texto: 'Receba onde estiver',
      icone: 'entrega',
      ativa: true,
    },
  ],
});

describe('vitrine — padrões', () => {
  it('APARENCIA_PADRAO.vitrine reproduz a página inicial atual', () => {
    expect(APARENCIA_PADRAO.vitrine).toEqual(VITRINE_PADRAO);
    expect(APARENCIA_PADRAO.vitrine.faixaAtiva).toBe(true);
    expect(APARENCIA_PADRAO.vitrine.faixaMensagens).toEqual([
      'Atendimento pelo WhatsApp',
      'Entrega garantida: receba onde você estiver',
      'Compra 100% segura',
      'Qualidade garantida',
    ]);
    expect(APARENCIA_PADRAO.vitrine.banners).toEqual([]);
    expect(APARENCIA_PADRAO.vitrine.secoes).toEqual([]);
    expect(APARENCIA_PADRAO.vitrine.categoriasRedondasAtiva).toBe(true);
    expect(APARENCIA_PADRAO.vitrine.categorias).toEqual([]);
    expect(APARENCIA_PADRAO.vitrine.selosAtivos).toBe(true);
    expect(APARENCIA_PADRAO.vitrine.selos.map((s) => [s.icone, s.titulo, s.texto])).toEqual([
      ['entrega', 'Entrega garantida', 'Receba onde você estiver'],
      ['preco', 'Melhor custo-benefício', 'Produtos com preço justo'],
      ['seguranca', 'Compra 100% segura', 'A conexão é criptografada'],
      ['qualidade', 'Qualidade garantida', 'Equipamentos profissionais'],
    ]);
  });

  it('aparência antiga sem vitrine (ou corrompida) ganha o padrão na leitura', async () => {
    const { service, dados } = configEmMemoria();
    dados.set('aparencia_fase2', JSON.stringify({ corPrimaria: '#123456' }));
    const antiga = await service.aparencia();
    expect(antiga.corPrimaria).toBe('#123456');
    expect(antiga.vitrine).toEqual(VITRINE_PADRAO);

    dados.set('aparencia_fase2', '{json quebrado');
    expect((await service.aparencia()).vitrine).toEqual(VITRINE_PADRAO);
    dados.set('aparencia_fase2', JSON.stringify({ vitrine: 'lixo' }));
    expect((await service.aparencia()).vitrine).toEqual(VITRINE_PADRAO);
  });
});

describe('vitrine — normalização (leitura tolerante)', () => {
  it('descarta inválidos, deduplica e aplica tetos', () => {
    const normalizada = normalizarVitrine({
      faixaAtiva: 'sim',
      faixaMensagens: [
        '  Olá  ',
        'Olá',
        '',
        42,
        'x'.repeat(81),
        ...Array.from({ length: 10 }, (_, i) => `Mensagem ${i}`),
      ],
      banners: [
        {
          id: 'ok',
          titulo: 'A',
          texto: '',
          imagemUrl: 'javascript:alert(1)',
          animacao: 'voar',
          ativa: 'sim',
        },
        { id: 'ok', titulo: 'duplicado' },
        { id: 'ID Inválido!', titulo: 'fora' },
        'lixo',
        ...Array.from({ length: 8 }, (_, i) => ({ id: `banner-${i}`, titulo: `B${i}` })),
      ],
      secoes: [
        {
          id: 'secao-1',
          titulo: 'Seção',
          produtoIds: [1, 1, 2, -3, 0, 2.5, '4', ...Array.from({ length: 70 }, (_, i) => i + 10)],
          direcao: 'cima',
          animacao: 'pulso',
          quantidade: 999,
          ativa: false,
        },
      ],
      categorias: [
        { categoria: 'Sacolas', imagemUrl: 'data:image/png;base64,AAAA', ativa: true },
        { categoria: 'sacolas', imagemUrl: '', ativa: true },
        { categoria: '  ', imagemUrl: '', ativa: true },
      ],
      selos: [
        { id: 'a', titulo: 'A', texto: '', icone: 'entrega', ativa: true },
        { id: 'b', titulo: 'B', texto: '', icone: 'desconhecido', ativa: true },
      ],
    });

    expect(normalizada.faixaAtiva).toBe(true); // tipo errado = padrão
    expect(normalizada.faixaMensagens).toHaveLength(8);
    expect(normalizada.faixaMensagens[0]).toBe('Olá');
    expect(new Set(normalizada.faixaMensagens).size).toBe(8);
    expect(normalizada.banners).toHaveLength(6);
    expect(normalizada.banners[0]).toMatchObject({
      id: 'ok',
      imagemUrl: '', // javascript: descartado
      animacao: 'nenhuma', // animação desconhecida não quebra a tela
      ativa: true,
    });
    expect(normalizada.secoes[0].produtoIds).toHaveLength(60);
    expect(normalizada.secoes[0].produtoIds.slice(0, 2)).toEqual([1, 2]);
    expect(normalizada.secoes[0]).toMatchObject({
      direcao: 'esquerda',
      quantidade: 60,
      ativa: false,
    });
    expect(normalizada.categorias).toEqual([{ categoria: 'Sacolas', imagemUrl: '', ativa: true }]);
    expect(normalizada.selos.map((s) => s.id)).toEqual(['a']);
  });

  it('listas ausentes: selos/mensagens voltam ao padrão, resto vazio', () => {
    const normalizada = normalizarVitrine({ faixaAtiva: false, selosAtivos: false });
    expect(normalizada.faixaAtiva).toBe(false);
    expect(normalizada.faixaMensagens).toEqual(VITRINE_PADRAO.faixaMensagens);
    expect(normalizada.selos).toEqual(VITRINE_PADRAO.selos);
    expect(normalizada.banners).toEqual([]);
    expect(normalizada.secoes).toEqual([]);
    // Lista vazia de propósito é respeitada (não volta ao padrão):
    expect(normalizarVitrine({ selos: [], faixaMensagens: [] }).selos).toEqual([]);
    expect(normalizarVitrine(null)).toEqual(VITRINE_PADRAO);
    expect(normalizarVitrine(undefined)).toEqual(VITRINE_PADRAO);
  });
});

describe('vitrine — schema de entrada (Zod)', () => {
  it('aceita vitrine completa válida e PUT parcial sem vitrine', () => {
    expect(vitrineSchema.safeParse(vitrineValida()).success).toBe(true);
    expect(aparenciaSchema.safeParse({ aviso: 'Oi' }).success).toBe(true);
    expect(aparenciaSchema.safeParse({ vitrine: vitrineValida() }).success).toBe(true);
  });

  it('vitrine enviada precisa vir completa', () => {
    expect(aparenciaSchema.safeParse({ vitrine: { faixaAtiva: true } }).success).toBe(false);
    const semSelos = { ...vitrineValida() } as Record<string, unknown>;
    delete semSelos.selos;
    expect(vitrineSchema.safeParse(semSelos).success).toBe(false);
  });

  it('rejeita excessos de lista e de caracteres', () => {
    const base = vitrineValida();
    const casos: VitrineConfig[] = [
      { ...base, faixaMensagens: Array.from({ length: 9 }, (_, i) => `M${i}`) },
      { ...base, faixaMensagens: ['x'.repeat(81)] },
      {
        ...base,
        banners: Array.from({ length: 7 }, (_, i) => ({ ...base.banners[0], id: `b-${i}` })),
      },
      {
        ...base,
        secoes: Array.from({ length: 11 }, (_, i) => ({ ...base.secoes[0], id: `s-${i}` })),
      },
      {
        ...base,
        secoes: [{ ...base.secoes[0], produtoIds: Array.from({ length: 61 }, (_, i) => i + 1) }],
      },
      { ...base, secoes: [{ ...base.secoes[0], quantidade: 0 }] },
      { ...base, secoes: [{ ...base.secoes[0], quantidade: 61 }] },
      {
        ...base,
        categorias: Array.from({ length: 31 }, (_, i) => ({
          categoria: `C${i}`,
          imagemUrl: '',
          ativa: true,
        })),
      },
      {
        ...base,
        selos: Array.from({ length: 7 }, (_, i) => ({ ...base.selos[0], id: `selo-${i}` })),
      },
    ];
    for (const caso of casos) expect(vitrineSchema.safeParse(caso).success).toBe(false);
  });

  it('rejeita produto repetido/inválido, id fora do slug e URL inválida', () => {
    const base = vitrineValida();
    expect(
      vitrineSchema.safeParse({ ...base, secoes: [{ ...base.secoes[0], produtoIds: [1, 1] }] })
        .success,
    ).toBe(false);
    expect(
      vitrineSchema.safeParse({ ...base, secoes: [{ ...base.secoes[0], produtoIds: [0] }] })
        .success,
    ).toBe(false);
    expect(
      vitrineSchema.safeParse({ ...base, banners: [{ ...base.banners[0], id: 'Banner 1' }] })
        .success,
    ).toBe(false);
    expect(
      vitrineSchema.safeParse({ ...base, banners: [{ ...base.banners[0], id: 'a'.repeat(41) }] })
        .success,
    ).toBe(false);
    for (const imagemUrl of [
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      '/api/appearance/images/outra',
      '/api/appearance/images/vitrine-',
      '/api/appearance/images/vitrine-Banner',
      `/api/appearance/images/vitrine-${'a'.repeat(41)}`,
    ]) {
      expect(
        vitrineSchema.safeParse({ ...base, banners: [{ ...base.banners[0], imagemUrl }] }).success,
      ).toBe(false);
    }
    // URL do aparelho da vitrine também vale nos campos logo/banner:
    expect(
      aparenciaSchema.safeParse({ logoUrl: '/api/appearance/images/vitrine-logo-1?v=abc' }).success,
    ).toBe(true);
  });
});

describe('vitrine — service (PUT parcial)', () => {
  it('salvar parcial sem vitrine preserva a vitrine salva', async () => {
    const { service } = configEmMemoria();
    const salva = await service.salvarAparencia(admin, { vitrine: vitrineValida() });
    expect(salva.vitrine.banners).toHaveLength(1);

    const depois = await service.salvarAparencia(admin, { aviso: 'Promoção!' });
    expect(depois.aviso).toBe('Promoção!');
    expect(depois.vitrine).toEqual(vitrineValida());
    expect((await service.aparencia()).vitrine).toEqual(vitrineValida());
  });

  it('vitrine enviada é normalizada ao salvar (dedupe de mensagens)', async () => {
    const { service } = configEmMemoria();
    const vitrine = { ...vitrineValida(), faixaMensagens: ['Oi', 'Oi', 'Tchau'] };
    const salva = await service.salvarAparencia(admin, { vitrine });
    expect(salva.vitrine.faixaMensagens).toEqual(['Oi', 'Tchau']);
  });
});

describe('vitrine — imagem do aparelho', () => {
  it('destino válido/inválido (slug estrito)', () => {
    for (const valido of [
      'logo',
      'banner',
      'vitrine-banner-1',
      'vitrine-a',
      `vitrine-${'a'.repeat(40)}`,
    ]) {
      expect(destinoImagemValido(valido)).toBe(true);
    }
    for (const invalido of [
      '',
      'outra',
      'vitrine-',
      'vitrine-Banner',
      'vitrine-banner_1',
      'vitrine-banner/1',
      '../vitrine-banner',
      `vitrine-${'a'.repeat(41)}`,
      42,
      null,
    ]) {
      expect(destinoImagemValido(invalido)).toBe(false);
    }
  });

  it('salvar vitrine-* devolve imageUrl sem tocar em logoUrl/bannerImagemUrl', async () => {
    const { service, dados } = configEmMemoria();
    await service.salvarAparencia(admin, {
      logoUrl: 'https://exemplo.com/logo.png',
      bannerImagemUrl: 'https://exemplo.com/banner.jpg',
    });
    const resultado = await service.salvarImagemAparencia(admin, 'vitrine-banner-1', dataUrlPng);
    expect(resultado.imageUrl).toMatch(
      /^\/api\/appearance\/images\/vitrine-banner-1\?v=[0-9a-f]{8}$/,
    );
    expect(resultado.appearance.logoUrl).toBe('https://exemplo.com/logo.png');
    expect(resultado.appearance.bannerImagemUrl).toBe('https://exemplo.com/banner.jpg');
    expect(dados.get('aparencia_imagem_vitrine-banner-1')).toContain('image/png');
    expect((await service.lerImagemAparencia('vitrine-banner-1'))?.contentType).toBe('image/png');

    const removida = await service.removerImagemAparencia(admin, 'vitrine-banner-1');
    expect(removida.imageUrl).toBe('');
    expect(removida.appearance.logoUrl).toBe('https://exemplo.com/logo.png');
    expect(await service.lerImagemAparencia('vitrine-banner-1')).toBeNull();
  });

  it('logo/banner seguem apontando o campo e devolvendo imageUrl', async () => {
    const { service } = configEmMemoria();
    const resultado = await service.salvarImagemAparencia(admin, 'logo', dataUrlPng);
    expect(resultado.imageUrl).toMatch(/^\/api\/appearance\/images\/logo\?v=/);
    expect(resultado.appearance.logoUrl).toBe(resultado.imageUrl);
  });

  it('leitura pública só GET e só slug válido; escrita exige login', () => {
    expect(ehRotaPublica('GET', '/api/appearance/images/vitrine-banner-1')).toBe(true);
    expect(ehRotaPublica('PUT', '/api/appearance/images/vitrine-banner-1')).toBe(false);
    expect(ehRotaPublica('DELETE', '/api/appearance/images/vitrine-banner-1')).toBe(false);
    expect(ehRotaPublica('GET', '/api/appearance/images/vitrine-Banner')).toBe(false);
    expect(ehRotaPublica('GET', '/api/appearance/images/vitrine-')).toBe(false);
  });
});
