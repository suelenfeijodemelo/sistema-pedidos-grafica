import type React from 'react';
import type { Pedido, StatusPersonalizado } from '../types';
import { STATUS_ROTULOS, dataBR } from '../utils/format';

/** Componentes pequenos e reutilizáveis da interface. */
export function Botao(
  props: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variante?: 'rosa' | 'verde' | 'claro' | 'preto';
  },
) {
  const cores = {
    rosa: 'bg-[#ff2e88] text-white',
    verde: 'bg-[#1faa55] text-white',
    preto: 'bg-[#111111] text-white',
    claro: 'bg-white text-neutral-800 border border-neutral-300',
  }[props.variante ?? 'rosa'];
  const { variante: _variante, className, ...resto } = props;
  return (
    <button
      {...resto}
      className={`rounded-xl px-4 py-2.5 font-bold disabled:opacity-50 ${cores} ${className ?? ''}`}
    />
  );
}

export function Campo(props: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-neutral-700">{props.rotulo}</span>
      {props.children}
    </label>
  );
}

export const classeInput =
  'w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-base outline-none focus:border-[#ff2e88]';

export function SeloStatus({
  pedido,
  personalizados,
}: {
  pedido: Pedido;
  personalizados: StatusPersonalizado[];
}) {
  let rotulo = STATUS_ROTULOS[pedido.effectiveStatus]?.rotulo ?? pedido.effectiveStatus;
  let cor = STATUS_ROTULOS[pedido.effectiveStatus]?.cor ?? '#666';
  if (pedido.effectiveStatus.startsWith('custom:')) {
    const encontrado = personalizados.find((s) => `custom:${s.id}` === pedido.effectiveStatus);
    if (encontrado) {
      rotulo = encontrado.name;
      cor = encontrado.color;
    }
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-white"
      style={{ background: cor }}
    >
      ● {rotulo}
    </span>
  );
}

/** Caixa de entrega colorida: verde ok, amarelo perto, laranja hoje, vermelho atrasado. */
export function CaixaEntrega({ pedido }: { pedido: Pedido }) {
  if (!pedido.dueDate) return null;
  const hoje = new Date().toISOString().slice(0, 10);
  const dias = Math.round((Date.parse(pedido.dueDate) - Date.parse(hoje)) / 86400000);
  const entregue = pedido.status === 'entregue';
  let estilo = 'bg-green-100 text-green-900 border-green-300';
  let texto = `Entrega em ${dataBR(pedido.dueDate)}`;
  if (entregue) {
    texto = `Entregue • prazo era ${dataBR(pedido.dueDate)}`;
  } else if (dias < 0) {
    estilo = 'bg-red-100 text-red-900 border-red-400';
    texto = `⚠️ Atrasado há ${Math.abs(dias)} dia${Math.abs(dias) > 1 ? 's' : ''} • prazo era ${dataBR(pedido.dueDate)}`;
  } else if (dias === 0) {
    estilo = 'bg-orange-100 text-orange-900 border-orange-400';
    texto = `Entrega HOJE (${dataBR(pedido.dueDate)})`;
  } else if (dias <= 2) {
    estilo = 'bg-yellow-100 text-yellow-900 border-yellow-400';
    texto = `Entrega em ${dias} dia${dias > 1 ? 's' : ''} (${dataBR(pedido.dueDate)})`;
  }
  return (
    <div className={`rounded-xl border px-3 py-2 text-sm font-semibold ${estilo}`}>{texto}</div>
  );
}
