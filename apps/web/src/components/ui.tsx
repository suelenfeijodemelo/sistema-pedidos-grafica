import type React from 'react';
import { useEffect, useId, useRef } from 'react';
import { criarAcoesConfirmacao } from '../utils/confirmacao';
import type { Pedido, StatusPersonalizado } from '../types';
import {
  STATUS_ROTULOS,
  arteJaAprovada,
  dataBR,
  hojeNaInstalacao,
  statusClientePedido,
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
      className={`min-h-11 max-w-full rounded-xl px-4 py-2.5 font-bold break-words disabled:opacity-50 ${cores} ${className ?? ''}`}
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

/** Selo interno de produto de exemplo do setup (5A): revisar preço. */
export function SeloProdutoExemplo() {
  return (
    <span className="inline-flex items-center rounded-full bg-amber-500 px-2.5 py-1 text-xs font-black tracking-wide text-black uppercase">
      Exemplo — revise o preço
    </span>
  );
}

/** Selo de faixa de preço vigente (Rodada 8A). */
export function SeloFaixaPreco({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <span className="cg-primaria mt-1 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-black tracking-wide uppercase">
      {texto}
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

export const classeInput = 'cg-input min-h-11 w-full min-w-0 rounded-xl px-3 py-2.5 text-base';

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

/**
 * Confirmação acessível e responsiva (celular à TV): cancelar é o foco
 * inicial, Escape/clique fora cancelam sem aplicar nada e o Tab fica
 * preso nos botões do modal. Quem chama só muda estado no confirmar.
 */
export function ModalConfirmacao(props: {
  titulo: string;
  rotuloConfirmar: string;
  rotuloCancelar?: string;
  processando?: boolean;
  aoCancelar: () => void;
  aoConfirmar: () => void;
  children: React.ReactNode;
}) {
  const idTitulo = 'modal-confirmacao-titulo';
  const idDescricao = 'modal-confirmacao-descricao';
  const acoes = criarAcoesConfirmacao(props);
  return (
    <div
      className={`${classeModalFundo} z-[80] items-center bg-black/60`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
      aria-describedby={idDescricao}
      onMouseDown={(e) => acoes.cliqueFundo(e.target, e.currentTarget)}
      onKeyDown={(e) => {
        if (acoes.tecla(e.key, () => e.preventDefault())) return;
        if (e.key !== 'Tab') return;
        const botoes = Array.from(
          e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
        );
        if (botoes.length === 0) return;
        const primeiro = botoes[0];
        const ultimo = botoes[botoes.length - 1];
        if (e.shiftKey && document.activeElement === primeiro) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primeiro.focus();
        }
      }}
    >
      <div
        className={`${classeModal('md')} cg-modal-coluna cg-card rounded-3xl p-5 shadow-xl sm:p-6`}
      >
        <h2 id={idTitulo} className="cg-titulo mb-3 shrink-0">
          {props.titulo}
        </h2>
        <div id={idDescricao} className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          {props.children}
        </div>
        <div className="mt-5 flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Botao
            type="button"
            variante="claro"
            className="min-h-11"
            disabled={props.processando}
            onClick={acoes.cancelar}
            autoFocus
          >
            {props.rotuloCancelar ?? 'Cancelar'}
          </Botao>
          <Botao
            type="button"
            className="min-h-11"
            disabled={props.processando}
            onClick={acoes.confirmar}
          >
            {props.processando ? 'Aguarde...' : props.rotuloConfirmar}
          </Botao>
        </div>
      </div>
    </div>
  );
}

/** Selo de senha temporária aguardando troca no próximo acesso (3B). */
export function SeloTrocaSenhaPendente() {
  return (
    <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-950">
      Troca de senha pendente
    </span>
  );
}

/**
 * Modal de formulário acessível e responsivo (mesma casca .cg-modal*):
 * foco inicial no primeiro campo, Tab preso no modal, Escape/clique
 * fora fecham (nunca durante o envio) e o miolo rola no celular.
 * Quem chama monta o <form> dentro e decide o que acontece no envio.
 */
export function ModalFormulario(props: {
  titulo: string;
  descricao?: string;
  tamanho?: 'sm' | 'md' | 'lg' | 'xl';
  processando?: boolean;
  aoFechar: () => void;
  children: React.ReactNode;
}) {
  const idTitulo = useId();
  const idDescricao = useId();
  const painelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const painel = painelRef.current;
    if (!painel) return;
    const alvo =
      painel.querySelector<HTMLElement>('[data-autofocus]') ??
      painel.querySelector<HTMLElement>(
        'input:not(:disabled), select:not(:disabled), textarea:not(:disabled)',
      ) ??
      painel.querySelector<HTMLElement>('button:not(:disabled)');
    alvo?.focus();
  }, []);

  const fechar = () => {
    if (!props.processando) props.aoFechar();
  };

  return (
    <div
      className={`${classeModalFundo} z-[80] items-center bg-black/60`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
      aria-describedby={props.descricao ? idDescricao : undefined}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) fechar();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          fechar();
          return;
        }
        if (e.key !== 'Tab') return;
        const focaveis = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focaveis.length === 0) return;
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        if (e.shiftKey && document.activeElement === primeiro) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primeiro.focus();
        }
      }}
    >
      <div
        ref={painelRef}
        className={`${classeModal(props.tamanho ?? 'lg')} cg-modal-coluna cg-card rounded-3xl p-5 shadow-xl sm:p-6`}
      >
        <div className="mb-3 flex shrink-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={idTitulo} className="cg-titulo">
              {props.titulo}
            </h2>
            {props.descricao && (
              <p id={idDescricao} className="cg-descricao mt-1">
                {props.descricao}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={fechar}
            disabled={props.processando}
            aria-label={`Fechar: ${props.titulo}`}
            className="cg-painel min-h-11 min-w-11 shrink-0 rounded-xl px-3 font-black disabled:opacity-50"
          >
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">{props.children}</div>
      </div>
    </div>
  );
}

export function SeloStatus({
  pedido,
  personalizados,
  simplificado = false,
}: {
  pedido: Pedido;
  personalizados: StatusPersonalizado[];
  /** Cliente: status simples + pagamento separado, sem interno (4.3). */
  simplificado?: boolean;
}) {
  if (simplificado) {
    const cliente = statusClientePedido(pedido);
    const cores: Record<string, string> = {
      recebido: '#2563eb',
      arte: '#9333ea',
      producao: '#ff2e88',
      pronto: '#7c3aed',
      entregue: '#15803d',
      cancelado: '#6b7280',
    };
    const coresPagamento: Record<string, string> = {
      aguardando_pagamento: '#ca8a04',
      pagamento_em_conferencia: '#a16207',
      sinal_confirmado: '#0891b2',
      pago: '#16a34a',
    };
    const seloSimples = (rotulo: string, cor: string) => (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-white"
        style={{ background: cor }}
      >
        ● {rotulo}
      </span>
    );
    return (
      <span className="inline-flex flex-wrap gap-1.5">
        {seloSimples(cliente.label, cores[cliente.key] ?? '#666')}
        {seloSimples(cliente.paymentLabel, coresPagamento[cliente.paymentKey] ?? '#666')}
        {cliente.delayed && seloSimples('Prazo vencido', '#dc2626')}
      </span>
    );
  }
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
  // "Hoje" no fuso da instalação, igual ao servidor.
  const hoje = hojeNaInstalacao();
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
