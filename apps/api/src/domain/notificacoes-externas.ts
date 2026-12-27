import { statusCliente, type StatusCliente } from '@cardgraf/regras/status';
import {
  cidadeUfIdentidade,
  linkWhatsappIdentidade,
  normalizarIdentidade,
  type IdentidadeInstalacao,
} from '@cardgraf/regras/identidade';

/**
 * Notificações externas ao cliente (e-mail Brevo + WhatsApp WAHA).
 *
 * Este módulo é PURO: monta os textos e o PDF do orçamento a partir de
 * um retrato (snapshot) do pedido já calculado no servidor. Quem envia
 * é services/notificacoes-externas.service.ts, com fila anti-duplicação
 * no banco — falha de envio nunca derruba o pedido.
 *
 * Regras da dona:
 * - pedido registrado => e-mail com orçamento em PDF anexo + aviso no
 *   WhatsApp (quando o canal estiver ativo);
 * - cada atualização de status => e-mail + WhatsApp com a etapa atual,
 *   o que falta pagar e o próximo passo;
 * - nunca exibir o número de WhatsApp da loja no corpo (só o link
 *   "Fale conosco", como no resto do sistema).
 */

export interface ItemOrcamentoExterno {
  productName: string;
  variationLabel: string;
  size: string;
  colors: number;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  widthMeters: number | null;
  heightMeters: number | null;
  areaM2: number | null;
  pricePerM2Cents: number | null;
  cutExtraPerM2Cents: number | null;
  cutOption: string;
  /** Retrato da arte desta linha (0 em pedido antigo/sem contratação). */
  artFeeCents?: number;
  baseUnitPriceCents?: number | null;
  priceTierMinQuantity?: number | null;
  priceTierDiscountPercentX100?: number;
  priceTierCountedQuantity?: number | null;
  priceTierDiscountCents?: number;
  chargedAreaM2?: number | null;
  /** Retratos dos acabamentos desta linha (Rodada 8B). */
  finishes?: AcabamentoOrcamentoExterno[];
  finishesTotalCents?: number;
}

/** Retrato mínimo do acabamento p/ orçamento/e-mail/WhatsApp. */
export interface AcabamentoOrcamentoExterno {
  name: string;
  pricingMode: string;
  priceCents: number;
  quantityPerUnit: number;
  totalQuantity: number;
  chargedAreaM2X10000: number | null;
  totalCents: number;
  additionalDays: number;
  chargedOnce: boolean;
}

/** Retrato mínimo do pedido usado nas mensagens (sem campos internos). */
export interface PedidoExterno {
  id: number;
  code: string;
  clientUserId: number | null;
  clientName: string;
  whatsapp: string;
  status: string;
  productionStatus?: string;
  paymentStatus?: string;
  productionStatusLabel?: string;
  paymentStatusLabel?: string;
  customStatusId: number | null;
  /** Status simplificado do cliente (4.3); derivado se ausente. */
  clientStatus?: StatusCliente;
  paidCents?: number;
  pendingPaymentCents?: number;
  artOption: string;
  subtotalCents: number;
  discountCents: number;
  tierDiscountCents?: number;
  globalDiscountCents?: number;
  /** Total dos acabamentos; pedido antigo sem retrato = 0/ausente. */
  finishesTotalCents?: number;
  artFeeCents: number;
  totalCents: number;
  entry1AmountCents: number;
  entry1Method: string;
  entry2AmountCents: number;
  entry2Method: string;
  remainingCents: number;
  deliveryType: string;
  pickupPointName: string;
  address: string;
  dueDate: string | null;
  flow: {
    steps: { status: string; label: string }[];
    currentStep: number | null;
  };
  items: ItemOrcamentoExterno[];
  /** Retrato da identidade no enfileiramento (5A); antigo = neutro. */
  identidade?: Partial<IdentidadeInstalacao>;
}

const identidadeDoPedido = (pedido: PedidoExterno) => normalizarIdentidade(pedido.identidade);
const linhasContatoPedido = (pedido: PedidoExterno): string[] => {
  const identidade = identidadeDoPedido(pedido);
  const linhas: string[] = [];
  if (identidade.publicUrl) linhas.push(`Acompanhe seu pedido: ${identidade.publicUrl}`);
  const whatsapp = linkWhatsappIdentidade(identidade);
  if (whatsapp) linhas.push(`Fale conosco no WhatsApp: ${whatsapp}`);
  if (identidade.instagram) linhas.push(`Instagram: ${identidade.instagram}`);
  return linhas;
};

export const reais = (centavos: number): string =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome;

const numeroBR = (valor: number) =>
  valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percentualBR = (percentX100: number) =>
  `${(percentX100 / 100).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%`;
const detalheFaixaExterno = (i: ItemOrcamentoExterno) =>
  i.priceTierMinQuantity && (i.priceTierDiscountPercentX100 ?? 0) > 0
    ? ` (faixa a partir de ${i.priceTierMinQuantity} un.: -${percentualBR(i.priceTierDiscountPercentX100 ?? 0)}` +
      `${i.baseUnitPriceCents ? `, de ${reais(i.baseUnitPriceCents)}` : ''})`
    : '';

/** Descrição do item igual à do orçamento da tela (unidade ou m²). */
export function descricaoItemExterno(i: ItemOrcamentoExterno): string {
  const variacao = i.variationLabel ? ` — ${i.variationLabel}` : '';
  if (i.areaM2 != null && i.widthMeters != null && i.heightMeters != null) {
    const rotuloRecorte =
      i.cutOption === 'com_recorte'
        ? ' (com recorte)'
        : i.cutOption === 'sem_recorte'
          ? ' (sem recorte)'
          : '';
    const precoBase = i.pricePerM2Cents ?? 0;
    const extra = i.cutExtraPerM2Cents ?? 0;
    const detalhe =
      i.cutOption === 'com_recorte' && extra > 0
        ? ` (${reais(precoBase)} + ${reais(extra)} do recorte)`
        : '';
    const areaCobrada =
      i.chargedAreaM2 != null && Math.abs(i.chargedAreaM2 - i.areaM2) > 0.000001
        ? ` (área real ${numeroBR(i.areaM2)} m²; área cobrada ${numeroBR(i.chargedAreaM2)} m² pelo mínimo do produto)`
        : '';
    return (
      `${i.productName}${variacao}${rotuloRecorte}: ` +
      `${numeroBR(i.widthMeters)} m x ${numeroBR(i.heightMeters)} m = ` +
      `${numeroBR(i.chargedAreaM2 ?? i.areaM2)} m² cobrados${areaCobrada} x ${reais(precoBase + extra)}/m²${detalhe} = ` +
      `${reais(i.unitPriceCents)} por peça${detalheFaixaExterno(i)} x ${i.quantity}`
    );
  }
  return (
    `${i.productName}${variacao}` +
    `${i.size ? ` (${i.size} · ${i.colors} cor${i.colors > 1 ? 'es' : ''})` : ''}: ` +
    `${reais(i.unitPriceCents)}${detalheFaixaExterno(i)} x ${i.quantity}`
  );
}

/**
 * Linhas dos acabamentos de um item, logo abaixo dele (o recorte do
 * adesivo continua na descrição do item, junto dos acabamentos).
 * Cobrança única "por pedido" repetida mostra onde foi cobrada.
 */
export function linhasAcabamentosExternas(i: ItemOrcamentoExterno): string[] {
  return (i.finishes ?? []).map((f) => {
    const prazo =
      f.additionalDays > 0
        ? ` (+${f.additionalDays} dia${f.additionalDays > 1 ? 's' : ''} no prazo)`
        : '';
    if (f.pricingMode === 'pedido') {
      return f.chargedOnce
        ? `  • Acabamento: ${f.name} — ${reais(f.totalCents)} (uma vez no pedido)${prazo}`
        : `  • Acabamento: ${f.name} — já cobrado uma vez neste pedido: ${reais(0)}${prazo}`;
    }
    if (f.pricingMode === 'm2') {
      const area = (f.chargedAreaM2X10000 ?? 0) / 10_000;
      return `  • Acabamento: ${f.name} — ${reais(f.priceCents)}/m² x ${numeroBR(area)} m² cobrados = ${reais(f.totalCents)}${prazo}`;
    }
    if (f.pricingMode === 'unidade') {
      return `  • Acabamento: ${f.name} — ${reais(f.priceCents)} x ${f.totalQuantity} (${f.quantityPerUnit} por peça x ${i.quantity}) = ${reais(f.totalCents)}${prazo}`;
    }
    return f.quantityPerUnit > 1
      ? `  • Acabamento: ${f.name} — ${reais(f.priceCents)} x ${f.quantityPerUnit} = ${reais(f.totalCents)}${prazo}`
      : `  • Acabamento: ${f.name} — ${reais(f.totalCents)}${prazo}`;
  });
}

/** Total dos acabamentos do pedido; sem retrato, nenhuma linha nova. */
export function linhasTotalAcabamentosExternas(pedido: PedidoExterno): string[] {
  const temRetrato = pedido.items.some((i) => (i.finishes ?? []).length > 0);
  if (!temRetrato && !(pedido.finishesTotalCents ?? 0)) return [];
  const total =
    pedido.finishesTotalCents ??
    pedido.items.reduce((soma, i) => soma + (i.finishesTotalCents ?? 0), 0);
  return [`Acabamentos (total): ${total > 0 ? reais(total) : 'grátis'}`];
}

/** Arte por item (retrato) + total; pedido antigo sem retrato mantém o total. */
export function linhasCriacaoArteExterna(pedido: PedidoExterno): string[] {
  if (pedido.artOption !== 'contratar' && pedido.artFeeCents <= 0) return [];
  const somaItens = pedido.items.reduce((soma, i) => soma + (i.artFeeCents ?? 0), 0);
  if (somaItens === 0 && pedido.artFeeCents > 0)
    return [`Criação de arte: ${reais(pedido.artFeeCents)}`];
  const linhas = pedido.items.map(
    (i) =>
      `Criação de arte — ${i.productName}: ${(i.artFeeCents ?? 0) > 0 ? reais(i.artFeeCents ?? 0) : 'grátis'}`,
  );
  linhas.push(
    `Criação de arte (total): ${pedido.artFeeCents > 0 ? reais(pedido.artFeeCents) : 'grátis'}`,
  );
  return linhas;
}

/** Linha "falta pagar" — nunca consta como já pago o que falta. */
export function textoFaltaPagarExterno(pedido: PedidoExterno): string {
  if (pedido.remainingCents <= 0) return 'Pagamento: nada falta pagar.';
  return (
    `Falta pagar: ${reais(pedido.remainingCents)} — deverá pagar na 2ª entrada: ` +
    `${reais(pedido.remainingCents)} (na retirada ou antes da entrega).`
  );
}

/** Status do cliente em linguagem simples (4.3), sem status interno. */
export function statusClienteExterno(pedido: PedidoExterno): StatusCliente {
  return (
    pedido.clientStatus ??
    statusCliente({
      status: pedido.status,
      productionStatus: pedido.productionStatus,
      paymentStatus: pedido.paymentStatus,
      customStatusId: pedido.customStatusId,
      totalCents: pedido.totalCents,
      confirmedCents: pedido.paidCents ?? Math.max(0, pedido.totalCents - pedido.remainingCents),
      pendingCents: pedido.pendingPaymentCents ?? 0,
      dueDate: pedido.dueDate,
    })
  );
}

export function textoEtapaAtual(pedido: PedidoExterno): string {
  const cliente = statusClienteExterno(pedido);
  const atraso = cliente.delayed ? ' (prazo vencido — estamos cuidando disso)' : '';
  return `Status: ${cliente.label} — ${cliente.detail}${atraso}. Pagamento: ${cliente.paymentLabel}.`;
}

/** Próximo passo em palavras simples, conforme o status. */
export function proximoPassoPedido(pedido: PedidoExterno): string {
  const producao = pedido.productionStatus;
  if (
    producao &&
    [
      'arte_em_criacao',
      'arte_em_aprovacao',
      'arte_aprovada',
      'em_producao',
      'pronto',
      'entregue',
      'cancelado',
      'pedido_em_verificacao',
    ].includes(producao)
  )
    return proximoPassoStatus(producao);
  return proximoPassoStatus(pedido.status);
}

export function proximoPassoStatus(status: string): string {
  const passos: Record<string, string> = {
    aguardando_pagamento:
      'Próximo passo: pague o sinal de no mínimo 50% e envie o comprovante para o pedido seguir.',
    pagamento_pendente_aprovacao:
      'Próximo passo: nossa equipe confere o pagamento e confirma em seguida.',
    pago_50: 'Próximo passo: nossa equipe confere o pagamento do sinal e confirma.',
    pagamento_confirmado: 'Pagamento do sinal confirmado. O pedido segue para a próxima etapa.',
    pagamento_confirmado_final: 'Pagamento total confirmado. Obrigado!',
    pedido_em_verificacao:
      'Próximo passo: nossa equipe verifica o pedido e o pagamento; qualquer dúvida chamamos você.',
    arte_em_criacao:
      'Nosso designer está criando a arte e envia para aprovação em até 4 dias úteis.',
    arte_em_aprovacao: 'A arte está pronta para aprovação: confira e aprove para irmos à produção.',
    arte_aprovada:
      'Arte aprovada! O prazo de produção conta a partir da aprovação da arte e da confirmação de pagamento.',
    em_producao: 'Seu pedido está em produção.',
    pronto: 'Seu pedido está pronto! Combine a retirada/entrega e o restante, se houver.',
    pago: 'Pagamento registrado. Obrigado!',
    entregue: 'Pedido entregue. Obrigado pela preferência!',
    cancelado: 'Pedido cancelado. Se foi engano, fale conosco.',
    orcamento_enviado: 'Orçamento enviado: aprove para o pedido seguir.',
  };
  return passos[status] ?? 'Acompanhe o andamento no sistema ou fale conosco.';
}

function linhasResumo(pedido: PedidoExterno): string[] {
  const linhas = [
    `Pedido ${pedido.code} — ${identidadeDoPedido(pedido).shortName}`,
    `Cliente: ${pedido.clientName}`,
    '',
    ...pedido.items.flatMap((i) => [
      `• ${descricaoItemExterno(i)} = ${reais(i.totalCents)}`,
      ...linhasAcabamentosExternas(i),
    ]),
    '',
    `Subtotal: ${reais(pedido.subtotalCents)}`,
  ];
  if ((pedido.tierDiscountCents ?? 0) > 0)
    linhas.push(`Desconto das faixas por quantidade: -${reais(pedido.tierDiscountCents ?? 0)}`);
  if ((pedido.globalDiscountCents ?? 0) > 0)
    linhas.push(`Desconto geral por quantidade: -${reais(pedido.globalDiscountCents ?? 0)}`);
  if (
    pedido.discountCents > 0 &&
    !(pedido.tierDiscountCents ?? 0) &&
    !(pedido.globalDiscountCents ?? 0)
  )
    linhas.push(`Desconto por quantidade: -${reais(pedido.discountCents)}`);
  linhas.push(...linhasTotalAcabamentosExternas(pedido));
  linhas.push(...linhasCriacaoArteExterna(pedido));
  linhas.push(`TOTAL: ${reais(pedido.totalCents)}`);
  linhas.push(
    `1ª entrada (sinal): ${reais(pedido.entry1AmountCents)}${pedido.entry1Method ? ` — ${pedido.entry1Method}` : ''}`,
  );
  if (pedido.entry2AmountCents > 0) {
    linhas.push(
      `2ª entrada (restante): ${reais(pedido.entry2AmountCents)}${pedido.entry2Method ? ` — ${pedido.entry2Method}` : ''}`,
    );
  }
  linhas.push(textoFaltaPagarExterno(pedido));
  linhas.push(
    'O pedido só é colocado para impressão após o pagamento de no mínimo 50% do valor total.',
  );
  linhas.push(
    pedido.deliveryType === 'retirada'
      ? `Retirada: ${pedido.pickupPointName || 'ponto a combinar'}`
      : `Entrega${pedido.address ? ` no endereço: ${pedido.address}` : ''}`,
  );
  if (pedido.dueDate) linhas.push(`Previsão de entrega: ${pedido.dueDate}`);
  linhas.push(textoEtapaAtual(pedido));
  return linhas;
}

/** Linhas do orçamento em PDF (mesmos dados do orçamento da tela). */
export function linhasOrcamentoPdf(pedido: PedidoExterno): string[] {
  const identidade = identidadeDoPedido(pedido);
  const cidadeUf = cidadeUfIdentidade(identidade);
  return [
    `${identidade.businessName.toUpperCase()} — Gráfica Online${cidadeUf ? ` • ${cidadeUf}` : ''}`,
    `ORÇAMENTO ${pedido.code}`,
    ...linhasResumo(pedido).slice(1),
    '',
    `Fluxo do pedido: ${statusClienteExterno(pedido)
      .steps.map((e) => e.label)
      .join(' -> ')}`,
    'O prazo de produção conta após a aprovação da arte e a confirmação de pagamento.',
    ...(identidade.legalName ? [`Razão social: ${identidade.legalName}`] : []),
    ...(identidade.document ? [`CPF/CNPJ: ${identidade.document}`] : []),
    ...(identidade.address ? [`Endereço: ${identidade.address}`] : []),
    ...linhasContatoPedido(pedido).filter((linha) => !linha.startsWith('Acompanhe')),
  ];
}

export interface MensagemExterna {
  assunto: string;
  texto: string;
  html: string;
  /** Texto curto p/ WhatsApp (com *negrito* do próprio WhatsApp). */
  whatsapp: string;
}

const escaparHtml = (valor: string) =>
  valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const htmlDeLinhas = (linhas: string[]) =>
  linhas.map((l) => (l === '' ? '<br>' : `<p style="margin:4px 0">${escaparHtml(l)}</p>`)).join('');

/** Pedido registrado: e-mail com resumo (+ PDF anexo) e aviso no WhatsApp. */
export function mensagemPedidoRegistrado(pedido: PedidoExterno): MensagemExterna {
  const identidade = identidadeDoPedido(pedido);
  const nome = primeiroNome(pedido.clientName);
  const linhas = [
    `Olá, ${nome}! Seu pedido foi registrado na ${identidade.shortName}.`,
    '',
    ...linhasResumo(pedido),
    '',
    proximoPassoPedido(pedido),
    'O orçamento em PDF vai anexo a este e-mail.',
    ...linhasContatoPedido(pedido),
  ];
  return {
    assunto: `${identidade.shortName} — pedido ${pedido.code} registrado (orçamento em PDF anexo)`,
    texto: linhas.join('\n'),
    html: htmlDeLinhas(linhas),
    whatsapp:
      `Olá, ${nome}! Seu pedido *${pedido.code}* foi registrado na ${identidade.shortName}.\n` +
      pedido.items
        .flatMap((i) => linhasAcabamentosExternas(i).map((linha) => linha.trim()))
        .map((linha) => `${linha}\n`)
        .join('') +
      linhasTotalAcabamentosExternas(pedido)
        .map((linha) => `${linha}\n`)
        .join('') +
      `Total: *${reais(pedido.totalCents)}*\n` +
      `${textoFaltaPagarExterno(pedido)}\n` +
      `${textoEtapaAtual(pedido)}\n` +
      `${proximoPassoPedido(pedido)}${identidade.publicUrl ? `\nAcompanhe: ${identidade.publicUrl}` : ''}`,
  };
}

/** Atualização de status: etapa atual, falta pagar e próximo passo. */
export function mensagemStatusAlterado(
  pedido: PedidoExterno,
  statusAnterior: string,
  rotuloNovo?: string,
): MensagemExterna {
  const identidade = identidadeDoPedido(pedido);
  const nome = primeiroNome(pedido.clientName);
  void statusAnterior;
  void rotuloNovo;
  const cliente = statusClienteExterno(pedido);
  const rotulo = cliente.label;
  const linhas = [
    `Olá, ${nome}! O status do seu pedido ${pedido.code} mudou.`,
    '',
    `Agora: ${cliente.label} — ${cliente.detail}`,
    `Pagamento: ${cliente.paymentLabel}`,
    textoEtapaAtual(pedido),
    `Total do pedido: ${reais(pedido.totalCents)}`,
    textoFaltaPagarExterno(pedido),
    ...(pedido.dueDate ? [`Previsão de entrega: ${pedido.dueDate}`] : []),
    '',
    proximoPassoPedido(pedido),
    ...linhasContatoPedido(pedido),
  ];
  return {
    assunto: `${identidade.shortName} — pedido ${pedido.code}: ${rotulo}`,
    texto: linhas.join('\n'),
    html: htmlDeLinhas(linhas),
    whatsapp:
      `Olá, ${nome}! Seu pedido *${pedido.code}* mudou de status: *${rotulo}*.\n` +
      `${textoEtapaAtual(pedido)}\n` +
      `${textoFaltaPagarExterno(pedido)}\n` +
      `${proximoPassoPedido(pedido)}${identidade.publicUrl ? `\nAcompanhe: ${identidade.publicUrl}` : ''}`,
  };
}

// ---------------------------------------------------------------------
// PDF do orçamento gerado no servidor, sem biblioteca pesada: PDF 1.4
// simples, fonte Helvetica (WinAnsi/Latin-1 p/ acentos em pt-BR),
// várias páginas quando o pedido tem muitos itens. Tamanho pequeno
// (poucos KB), bem abaixo dos limites de anexo do Brevo/WAHA.
// ---------------------------------------------------------------------

const LINHAS_POR_PAGINA = 42;
const LARGURA_LINHA = 92;

/** Quebra linha longa em pedaços que cabem na página. */
function quebrarLinha(linha: string): string[] {
  if (linha.length <= LARGURA_LINHA) return [linha];
  const pedacos: string[] = [];
  let resto = linha;
  while (resto.length > LARGURA_LINHA) {
    let corte = resto.lastIndexOf(' ', LARGURA_LINHA);
    if (corte < 20) corte = LARGURA_LINHA;
    pedacos.push(resto.slice(0, corte).trimEnd());
    resto = `  ${resto.slice(corte).trimStart()}`;
  }
  if (resto.trim()) pedacos.push(resto);
  return pedacos;
}

/** Texto -> bytes Latin-1 (WinAnsi): acento vira 1 byte; resto vira '?'. */
function bytesLatin1(texto: string): Uint8Array {
  const bytes = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) {
    const codigo = texto.charCodeAt(i);
    bytes[i] = codigo <= 0xff ? codigo : 0x3f;
  }
  return bytes;
}

export const escaparPdf = (texto: string) =>
  texto.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Gera o PDF do orçamento (bytes). Determinístico p/ os mesmos dados. */
export function gerarPdfOrcamento(pedido: PedidoExterno): Uint8Array {
  return gerarPdfTexto(linhasOrcamentoPdf(pedido));
}

/**
 * Gerador genérico de PDF de texto (orçamento e recibo de entrega,
 * Rodada 3B): mesmas páginas/fonte do orçamento, com comandos
 * vetoriais opcionais desenhados na última página (assinatura do
 * recibo). Determinístico p/ as mesmas linhas/desenho — sem data nem
 * aleatoriedade nos bytes, p/ o hash endereçar o conteúdo no R2.
 */
export function gerarPdfTexto(
  linhasBrutas: string[],
  opcoes: { desenhoUltimaPagina?: string[] } = {},
): Uint8Array {
  const linhas = linhasBrutas.flatMap(quebrarLinha);
  const paginas: string[][] = [];
  for (let i = 0; i < linhas.length; i += LINHAS_POR_PAGINA) {
    paginas.push(linhas.slice(i, i + LINHAS_POR_PAGINA));
  }
  if (!paginas.length) paginas.push(['']);

  // Objetos: 1 catálogo, 2 páginas, 3 fonte, depois página+conteúdo.
  const objetos: string[] = [];
  const idsPaginas = paginas.map((_, i) => 4 + i * 2);
  objetos[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objetos[2] =
    `<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(' ')}] ` +
    `/Count ${paginas.length} >>`;
  objetos[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  paginas.forEach((linhasPagina, indice) => {
    const idPagina = idsPaginas[indice];
    const idConteudo = idPagina + 1;
    objetos[idPagina] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${idConteudo} 0 R >>`;
    const comandos = ['BT', '/F1 11 Tf', '48 790 Td', '15 TL'];
    linhasPagina.forEach((linha, i) => {
      if (i > 0) comandos.push('T*');
      comandos.push(`(${escaparPdf(linha)}) Tj`);
    });
    comandos.push('ET');
    // Desenho vetorial (assinatura) só na última página, abaixo do
    // texto: a caixa fica em y<=160 e o texto nunca desce de y=175.
    if (indice === paginas.length - 1 && opcoes.desenhoUltimaPagina?.length) {
      comandos.push(...opcoes.desenhoUltimaPagina);
    }
    const conteudo = comandos.join('\n');
    objetos[idConteudo] =
      `<< /Length ${bytesLatin1(conteudo).length} >>\nstream\n${conteudo}\nendstream`;
  });

  const totalObjetos = 3 + paginas.length * 2;
  let pdf = '%PDF-1.4\n';
  const deslocamentos: number[] = [0];
  for (let id = 1; id <= totalObjetos; id++) {
    deslocamentos[id] = bytesLatin1(pdf).length;
    pdf += `${id} 0 obj\n${objetos[id]}\nendobj\n`;
  }
  const inicioXref = bytesLatin1(pdf).length;
  pdf += `xref\n0 ${totalObjetos + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= totalObjetos; id++) {
    pdf += `${String(deslocamentos[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf +=
    `trailer\n<< /Size ${totalObjetos + 1} /Root 1 0 R >>\n` + `startxref\n${inicioXref}\n%%EOF\n`;
  return bytesLatin1(pdf);
}

/** Bytes -> base64 (anexo do Brevo/Resend/WAHA), em blocos p/ não estourar a pilha. */
export function bytesParaBase64(bytes: Uint8Array): string {
  let binario = '';
  const BLOCO = 0x8000;
  for (let i = 0; i < bytes.length; i += BLOCO) {
    binario += String.fromCharCode(...bytes.subarray(i, i + BLOCO));
  }
  return btoa(binario);
}
