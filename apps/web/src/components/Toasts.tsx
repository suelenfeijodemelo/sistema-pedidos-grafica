import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { ApiError } from '../services/apiClient';

/**
 * Avisos ao usuário: toast para sucesso/erro comum e modal para erro
 * importante (sem permissão, regra de negócio, sem conexão).
 * Nenhum erro fica silencioso nem só no console.
 */
interface Toast {
  id: number;
  tipo: 'sucesso' | 'erro';
  titulo: string;
  mensagem: string;
  codigo?: string;
}

interface ToastsApi {
  sucesso: (mensagem: string) => void;
  erro: (erro: unknown, titulo?: string) => void;
}

const Contexto = createContext<ToastsApi>({ sucesso: () => undefined, erro: () => undefined });
export const useToasts = () => useContext(Contexto);

/** Códigos que merecem modal (o usuário precisa parar e ler). */
const CODIGOS_MODAL = new Set([
  'SEM_PERMISSAO',
  'PEDIDO_NAO_PODE_EXCLUIR',
  'ARTE_SEM_LAYOUT',
  'ARTE_NAO_APROVADA',
  'SEM_CONEXAO',
  'ERRO_INTERNO',
  'ARMAZENAMENTO_INDISPONIVEL',
  'CLIENTE_SINAL_50',
  'ARTE_OPCAO_OBRIGATORIA',
  'LGPD_NAO_ACEITA',
  'PONTO_RETIRADA_INVALIDO',
]);

export function ToastsProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [modal, setModal] = useState<Toast | null>(null);

  const remover = useCallback((id: number) => {
    setToasts((atuais) => atuais.filter((t) => t.id !== id));
  }, []);

  const sucesso = useCallback(
    (mensagem: string) => {
      const id = Date.now() + Math.random();
      setToasts((atuais) => [...atuais, { id, tipo: 'sucesso', titulo: 'Pronto!', mensagem }]);
      setTimeout(() => remover(id), 4000);
    },
    [remover],
  );

  const erro = useCallback(
    (falha: unknown, titulo = 'Não foi possível concluir') => {
      const toast: Toast =
        falha instanceof ApiError
          ? {
              id: Date.now() + Math.random(),
              tipo: 'erro',
              titulo,
              mensagem: falha.message,
              codigo: falha.codigo,
            }
          : {
              id: Date.now() + Math.random(),
              tipo: 'erro',
              titulo,
              mensagem:
                falha instanceof Error ? falha.message : 'Algo deu errado. Tente novamente.',
            };
      if (toast.codigo && CODIGOS_MODAL.has(toast.codigo)) {
        setModal(toast);
      } else {
        setToasts((atuais) => [...atuais, toast]);
        setTimeout(() => remover(toast.id), 6000);
      }
    },
    [remover],
  );

  return (
    <Contexto.Provider value={{ sucesso, erro }}>
      {children}

      {/* Toasts no canto inferior */}
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col items-center gap-2 sm:items-end">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="alert"
            className={`pointer-events-auto w-full max-w-sm rounded-2xl px-4 py-3 shadow-lg ${
              toast.tipo === 'sucesso' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
            }`}
          >
            <p className="font-bold">
              {toast.tipo === 'sucesso' ? '✅ ' : '⚠️ '}
              {toast.titulo}
            </p>
            <p className="text-sm">{toast.mensagem}</p>
            {toast.codigo && <p className="mt-0.5 text-xs opacity-80">Código: {toast.codigo}</p>}
          </div>
        ))}
      </div>

      {/* Modal para erro importante */}
      {modal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
          role="alertdialog"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl">
            <div className="text-4xl">⚠️</div>
            <h2 className="mt-2 text-lg font-bold">{modal.titulo}</h2>
            <p className="mt-1 text-sm text-neutral-700">{modal.mensagem}</p>
            {modal.codigo && (
              <p className="mt-2 text-xs text-neutral-400">Código do erro: {modal.codigo}</p>
            )}
            <button
              className="mt-4 w-full rounded-xl bg-[#ff2e88] px-4 py-3 font-bold text-white"
              onClick={() => setModal(null)}
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </Contexto.Provider>
  );
}
