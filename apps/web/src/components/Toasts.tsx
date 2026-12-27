import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { ApiError } from '../services/apiClient';
import { classeModal, classeModalFundo } from './ui';
import {
  CODIGO_TROCA_SENHA_OBRIGATORIA,
  adicionarToastSemDuplicar,
} from '../utils/sessao-expirada';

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
  'PEDIDO_ENCERRADO',
  'SEM_CONEXAO',
  'ERRO_INTERNO',
  'ARMAZENAMENTO_INDISPONIVEL',
  'CLIENTE_SINAL_50',
  'ARTE_OPCAO_OBRIGATORIA',
  'LGPD_NAO_ACEITA',
  'PONTO_RETIRADA_INVALIDO',
  'PRODUTO_INATIVO',
  'OPCAO_PRODUTO_INVALIDA',
  'IMAGEM_TIPO_INVALIDO',
  'IMAGEM_INVALIDA',
  'IMAGEM_MUITO_GRANDE',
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
      setToasts((atuais) =>
        adicionarToastSemDuplicar(atuais, { id, tipo: 'sucesso', titulo: 'Pronto!', mensagem }),
      );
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
      // Senha temporária: o App já leva à tela de troca obrigatória;
      // toast/modal por cima só atrapalharia (e repetiria a cada chamada).
      if (toast.codigo === CODIGO_TROCA_SENHA_OBRIGATORIA) return;
      if (toast.codigo && CODIGOS_MODAL.has(toast.codigo)) {
        setModal(toast);
      } else {
        setToasts((atuais) => adicionarToastSemDuplicar(atuais, toast));
        setTimeout(() => remover(toast.id), 6000);
      }
    },
    [remover],
  );

  return (
    <Contexto.Provider value={{ sucesso, erro }}>
      {children}

      {/* Toasts no canto inferior */}
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex max-h-[calc(100dvh-1.5rem)] flex-col items-center gap-2 overflow-hidden sm:items-end">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="alert"
            className={`pointer-events-auto w-full max-w-sm shrink-0 overflow-y-auto rounded-2xl px-4 py-3 break-words shadow-lg ${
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
        <div className={`${classeModalFundo} z-[70] items-center bg-black/60`} role="alertdialog">
          <div
            className={`${classeModal('sm')} cg-card rounded-3xl p-5 text-center shadow-xl sm:p-6`}
          >
            <div className="text-4xl">⚠️</div>
            <h2 className="cg-titulo mt-2">{modal.titulo}</h2>
            <p className="cg-descricao mt-1">{modal.mensagem}</p>
            {modal.codigo && <p className="cg-descricao mt-2">Código do erro: {modal.codigo}</p>}
            <button
              className="cg-primaria mt-4 w-full rounded-xl px-4 py-3 font-bold"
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
