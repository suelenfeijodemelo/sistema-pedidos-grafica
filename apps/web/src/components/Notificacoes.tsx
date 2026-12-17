import { useCallback, useEffect, useRef, useState } from 'react';
import { notificationsService } from '../services/cardgrafService';
import { ApiError } from '../services/apiClient';
import {
  deveAvisarNovaNotificacao,
  esperaAposFalhaSininho,
  intervaloPollingSininho,
} from '../utils/sininho';
import type { Notificacao } from '../types';
import { useToasts } from './Toasts';
import { classeModal, classeModalFundo } from './ui';

const ICONES: Record<string, string> = {
  novo_pedido: '🧾',
  arte_em_aprovacao: '🎨',
  arte_aprovada: '✅',
  pagamento: '💰',
  status_alterado: '🔄',
  atrasado: '⏰',
  orcamento: '📋',
  cliente_novo: '👤',
  entrega_retirada: '🚚',
  arquivo: '📎',
  pedido_excluido: '🗑️',
};

/**
 * Sininho + central de notificações.
 *
 * Polling espaçado e educado com o plano gratuito (Passo 10, Rodada A
 * — manual §45): contagem a cada ~60s para a equipe e ~120s para a
 * cliente, com variação aleatória de ±20% (jitter) para as abas não
 * buscarem todas no mesmo segundo. Aba escondida = pausa de verdade:
 * o relógio é cancelado e NENHUMA requisição sai; ao voltar, busca na
 * hora e o ritmo recomeça. Poll que falha não repete na hora (sem
 * retry da tela): recua dobrando a espera e respeita o Retry-After
 * do servidor. A lista completa só carrega ao abrir o sininho.
 * A visibilidade por perfil é decidida no servidor; aqui só exibimos.
 */
export function SinoNotificacoes({
  ehEquipe,
  aoAbrirPedidos,
  aoAbrirPedido,
}: {
  /** Equipe busca a cada ~60s; cliente, a cada ~120s (Passo 10). */
  ehEquipe: boolean;
  aoAbrirPedidos?: () => void;
  /** Toque numa notificação de pedido: abre aquele pedido (detalhe). */
  aoAbrirPedido?: (pedidoId: number, notificacao: Notificacao) => void;
}) {
  const toasts = useToasts();
  const [aberto, setAberto] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);
  const [lista, setLista] = useState<Notificacao[]>([]);
  const [carregando, setCarregando] = useState(false);
  const falhasSeguidas = useRef(0);
  const maiorIdVisto = useRef(0);
  const contadorAnterior = useRef(0);
  const jaCarregouUmaVez = useRef(false);
  const buscando = useRef(false);

  /** Uma busca de contagem. Devolve a espera até a próxima (ms). */
  const atualizarContagem = useCallback(async (): Promise<number> => {
    if (document.visibilityState === 'hidden' || buscando.current) {
      return intervaloPollingSininho(ehEquipe);
    }
    buscando.current = true;
    try {
      const r = await notificationsService.contarNaoLidas();
      falhasSeguidas.current = 0;
      if (
        deveAvisarNovaNotificacao(contadorAnterior.current, r.unreadCount, jaCarregouUmaVez.current)
      ) {
        toasts.sucesso('Você tem notificação nova. Toque no sininho para ver.');
      }
      contadorAnterior.current = r.unreadCount;
      jaCarregouUmaVez.current = true;
      setNaoLidas(r.unreadCount);
      return intervaloPollingSininho(ehEquipe);
    } catch (erro) {
      // Polling falhou (rede/servidor ocupado/limitando): sem pop-up e
      // sem repetir na hora — recua e respeita o Retry-After, se veio.
      falhasSeguidas.current += 1;
      return esperaAposFalhaSininho({
        ehEquipe,
        falhasSeguidas: falhasSeguidas.current,
        retryAfterMs: erro instanceof ApiError ? erro.retryAfterMs : undefined,
      });
    } finally {
      buscando.current = false;
    }
  }, [ehEquipe, toasts]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelado = false;
    const agendar = (esperaMs: number) => {
      if (cancelado || document.visibilityState === 'hidden') return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        void atualizarContagem().then(agendar);
      }, esperaMs);
    };
    const buscarEAgendar = () => {
      void atualizarContagem().then(agendar);
    };
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === 'hidden') {
        // Pausa real: cancela o relógio — aba escondida não busca nada.
        clearTimeout(timer);
        timer = undefined;
      } else {
        // Voltou para a aba: busca já (aviso não espera o próximo poll).
        buscarEAgendar();
      }
    };
    if (document.visibilityState === 'visible') buscarEAgendar();
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      cancelado = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
  }, [atualizarContagem]);

  async function abrir() {
    const novoEstado = !aberto;
    setAberto(novoEstado);
    if (!novoEstado) return;
    setCarregando(true);
    try {
      const r = await notificationsService.listar();
      setLista(r.notifications);
      setNaoLidas(r.unreadCount);
      contadorAnterior.current = r.unreadCount;
      jaCarregouUmaVez.current = true;
      maiorIdVisto.current = r.notifications[0]?.id ?? 0;
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível carregar as notificações');
    } finally {
      setCarregando(false);
    }
  }

  /** ID do pedido da notificação: orderId ou extraído do link interno. */
  function pedidoDaNotificacao(notificacao: Notificacao): number | null {
    if (notificacao.orderId) return notificacao.orderId;
    const encontrado = notificacao.link?.match(
      /(?:pedidos?|orders?)[=/](\d+)|[?&](?:pedido|orderId)=(\d+)/i,
    );
    const id = Number(encontrado?.[1] ?? encontrado?.[2]);
    return Number.isFinite(id) && id > 0 ? id : null;
  }

  async function marcarLida(notificacao: Notificacao) {
    if (!notificacao.isRead) {
      try {
        const r = await notificationsService.marcarLida(notificacao.id);
        setNaoLidas(r.unreadCount);
        contadorAnterior.current = r.unreadCount;
        setLista((atuais) =>
          atuais.map((n) => (n.id === notificacao.id ? { ...n, isRead: true } : n)),
        );
      } catch (erro) {
        toasts.erro(erro);
        return;
      }
    }
    const pedidoId = pedidoDaNotificacao(notificacao);
    if (pedidoId && aoAbrirPedido) {
      setAberto(false);
      aoAbrirPedido(pedidoId, notificacao);
    } else if ((pedidoId || notificacao.link) && aoAbrirPedidos) {
      setAberto(false);
      aoAbrirPedidos();
    }
  }

  async function marcarTodas() {
    try {
      await notificationsService.marcarTodasLidas();
      setNaoLidas(0);
      contadorAnterior.current = 0;
      setLista((atuais) => atuais.map((n) => ({ ...n, isRead: true })));
    } catch (erro) {
      toasts.erro(erro);
    }
  }

  const lidasNaLista = lista.filter((n) => n.isRead).length;

  /** Limpa as já lidas (só as minhas; não lidas ficam no sininho). */
  async function limparLidas() {
    if (
      !confirm(
        `Limpar ${lidasNaLista} ${lidasNaLista === 1 ? 'notificação já lida' : 'notificações já lidas'}? As não lidas continuam aqui.`,
      )
    )
      return;
    try {
      const r = await notificationsService.limparLidas();
      setLista((atuais) => atuais.filter((n) => !n.isRead));
      setNaoLidas(r.unreadCount);
      contadorAnterior.current = r.unreadCount;
      toasts.sucesso(
        r.removidas === 1
          ? '1 notificação lida foi limpa.'
          : `${r.removidas} notificações lidas foram limpas.`,
      );
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível limpar as notificações lidas');
    }
  }

  /** Remove uma notificação já lida, sem abrir o pedido. */
  async function removerLida(notificacao: Notificacao) {
    try {
      const r = await notificationsService.removerLida(notificacao.id);
      setLista((atuais) => atuais.filter((n) => n.id !== notificacao.id));
      setNaoLidas(r.unreadCount);
      contadorAnterior.current = r.unreadCount;
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível remover a notificação');
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label={`Notificações${naoLidas ? ` (${naoLidas} não lidas)` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => void abrir()}
        className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
      >
        {/* Sino vetorizado (SVG inline), branco sobre o topo escuro. */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-6 w-6"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {naoLidas > 0 && (
          <span className="cg-primaria absolute top-0 right-0 grid min-h-5 min-w-5 translate-x-1/3 -translate-y-1/3 place-items-center rounded-full px-1 text-[11px] leading-none font-black text-white ring-2 ring-black/50">
            {naoLidas > 99 ? '99+' : naoLidas}
          </span>
        )}
      </button>

      {/* Central de notificações: modal responsivo compartilhado
          (nunca maior que a tela; a lista rola por dentro). */}
      {aberto && (
        <div
          className={`${classeModalFundo} z-[65] items-center bg-black/60`}
          role="dialog"
          aria-label="Notificações"
          onClick={() => setAberto(false)}
        >
          <div
            className={`${classeModal('md')} cg-modal-coluna cg-card rounded-3xl shadow-2xl`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <p className="font-black">
                Notificações
                {naoLidas > 0 && <span className="cg-texto-primaria"> ({naoLidas} não lidas)</span>}
              </p>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {naoLidas > 0 && (
                  <button
                    type="button"
                    onClick={() => void marcarTodas()}
                    className="min-h-11 text-sm font-bold cg-texto-primaria"
                  >
                    Marcar todas como lidas
                  </button>
                )}
                {lidasNaLista > 0 && (
                  <button
                    type="button"
                    onClick={() => void limparLidas()}
                    className="min-h-11 text-sm font-bold text-red-600"
                  >
                    Limpar lidas ({lidasNaLista})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAberto(false)}
                  aria-label="Fechar notificações"
                  className="grid h-11 w-11 place-items-center rounded-full cg-painel font-black"
                >
                  ×
                </button>
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {carregando && <p className="px-4 py-6 cg-descricao">Carregando...</p>}
              {!carregando && lista.length === 0 && (
                <p className="px-4 py-6 cg-descricao">Nenhuma notificação por aqui. 🎉</p>
              )}
              {lista.map((n) => {
                const clicavel = Boolean(n.orderId || n.link);
                return (
                  <div
                    key={n.id}
                    className={`flex min-w-0 items-stretch border-b last:border-b-0 ${
                      n.isRead ? 'opacity-70' : 'cg-painel/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void marcarLida(n)}
                      aria-label={
                        clicavel
                          ? `${n.title}. ${n.message} Toque para abrir o pedido.`
                          : `${n.title}. ${n.message}`
                      }
                      className={`block min-h-11 min-w-0 flex-1 px-4 py-3 text-left ${
                        clicavel ? 'cursor-pointer cg-hover' : ''
                      }`}
                    >
                      <span className="flex items-start gap-2">
                        <span aria-hidden>{ICONES[n.type] ?? '🔔'}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2 font-bold">
                            <span className="min-w-0 truncate">{n.title}</span>
                            {!n.isRead && (
                              <span className="cg-primaria h-2 w-2 shrink-0 rounded-full" />
                            )}
                          </span>
                          <span className="block break-words cg-descricao">{n.message}</span>
                          <span className="block text-xs cg-descricao">
                            {new Date(n.createdAt).toLocaleString('pt-BR')}
                            {n.actorName ? ` • ${n.actorName}` : ''}
                          </span>
                          {clicavel && (
                            <span className="mt-0.5 block text-sm font-bold cg-texto-primaria">
                              Toque para abrir o pedido →
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                    {n.isRead && (
                      <button
                        type="button"
                        onClick={() => void removerLida(n)}
                        aria-label={`Remover notificação lida: ${n.title}`}
                        title="Remover esta notificação lida"
                        className="grid min-h-11 w-11 shrink-0 place-items-center font-black text-red-600"
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
