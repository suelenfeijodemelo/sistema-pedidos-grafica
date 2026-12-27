import { z } from 'zod';
import { whatsappBrValido } from '../domain/whatsapp';
import { TEXTO_PADRAO_RECUPERACAO, VARIAVEIS_RECUPERACAO } from '@cardgraf/regras/recuperacao';
import { LIMITES_RODAPE, rodapePadrao, type RodapeConfig } from '../domain/rodape';
import {
  ANIMACOES_VITRINE,
  ICONES_SELO_VITRINE,
  ID_VITRINE_REGEX,
  LIMITES_VITRINE,
  URL_IMAGEM_APARENCIA_REGEX,
  vitrinePadrao,
  type VitrineConfig,
} from '../domain/vitrine';

// Tipos da vitrine moram no domínio puro; reexportados aqui porque é
// deste DTO que o resto do backend lê a aparência completa.
export type { LinkRodape, RodapeConfig } from '../domain/rodape';
export type {
  AnimacaoVitrine,
  BannerVitrine,
  CategoriaVitrine,
  SecaoVitrine,
  SeloVitrine,
  VitrineConfig,
} from '../domain/vitrine';

/** Personalização do dashboard/banners (admin) + pontos de retirada + clientes. */
const cor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida (use #RRGGBB).');
export const ANIMACOES_BANNER = [
  'nenhuma',
  'deslizar',
  'pulso',
  'zoom',
  'letreiro',
  'brilho',
] as const;

// Tema modular: cada área da tela (título, texto geral, descrição, card,
// banner, rodapé e menu) tem cor própria, e título/descrição têm tamanho
// de fonte próprio (px). Os campos são opcionais na ENTRADA de propósito:
// o PUT de aparência é parcial (o service mescla com o que já estava
// salvo), então um `.default()` aqui resetaria o tema a cada salvamento
// parcial. Os padrões moram em APARENCIA_PADRAO e são aplicados na leitura
// (ConfigService.aparencia), o que também mantém compatibilidade com o
// JSON antigo salvo sem estes campos.
/**
 * URL de imagem da aparência: vazia, pública (http/https) ou a rota da
 * imagem enviada do aparelho (/api/appearance/images/logo, .../banner ou
 * .../vitrine-<slug> p/ banners/categorias da vitrine). Nada de
 * javascript:/data: solto guardado no tema.
 */
const urlImagem = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (valor) =>
      valor === '' || /^https?:\/\/\S+$/.test(valor) || URL_IMAGEM_APARENCIA_REGEX.test(valor),
    'Informe uma URL pública começando com https:// ou escolha uma imagem do aparelho.',
  );

// --- Vitrine personalizável (página inicial) ------------------------------
// Na ENTRADA a vitrine é opcional (PUT parcial preserva a salva), mas se
// for enviada precisa vir COMPLETA e dentro dos tetos — nada de mesclar
// metade de uma lista. A leitura tolerante (JSON antigo/corrompido) é do
// domínio: normalizarVitrine em domain/vitrine.ts.
const idVitrine = z
  .string()
  .min(1, 'Informe o identificador do item da vitrine.')
  .max(LIMITES_VITRINE.idCaracteres, 'Identificador da vitrine muito longo.')
  .regex(ID_VITRINE_REGEX, 'Identificador inválido (use letras minúsculas, números e hífen).');
const animacaoVitrine = z.enum(
  ANIMACOES_VITRINE as unknown as readonly [
    'rolagem',
    'deslizar',
    'pulso',
    'zoom',
    'brilho',
    'nenhuma',
  ],
);

export const bannerVitrineSchema = z.object({
  id: idVitrine,
  titulo: z.string().trim().max(LIMITES_VITRINE.tituloCaracteres),
  texto: z.string().trim().max(LIMITES_VITRINE.textoCaracteres),
  imagemUrl: urlImagem,
  animacao: animacaoVitrine,
  ativa: z.boolean(),
});
export const secaoVitrineSchema = z.object({
  id: idVitrine,
  titulo: z.string().trim().max(LIMITES_VITRINE.tituloCaracteres),
  produtoIds: z
    .array(
      z
        .number()
        .int('Produto da seção precisa ser um número inteiro.')
        .positive('Produto da seção precisa ser um id válido.'),
    )
    .max(
      LIMITES_VITRINE.produtoIdsPorSecao,
      `Cada seção aceita no máximo ${LIMITES_VITRINE.produtoIdsPorSecao} produtos.`,
    )
    .refine((ids) => new Set(ids).size === ids.length, 'A seção tem produto repetido.'),
  direcao: z.enum(['esquerda', 'direita']),
  animacao: animacaoVitrine,
  quantidade: z
    .number()
    .int('Quantidade da seção precisa ser um número inteiro.')
    .min(LIMITES_VITRINE.quantidadeMinima, 'Quantidade da seção precisa ficar entre 1 e 60.')
    .max(LIMITES_VITRINE.quantidadeMaxima, 'Quantidade da seção precisa ficar entre 1 e 60.'),
  ativa: z.boolean(),
});
export const categoriaVitrineSchema = z.object({
  categoria: z
    .string()
    .trim()
    .min(1, 'Informe o nome da categoria.')
    .max(LIMITES_VITRINE.categoriaCaracteres),
  imagemUrl: urlImagem,
  ativa: z.boolean(),
});
export const seloVitrineSchema = z.object({
  id: idVitrine,
  titulo: z.string().trim().max(LIMITES_VITRINE.seloTituloCaracteres),
  texto: z.string().trim().max(LIMITES_VITRINE.seloTextoCaracteres),
  icone: z.enum(
    ICONES_SELO_VITRINE as unknown as readonly ['entrega', 'preco', 'seguranca', 'qualidade'],
  ),
  ativa: z.boolean(),
});
export const vitrineSchema = z.object({
  faixaAtiva: z.boolean(),
  faixaMensagens: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Mensagem da faixa não pode ficar vazia.')
        .max(
          LIMITES_VITRINE.faixaMensagemCaracteres,
          `Mensagem da faixa aceita no máximo ${LIMITES_VITRINE.faixaMensagemCaracteres} caracteres.`,
        ),
    )
    .max(
      LIMITES_VITRINE.faixaMensagens,
      `A faixa aceita no máximo ${LIMITES_VITRINE.faixaMensagens} mensagens.`,
    ),
  banners: z
    .array(bannerVitrineSchema)
    .max(LIMITES_VITRINE.banners, `A vitrine aceita no máximo ${LIMITES_VITRINE.banners} banners.`),
  secoes: z
    .array(secaoVitrineSchema)
    .max(LIMITES_VITRINE.secoes, `A vitrine aceita no máximo ${LIMITES_VITRINE.secoes} seções.`),
  categoriasRedondasAtiva: z.boolean(),
  categorias: z
    .array(categoriaVitrineSchema)
    .max(
      LIMITES_VITRINE.categorias,
      `A vitrine aceita no máximo ${LIMITES_VITRINE.categorias} categorias.`,
    ),
  selosAtivos: z.boolean(),
  selos: z
    .array(seloVitrineSchema)
    .max(LIMITES_VITRINE.selos, `A vitrine aceita no máximo ${LIMITES_VITRINE.selos} selos.`),
});

// --- Rodapé editável ---------------------------------------------------
// Igual à vitrine: opcional no PUT parcial (ausente = preserva o salvo),
// presente = precisa vir completo e dentro dos tetos. Destinos de link
// são fixos (rotas reais); a adm edita rótulo/visibilidade/textos/cores.
const linkRodape = <D extends readonly [string, ...string[]]>(destinos: D) =>
  z.object({
    destino: z.enum(destinos),
    rotulo: z
      .string()
      .trim()
      .min(1, 'Informe o texto do link do rodapé.')
      .max(LIMITES_RODAPE.rotuloCaracteres),
    visivel: z.boolean(),
  });
export const rodapeSchema = z.object({
  tituloInstitucional: z.string().trim().max(LIMITES_RODAPE.tituloCaracteres),
  linksInstitucional: z
    .array(linkRodape(['inicio', 'fale_conosco', 'politicas', 'balcoes'] as const))
    .max(4),
  tituloMinhaConta: z.string().trim().max(LIMITES_RODAPE.tituloCaracteres),
  linksMinhaConta: z
    .array(linkRodape(['meus_dados', 'pagamentos', 'meus_pedidos', 'carrinho'] as const))
    .max(4),
  tituloFale: z.string().trim().max(LIMITES_RODAPE.tituloCaracteres),
  textoFale: z.string().trim().max(200),
  endereco: z.string().trim().max(200),
  horario: z.string().trim().max(120),
  rotuloWhatsapp: z.string().trim().min(1).max(60),
  instagram: z.string().trim().max(60),
  mostrarInstagram: z.boolean(),
  tituloPagamento: z.string().trim().max(LIMITES_RODAPE.tituloCaracteres),
  formasPagamento: z
    .array(z.string().trim().min(1).max(LIMITES_RODAPE.formaCaracteres))
    .max(
      LIMITES_RODAPE.formasPagamento,
      `O rodapé aceita no máximo ${LIMITES_RODAPE.formasPagamento} formas de pagamento.`,
    ),
  tituloEntrega: z.string().trim().max(LIMITES_RODAPE.tituloCaracteres),
  textoEntrega: z.string().trim().max(LIMITES_RODAPE.textoCaracteres),
  textoPrazoEntrega: z.string().trim().max(LIMITES_RODAPE.textoCaracteres),
  rotuloBalcoes: z.string().trim().max(LIMITES_RODAPE.rotuloCaracteres),
  nomeMarca: z.string().trim().min(1).max(60),
  avisoPrazo: z.string().trim().max(LIMITES_RODAPE.textoCaracteres),
  avisoImpressao: z.string().trim().max(LIMITES_RODAPE.textoCaracteres),
  textoDireitos: z.string().trim().max(120),
  corFundo: cor,
  corTexto: cor,
  corTitulo: cor,
  corLink: cor,
});

export const aparenciaSchema = z.object({
  corPrimaria: cor.optional(),
  corSecundaria: cor.optional(),
  corFundo: cor.optional(),
  corTopo: cor.optional(),
  aviso: z.string().max(300).optional(),
  bannerTitulo: z.string().max(120).optional(),
  bannerTexto: z.string().max(300).optional(),
  bannerImagemUrl: urlImagem.optional(),
  bannerAnimacao: z.enum(ANIMACOES_BANNER).optional(),
  logoUrl: urlImagem.optional(),
  // Tamanho do banner: altura em px (0 = automática, o padrão de sempre;
  // a tela reduz proporcionalmente no celular via clamp) e largura em %
  // da área (100 = total; no celular fica sempre total p/ não apertar).
  bannerAlturaPx: z
    .number()
    .int('Altura do banner precisa ser um número inteiro.')
    .refine((valor) => valor === 0 || (valor >= 120 && valor <= 560), {
      message: 'Altura do banner: automática (0) ou entre 120 e 560 pixels.',
    })
    .optional(),
  bannerLarguraPercentual: z
    .number()
    .int('Largura do banner precisa ser um número inteiro.')
    .min(60, 'Largura do banner precisa ficar entre 60% e 100%.')
    .max(100, 'Largura do banner precisa ficar entre 60% e 100%.')
    .optional(),
  // Tema modular (cores em #RRGGBB; tamanhos em px, inteiros).
  corFonteTitulo: cor.optional(),
  corFonteGeral: cor.optional(),
  corFonteDescricao: cor.optional(),
  tamanhoTitulo: z
    .number()
    .int('Tamanho do título precisa ser um número inteiro.')
    .min(14, 'Tamanho do título precisa ficar entre 14 e 40.')
    .max(40, 'Tamanho do título precisa ficar entre 14 e 40.')
    .optional(),
  tamanhoDescricao: z
    .number()
    .int('Tamanho da descrição precisa ser um número inteiro.')
    .min(11, 'Tamanho da descrição precisa ficar entre 11 e 24.')
    .max(24, 'Tamanho da descrição precisa ficar entre 11 e 24.')
    .optional(),
  corCard: cor.optional(),
  corBanner: cor.optional(),
  corRodape: cor.optional(),
  corMenu: cor.optional(),
  // Textos do rodapé editáveis pela administradora (colunas "Fale com a
  // gente" e "Entrega"). Vazios = a tela mostra só o que é verdade sem
  // inventar endereço/horário (gráfica online, Recife/PE).
  rodapeEndereco: z.string().trim().max(200).optional(),
  rodapeHorario: z.string().trim().max(120).optional(),
  rodapeTextoEntrega: z.string().trim().max(200).optional(),
  // Vitrine da página inicial: opcional no PUT parcial (ausente =
  // preserva a salva); presente = precisa vir completa (vitrineSchema).
  vitrine: vitrineSchema.optional(),
  rodape: rodapeSchema.optional(),
  // Notificações externas ao cliente (e-mail/WhatsApp de pedido e de
  // status): a adm liga/desliga no Personalizar. Ausente no JSON antigo
  // = ligado (padrão em APARENCIA_PADRAO); desligar NÃO apaga a fila,
  // só registra 'nao_enviado' nos próximos eventos (manual §31).
  notificacoesEmailAtivas: z.boolean().optional(),
  notificacoesWhatsappAtivas: z.boolean().optional(),
});
/** Aparência completa (saída): todos os campos sempre presentes. */
export type AparenciaDto = Omit<Required<z.infer<typeof aparenciaSchema>>, 'vitrine' | 'rodape'> & {
  vitrine: VitrineConfig;
  rodape: RodapeConfig;
};
export const APARENCIA_PADRAO: AparenciaDto = {
  corPrimaria: '#ff2e88',
  corSecundaria: '#ffc400',
  corFundo: '#f6f3ef',
  corTopo: '#111111',
  aviso: '',
  bannerTitulo: '',
  bannerTexto: '',
  bannerImagemUrl: '',
  bannerAnimacao: 'deslizar',
  logoUrl: '',
  bannerAlturaPx: 0,
  bannerLarguraPercentual: 100,
  corFonteTitulo: '#111111',
  corFonteGeral: '#1c1c1c',
  corFonteDescricao: '#525252',
  tamanhoTitulo: 20,
  tamanhoDescricao: 14,
  corCard: '#ffffff',
  corBanner: '#111111',
  corRodape: '#111111',
  corMenu: '#111111',
  rodapeEndereco: '',
  rodapeHorario: '',
  rodapeTextoEntrega: '',
  vitrine: vitrinePadrao(),
  rodape: rodapePadrao(),
  notificacoesEmailAtivas: true,
  notificacoesWhatsappAtivas: true,
};

/**
 * Restaurar padrão (Fase 1, Rodada 6): a tela pode enviar a
 * personalização exatamente como está no formulário — inclusive edições
 * ainda não salvas — para ela virar a cópia de segurança do desfazer.
 * Se enviar, precisa vir completa e validada como qualquer aparência;
 * sem `aparenciaAtual`, o servidor copia a aparência já salva. Os
 * interruptores de avisos são operacionais e o service preserva os
 * salvos, sem restaurá-los junto com o visual.
 */
export const aparenciaCompletaSchema = aparenciaSchema.required();
export const restaurarPadraoAparenciaSchema = z
  .object({ aparenciaAtual: aparenciaCompletaSchema.optional() })
  .strict();
export type RestaurarPadraoAparenciaInput = z.infer<typeof restaurarPadraoAparenciaSchema>;

/** Desfazer restauração não recebe dado: usa só a cópia guardada no servidor. */
export const desfazerRestauracaoAparenciaSchema = z.object({}).strict();

/**
 * Imagem do aparelho já otimizada na tela (data URL). O teto de tamanho
 * aqui só limita o corpo da requisição; tipo/tamanho reais são conferidos
 * em domain/imagem-aparencia.ts (magic bytes + 180 KiB).
 */
export const imagemAparenciaSchema = z.object({
  dataUrl: z
    .string()
    .min(1, 'Escolha uma imagem do aparelho.')
    .max(260_000, 'A imagem ficou grande demais. Escolha uma imagem menor ou use uma URL.'),
  // Editor visual (4A): imagem enviada dentro do rascunho fica só no
  // rascunho (URL de prévia com token), sem aparecer no site publicado.
  rascunho: z.boolean().optional().default(false),
});

/** Editor visual (4A): salvar rascunho exige a aparência completa da tela. */
export const rascunhoAparenciaSchema = z
  .object({ appearance: aparenciaCompletaSchema })
  .strict();
export type RascunhoAparenciaInput = z.infer<typeof rascunhoAparenciaSchema>;
/** Publicar/descartar/voltar versão não recebem aparência: usam o guardado. */
export const acaoEditorAparenciaSchema = z.object({}).strict();
export type ImagemAparenciaInput = z.infer<typeof imagemAparenciaSchema>;

export const pontoRetiradaSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do ponto de retirada.').max(120),
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  active: z.boolean().optional(),
});
export type PontoRetiradaDtoInput = z.infer<typeof pontoRetiradaSchema>;

// WhatsApp da ficha: opcional, mas quando informado precisa ser válido
// com DDD — a duplicidade compara o número normalizado (Rodada 2).
const whatsappClienteSchema = z
  .string()
  .trim()
  .max(30)
  .refine(whatsappBrValido, 'Informe um WhatsApp válido com DDD, ex.: (81) 99999-9999.');
export const clienteSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do cliente.').max(120),
  whatsapp: whatsappClienteSchema.optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  document: z.string().trim().max(30).optional().default(''),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  // Legado aceito e ignorado: estado civil não é mais coletado
  // (Fase 1, Rodada 4); valor antigo na ficha fica preservado.
  maritalStatus: z.string().trim().max(40).nullable().optional(),
});
export const atualizarClienteSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  whatsapp: whatsappClienteSchema.optional(),
  address: z.string().trim().max(300).optional(),
  document: z.string().trim().max(30).optional(),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  // Legado aceito e ignorado (ver clienteSchema).
  maritalStatus: z.string().trim().max(40).nullable().optional(),
});
export const atualizarPontoRetiradaSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  address: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(300).optional(),
  active: z.boolean().optional(),
});
export type ClienteInput = z.infer<typeof clienteSchema>;

/**
 * DTO de saída da ficha de cliente: campos explícitos, sem estado
 * civil. A coluna antiga continua no banco (histórico preservado),
 * mas não é exibida nem coletada desde a Fase 1, Rodada 4.
 */
export interface ClienteDto {
  id: number;
  userId: number | null;
  name: string;
  whatsapp: string;
  address: string;
  document: string;
  birthDate: string | null;
  personType: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function clienteDto(c: {
  id: number;
  userId: number | null;
  name: string;
  whatsapp: string;
  address: string;
  document: string;
  birthDate: string | null;
  personType: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}): ClienteDto {
  return {
    id: c.id,
    userId: c.userId,
    name: c.name,
    whatsapp: c.whatsapp,
    address: c.address,
    document: c.document,
    birthDate: c.birthDate,
    personType: c.personType,
    archivedAt: c.archivedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

/**
 * Recuperação de pedidos (Fase 2, item 4.6): configuração própria,
 * fora da aparência — restaurar o visual do Personalizar nunca apaga
 * nem desliga a recuperação. O marco `enabledSince` é do servidor:
 * mensagem automática só para pedido criado depois de ligar.
 */
export const recuperacaoPedidosSchema = z.object({
  enabled: z.boolean(),
  text: z
    .string()
    .trim()
    .min(20, 'Escreva a mensagem de recuperação (pelo menos 20 caracteres).')
    .max(1000, 'A mensagem de recuperação ficou longa demais (máximo 1000 caracteres).')
    .refine(
      (texto) =>
        [...texto.matchAll(/\{([^{}]+)\}/g)].every((m) =>
          (VARIAVEIS_RECUPERACAO as readonly string[]).includes(m[1].trim()),
        ),
      'Use só as variáveis {nome}, {codigo}, {valor} e {link} na mensagem de recuperação.',
    ),
});
export type RecuperacaoPedidosInput = z.infer<typeof recuperacaoPedidosSchema>;
export interface RecuperacaoPedidosDto extends RecuperacaoPedidosInput {
  /** Marco de estreia/religada registrado pelo servidor (null = nunca ligou). */
  enabledSince: string | null;
}
export const RECUPERACAO_PADRAO: RecuperacaoPedidosDto = {
  enabled: true,
  text: TEXTO_PADRAO_RECUPERACAO,
  enabledSince: null,
};
