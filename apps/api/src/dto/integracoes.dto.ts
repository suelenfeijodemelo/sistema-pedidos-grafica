import { z } from 'zod';
import { ESCOPOS_API, EVENTOS_WEBHOOK } from '../domain/integracoes';

/** DTOs de integrações (Fase 4, Rodada 4C). */
export const criarWebhookSchema = z.object({
  name: z.string().trim().min(2, 'Dê um nome ao webhook.').max(80),
  url: z.string().trim().min(8, 'Informe o endereço HTTPS do webhook.').max(500),
  events: z
    .array(z.enum(EVENTOS_WEBHOOK, { message: 'Escolha eventos válidos do pedido.' }))
    .min(1, 'Escolha pelo menos um evento.')
    .max(EVENTOS_WEBHOOK.length),
});
export const atualizarWebhookSchema = z.object({
  name: z.string().trim().min(2, 'Dê um nome ao webhook.').max(80).optional(),
  url: z.string().trim().min(8, 'Informe o endereço HTTPS do webhook.').max(500).optional(),
  events: z
    .array(z.enum(EVENTOS_WEBHOOK, { message: 'Escolha eventos válidos do pedido.' }))
    .min(1, 'Escolha pelo menos um evento.')
    .max(EVENTOS_WEBHOOK.length)
    .optional(),
  active: z.boolean().optional(),
});
export const criarChaveApiSchema = z.object({
  name: z.string().trim().min(2, 'Dê um nome à chave de API.').max(80),
  scopes: z
    .array(z.enum(ESCOPOS_API, { message: 'Escolha escopos de leitura válidos.' }))
    .min(1, 'Escolha pelo menos um escopo de leitura.')
    .max(ESCOPOS_API.length),
});
export type CriarWebhookDto = z.infer<typeof criarWebhookSchema>;
export type AtualizarWebhookDto = z.infer<typeof atualizarWebhookSchema>;
export type CriarChaveApiDto = z.infer<typeof criarChaveApiSchema>;
