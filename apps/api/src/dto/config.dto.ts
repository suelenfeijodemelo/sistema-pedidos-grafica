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
export const aparenciaSchema = z.object({
  corPrimaria: cor.optional(),
  corSecundaria: cor.optional(),
  corFundo: cor.optional(),
  corTopo: cor.optional(),
  aviso: z.string().max(300).optional(),
  bannerTitulo: z.string().max(120).optional(),
  bannerTexto: z.string().max(300).optional(),
  bannerImagemUrl: z.string().max(1000).optional(),
  bannerAnimacao: z.enum(ANIMACOES_BANNER).optional(),
  logoUrl: z.string().max(1000).optional(),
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
  corFonteTitulo: '#111111',
  corFonteGeral: '#1c1c1c',
  corFonteDescricao: '#525252',
  tamanhoTitulo: 20,
  tamanhoDescricao: 14,
  corCard: '#ffffff',
  corBanner: '#111111',
  corRodape: '#111111',
  corMenu: '#111111',
};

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
