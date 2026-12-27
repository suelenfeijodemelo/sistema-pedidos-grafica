import type { Context } from 'hono';
import type { ZodType } from 'zod';
import { badRequest, ValidationError } from './errors';

/**
 * Rótulos em português dos campos mais comuns, para a mensagem de
 * validação dizer QUAL campo está inválido (manual §30) em vez do
 * genérico "Dados inválidos." que a Suelen recebia ao editar cliente.
 */
const ROTULOS_CAMPO: Record<string, string> = {
  name: 'Nome',
  username: 'Usuário',
  email: 'E-mail',
  password: 'Senha',
  role: 'Perfil',
  whatsapp: 'WhatsApp',
  document: 'CPF/CNPJ',
  birthDate: 'Data de nascimento',
  maritalStatus: 'Estado civil',
  personType: 'Tipo de pessoa',
  addresses: 'Endereços',
  address: 'Endereço',
  code: 'Código',
  canalCodigo: 'Canal do código',
  identityConfirmed: 'Confirmação de identidade',
  identityMethod: 'Como a identidade foi conferida',
  reason: 'Motivo',
  temporaryPassword: 'Senha temporária',
  artFeeCents: 'Valor da criação de arte',
  description: 'Descrição',
  photoUrl: 'Foto',
  active: 'Ativo',
  sortOrder: 'Ordem de exibição',
  pricingMode: 'Forma de cobrança',
  priceCents: 'Preço do acabamento',
  additionalDays: 'Prazo adicional do acabamento',
  quantityEnabled: 'Quantidade do acabamento por peça',
  minQuantityPerUnit: 'Quantidade mínima do acabamento por peça',
  maxQuantityPerUnit: 'Quantidade máxima do acabamento por peça',
  defaultQuantityPerUnit: 'Quantidade padrão do acabamento por peça',
  finishes: 'Acabamentos',
  finishId: 'Acabamento',
  variationId: 'Variação',
  priceOverrideCents: 'Preço do acabamento neste produto',
  required: 'Acabamento obrigatório',
  selectionMode: 'Seleção do acabamento',
  groupKey: 'Grupo de seleção do acabamento',
  quantityPerUnit: 'Quantidade do acabamento por peça',
  items: 'Itens do pedido',
  aparenciaAtual: 'Personalização atual da tela',
  version: 'Versão',
};

function descreverProblemas(issues: { path: PropertyKey[]; message: string }[]) {
  const detalhes = issues.map((i) => ({
    campo: i.path.join('.'),
    mensagem: i.message,
  }));
  const resumo = detalhes
    .map((d) => {
      const raiz = d.campo.split('.')[0];
      const rotulo = ROTULOS_CAMPO[raiz] ?? d.campo;
      return rotulo ? `${rotulo}: ${d.mensagem}` : d.mensagem;
    })
    .join(' ');
  return { detalhes, resumo };
}

/** Valida corpo/query com Zod e devolve o DTO tipado (ou 400 padronizado). */
export async function validarCorpo<T>(c: Context, schema: ZodType<T>): Promise<T> {
  const corpo = await c.req.json().catch(() => null);
  const resultado = schema.safeParse(corpo);
  if (!resultado.success) {
    const { detalhes, resumo } = descreverProblemas(resultado.error.issues);
    throw badRequest(`Dados inválidos. ${resumo}`, detalhes);
  }
  return resultado.data;
}

export function validarQuery<T>(c: Context, schema: ZodType<T>): T {
  const resultado = schema.safeParse(c.req.query());
  if (!resultado.success) {
    const { detalhes, resumo } = descreverProblemas(resultado.error.issues);
    throw badRequest(`Parâmetros inválidos. ${resumo}`, detalhes);
  }
  return resultado.data;
}

export function idDaRota(c: Context, nome = 'id'): number {
  const id = Number(c.req.param(nome));
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Identificador inválido.');
  return id;
}

export async function arquivoDoFormulario(c: Context): Promise<File> {
  const formulario = await c.req.formData().catch(() => null);
  const arquivo = formulario?.get('arquivo');
  if (!arquivo || typeof arquivo === 'string')
    throw new ValidationError(undefined, undefined, 'ARQUIVO_AUSENTE');
  return arquivo;
}
