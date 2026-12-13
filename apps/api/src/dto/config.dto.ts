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
});
export type AparenciaDto = z.infer<typeof aparenciaSchema> & {
  corPrimaria: string;
  corSecundaria: string;
  corFundo: string;
  corTopo: string;
  aviso: string;
  bannerTitulo: string;
  bannerTexto: string;
  bannerImagemUrl: string;
  bannerAnimacao: string;
  logoUrl: string;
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
