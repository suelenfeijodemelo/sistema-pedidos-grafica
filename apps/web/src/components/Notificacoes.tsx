import { useCallback, useEffect, useRef, useState } from 'react';
import { notificationsService } from '../services/cardgrafService';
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
};

/**
 * Sininho + central de notificações.
 *
 * Polling leve e educado com o plano gratuito: contagem a cada 30s,
 * pausada com a aba escondida, com recuo (backoff) se der erro.
 * 100 pessoas logadas = ~200 requisições/min de contagem — bem dentro
 * das 100 mil/dia, e a lista completa só carrega ao abrir o sininho.
 * A visibilidade por perfil é decidida no servidor; aqui só exibimos.
 */
export function SinoNotificacoes({ aoAbrirPedidos }: { aoAbrirPedidos?: () => void }) {
  const toasts = useToasts();
  const [aberto, setAberto] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);
  const [lista, setLista] = useState<Notificacao[]>([]);
  const [carregando, setCarregando] = useState(false);
  const falhasSeguidas = useRef(0);
  const maiorIdVisto = useRef(0);

  const atualizarContagem = useCallback(async () => {
    if (document.visibilityState === 'hidden') return;
    try {
      const r = await notificationsService.contarNaoLidas();
      falhasSeguidas.current = 0;
      setNaoLidas((antes) => {
        if (r.unreadCount > antes && antes > 0) {
          toasts.sucesso('Você tem notificação nova. Toque no sininho para ver.');
        }
        return r.unreadCount;
      });
    } catch {
      // Polling falhou (rede/servidor ocupado): recua e tenta depois,
      // sem pop-up — degradação graciosa, a tela continua utilizável.
      falhasSeguidas.current += 1;
    }
  }, [toasts]);

  useEffect(() => {
    void atualizarContagem();
    let timer: ReturnType<typeof setTimeout>;
    const agendar = () => {
      const espera = Math.min(30_000 * 2 ** falhasSeguidas.current, 240_000);
      timer = setTimeout(async () => {
        await atualizarContagem();
        agendar();
      }, espera);
    };
    agendar();
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void atualizarContagem();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', aoVoltar);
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
      maiorIdVisto.current = r.notifications[0]?.id ?? 0;
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível carregar as notificações');
    } finally {
      setCarregando(false);
    }
  }

  async function marcarLida(notificacao: Notificacao) {
    if (!notificacao.isRead) {
      try {
        const r = await notificationsService.marcarLida(notificacao.id);
        setNaoLidas(r.unreadCount);
        setLista((atuais) =>
          atuais.map((n) => (n.id === notificacao.id ? { ...n, isRead: true } : n)),
        );
      } catch (erro) {
        toasts.erro(erro);
        return;
      }
    }
    if (notificacao.orderId && aoAbrirPedidos) {
      setAberto(false);
      aoAbrirPedidos();
    }
  }

  async function marcarTodas() {
    try {
      await notificationsService.marcarTodasLidas();
      setNaoLidas(0);
      setLista((atuais) => atuais.map((n) => ({ ...n, isRead: true })));
    } catch (erro) {
      toasts.erro(erro);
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
        className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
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
              <span className="flex items-center gap-3">
                {naoLidas > 0 && (
                  <button
                    type="button"
                    onClick={() => void marcarTodas()}
                    className="text-sm font-bold cg-texto-primaria"
                  >
                    Marcar todas como lidas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAberto(false)}
                  aria-label="Fechar notificações"
                  className="grid h-8 w-8 place-items-center rounded-full cg-painel font-black"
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
              {lista.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void marcarLida(n)}
                  className={`block w-full border-b px-4 py-3 text-left last:border-b-0 hover:cg-painel ${
                    n.isRead ? 'opacity-70' : 'cg-painel/60'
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
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
