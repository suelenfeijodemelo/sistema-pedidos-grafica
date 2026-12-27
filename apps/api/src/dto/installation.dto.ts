import { z } from 'zod';
import { fusoValido, MODOS_CATALOGO_INSTALACAO } from '@cardgraf/regras/identidade';
import { whatsappBrValido } from '../domain/whatsapp';

/**
 * DTO da identidade da instalação (5A). A validação nomeia o campo:
 * URL pública sem credenciais, WhatsApp brasileiro ou vazio, Instagram
 * simples, fuso IANA real e prefixo curto de pedido novo.
 */
const textoOpcional = (max: number) => z.string().trim().max(max).optional();
const urlPublica = z
  .string()
  .trim()
  .max(300)
  .refine((valor) => {
    if (!valor) return true;
    try {
      const url = new URL(valor);
      return (
        (url.protocol === 'https:' || url.protocol === 'http:') &&
        !url.username &&
        !url.password &&
        Boolean(url.hostname)
      );
    } catch {
      return false;
    }
  }, 'Informe a URL pública completa, começando com https://, sem usuário/senha nela.');

export const identidadeEntradaSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(1, 'Informe o nome da gráfica.')
    .max(120)
    .optional(),
  shortName: textoOpcional(60),
  publicUrl: urlPublica.optional(),
  whatsapp: z
    .string()
    .trim()
    .max(30)
    .refine(
      (valor) => !valor || whatsappBrValido(valor),
      'Informe o WhatsApp da gráfica com DDD, ex.: (81) 99999-9999, ou deixe vazio.',
    )
    .optional(),
  instagram: z
    .string()
    .trim()
    .max(80)
    .refine(
      (valor) =>
        !valor ||
        /^@?[A-Za-z0-9._]{1,60}$/.test(valor) ||
        /^https?:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]+\/?$/.test(valor),
      'Informe o Instagram como @sua.grafica ou deixe vazio.',
    )
    .optional(),
  senderName: textoOpcional(120),
  senderEmail: z
    .string()
    .trim()
    .max(160)
    .refine(
      (valor) => !valor || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor),
      'Informe um e-mail remetente válido ou deixe vazio.',
    )
    .optional(),
  city: textoOpcional(80),
  state: z
    .string()
    .trim()
    .max(2)
    .refine((valor) => !valor || /^[A-Za-z]{2}$/.test(valor), 'Informe a UF com 2 letras.')
    .optional(),
  timezone: z
    .string()
    .trim()
    .max(60)
    .refine(fusoValido, 'Escolha um fuso horário válido da lista.')
    .optional(),
  orderPrefix: z
    .string()
    .trim()
    .refine(
      (valor) => /^[A-Za-z0-9]{2,6}$/.test(valor),
      'O prefixo do pedido precisa ter de 2 a 6 letras/números, ex.: PED.',
    )
    .optional(),
  legalName: textoOpcional(160),
  document: textoOpcional(40),
  address: textoOpcional(300),
  termsNotes: textoOpcional(1000),
});
export type IdentidadeEntradaDto = z.infer<typeof identidadeEntradaSchema>;

export const catalogoSetupSchema = z.enum(MODOS_CATALOGO_INSTALACAO);
export type CatalogoSetupDto = z.infer<typeof catalogoSetupSchema>;
