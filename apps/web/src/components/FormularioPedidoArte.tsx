import type { Dispatch, SetStateAction } from 'react';
import { reais, rotuloArteProduto } from '../utils/format';

/**
 * Bloco "Arte do pedido" do formulário de pedido (Passo 12, Rodada 3):
 * só apresentação — estado e envio continuam no FormularioPedido, que
 * passa tudo por props. JSX movido na íntegra, sem mudar tela nem
 * comportamento.
 */
export function FormularioPedidoArte({
  ehCliente,
  arteOpcao,
  setArteOpcao,
  armazenamentoOk,
  setArteArquivo,
  arteItens,
  arteTotalCents,
}: {
  ehCliente: boolean;
  arteOpcao: 'enviar' | 'contratar';
  setArteOpcao: Dispatch<SetStateAction<'enviar' | 'contratar'>>;
  armazenamentoOk: boolean | null;
  setArteArquivo: Dispatch<SetStateAction<File | null>>;
  /** Arte de cada linha disponível do carrinho (uma vez por item). */
  arteItens: { nome: string; artFeeCents: number }[];
  arteTotalCents: number;
}) {
  const rotuloTotal = arteTotalCents > 0 ? reais(arteTotalCents) : 'grátis';
  const detalheItens =
    arteItens.length > 0 ? (
      <span className="mt-1 block cg-descricao break-words">
        {arteItens.map((item, indice) => (
          <span key={`${indice}-${item.nome}`} className="block">
            {item.nome}: {rotuloArteProduto(item.artFeeCents)}
          </span>
        ))}
      </span>
    ) : null;
  return (
    <fieldset className="min-w-0 space-y-2 rounded-2xl border cg-borda p-3">
      <legend className="px-1 font-bold">Arte do pedido</legend>
      {ehCliente && arteOpcao === 'contratar' ? (
        /* Cliente contratou a criação: some a opção de enviar arquivo;
           fica só o bloco contratado + informativo + alterar escolha. */
        <div className="min-w-0 rounded-xl border cg-borda-primaria cg-painel p-3">
          <p className="font-bold break-words">Contratar criação de arte — {rotuloTotal}</p>
          {detalheItens}
          <p className="mt-1 cg-descricao break-words">
            Status ao concluir: <strong>Pedido em verificação</strong> (independente do valor pago).
            Nossa equipe cria a arte e envia para a sua aprovação em até{' '}
            <strong>4 dias úteis (sábado, domingo e feriado não contam)</strong>. O designer entra
            em contato no seu WhatsApp em até <strong>1 dia útil</strong> para receber os dados da
            arte (texto, logo, cores e referências).
          </p>
          <button
            type="button"
            className="mt-2 min-h-11 text-sm font-semibold underline"
            onClick={() => setArteOpcao('enviar')}
          >
            Alterar escolha
          </button>
        </div>
      ) : (
        <>
          <label className="flex min-w-0 cursor-pointer gap-2 rounded-xl border cg-borda p-3">
            <input
              type="radio"
              name="arte"
              className="mt-1 shrink-0"
              checked={arteOpcao === 'enviar'}
              onChange={() => setArteOpcao('enviar')}
            />
            <span className="min-w-0 flex-1 break-words">
              <strong>Vou enviar o arquivo da minha arte</strong>
              <span className="block cg-descricao break-words">
                {armazenamentoOk === false
                  ? 'O envio de arquivos ainda não está ativado: você pode concluir o pedido e enviar a arte pelo nosso WhatsApp (botão “Fale por WhatsApp” no rodapé).'
                  : 'JPG, PNG, PDF, CDR e outros formatos.'}
              </span>
              {arteOpcao === 'enviar' && (
                <input
                  type="file"
                  className="mt-2 block w-full max-w-full text-sm"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,.cdr,.ai,.eps,.psd"
                  onChange={(e) => setArteArquivo(e.target.files?.[0] ?? null)}
                />
              )}
            </span>
          </label>
          <label className="flex min-w-0 cursor-pointer gap-2 rounded-xl border cg-borda p-3">
            <input
              type="radio"
              name="arte"
              className="mt-1 shrink-0"
              checked={arteOpcao === 'contratar'}
              onChange={() => setArteOpcao('contratar')}
            />
            <span className="min-w-0 flex-1 break-words">
              <strong>Contratar criação de arte — {rotuloTotal}</strong>
              {detalheItens}
              <span className="block cg-descricao break-words">
                Nossa equipe cria a arte de cada item e soma {rotuloTotal} ao total do pedido.
                Status ao concluir: Pedido em verificação (independente do valor pago), com envio
                para aprovação em até 4 dias úteis (sábado, domingo e feriado não contam) e contato
                do designer no WhatsApp em até 1 dia útil para receber os dados da arte.
              </span>
            </span>
          </label>
        </>
      )}
    </fieldset>
  );
}
