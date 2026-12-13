import { useCallback, useEffect, useRef, useState } from 'react';
import { notificationsService } from '../services/cardgrafService';
import type { Notificacao } from '../types';
import { useToasts } from './Toasts';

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
    <div className="relative">
      <button
        type="button"
        aria-label={`Notificações${naoLidas ? ` (${naoLidas} não lidas)` : ''}`}
        onClick={() => void abrir()}
        className="relative rounded-xl bg-white/10 px-3 py-2 text-base font-bold"
      >
        🔔
        {naoLidas > 0 && (
          <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-[#ff2e88] px-1 text-center text-[11px] font-black leading-5 text-white">
            {naoLidas > 99 ? '99+' : naoLidas}
          </span>
        )}
      </button>

      {aberto && (
        <div className="absolute right-0 z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-2xl bg-white text-neutral-800 shadow-2xl ring-1 ring-black/10">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <p className="font-black">Notificações</p>
            {naoLidas > 0 && (
              <button
                type="button"
                onClick={() => void marcarTodas()}
                className="text-sm font-bold text-[#ff2e88]"
              >
                Marcar todas como lidas
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {carregando && <p className="px-4 py-6 text-sm text-neutral-500">Carregando...</p>}
            {!carregando && lista.length === 0 && (
              <p className="px-4 py-6 text-sm text-neutral-500">
                Nenhuma notificação por aqui. 🎉
              </p>
            )}
            {lista.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => void marcarLida(n)}
                className={`block w-full border-b px-4 py-3 text-left last:border-b-0 hover:bg-pink-50 ${
                  n.isRead ? 'opacity-70' : 'bg-pink-50/60'
                }`}
              >
                <span className="flex items-start gap-2">
                  <span aria-hidden>{ICONES[n.type] ?? '🔔'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-bold">
                      <span className="truncate">{n.title}</span>
                      {!n.isRead && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[#ff2e88]" />
                      )}
                    </span>
                    <span className="block text-sm text-neutral-600">{n.message}</span>
                    <span className="block text-xs text-neutral-400">
                      {new Date(n.createdAt).toLocaleString('pt-BR')}
                      {n.actorName ? ` • ${n.actorName}` : ''}
                    </span>
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
