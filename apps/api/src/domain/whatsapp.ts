/**
 * WhatsApp brasileiro: DDD + número, salvo normalizado só com dígitos
 * e código do país (55DDD9XXXXXXXX) para uso futuro (automação
 * WAHA/n8n, avisos de pedido). Vazio = sem número (null).
 * Aceita com/sem máscara, com/sem 55 e celular antigo de 8 dígitos
 * (ganha o 9). Inválido devolve null com `valido=false` via
 * normalizarWhatsappBr quando informado.
 */
export function normalizarWhatsappBr(bruto: string | null | undefined): string | null {
  const digitos = (bruto ?? '').replace(/\D/g, '');
  if (!digitos) return null;
  let nacional = digitos;
  if (nacional.startsWith('55') && nacional.length >= 12) nacional = nacional.slice(2);
  if (nacional.length === 10) {
    // DDD + 8 dígitos: celular antigo ganha o 9; fixo (2-5) não é WhatsApp.
    if (!/^[6-9]/.test(nacional.slice(2))) return null;
    nacional = `${nacional.slice(0, 2)}9${nacional.slice(2)}`;
  }
  if (nacional.length !== 11) return null;
  const ddd = Number(nacional.slice(0, 2));
  if (ddd < 11 || ddd > 99 || nacional[2] !== '9') return null;
  return `55${nacional}`;
}

export function whatsappBrValido(bruto: string | null | undefined): boolean {
  if (!(bruto ?? '').trim()) return true; // opcional
  return normalizarWhatsappBr(bruto) !== null;
}
