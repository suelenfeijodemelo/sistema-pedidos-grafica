/**
 * Vitrine personalizável da página inicial (faixa de mensagens, banners,
 * seções de produtos, categorias redondas e selos de confiança).
 *
 * A configuração inteira mora como JSON dentro da aparência salva em
 * `settings` (chave `aparencia_fase2`, campo `vitrine`) — sem tabela
 * nova. Este módulo é puro (sem banco/rede) e concentra:
 * - os tipos espelhados no frontend (não renomear campos sem combinar);
 * - os tetos de cada lista (protegem o JSON e a tela de exageros);
 * - `normalizarVitrine`, usada na LEITURA: aparência antiga (sem
 *   `vitrine`), parcial ou corrompida nunca quebra a página — o que é
 *   inválido é descartado e o que falta ganha o padrão.
 * A validação estrita da ENTRADA (PUT) fica no Zod em dto/config.dto.ts,
 * que importa tipos/tetos daqui para não divergir.
 */

export type AnimacaoVitrine = 'rolagem' | 'deslizar' | 'pulso' | 'zoom' | 'brilho' | 'nenhuma';

export interface BannerVitrine {
  id: string;
  titulo: string;
  texto: string;
  imagemUrl: string;
  animacao: AnimacaoVitrine;
  ativa: boolean;
}

export interface SecaoVitrine {
  id: string;
  titulo: string;
  produtoIds: number[];
  direcao: 'esquerda' | 'direita';
  animacao: AnimacaoVitrine;
  quantidade: number;
  ativa: boolean;
}

export interface CategoriaVitrine {
  categoria: string;
  imagemUrl: string;
  ativa: boolean;
}

export interface SeloVitrine {
  id: string;
  titulo: string;
  texto: string;
  icone: 'entrega' | 'preco' | 'seguranca' | 'qualidade';
  ativa: boolean;
}

export interface VitrineConfig {
  faixaAtiva: boolean;
  faixaMensagens: string[];
  banners: BannerVitrine[];
  secoes: SecaoVitrine[];
  categoriasRedondasAtiva: boolean;
  categorias: CategoriaVitrine[];
  selosAtivos: boolean;
  selos: SeloVitrine[];
}

export const ANIMACOES_VITRINE: readonly AnimacaoVitrine[] = [
  'rolagem',
  'deslizar',
  'pulso',
  'zoom',
  'brilho',
  'nenhuma',
];
export const ICONES_SELO_VITRINE: readonly SeloVitrine['icone'][] = [
  'entrega',
  'preco',
  'seguranca',
  'qualidade',
];

/** Tetos da vitrine — os mesmos no Zod de entrada e na normalização. */
export const LIMITES_VITRINE = {
  faixaMensagens: 8,
  faixaMensagemCaracteres: 80,
  banners: 6,
  secoes: 10,
  produtoIdsPorSecao: 60,
  quantidadeMinima: 1,
  quantidadeMaxima: 60,
  categorias: 30,
  selos: 6,
  idCaracteres: 40,
  tituloCaracteres: 120,
  textoCaracteres: 300,
  categoriaCaracteres: 80,
  seloTituloCaracteres: 60,
  seloTextoCaracteres: 120,
} as const;

/** Id de banner/seção/selo: slug curto (letras minúsculas, números e hífen). */
export const ID_VITRINE_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * URL de imagem aceita na vitrine (e no resto da aparência): vazia,
 * pública http/https ou a rota da imagem enviada do aparelho
 * (/api/appearance/images/logo|banner|vitrine-<slug>). Nada de
 * javascript:/data: guardado na configuração.
 */
export const URL_IMAGEM_APARENCIA_REGEX =
  /^\/api\/appearance\/(?:images|draft\/images)\/(logo|banner|vitrine-[a-z0-9-]{1,40})(\?v=[A-Za-z0-9]+(?:&preview=[a-f0-9]{32})?)?$/;

export function urlImagemAparenciaValida(valor: unknown): valor is string {
  return (
    typeof valor === 'string' &&
    valor.length <= 1000 &&
    (valor === '' || /^https?:\/\/\S+$/.test(valor) || URL_IMAGEM_APARENCIA_REGEX.test(valor))
  );
}

/** Vitrine padrão: reproduz a página inicial atual sem personalização. */
export const VITRINE_PADRAO: VitrineConfig = {
  faixaAtiva: true,
  faixaMensagens: [
    'Atendimento pelo WhatsApp',
    'Entrega garantida: receba onde você estiver',
    'Compra 100% segura',
    'Qualidade garantida',
  ],
  banners: [],
  secoes: [],
  categoriasRedondasAtiva: true,
  categorias: [],
  selosAtivos: true,
  selos: [
    {
      id: 'entrega',
      titulo: 'Entrega garantida',
      texto: 'Receba onde você estiver',
      icone: 'entrega',
      ativa: true,
    },
    {
      id: 'preco',
      titulo: 'Melhor custo-benefício',
      texto: 'Produtos com preço justo',
      icone: 'preco',
      ativa: true,
    },
    {
      id: 'seguranca',
      titulo: 'Compra 100% segura',
      texto: 'A conexão é criptografada',
      icone: 'seguranca',
      ativa: true,
    },
    {
      id: 'qualidade',
      titulo: 'Qualidade garantida',
      texto: 'Equipamentos profissionais',
      icone: 'qualidade',
      ativa: true,
    },
  ],
};

/** Cópia nova do padrão (ninguém muta o objeto compartilhado). */
export function vitrinePadrao(): VitrineConfig {
  return structuredClone(VITRINE_PADRAO);
}

// --- Normalização (leitura tolerante) -------------------------------------

const ehObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

const booleano = (valor: unknown, padrao: boolean): boolean =>
  typeof valor === 'boolean' ? valor : padrao;

/** Texto aparado e cortado no teto; tipo errado vira ''. */
const texto = (valor: unknown, teto: number): string =>
  typeof valor === 'string' ? valor.trim().slice(0, teto) : '';

const idValido = (valor: unknown): valor is string =>
  typeof valor === 'string' &&
  valor.length >= 1 &&
  valor.length <= LIMITES_VITRINE.idCaracteres &&
  ID_VITRINE_REGEX.test(valor);

const animacao = (valor: unknown): AnimacaoVitrine =>
  (ANIMACOES_VITRINE as readonly string[]).includes(valor as string)
    ? (valor as AnimacaoVitrine)
    : 'nenhuma';

const imagemUrl = (valor: unknown): string => (urlImagemAparenciaValida(valor) ? valor.trim() : '');

function normalizarMensagens(bruto: unknown): string[] {
  if (!Array.isArray(bruto)) return [...VITRINE_PADRAO.faixaMensagens];
  const vistas = new Set<string>();
  const mensagens: string[] = [];
  for (const item of bruto) {
    if (typeof item !== 'string') continue;
    const mensagem = item.trim();
    if (!mensagem || mensagem.length > LIMITES_VITRINE.faixaMensagemCaracteres) continue;
    if (vistas.has(mensagem)) continue;
    vistas.add(mensagem);
    mensagens.push(mensagem);
    if (mensagens.length >= LIMITES_VITRINE.faixaMensagens) break;
  }
  return mensagens;
}

function normalizarBanners(bruto: unknown): BannerVitrine[] {
  if (!Array.isArray(bruto)) return [];
  const ids = new Set<string>();
  const banners: BannerVitrine[] = [];
  for (const item of bruto) {
    if (!ehObjeto(item) || !idValido(item.id) || ids.has(item.id)) continue;
    ids.add(item.id);
    banners.push({
      id: item.id,
      titulo: texto(item.titulo, LIMITES_VITRINE.tituloCaracteres),
      texto: texto(item.texto, LIMITES_VITRINE.textoCaracteres),
      imagemUrl: imagemUrl(item.imagemUrl),
      animacao: animacao(item.animacao),
      ativa: booleano(item.ativa, true),
    });
    if (banners.length >= LIMITES_VITRINE.banners) break;
  }
  return banners;
}

function normalizarProdutoIds(bruto: unknown): number[] {
  if (!Array.isArray(bruto)) return [];
  const vistos = new Set<number>();
  const ids: number[] = [];
  for (const item of bruto) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item <= 0) continue;
    if (vistos.has(item)) continue;
    vistos.add(item);
    ids.push(item);
    if (ids.length >= LIMITES_VITRINE.produtoIdsPorSecao) break;
  }
  return ids;
}

function normalizarQuantidade(bruto: unknown): number {
  if (typeof bruto !== 'number' || !Number.isFinite(bruto)) return 10;
  return Math.min(
    LIMITES_VITRINE.quantidadeMaxima,
    Math.max(LIMITES_VITRINE.quantidadeMinima, Math.round(bruto)),
  );
}

function normalizarSecoes(bruto: unknown): SecaoVitrine[] {
  if (!Array.isArray(bruto)) return [];
  const ids = new Set<string>();
  const secoes: SecaoVitrine[] = [];
  for (const item of bruto) {
    if (!ehObjeto(item) || !idValido(item.id) || ids.has(item.id)) continue;
    ids.add(item.id);
    secoes.push({
      id: item.id,
      titulo: texto(item.titulo, LIMITES_VITRINE.tituloCaracteres),
      produtoIds: normalizarProdutoIds(item.produtoIds),
      direcao: item.direcao === 'direita' ? 'direita' : 'esquerda',
      animacao: animacao(item.animacao),
      quantidade: normalizarQuantidade(item.quantidade),
      ativa: booleano(item.ativa, true),
    });
    if (secoes.length >= LIMITES_VITRINE.secoes) break;
  }
  return secoes;
}

function normalizarCategorias(bruto: unknown): CategoriaVitrine[] {
  if (!Array.isArray(bruto)) return [];
  const vistas = new Set<string>();
  const categorias: CategoriaVitrine[] = [];
  for (const item of bruto) {
    if (!ehObjeto(item)) continue;
    const categoria = texto(item.categoria, LIMITES_VITRINE.categoriaCaracteres);
    if (!categoria || vistas.has(categoria.toLowerCase())) continue;
    vistas.add(categoria.toLowerCase());
    categorias.push({
      categoria,
      imagemUrl: imagemUrl(item.imagemUrl),
      ativa: booleano(item.ativa, true),
    });
    if (categorias.length >= LIMITES_VITRINE.categorias) break;
  }
  return categorias;
}

function normalizarSelos(bruto: unknown): SeloVitrine[] {
  if (!Array.isArray(bruto)) return structuredClone(VITRINE_PADRAO.selos);
  const ids = new Set<string>();
  const selos: SeloVitrine[] = [];
  for (const item of bruto) {
    if (!ehObjeto(item) || !idValido(item.id) || ids.has(item.id)) continue;
    // Ícone desconhecido a tela não sabe desenhar: descarta o selo.
    if (!(ICONES_SELO_VITRINE as readonly string[]).includes(item.icone as string)) continue;
    ids.add(item.id);
    selos.push({
      id: item.id,
      titulo: texto(item.titulo, LIMITES_VITRINE.seloTituloCaracteres),
      texto: texto(item.texto, LIMITES_VITRINE.seloTextoCaracteres),
      icone: item.icone as SeloVitrine['icone'],
      ativa: booleano(item.ativa, true),
    });
    if (selos.length >= LIMITES_VITRINE.selos) break;
  }
  return selos;
}

/**
 * Converte qualquer coisa salva (antiga, parcial ou corrompida) numa
 * VitrineConfig completa e dentro dos tetos. Nunca lança.
 */
export function normalizarVitrine(bruto: unknown): VitrineConfig {
  if (!ehObjeto(bruto)) return vitrinePadrao();
  return {
    faixaAtiva: booleano(bruto.faixaAtiva, VITRINE_PADRAO.faixaAtiva),
    faixaMensagens: normalizarMensagens(bruto.faixaMensagens),
    banners: normalizarBanners(bruto.banners),
    secoes: normalizarSecoes(bruto.secoes),
    categoriasRedondasAtiva: booleano(
      bruto.categoriasRedondasAtiva,
      VITRINE_PADRAO.categoriasRedondasAtiva,
    ),
    categorias: normalizarCategorias(bruto.categorias),
    selosAtivos: booleano(bruto.selosAtivos, VITRINE_PADRAO.selosAtivos),
    selos: normalizarSelos(bruto.selos),
  };
}
