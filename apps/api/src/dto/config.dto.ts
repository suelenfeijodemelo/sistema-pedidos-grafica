import { z } from 'zod';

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
 * imagem enviada do aparelho (/api/appearance/images/...). Nada de
 * javascript:/data: solto guardado no tema.
 */
const urlImagem = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (valor) =>
      valor === '' ||
      /^https?:\/\/\S+$/.test(valor) ||
      /^\/api\/appearance\/images\/(logo|banner)(\?v=[A-Za-z0-9]+)?$/.test(valor),
    'Informe uma URL pública começando com https:// ou escolha uma imagem do aparelho.',
  );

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
});
/** Aparência completa (saída): todos os campos sempre presentes. */
export type AparenciaDto = Required<z.infer<typeof aparenciaSchema>>;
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
};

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
});
export type ImagemAparenciaInput = z.infer<typeof imagemAparenciaSchema>;

export const pontoRetiradaSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do ponto de retirada.').max(120),
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  active: z.boolean().optional(),
});
export type PontoRetiradaDtoInput = z.infer<typeof pontoRetiradaSchema>;

export const clienteSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do cliente.').max(120),
  whatsapp: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  document: z.string().trim().max(30).optional().default(''),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  maritalStatus: z.string().trim().max(40).nullable().optional(),
});
export const atualizarClienteSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  whatsapp: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  document: z.string().trim().max(30).optional(),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  maritalStatus: z.string().trim().max(40).nullable().optional(),
});
export const atualizarPontoRetiradaSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  address: z.string().trim().max(300).optional(),
  notes: z.string().trim().max(300).optional(),
  active: z.boolean().optional(),
});
export type ClienteInput = z.infer<typeof clienteSchema>;
