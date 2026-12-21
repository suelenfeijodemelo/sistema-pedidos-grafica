import type { Dispatch, SetStateAction } from 'react';
import { ModalLgpd } from './Lgpd';
import { ModalOrcamento } from './ModalOrcamento';
import { classeModal, classeModalFundo } from './ui';
import type { Pedido, Usuario } from '../types';
import type { PreviaCliente } from './app-base';

interface Props {
  orcamento: Pedido | null;
  avisoPrevia: boolean;
  previa: PreviaCliente | null;
  usuario: Usuario | null;
  aceitandoLgpd: boolean;
  aoAceitarLgpd: () => Promise<void>;
  setOrcamento: Dispatch<SetStateAction<Pedido | null>>;
  setAvisoPrevia: Dispatch<SetStateAction<boolean>>;
}

/**
 * Modais da casca (Passo 12, Rodada 4): orçamento, aviso da prévia
 * "ver como cliente" e aceite LGPD — todos na classe compartilhada
 * `.cg-modal*`. JSX movido na íntegra do App.tsx.
 */
export function ModaisApp({
  orcamento,
  avisoPrevia,
  previa,
  usuario,
  aceitandoLgpd,
  aoAceitarLgpd,
  setOrcamento,
  setAvisoPrevia,
}: Props) {
  return (
    <>
      {orcamento && <ModalOrcamento pedido={orcamento} fechar={() => setOrcamento(null)} />}
      {/* Pop-up da prévia: ação de cliente não acontece de verdade aqui. */}
      {avisoPrevia && (
        <div
          className={`${classeModalFundo} z-[70] items-center bg-black/60`}
          role="alertdialog"
          aria-modal="true"
          aria-label="Pré-visualização como cliente"
        >
          <div
            className={`${classeModal('sm')} cg-card rounded-3xl p-5 text-center shadow-xl sm:p-6`}
          >
            <h2 className="cg-titulo">Isto é só uma pré-visualização</h2>
            <p className="cg-descricao mt-1">
              Você está vendo o site como o cliente vê, mas continua na sua conta de administradora.
              Carrinho, pedido e dados do cliente não são criados nem mostrados aqui. Para trabalhar
              de verdade, toque em “Voltar à visão adm”.
            </p>
            <button
              type="button"
              autoFocus
              className="cg-primaria mt-4 min-h-11 w-full rounded-xl px-4 py-3 font-bold"
              onClick={() => setAvisoPrevia(false)}
            >
              Entendi, continuar vendo
            </button>
          </div>
        </div>
      )}
      {!previa && usuario && !usuario.lgpdAcceptedAt && (
        <ModalLgpd aceitando={aceitandoLgpd} aoAceitar={aoAceitarLgpd} />
      )}{' '}
    </>
  );
}
