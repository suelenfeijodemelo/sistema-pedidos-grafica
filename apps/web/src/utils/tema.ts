import type { CSSProperties } from 'react';
import { FRASE_PRAZO_OFICIAL } from './format';
import {
  cidadeUfIdentidade,
  normalizarIdentidade,
  type IdentidadeInstalacao,
} from '@cardgraf/regras/identidade';
import { identidadeAtual } from './identidade-atual';

export { FRASE_PRAZO_OFICIAL };
import type {
  AnimacaoVitrine,
  Aparencia,
  BannerVitrine,
  CategoriaVitrine,
  LinkRodapeInstitucional,
  LinkRodapeMinhaConta,
  RodapeConfig,
  SecaoVitrine,
  SeloVitrine,
  VitrineConfig,
} from '../types';

/**
 * Tema modular do sistema: a administradora personaliza cores e tamanhos
 * de fonte em "Personalizar" e tudo vira variável CSS (--cg-*) aplicada
 * no sistema inteiro (menu, banner, cards, rodapé, títulos, descrições).
 * Os padrões abaixo são o visual inicial (preto, rosa/magenta e amarelo).
 */
export const TEMA_PADRAO: Pick<
  Aparencia,
  | 'corPrimaria'
  | 'corSecundaria'
  | 'corFundo'
  | 'corTopo'
  | 'corFonteTitulo'
  | 'corFonteGeral'
  | 'corFonteDescricao'
  | 'tamanhoTitulo'
  | 'tamanhoDescricao'
  | 'corCard'
  | 'corBanner'
  | 'corRodape'
  | 'corMenu'
  | 'bannerAlturaPx'
  | 'bannerLarguraPercentual'
> = {
  corPrimaria: '#ff2e88',
  corSecundaria: '#ffc400',
  corFundo: '#f6f3ef',
  corTopo: '#111111',
  corFonteTitulo: '#111111',
  corFonteGeral: '#1c1c1c',
  corFonteDescricao: '#525252',
  tamanhoTitulo: 20,
  tamanhoDescricao: 14,
  corCard: '#ffffff',
  corBanner: '#111111',
  corRodape: '#111111',
  corMenu: '#111111',
  bannerAlturaPx: 0,
  bannerLarguraPercentual: 100,
};

/**
 * Vitrine padrão da página de início: faixa de mensagens ativa, selos de
 * confiança e categorias redondas ligados; banners/seções/categorias
 * vazios (o banner legado e a seção "Nossos produtos" assumem até a
 * administradora configurar os dela em Personalizar).
 */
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
      id: 'selo-entrega',
      titulo: 'Entrega garantida',
      texto: 'Receba onde você estiver',
      icone: 'entrega',
      ativa: true,
    },
    {
      id: 'selo-preco',
      titulo: 'Preço que cabe no bolso',
      texto: 'Orçamento claro, sem surpresa',
      icone: 'preco',
      ativa: true,
    },
    {
      id: 'selo-seguranca',
      titulo: 'Compra 100% segura',
      texto: 'Seus dados protegidos do pedido à entrega',
      icone: 'seguranca',
      ativa: true,
    },
    {
      id: 'selo-qualidade',
      titulo: 'Qualidade garantida',
      texto: 'Impressão conferida antes da entrega',
      icone: 'qualidade',
      ativa: true,
    },
  ],
};

const ANIMACOES_VITRINE: AnimacaoVitrine[] = [
  'rolagem',
  'deslizar',
  'pulso',
  'zoom',
  'brilho',
  'nenhuma',
];
const ICONES_SELO: SeloVitrine['icone'][] = ['entrega', 'preco', 'seguranca', 'qualidade'];

/** Texto seguro com teto (config antiga/corrompida nunca quebra a tela). */
const textoVitrine = (valor: unknown, teto: number) =>
  typeof valor === 'string' ? valor.trim().slice(0, teto) : '';
/** URL de imagem: aceita endereço ou data URL do aparelho (sem truncar). */
const imagemVitrine = (valor: unknown) =>
  typeof valor === 'string' && valor.length <= 600_000 ? valor : '';
const animacaoVitrine = (valor: unknown): AnimacaoVitrine =>
  ANIMACOES_VITRINE.includes(valor as AnimacaoVitrine) ? (valor as AnimacaoVitrine) : 'nenhuma';
const ativaVitrine = (valor: unknown) => valor !== false;
const listaVitrine = (valor: unknown): Record<string, unknown>[] =>
  Array.isArray(valor)
    ? valor.filter(
        (item): item is Record<string, unknown> =>
          !!item && typeof item === 'object' && !Array.isArray(item),
      )
    : [];

/**
 * Normaliza a vitrine de forma defensiva: completa o que falta com o
 * padrão, corta nos tetos, remove duplicados e ignora itens inválidos.
 * Lista presente (mesmo vazia) é respeitada — é a administradora quem
 * decidiu esvaziar; só campo ausente/inválido cai no padrão.
 */
export function normalizarVitrine(vitrine: unknown): VitrineConfig {
  const v = (vitrine && typeof vitrine === 'object' ? vitrine : {}) as Record<string, unknown>;

  const faixaMensagens: string[] = [];
  if (Array.isArray(v.faixaMensagens)) {
    const vistas = new Set<string>();
    for (const mensagem of v.faixaMensagens) {
      const texto = textoVitrine(mensagem, 120);
      const chave = texto.toLowerCase();
      if (!texto || vistas.has(chave)) continue;
      vistas.add(chave);
      faixaMensagens.push(texto);
      if (faixaMensagens.length >= 8) break;
    }
  } else {
    faixaMensagens.push(...VITRINE_PADRAO.faixaMensagens);
  }

  const banners: BannerVitrine[] = [];
  const idsBanner = new Set<string>();
  for (const item of listaVitrine(v.banners).slice(0, 6)) {
    const id = textoVitrine(item.id, 80) || `banner-${banners.length + 1}`;
    if (idsBanner.has(id)) continue;
    idsBanner.add(id);
    banners.push({
      id,
      titulo: textoVitrine(item.titulo, 120),
      texto: textoVitrine(item.texto, 300),
      imagemUrl: imagemVitrine(item.imagemUrl),
      animacao: animacaoVitrine(item.animacao),
      ativa: ativaVitrine(item.ativa),
    });
  }

  const secoes: SecaoVitrine[] = [];
  const idsSecao = new Set<string>();
  for (const item of listaVitrine(v.secoes).slice(0, 10)) {
    const id = textoVitrine(item.id, 80) || `secao-${secoes.length + 1}`;
    if (idsSecao.has(id)) continue;
    idsSecao.add(id);
    const produtoIds = Array.isArray(item.produtoIds)
      ? [
          ...new Set(
            item.produtoIds.filter(
              (idProduto): idProduto is number =>
                Number.isInteger(idProduto) && (idProduto as number) > 0,
            ),
          ),
        ].slice(0, 60)
      : [];
    const quantidadeBruta = Number(item.quantidade);
    secoes.push({
      id,
      titulo: textoVitrine(item.titulo, 80) || 'Nossos produtos',
      produtoIds,
      direcao: item.direcao === 'direita' ? 'direita' : 'esquerda',
      animacao: animacaoVitrine(item.animacao),
      quantidade:
        Number.isFinite(quantidadeBruta) && quantidadeBruta > 0
          ? Math.min(60, Math.round(quantidadeBruta))
          : Math.max(1, produtoIds.length || 12),
      ativa: ativaVitrine(item.ativa),
    });
  }

  const categorias: CategoriaVitrine[] = [];
  const nomesCategoria = new Set<string>();
  for (const item of listaVitrine(v.categorias).slice(0, 30)) {
    const categoria = textoVitrine(item.categoria, 80);
    const chave = categoria.toLowerCase();
    if (!categoria || nomesCategoria.has(chave)) continue;
    nomesCategoria.add(chave);
    categorias.push({
      categoria,
      imagemUrl: imagemVitrine(item.imagemUrl),
      ativa: ativaVitrine(item.ativa),
    });
  }

  const selos: SeloVitrine[] = [];
  const idsSelo = new Set<string>();
  if (Array.isArray(v.selos)) {
    for (const item of listaVitrine(v.selos).slice(0, 6)) {
      const id = textoVitrine(item.id, 80) || `selo-${selos.length + 1}`;
      if (idsSelo.has(id)) continue;
      idsSelo.add(id);
      selos.push({
        id,
        titulo: textoVitrine(item.titulo, 80),
        texto: textoVitrine(item.texto, 160),
        icone: ICONES_SELO.includes(item.icone as SeloVitrine['icone'])
          ? (item.icone as SeloVitrine['icone'])
          : 'qualidade',
        ativa: ativaVitrine(item.ativa),
      });
    }
  }

  return {
    faixaAtiva: ativaVitrine(v.faixaAtiva),
    faixaMensagens,
    banners,
    secoes,
    categoriasRedondasAtiva: ativaVitrine(v.categoriasRedondasAtiva),
    categorias,
    selosAtivos: ativaVitrine(v.selosAtivos),
    selos: Array.isArray(v.selos) ? selos : VITRINE_PADRAO.selos.map((selo) => ({ ...selo })),
  };
}

/**
 * Rodapé padrão (visual/textos de hoje): a administradora edita tudo em
 * Personalizar (EditorRodape) e pode restaurar este padrão com 1 toque.
 * Endereço/horário nascem vazios — nenhum dado é inventado. Nome,
 * cidade, Instagram e direitos derivam da identidade da instalação;
 * configuração salva antiga é preservada campo a campo.
 */
export const RODAPE_PADRAO: RodapeConfig = {
  tituloInstitucional: 'Institucional',
  linksInstitucional: [
    { destino: 'inicio', rotulo: 'Início', visivel: true },
    { destino: 'fale_conosco', rotulo: 'Fale conosco', visivel: true },
    { destino: 'politicas', rotulo: 'Políticas de uso e privacidade', visivel: true },
    { destino: 'balcoes', rotulo: 'Balcões / pontos de retirada', visivel: true },
  ],
  tituloMinhaConta: 'Minha conta',
  linksMinhaConta: [
    { destino: 'meus_dados', rotulo: 'Meus dados', visivel: true },
    { destino: 'pagamentos', rotulo: 'Pagamentos', visivel: true },
    { destino: 'meus_pedidos', rotulo: 'Meus pedidos', visivel: true },
    { destino: 'carrinho', rotulo: 'Carrinho', visivel: true },
  ],
  tituloFale: 'Fale com a gente',
  textoFale: 'Gráfica online',
  endereco: '',
  horario: '',
  rotuloWhatsapp: 'Fale por WhatsApp',
  instagram: '',
  mostrarInstagram: false,
  tituloPagamento: 'Pagamento',
  formasPagamento: [
    'Pix',
    'Dinheiro',
    'Cartão de crédito',
    'Cartão de débito',
    'Transferência',
    'Boleto',
  ],
  tituloEntrega: 'Entrega',
  textoEntrega:
    'Entrega no endereço informado no pedido ou retirada em um balcão/ponto de retirada.',
  textoPrazoEntrega: FRASE_PRAZO_OFICIAL,
  rotuloBalcoes: 'Ver balcões / pontos de retirada',
  nomeMarca: 'MINHA GRÁFICA',
  avisoPrazo: FRASE_PRAZO_OFICIAL,
  avisoImpressao:
    'O pedido só é colocado para impressão após o pagamento de no mínimo 50% do valor total.',
  textoDireitos: '© {ano} Minha Gráfica',
  corFundo: '#111111',
  corTexto: '#ffffff',
  corTitulo: '#ffffff',
  corLink: '#ffffff',
};

export function rodapePadraoIdentidade(
  identidade: Partial<IdentidadeInstalacao> = identidadeAtual(),
): RodapeConfig {
  const i = normalizarIdentidade(identidade);
  const cidadeUf = cidadeUfIdentidade(i);
  return {
    ...RODAPE_PADRAO,
    linksInstitucional: RODAPE_PADRAO.linksInstitucional.map((l) => ({ ...l })),
    linksMinhaConta: RODAPE_PADRAO.linksMinhaConta.map((l) => ({ ...l })),
    formasPagamento: [...RODAPE_PADRAO.formasPagamento],
    textoFale: cidadeUf ? `Gráfica online • ${cidadeUf}` : 'Gráfica online',
    endereco: i.address,
    instagram: i.instagram,
    mostrarInstagram: Boolean(i.instagram),
    nomeMarca: i.shortName.toUpperCase(),
    textoDireitos: `© {ano} ${i.shortName}`,
  };
}

/** Texto do rodapé com teto; ausente/inválido cai no padrão. */
const textoRodape = (valor: unknown, padrao: string, teto: number) =>
  typeof valor === 'string' ? valor.slice(0, teto) : padrao;
const corRodape = (valor: unknown, padrao: string) =>
  typeof valor === 'string' && /^#[0-9a-fA-F]{6}$/.test(valor) ? valor : padrao;

/** Links: todos os destinos sempre presentes, na ordem padrão. */
function normalizarLinksRodape<D extends string>(
  valor: unknown,
  padrao: { destino: D; rotulo: string; visivel: boolean }[],
): { destino: D; rotulo: string; visivel: boolean }[] {
  const itens = Array.isArray(valor) ? valor : [];
  return padrao.map((linkPadrao) => {
    const item = itens.find(
      (i): i is Record<string, unknown> =>
        !!i &&
        typeof i === 'object' &&
        (i as Record<string, unknown>).destino === linkPadrao.destino,
    );
    if (!item) return { ...linkPadrao };
    const rotulo = typeof item.rotulo === 'string' ? item.rotulo.slice(0, 80) : '';
    return {
      destino: linkPadrao.destino,
      rotulo: rotulo.trim() ? rotulo : linkPadrao.rotulo,
      visivel: item.visivel !== false,
    };
  });
}

/**
 * Normaliza o rodapé de forma defensiva (config antiga/parcial nunca
 * quebra a tela). Sem `rodape` salvo, os campos legados da aparência
 * (rodapeEndereco/Horario/TextoEntrega) preenchem endereço, horário e
 * texto de entrega. Texto presente — mesmo vazio — é respeitado (a
 * administradora pode apagar um texto); só ausente/inválido usa o padrão.
 */
export function normalizarRodape(
  rodape: unknown,
  legado?: { endereco?: string; horario?: string; textoEntrega?: string; corFundo?: string },
  identidade: Partial<IdentidadeInstalacao> = identidadeAtual(),
): RodapeConfig {
  const r = (rodape && typeof rodape === 'object' ? rodape : null) as Record<
    string,
    unknown
  > | null;
  const d = rodapePadraoIdentidade(identidade);
  if (!r) {
    return {
      ...d,
      linksInstitucional: d.linksInstitucional.map((l) => ({ ...l })),
      linksMinhaConta: d.linksMinhaConta.map((l) => ({ ...l })),
      formasPagamento: [...d.formasPagamento],
      endereco: (legado?.endereco ?? '').slice(0, 200),
      horario: (legado?.horario ?? '').slice(0, 120),
      textoEntrega: legado?.textoEntrega?.trim()
        ? legado.textoEntrega.slice(0, 300)
        : d.textoEntrega,
      // Sem rodapé salvo, a cor antiga do rodapé vira o fundo dele.
      corFundo: corRodape(legado?.corFundo, d.corFundo),
    };
  }
  const formas: string[] = [];
  if (Array.isArray(r.formasPagamento)) {
    for (const forma of r.formasPagamento) {
      const texto = typeof forma === 'string' ? forma.trim().slice(0, 40) : '';
      if (texto && !formas.some((f) => f.toLowerCase() === texto.toLowerCase())) formas.push(texto);
      if (formas.length >= 12) break;
    }
  }
  return {
    tituloInstitucional: textoRodape(r.tituloInstitucional, d.tituloInstitucional, 80),
    linksInstitucional: normalizarLinksRodape(
      r.linksInstitucional,
      d.linksInstitucional,
    ) as LinkRodapeInstitucional[],
    tituloMinhaConta: textoRodape(r.tituloMinhaConta, d.tituloMinhaConta, 80),
    linksMinhaConta: normalizarLinksRodape(
      r.linksMinhaConta,
      d.linksMinhaConta,
    ) as LinkRodapeMinhaConta[],
    tituloFale: textoRodape(r.tituloFale, d.tituloFale, 80),
    textoFale: textoRodape(r.textoFale, d.textoFale, 200),
    endereco: textoRodape(r.endereco, d.endereco, 200),
    horario: textoRodape(r.horario, d.horario, 120),
    rotuloWhatsapp: textoRodape(r.rotuloWhatsapp, d.rotuloWhatsapp, 80),
    instagram: textoRodape(r.instagram, d.instagram, 60),
    mostrarInstagram: r.mostrarInstagram !== false,
    tituloPagamento: textoRodape(r.tituloPagamento, d.tituloPagamento, 80),
    // Lista presente (mesmo vazia) é decisão da administradora.
    formasPagamento: Array.isArray(r.formasPagamento) ? formas : [...d.formasPagamento],
    tituloEntrega: textoRodape(r.tituloEntrega, d.tituloEntrega, 80),
    textoEntrega: textoRodape(r.textoEntrega, d.textoEntrega, 300),
    textoPrazoEntrega: textoRodape(r.textoPrazoEntrega, d.textoPrazoEntrega, 300),
    rotuloBalcoes: textoRodape(r.rotuloBalcoes, d.rotuloBalcoes, 80),
    nomeMarca: textoRodape(r.nomeMarca, d.nomeMarca, 60),
    avisoPrazo: textoRodape(r.avisoPrazo, d.avisoPrazo, 300),
    avisoImpressao: textoRodape(r.avisoImpressao, d.avisoImpressao, 300),
    textoDireitos: textoRodape(r.textoDireitos, d.textoDireitos, 120),
    corFundo: corRodape(r.corFundo, d.corFundo),
    corTexto: corRodape(r.corTexto, d.corTexto),
    corTitulo: corRodape(r.corTitulo, d.corTitulo),
    corLink: corRodape(r.corLink, d.corLink),
  };
}

/** Cópia nova do rodapé padrão (botão "restaurar padrão" do editor). */
export function rodapePadrao(
  identidade: Partial<IdentidadeInstalacao> = identidadeAtual(),
): RodapeConfig {
  return normalizarRodape(undefined, undefined, identidade);
}

const hexValido = (valor: unknown, padrao: string) =>
  typeof valor === 'string' && /^#[0-9a-fA-F]{6}$/.test(valor) ? valor : padrao;

const tamanhoValido = (valor: unknown, padrao: number, min: number, max: number) => {
  const numero = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(numero) && numero > 0
    ? Math.min(max, Math.max(min, Math.round(numero)))
    : padrao;
};

/**
 * Completa a aparência com os padrões: protege a tela se a API (ou uma
 * aparência salva antes desta versão) não trouxer algum campo do tema.
 */
export function normalizarAparencia(
  aparencia: Partial<Aparencia> | null | undefined,
  identidade: Partial<IdentidadeInstalacao> = identidadeAtual(),
): Aparencia {
  const a = aparencia ?? {};
  const rodape = normalizarRodape(a.rodape, {
    endereco: typeof a.rodapeEndereco === 'string' ? a.rodapeEndereco : '',
    horario: typeof a.rodapeHorario === 'string' ? a.rodapeHorario : '',
    textoEntrega: typeof a.rodapeTextoEntrega === 'string' ? a.rodapeTextoEntrega : '',
    corFundo: typeof a.corRodape === 'string' ? a.corRodape : '',
  }, identidade);
  return {
    corPrimaria: hexValido(a.corPrimaria, TEMA_PADRAO.corPrimaria),
    corSecundaria: hexValido(a.corSecundaria, TEMA_PADRAO.corSecundaria),
    corFundo: hexValido(a.corFundo, TEMA_PADRAO.corFundo),
    corTopo: hexValido(a.corTopo, TEMA_PADRAO.corTopo),
    corFonteTitulo: hexValido(a.corFonteTitulo, TEMA_PADRAO.corFonteTitulo),
    corFonteGeral: hexValido(a.corFonteGeral, TEMA_PADRAO.corFonteGeral),
    corFonteDescricao: hexValido(a.corFonteDescricao, TEMA_PADRAO.corFonteDescricao),
    tamanhoTitulo: tamanhoValido(a.tamanhoTitulo, TEMA_PADRAO.tamanhoTitulo, 14, 40),
    tamanhoDescricao: tamanhoValido(a.tamanhoDescricao, TEMA_PADRAO.tamanhoDescricao, 11, 24),
    corCard: hexValido(a.corCard, TEMA_PADRAO.corCard),
    corBanner: hexValido(a.corBanner, TEMA_PADRAO.corBanner),
    // corRodape legado acompanha o fundo configurado no rodapé.
    corRodape: rodape.corFundo,
    corMenu: hexValido(a.corMenu, TEMA_PADRAO.corMenu),
    aviso: a.aviso ?? '',
    bannerTitulo: a.bannerTitulo ?? '',
    bannerTexto: a.bannerTexto ?? '',
    bannerImagemUrl: a.bannerImagemUrl ?? '',
    bannerAnimacao: a.bannerAnimacao ?? 'nenhuma',
    logoUrl: a.logoUrl ?? '',
    // Tema antigo sem estes campos: altura automática + largura total
    // (exatamente o visual de antes).
    bannerAlturaPx:
      typeof a.bannerAlturaPx === 'number' && a.bannerAlturaPx >= 120
        ? Math.min(560, Math.round(a.bannerAlturaPx))
        : 0,
    bannerLarguraPercentual: tamanhoValido(a.bannerLarguraPercentual, 100, 60, 100),
    // Legados mantidos e sincronizados com o rodapé configurável.
    rodapeEndereco: rodape.endereco,
    rodapeHorario: rodape.horario,
    rodapeTextoEntrega: rodape.textoEntrega,
    vitrine: normalizarVitrine(a.vitrine),
    rodape,
    // JSON antigo sem os interruptores = avisos ligados (padrão).
    notificacoesEmailAtivas: a.notificacoesEmailAtivas !== false,
    notificacoesWhatsappAtivas: a.notificacoesWhatsappAtivas !== false,
  };
}

/** Variáveis CSS do tema, para aplicar num elemento (App ou prévia). */
export function variaveisTema(aparencia: Partial<Aparencia> | null | undefined): CSSProperties {
  const a = normalizarAparencia(aparencia);
  return {
    '--cg-fonte-titulo': a.corFonteTitulo,
    '--cg-fonte-geral': a.corFonteGeral,
    '--cg-fonte-descricao': a.corFonteDescricao,
    '--cg-tamanho-titulo': `${a.tamanhoTitulo}px`,
    '--cg-tamanho-descricao': `${a.tamanhoDescricao}px`,
    '--cg-card': a.corCard,
    '--cg-banner': a.corBanner,
    '--cg-rodape': a.rodape.corFundo,
    '--cg-menu': a.corMenu,
    '--cg-fundo': a.corFundo,
    '--cg-primaria': a.corPrimaria,
    '--cg-secundaria': a.corSecundaria,
    '--cg-topo': a.corTopo,
    '--cg-banner-altura': a.bannerAlturaPx > 0 ? `${a.bannerAlturaPx}px` : 'auto',
    '--cg-banner-largura': `${a.bannerLarguraPercentual}%`,
  } as CSSProperties;
}

/** Aplica o tema na página inteira (variáveis no <html> + fundo do body). */
export function aplicarTema(aparencia: Partial<Aparencia> | null | undefined) {
  const variaveis = variaveisTema(aparencia) as Record<string, string>;
  for (const [nome, valor] of Object.entries(variaveis)) {
    document.documentElement.style.setProperty(nome, valor);
  }
  document.body.style.background = variaveis['--cg-fundo'];
}
