import type { Pedido, Produto } from '../types';

/** Constantes e formatações compartilhadas pelas telas. */
export const STATUS_ROTULOS: Record<string, { rotulo: string; cor: string }> = {
  orcamento_enviado: { rotulo: 'Orçamento enviado', cor: '#2563eb' },
  arte_em_aprovacao: { rotulo: 'Arte em aprovação', cor: '#ea580c' },
  aguardando_pagamento: { rotulo: 'Aguardando pagamento', cor: '#ca8a04' },
  pago_50: { rotulo: 'Pago 50%', cor: '#0891b2' },
  pago: { rotulo: 'Pago', cor: '#16a34a' },
  em_producao: { rotulo: 'Em produção', cor: '#ff2e88' },
  pronto: { rotulo: 'Pronto', cor: '#7c3aed' },
  entregue: { rotulo: 'Entregue', cor: '#15803d' },
  cancelado: { rotulo: 'Cancelado', cor: '#6b7280' },
  atrasado: { rotulo: 'Atrasado', cor: '#dc2626' },
};

export const FORMAS_PAGAMENTO = [
  'Pix',
  'Dinheiro',
  'Cartão de crédito',
  'Cartão de débito',
  'Transferência',
  'Boleto',
  'A combinar',
];

export function reais(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function dataBR(iso: string | null): string {
  if (!iso) return '—';
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

export function precoUnitario(produto: Produto, tamanho: string, cores: number): number {
  const fatorTamanho = produto.sizes.find((s) => s.label === tamanho)?.factor ?? 1;
  const fatorCores = produto.colorOptions.find((c) => c.colors === cores)?.factor ?? 1;
  return Math.round(produto.basePriceCents * fatorTamanho * fatorCores);
}

export function descontoPorQuantidade(qtd: number): number {
  if (qtd >= 1000) return 0.15;
  if (qtd >= 500) return 0.1;
  if (qtd >= 300) return 0.07;
  if (qtd >= 100) return 0.05;
  return 0;
}

/** Texto do orçamento, usado no WhatsApp, na cópia e no compartilhamento. */
export function textoOrcamento(pedido: Pedido): string {
  const linhas = [
    `*CARD GRAF SG — Gráfica Online • Recife*`,
    `Orçamento ${pedido.code}`,
    `Cliente: ${pedido.clientName}`,
    '',
    ...pedido.items.map(
      (i) =>
        `• ${i.quantity}× ${i.productName}${i.size ? ` (${i.size}` : ''}${i.size ? ` · ${i.colors} cor${i.colors > 1 ? 'es' : ''})` : ''} — ${reais(i.totalCents)}`,
    ),
    '',
    `Subtotal: ${reais(pedido.subtotalCents)}`,
  ];
  if (pedido.discountCents > 0)
    linhas.push(`Desconto por quantidade: -${reais(pedido.discountCents)}`);
  const sinal = Math.round((pedido.totalCents * pedido.depositPercent) / 100);
  linhas.push(
    `*TOTAL: ${reais(pedido.totalCents)}*`,
    `Sinal (${pedido.depositPercent}%): ${reais(sinal)} • Restante: ${reais(pedido.totalCents - sinal)}`,
    `Forma de pagamento: ${pedido.paymentMethod}`,
  );
  if (pedido.dueDate) linhas.push(`Prazo de entrega: ${dataBR(pedido.dueDate)}`);
  if (pedido.address) linhas.push(`Endereço: ${pedido.address}`);
  linhas.push('', 'WhatsApp: (81) 99658-7414 • (81) 99624-3106', 'Instagram: @cardgrafsg');
  return linhas.join('\n');
}

export function linkWhatsApp(numero: string, texto: string): string {
  const digitos = numero.replace(/\D/g, '');
  const comPais = digitos.startsWith('55') ? digitos : `55${digitos}`;
  return `https://wa.me/${comPais}?text=${encodeURIComponent(texto)}`;
}
