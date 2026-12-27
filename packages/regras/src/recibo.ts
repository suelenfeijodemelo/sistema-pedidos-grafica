/**
 * Mensagens do e-mail do recibo em português claro (correção
 * 27/12/2026): código técnico da fila (SEM_CONTA_CLIENTE etc.) é
 * registro interno e nunca aparece na tela/toast da equipe.
 */
export function motivoAmigavelEmailRecibo(motivo: string | null | undefined): string | null {
  if (!motivo) return null;
  const motivos: Record<string, string> = {
    SEM_CONTA_CLIENTE: 'este cliente não tem conta vinculada nem e-mail informado neste pedido',
    SEM_EMAIL_VERIFICADO: 'o e-mail deste pedido não é de uma conta verificada do cliente',
    SEM_CONSENTIMENTO_LGPD: 'o cliente ainda não registrou o aceite LGPD para receber e-mail',
    DESLIGADO_NO_PERSONALIZAR: 'os avisos por e-mail estão desligados no Personalizar',
    EMAIL_NAO_CONFIGURADO: 'o envio de e-mail ainda não está configurado neste ambiente',
    SEM_CANAL_VALIDO: 'não há e-mail válido para enviar o recibo',
  };
  return motivos[motivo] ?? 'o envio não foi concluído; confira o cadastro do cliente';
}

/** Texto do resultado do reenvio, sem objeto/código técnico vazado. */
export function textoResultadoReenvioRecibo(
  status: string,
  destino: string | null | undefined,
  motivo: string | null | undefined,
): string {
  const rotulos: Record<string, string> = {
    enviado: 'enviado',
    pendente: 'na fila de envio',
    aguardando: 'na fila de envio',
    na_fila: 'na fila de envio',
    registrado: 'registrado',
    nao_enviado: 'não enviado',
    falhou: 'falhou ao enviar',
  };
  const rotulo = rotulos[status] ?? 'registrado';
  const para = destino ? ` para ${destino}` : '';
  const porque = motivoAmigavelEmailRecibo(motivo);
  return `Reenvio do recibo por e-mail: ${rotulo}${para}${porque ? ` — ${porque}` : ''}.`;
}
