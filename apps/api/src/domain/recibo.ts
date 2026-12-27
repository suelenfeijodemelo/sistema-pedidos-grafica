import {
  descricaoItemExterno,
  escaparPdf,
  gerarPdfTexto,
  linhasAcabamentosExternas,
  reais,
  type ItemOrcamentoExterno,
} from './notificacoes-externas';
import { fusoValido, linkWhatsappIdentidade } from '@cardgraf/regras/identidade';

/**
 * Recibo de entrega/retirada (Rodada 3B) — regras puras.
 *
 * A assinatura é vetor (traços de pontos normalizados 0..1), nunca
 * imagem: valida, canonicaliza e resume em SHA-256; o PDF desenha os
 * traços de verdade. O snapshot é o retrato congelado do pedido no
 * ato da entrega — corrigir gera nova versão, nunca reescreve o
 * retrato assinado. Documento de pessoa só existe mascarado aqui:
 * o documento inteiro não é gravado nem exibido.
 */

export interface PontoAssinatura {
  x: number;
  y: number;
}
export interface AssinaturaRecibo {
  strokes: PontoAssinatura[][];
}

/** Tetos da assinatura: desenho de dedo/mouse, sem payload abusivo. */
export const ASSINATURA_LIMITES = {
  maxTracos: 200,
  maxPontosPorTraco: 2_000,
  maxPontosTotal: 10_000,
  /** Comprimento somado mínimo (unidades normalizadas): rejeita ponto. */
  comprimentoMinimo: 0.05,
} as const;

/**
 * Canonicaliza a assinatura: coordenadas arredondadas a 4 casas e
 * traços/pontos na ordem desenhada. O JSON canônico é o que fica
 * gravado e o que entra no hash — mesmo desenho, mesmo hash.
 */
export function canonicalizarAssinatura(assinatura: AssinaturaRecibo): AssinaturaRecibo {
  const arredondar = (valor: number) => Math.round(valor * 10_000) / 10_000;
  return {
    strokes: assinatura.strokes.map((traco) =>
      traco.map((ponto) => ({ x: arredondar(ponto.x), y: arredondar(ponto.y) })),
    ),
  };
}

/** Comprimento total desenhado (soma dos segmentos, 0..1 por eixo). */
export function comprimentoAssinatura(assinatura: AssinaturaRecibo): number {
  let total = 0;
  for (const traco of assinatura.strokes) {
    for (let i = 1; i < traco.length; i++) {
      total += Math.hypot(traco[i].x - traco[i - 1].x, traco[i].y - traco[i - 1].y);
    }
  }
  return total;
}

/**
 * Valida a assinatura além do formato (o DTO/Zod confere tipos e
 * faixas): não vazia, dentro dos tetos e com desenho de verdade
 * (um toque/ponto só não é assinatura).
 */
export function assinaturaValida(assinatura: AssinaturaRecibo): boolean {
  const { maxTracos, maxPontosPorTraco, maxPontosTotal, comprimentoMinimo } = ASSINATURA_LIMITES;
  if (!assinatura.strokes.length || assinatura.strokes.length > maxTracos) return false;
  let pontos = 0;
  for (const traco of assinatura.strokes) {
    if (!traco.length || traco.length > maxPontosPorTraco) return false;
    pontos += traco.length;
    for (const ponto of traco) {
      if (!Number.isFinite(ponto.x) || !Number.isFinite(ponto.y)) return false;
      if (ponto.x < 0 || ponto.x > 1 || ponto.y < 0 || ponto.y > 1) return false;
    }
  }
  if (pontos < 2 || pontos > maxPontosTotal) return false;
  return comprimentoAssinatura(assinatura) >= comprimentoMinimo;
}

/**
 * Mascara documento (CPF/CNPJ/outro) p/ gravar e exibir. Só o meio
 * do CPF/CNPJ aparece; o restante vira `*`. Vazio = null (não
 * informado). O documento inteiro nunca é persistido no recibo.
 */
export function mascararDocumento(documento?: string | null): string | null {
  const limpo = (documento ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (!limpo) return null;
  if (/^\d{11}$/.test(limpo)) return `***.${limpo.slice(3, 6)}.${limpo.slice(6, 9)}-**`;
  if (/^\d{14}$/.test(limpo))
    return `**.${limpo.slice(2, 5)}.${limpo.slice(5, 8)}/${limpo.slice(8, 12)}-**`;
  if (limpo.length <= 4) return '***';
  return `***${limpo.slice(-2)}`;
}

/** JSON canônico: chaves ordenadas em todos os níveis, sem espaços. */
export function jsonCanonico(valor: unknown): string {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor) ?? 'null';
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(',')}]`;
  const entradas = Object.entries(valor as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entradas.map(([chave, v]) => `${JSON.stringify(chave)}:${jsonCanonico(v)}`).join(',')}}`;
}

/** SHA-256 em hexadecimal (texto UTF-8 ou bytes). */
export async function sha256Hex(dados: string | Uint8Array): Promise<string> {
  const bytes = typeof dados === 'string' ? new TextEncoder().encode(dados) : dados;
  const resumo = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Código de conferência curto derivado do hash do snapshot. */
export function codigoConferencia(snapshotHash: string): string {
  const trecho = snapshotHash
    .replace(/[^0-9a-f]/gi, '')
    .slice(0, 16)
    .toUpperCase();
  return trecho.replace(/(.{4})(?=.)/g, '$1-');
}

/** Data/hora pt-BR no fuso da loja, p/ o PDF (determinística). */
export function dataHoraNoFuso(iso: string | null | undefined, fuso?: string | null): string {
  if (!iso) return 'não registrado';
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return 'não registrado';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: fusoValido(fuso) ? fuso : 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(data);
}

/** Retrato congelado completo do recibo (o que o PDF mostra). */
export interface SnapshotRecibo {
  formato: 1;
  loja: {
    nome: string;
    nomeCurto?: string;
    instagram: string;
    whatsapp?: string;
    publicUrl?: string;
    cidade?: string;
    uf?: string;
    timezone?: string;
    legalName?: string;
    document?: string;
    address?: string;
  };
  pedido: {
    id: number;
    code: string;
    createdAt: string;
    dueDate: string | null;
    productionStatus: string;
    paymentStatus: string;
    artOption: string;
  };
  cliente: {
    name: string;
    whatsapp: string;
    email: string | null;
    documentMasked: string | null;
    address: string;
  };
  itens: ItemOrcamentoExterno[];
  valores: {
    subtotalCents: number;
    tierDiscountCents: number;
    globalDiscountCents: number;
    discountCents: number;
    finishesTotalCents: number;
    artFeeCents: number;
    totalCents: number;
    interestCents: number;
    amountDueCents: number;
  };
  pagamentos: {
    amountCents: number;
    method: string;
    installments: number;
    interestCents: number;
    status: string;
    confirmedAt: string | null;
    createdAt: string;
  }[];
  resumoPagamento: {
    confirmedCents: number;
    pendingCents: number;
    reversedCents: number;
    remainingCents: number;
  };
  entrega: {
    deliveryType: string;
    /** Endereço completo (entrega) já montado; '' na retirada. */
    address: string;
    pickupPointName: string | null;
    pickupPointAddress: string | null;
    /** Null = entrega antiga sem data registrada (retroativo). */
    deliveredAt: string | null;
    deliveredByName: string;
    /** Null = recebedor não registrado (retroativo sem nome). */
    receiverName: string | null;
    receiverDocumentMasked: string | null;
    signedAt: string;
    generatedAt: string;
    version: number;
    correctionReason: string | null;
    retroativo: boolean;
  };
  assinaturaHash: string;
}

const rotuloPagamento = (status: string) =>
  status === 'confirmado'
    ? 'confirmado'
    : status === 'pendente'
      ? 'aguardando confirmação'
      : status === 'estornado'
        ? 'estornado'
        : status;

/** Linhas do PDF do recibo, só do snapshot congelado. */
export function linhasReciboPdf(snapshot: SnapshotRecibo, verificacao: string): string[] {
  const { pedido, cliente, valores, resumoPagamento, entrega } = snapshot;
  const loja = snapshot.loja;
  const cidadeUf = [loja.cidade, loja.uf].filter(Boolean).join('/');
  const dataHora = (iso: string | null | undefined) => dataHoraNoFuso(iso, loja.timezone);
  const retirada = entrega.deliveryType === 'retirada';
  const linhas: string[] = [
    `${loja.nome.toUpperCase()} — Gráfica Online${cidadeUf ? ` • ${cidadeUf}` : ''}`,
    `${retirada ? 'RECIBO DE RETIRADA' : 'RECIBO DE ENTREGA'} ${pedido.code} — versão ${entrega.version}`,
    `Código de conferência: ${verificacao}`,
    '',
    `Cliente: ${cliente.name}`,
  ];
  if (loja.legalName) linhas.push(`Razão social: ${loja.legalName}`);
  if (loja.document) linhas.push(`CPF/CNPJ da gráfica: ${loja.document}`);
  if (loja.address) linhas.push(`Endereço da gráfica: ${loja.address}`);
  if (cliente.whatsapp) linhas.push(`WhatsApp/telefone: ${cliente.whatsapp}`);
  if (cliente.email) linhas.push(`E-mail: ${cliente.email}`);
  if (cliente.documentMasked) linhas.push(`Documento do cliente: ${cliente.documentMasked}`);
  linhas.push(`Pedido registrado em: ${dataHora(pedido.createdAt)}`);
  linhas.push('', 'Itens entregues:');
  for (const item of snapshot.itens) {
    linhas.push(`• ${descricaoItemExterno(item)} = ${reais(item.totalCents)}`);
    linhas.push(...linhasAcabamentosExternas(item));
    if (pedido.artOption === 'contratar' || (item.artFeeCents ?? 0) > 0) {
      linhas.push(
        `  Criação de arte — ${item.productName}: ${(item.artFeeCents ?? 0) > 0 ? reais(item.artFeeCents ?? 0) : 'grátis'}`,
      );
    }
  }
  linhas.push('', `Subtotal: ${reais(valores.subtotalCents)}`);
  if (valores.tierDiscountCents > 0)
    linhas.push(`Desconto das faixas por quantidade: -${reais(valores.tierDiscountCents)}`);
  if (valores.globalDiscountCents > 0)
    linhas.push(`Desconto geral por quantidade: -${reais(valores.globalDiscountCents)}`);
  if (valores.discountCents > 0 && !valores.tierDiscountCents && !valores.globalDiscountCents)
    linhas.push(`Desconto por quantidade: -${reais(valores.discountCents)}`);
  if (valores.finishesTotalCents > 0)
    linhas.push(`Acabamentos (total): ${reais(valores.finishesTotalCents)}`);
  if (valores.artFeeCents > 0 || pedido.artOption === 'contratar')
    linhas.push(
      `Criação de arte (total): ${valores.artFeeCents > 0 ? reais(valores.artFeeCents) : 'grátis'}`,
    );
  linhas.push(`TOTAL DO PEDIDO: ${reais(valores.totalCents)}`);
  if (valores.interestCents > 0)
    linhas.push(`Juros de parcelamento: ${reais(valores.interestCents)}`);
  if (valores.amountDueCents > 0 && valores.amountDueCents !== valores.totalCents)
    linhas.push(`Total com juros: ${reais(valores.amountDueCents)}`);
  linhas.push('', 'Pagamentos:');
  if (!snapshot.pagamentos.length) linhas.push('• Nenhum pagamento registrado.');
  for (const pagamento of snapshot.pagamentos) {
    const parcelas = pagamento.installments > 1 ? ` em ${pagamento.installments}x` : '';
    const juros = pagamento.interestCents > 0 ? ` (juros ${reais(pagamento.interestCents)})` : '';
    linhas.push(
      `• ${reais(pagamento.amountCents)} — ${pagamento.method}${parcelas}${juros} — ${rotuloPagamento(pagamento.status)}` +
        (pagamento.confirmedAt
          ? ` em ${dataHora(pagamento.confirmedAt)}`
          : ` (registrado em ${dataHora(pagamento.createdAt)})`),
    );
  }
  linhas.push(`Pago confirmado: ${reais(resumoPagamento.confirmedCents)}`);
  if (resumoPagamento.pendingCents > 0)
    linhas.push(
      `Aguardando confirmação (não conta como pago): ${reais(resumoPagamento.pendingCents)}`,
    );
  if (resumoPagamento.reversedCents > 0)
    linhas.push(`Estornado: ${reais(resumoPagamento.reversedCents)}`);
  if (resumoPagamento.remainingCents > 0) {
    linhas.push(
      `ATENÇÃO — FALTA PAGAR: ${reais(resumoPagamento.remainingCents)}. ` +
        'O pedido foi entregue/retirado com saldo pendente; este recibo não quita esse valor.',
    );
  } else {
    linhas.push('Falta pagar: nada — pedido quitado.');
  }
  linhas.push('');
  if (retirada) {
    linhas.push(
      `Retirada em: ${entrega.pickupPointName || 'balcão não registrado'}` +
        (entrega.pickupPointAddress ? ` — ${entrega.pickupPointAddress}` : ''),
    );
  } else {
    linhas.push(`Entrega no endereço: ${entrega.address || 'endereço não registrado'}`);
  }
  linhas.push(
    entrega.deliveredAt
      ? `${retirada ? 'Retirado' : 'Entregue'} em: ${dataHora(entrega.deliveredAt)}`
      : 'Data da entrega: não registrada (pedido entregue antes do recibo assinado).',
  );
  linhas.push(`Funcionário que entregou/registrou: ${entrega.deliveredByName || 'não registrado'}`);
  linhas.push(`Recebido por: ${entrega.receiverName || 'não registrado'}`);
  if (entrega.receiverDocumentMasked)
    linhas.push(`Documento de quem recebeu: ${entrega.receiverDocumentMasked}`);
  linhas.push(`Assinado em: ${dataHora(entrega.signedAt)}`);
  linhas.push(
    `Recibo gerado em: ${dataHora(entrega.generatedAt)} (versão ${entrega.version})`,
  );
  if (entrega.correctionReason)
    linhas.push(`Motivo da correção desta versão: ${entrega.correctionReason}`);
  if (entrega.retroativo)
    linhas.push(
      'Recibo retroativo: o pedido já constava como entregue; data e recebedor ' +
        'originais não foram inventados — a assinatura abaixo é de agora.',
    );
  linhas.push(
    '',
    'A assinatura de quem recebeu está desenhada abaixo. Confira o código ' +
      `${verificacao} com a ${loja.nomeCurto || loja.nome} em caso de dúvida.`,
  );
  const whatsappLoja = linkWhatsappIdentidade({ whatsapp: loja.whatsapp ?? '' });
  if (whatsappLoja) linhas.push(`Fale conosco no WhatsApp: ${whatsappLoja}`);
  if (loja.instagram) linhas.push(`Instagram: ${loja.instagram}`);
  if (loja.publicUrl) linhas.push(loja.publicUrl);
  return linhas;
}

/**
 * Comandos vetoriais da assinatura na última página: caixa fixa
 * abaixo do texto (x 48..348, y 70..160) e os traços normalizados
 * mapeados para dentro dela (y invertido: 0 = topo do desenho).
 */
export function desenhoAssinaturaPdf(
  assinatura: AssinaturaRecibo,
  legenda: string,
  verificacao: string,
): string[] {
  const x0 = 48;
  const y0 = 70;
  const largura = 300;
  const altura = 90;
  const fmt = (valor: number) => valor.toFixed(2);
  const comandos = [
    'q',
    '0.6 w',
    '0.35 G',
    `${fmt(x0)} ${fmt(y0)} ${fmt(largura)} ${fmt(altura)} re S`,
    '0 G',
    '1.6 w',
    '1 J',
    '1 j',
  ];
  for (const traco of assinatura.strokes) {
    if (!traco.length) continue;
    const pontos = traco.map((ponto) => ({
      x: x0 + ponto.x * largura,
      y: y0 + (1 - ponto.y) * altura,
    }));
    comandos.push(`${fmt(pontos[0].x)} ${fmt(pontos[0].y)} m`);
    if (pontos.length === 1) comandos.push(`${fmt(pontos[0].x + 0.8)} ${fmt(pontos[0].y)} l`);
    for (const ponto of pontos.slice(1)) comandos.push(`${fmt(ponto.x)} ${fmt(ponto.y)} l`);
    comandos.push('S');
  }
  comandos.push(
    'BT',
    '/F1 9 Tf',
    `${fmt(x0)} ${fmt(y0 - 14)} Td`,
    `(${escaparPdf(legenda)}) Tj`,
    'ET',
    'BT',
    '/F1 8 Tf',
    `${fmt(x0)} ${fmt(y0 - 26)} Td`,
    `(${escaparPdf(`Código de conferência: ${verificacao}`)}) Tj`,
    'ET',
    'Q',
  );
  return comandos;
}

/** PDF determinístico do recibo: snapshot + assinatura vetorial. */
export function gerarPdfRecibo(
  snapshot: SnapshotRecibo,
  assinatura: AssinaturaRecibo,
  verificacao: string,
): Uint8Array {
  const recebedor = snapshot.entrega.receiverName || 'recebedor não registrado';
  return gerarPdfTexto(linhasReciboPdf(snapshot, verificacao), {
    desenhoUltimaPagina: desenhoAssinaturaPdf(
      assinatura,
      `Assinatura de ${recebedor}`,
      verificacao,
    ),
  });
}
