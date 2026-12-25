import type { Pedido } from '../types';
import { derivarFluxoPedido, statusClientePedido, type DadosFluxoPedido } from '../utils/format';

/**
 * Fluxo visual do pedido (linha do tempo/stepper do próprio sistema,
 * sem imagem estática): etapas concluídas marcadas, etapa atual
 * destacada e as próximas apagadas. No celular rola de lado sem
 * quebrar o layout; em telas maiores ocupa a largura disponível.
 * Usa pedido.flow da API quando vem; senão deriva do status/arte.
 *
 * Na prévia do carrinho/registro (`antesDoRegistro`), o fluxo começa
 * do zero: NENHUMA etapa concluída nem atual marcada — todas "a
 * seguir". A etapa só passa a ser marcada depois que o pedido é
 * registrado, conforme pagamento/arte (detalhe e orçamento do pedido
 * já registrado mostram a etapa atual normalmente).
 */
export function FluxoPedido({
  pedido,
  dados,
  titulo = 'Fluxo do pedido',
  compacto = false,
  antesDoRegistro = false,
  simplificado = false,
}: {
  pedido?: Pedido | null;
  /** Alternativa ao pedido (ex.: prévia no registro, antes de salvar). */
  dados?: DadosFluxoPedido;
  titulo?: string;
  compacto?: boolean;
  /** Prévia do carrinho/registro: fluxo do zero, sem etapa marcada. */
  antesDoRegistro?: boolean;
  /** Cliente/orçamento: 5 etapas simples + pagamento separado (4.3). */
  simplificado?: boolean;
}) {
  const cliente = simplificado ? statusClientePedido(pedido ?? dados ?? {}) : null;
  const derivado = cliente
    ? {
        comCriacaoArte: false,
        steps: cliente.steps.map((e) => ({ status: e.key, label: e.label })),
        currentStep: cliente.currentStep,
      }
    : derivarFluxoPedido(pedido ?? dados ?? {});
  const fluxo = antesDoRegistro ? { ...derivado, currentStep: null } : derivado;
  const cancelado =
    !antesDoRegistro &&
    (cliente?.key === 'cancelado' ||
      pedido?.productionStatus === 'cancelado' ||
      pedido?.status === 'cancelado' ||
      dados?.status === 'cancelado');
  const etapaAtual = fluxo.currentStep != null ? fluxo.steps[fluxo.currentStep] : undefined;

  return (
    <section
      aria-label={`${titulo}${
        antesDoRegistro
          ? ': o fluxo começa após registrar o pedido'
          : etapaAtual
            ? `: etapa atual ${etapaAtual.label}`
            : ''
      }`}
      className={`cg-fluxo ${compacto ? 'cg-fluxo-compacto' : ''}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="font-bold">{titulo}</p>
        <p className="cg-descricao">
          {cliente
            ? antesDoRegistro
              ? 'Recebido → Arte → Produção → Pronto → Entregue'
              : `${cliente.detail} • Pagamento: ${cliente.paymentLabel}${cliente.delayed ? ' • prazo vencido' : ''}`
            : fluxo.comCriacaoArte
              ? 'Com criação de arte'
              : 'Sem criação de arte'}
          {antesDoRegistro ? (
            ' • o fluxo começa após registrar o pedido'
          ) : etapaAtual ? (
            <>
              {' • etapa atual: '}
              <strong className="cg-texto-primaria">{etapaAtual.label}</strong>
            </>
          ) : cancelado ? (
            ' • pedido cancelado'
          ) : (
            ''
          )}
        </p>
      </div>
      <div className="cg-fluxo-rolagem" tabIndex={0} aria-label="Etapas do pedido (role de lado)">
        <ol className="cg-fluxo-lista">
          {fluxo.steps.map((etapa, i) => {
            const concluida = fluxo.currentStep != null && i < fluxo.currentStep;
            const atual = fluxo.currentStep === i;
            const estado = concluida ? 'concluída' : atual ? 'etapa atual' : 'a seguir';
            return (
              <li
                key={`${etapa.status}-${i}`}
                className={`cg-fluxo-etapa ${concluida ? 'cg-fluxo-concluida' : ''} ${
                  atual ? 'cg-fluxo-atual' : ''
                }`}
                aria-current={atual ? 'step' : undefined}
                aria-label={`${etapa.label} (${estado})`}
              >
                <span className="cg-fluxo-marcador" aria-hidden="true">
                  {concluida ? (
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-4 w-4"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </span>
                <span className="cg-fluxo-rotulo">{etapa.label}</span>
                <span className="sr-only">({estado})</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
