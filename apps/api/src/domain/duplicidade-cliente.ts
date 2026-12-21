import { AppError } from '../http/errors';
import { normalizarWhatsappBr } from './whatsapp';

/**
 * Duplicidade de cliente (Fase 1, Rodada 2 — plano de evolução).
 *
 * A comparação nunca é pelo texto digitado: WhatsApp vale normalizado
 * (máscara, espaços e código do país não criam pessoa nova) e e-mail
 * vale sem espaços nas pontas e em minúsculas. Quem decide é sempre o
 * servidor; a tela só mostra o cadastro existente que ele devolveu e
 * oferece usá-lo. Nada aqui junta/mescla cadastros ou pedidos.
 */

export function normalizarEmail(bruto: string | null | undefined): string | null {
  const email = (bruto ?? '').trim().toLowerCase();
  return email || null;
}

export function mesmoWhatsapp(a: string | null | undefined, b: string | null | undefined): boolean {
  const normalizadoA = normalizarWhatsappBr(a);
  return normalizadoA !== null && normalizadoA === normalizarWhatsappBr(b);
}

export function mesmoEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  const normalizadoA = normalizarEmail(a);
  return normalizadoA !== null && normalizadoA === normalizarEmail(b);
}

/** Nome igual ignorando caixa/espaços: mesma pessoa digitada de novo. */
export function mesmoNome(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Referência segura ao cadastro existente, só com dados que a equipe já
 * vê nas telas de clientes/perfis. Nunca senha, hash ou documento.
 */
export interface ClienteExistenteRef {
  /** Id da ficha em `customers`, quando existe ficha. */
  id?: number;
  customerId?: number;
  /** Id da conta de acesso, quando a ficha/conta é ligada a um login. */
  userId?: number | null;
  name: string;
  whatsapp?: string;
  email?: string | null;
}

export function erroClienteDuplicado(
  campo: 'whatsapp' | 'email',
  existente: ClienteExistenteRef,
  // E-mail em conta já tinha código próprio (EMAIL_JA_CADASTRADO):
  // preservado p/ não quebrar quem já trata esse código.
  codigo: 'CLIENTE_DUPLICADO' | 'EMAIL_JA_CADASTRADO' = 'CLIENTE_DUPLICADO',
): AppError {
  const rotulo = campo === 'whatsapp' ? 'WhatsApp' : 'e-mail';
  return new AppError(
    codigo,
    `Já existe cliente cadastrado com este ${rotulo} (campo ${rotulo}): ${existente.name}. ` +
      'Use o cadastro existente em vez de criar outro, ou confira o dado digitado.',
    { campo, clienteExistente: existente },
  );
}
