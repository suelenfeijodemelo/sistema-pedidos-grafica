import type React from 'react';
import type { Pedido, StatusPersonalizado } from '../types';
import {
  STATUS_ROTULOS,
  arteJaAprovada,
  dataBR,
  hojeRecife,
  textoPrazoEntrega,
} from '../utils/format';

/** Componentes pequenos e reutilizáveis da interface. */
export function Botao(
  props: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variante?: 'rosa' | 'verde' | 'claro' | 'preto';
  },
) {
  const cores = {
    // "rosa" segue a cor primária do tema personalizado.
    rosa: 'cg-primaria',
    verde: 'bg-[#1faa55] text-white',
    preto: 'cg-menu',
    claro: 'cg-card border cg-borda',
  }[props.variante ?? 'rosa'];
  const { variante: _variante, className, ...resto } = props;
  return (
    <button
      {...resto}
      className={`max-w-full rounded-xl px-4 py-2.5 font-bold break-words disabled:opacity-50 ${cores} ${className ?? ''}`}
    />
  );
}

/** Selo de produto indisponível (Fase 1, Rodada 3). */
export function SeloIndisponivel() {
  return (
    <span className="inline-flex items-center rounded-full bg-red-600 px-2.5 py-1 text-xs font-black tracking-wide text-white uppercase">
      Indisponível
    </span>
  );
}

export function Campo(props: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0 text-sm">
      <span className="cg-descricao mb-1 block font-medium">{props.rotulo}</span>
      {props.children}
    </label>
  );
}

export const classeInput = 'cg-input w-full min-w-0 rounded-xl px-3 py-2.5 text-base outline-none';

/**
 * Modal/pop-up responsivo compartilhado (estilos .cg-modal* em index.css):
 * fundo fixo com margens seguras + painel que nunca passa da tela
 * (largura/altura máximas em vw/dvh, rolagem interna), do celular à TV.
 * Uso: fundo = `${classeModalFundo} z-50 items-center bg-black/60`,
 * painel = `${classeModal('lg')} cg-card rounded-3xl p-5 shadow-xl`
 * (some `cg-modal-coluna` quando o miolo deve rolar com topo/rodapé fixos).
 */
export const classeModalFundo = 'cg-modal-fundo';
export const classeModal = (tamanho: 'sm' | 'md' | 'lg' | 'xl' = 'md') =>
  `cg-modal cg-modal-${tamanho}`;

export function SeloStatus({
  pedido,
  personalizados,
}: {
  pedido: Pedido;
  personalizados: StatusPersonalizado[];
}) {
  // Passo 8: dois selos, produção e pagamento, sem um esconder o outro.
  // Atrasado substitui o selo de produção; personalizado é o rótulo da
  // produção definido pela equipe.
  let rotuloProducao =
    pedido.productionStatusLabel ??
    STATUS_ROTULOS[pedido.productionStatus]?.rotulo ??
    pedido.productionStatus;
  let corProducao = STATUS_ROTULOS[pedido.productionStatus]?.cor ?? '#666';
  if (pedido.effectiveStatus === 'atrasado') {
    rotuloProducao = 'Atrasado';
    corProducao = STATUS_ROTULOS.atrasado.cor;
  } else if (pedido.customStatusId) {
    const encontrado = personalizados.find((s) => s.id === pedido.customStatusId);
    if (encontrado) {
      rotuloProducao = encontrado.name;
      corProducao = encontrado.color;
    }
  }
  const rotuloPagamento =
    pedido.paymentStatusLabel ??
    STATUS_ROTULOS[pedido.paymentStatus]?.rotulo ??
    pedido.paymentStatus;
  const corPagamento = STATUS_ROTULOS[pedido.paymentStatus]?.cor ?? '#666';
  const selo = (rotulo: string, cor: string, prefixo: string) => (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-white"
      style={{ background: cor }}
    >
      ● {prefixo}: {rotulo}
    </span>
  );
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {selo(rotuloProducao, corProducao, 'Produção')}
      {selo(rotuloPagamento, corPagamento, 'Pagamento')}
    </span>
  );
}

/**
 * Caixa do prazo de entrega: o prazo só conta com arte aprovada E
 * pagamento confirmado — antes disso não há data e o texto diz o que
 * falta (aguardando aprovação da arte / confirmação de pagamento);
 * depois, data + dias úteis com cor conforme a proximidade.
 */
export function CaixaEntrega({ pedido }: { pedido: Pedido }) {
  if (
    (pedido.productionStatus ?? pedido.status) === 'cancelado' ||
    pedido.deadlineState === 'cancelado'
  )
    return null;
  if (
    !arteJaAprovada(pedido) ||
    !pedido.dueDate ||
    pedido.deadlineState === 'aguardando_aprovacao_arte' ||
    pedido.deadlineState === 'aguardando_confirmacao_pagamento'
  ) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold break-words text-amber-950">
        {textoPrazoEntrega(pedido)}
      </div>
    );
  }
  // "Hoje" no fuso da loja (America/Recife), igual ao servidor (Passo 9).
  const hoje = hojeRecife();
  const dias = Math.round((Date.parse(pedido.dueDate) - Date.parse(hoje)) / 86400000);
  const entregue = (pedido.productionStatus ?? pedido.status) === 'entregue';
  const diasUteis =
    pedido.productionDays != null
      ? ` • ${pedido.productionDays} dias úteis da aprovação da arte e confirmação de pagamento`
      : '';
  let estilo = 'bg-green-100 text-green-900 border-green-300';
  let texto = `Entrega em ${dataBR(pedido.dueDate)}${diasUteis}`;
  if (entregue) {
    texto = `Entregue • prazo era ${dataBR(pedido.dueDate)}${diasUteis}`;
  } else if (dias < 0) {
    estilo = 'bg-red-100 text-red-900 border-red-400';
    texto = `⚠️ Atrasado há ${Math.abs(dias)} dia${Math.abs(dias) > 1 ? 's' : ''} • prazo era ${dataBR(pedido.dueDate)}${diasUteis}`;
  } else if (dias === 0) {
    estilo = 'bg-orange-100 text-orange-900 border-orange-400';
    texto = `Entrega HOJE (${dataBR(pedido.dueDate)})${diasUteis}`;
  } else if (dias <= 2) {
    estilo = 'bg-yellow-100 text-yellow-900 border-yellow-400';
    texto = `Entrega em ${dias} dia${dias > 1 ? 's' : ''} (${dataBR(pedido.dueDate)})${diasUteis}`;
  }
  return (
    <div className={`rounded-xl border px-3 py-2 text-sm font-semibold break-words ${estilo}`}>
      {texto}
    </div>
  );
}
