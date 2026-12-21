import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { PontoRetirada } from '../types';
import { Campo, classeInput } from './ui';

/**
 * Bloco "Entrega ou retirada" do formulário de pedido (Passo 12,
 * Rodada 3): só apresentação — estado, busca de CEP e validações
 * continuam no FormularioPedido, que passa tudo por props. JSX movido
 * na íntegra, sem mudar tela nem comportamento.
 */
export function FormularioPedidoEntrega({
  entregaTipo,
  setEntregaTipo,
  cep,
  aoDigitarCep,
  buscarCep,
  buscandoCep,
  cepMensagem,
  numeroEndereco,
  setNumeroEndereco,
  numeroEnderecoRef,
  referenciaEndereco,
  setReferenciaEndereco,
  endereco,
  setEndereco,
  pontos,
  pontoId,
  setPontoId,
}: {
  entregaTipo: 'entrega' | 'retirada';
  setEntregaTipo: Dispatch<SetStateAction<'entrega' | 'retirada'>>;
  cep: string;
  aoDigitarCep: (texto: string) => void;
  buscarCep: (digitos: string, forcar?: boolean) => Promise<void>;
  buscandoCep: boolean;
  cepMensagem: string;
  numeroEndereco: string;
  setNumeroEndereco: Dispatch<SetStateAction<string>>;
  numeroEnderecoRef: RefObject<HTMLInputElement | null>;
  referenciaEndereco: string;
  setReferenciaEndereco: Dispatch<SetStateAction<string>>;
  endereco: string;
  setEndereco: Dispatch<SetStateAction<string>>;
  pontos: PontoRetirada[];
  pontoId: number | null;
  setPontoId: Dispatch<SetStateAction<number | null>>;
}) {
  return (
    <fieldset className="min-w-0 space-y-2 rounded-2xl border cg-borda p-3">
      <legend className="px-1 font-bold">Entrega ou retirada</legend>
      <div className="flex flex-wrap gap-2">
        {(
          [
            { valor: 'entrega', rotulo: 'Entrega no endereço' },
            { valor: 'retirada', rotulo: 'Retirada em ponto' },
          ] as const
        ).map((op) => (
          <button
            key={op.valor}
            type="button"
            onClick={() => setEntregaTipo(op.valor)}
            className={`rounded-full px-4 py-2 font-bold ${
              entregaTipo === op.valor ? 'cg-primaria' : 'cg-card border cg-borda'
            }`}
          >
            {op.rotulo}
          </button>
        ))}
      </div>
      {entregaTipo === 'entrega' ? (
        <div className="space-y-3">
          <div className="grid gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
            <Campo rotulo="CEP (busca o endereço automaticamente)">
              <span className="flex min-w-0 gap-2">
                <input
                  className={`${classeInput} flex-1`}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder="58000-000"
                  value={cep}
                  onChange={(e) => aoDigitarCep(e.target.value)}
                  onBlur={() => void buscarCep(cep.replace(/\D/g, ''))}
                  onPaste={(e) => {
                    const colado = e.clipboardData.getData('text');
                    if (colado.replace(/\D/g, '').length >= 8) {
                      e.preventDefault();
                      aoDigitarCep(colado);
                    }
                  }}
                />
                <button
                  type="button"
                  className="cg-primaria min-h-11 shrink-0 rounded-xl px-3 font-bold disabled:opacity-50"
                  disabled={buscandoCep || cep.replace(/\D/g, '').length !== 8}
                  onClick={() => void buscarCep(cep.replace(/\D/g, ''), true)}
                >
                  {buscandoCep ? 'Buscando...' : 'Buscar CEP'}
                </button>
              </span>
            </Campo>
            <Campo rotulo="Número">
              <input
                ref={numeroEnderecoRef}
                className={classeInput}
                value={numeroEndereco}
                onChange={(e) => setNumeroEndereco(e.target.value)}
                placeholder="Ex.: 123"
              />
            </Campo>
            <Campo rotulo="Referência (opcional)">
              <input
                className={classeInput}
                value={referenciaEndereco}
                onChange={(e) => setReferenciaEndereco(e.target.value)}
                placeholder="Ex.: perto da praça"
              />
            </Campo>
          </div>
          {(buscandoCep || cepMensagem) && (
            <p className="cg-descricao break-words" role="status">
              {buscandoCep ? 'Buscando endereço pelo CEP...' : cepMensagem}
            </p>
          )}
          <Campo rotulo="Endereço de entrega (rua, bairro, cidade/UF — pode ajustar)">
            <input
              className={classeInput}
              autoComplete="street-address"
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
              placeholder="Digite o CEP acima ou preencha manualmente"
            />
          </Campo>
        </div>
      ) : pontos.length ? (
        <div className="space-y-2">
          {pontos.map((ponto) => (
            <label
              key={ponto.id}
              className={`flex min-w-0 cursor-pointer gap-2 rounded-xl border p-3 ${
                pontoId === ponto.id ? 'cg-borda-primaria cg-painel' : 'cg-borda'
              }`}
            >
              <input
                type="radio"
                name="ponto-retirada"
                className="mt-1 shrink-0"
                checked={pontoId === ponto.id}
                onChange={() => setPontoId(ponto.id)}
              />
              <span className="min-w-0 break-words">
                <strong>{ponto.name}</strong>
                {ponto.address && (
                  <span className="block text-sm break-words">{ponto.address}</span>
                )}
                {ponto.notes && (
                  <span className="block cg-descricao break-words">{ponto.notes}</span>
                )}
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="cg-descricao">
          Nenhum ponto de retirada cadastrado ainda — escolha entrega ou fale conosco no WhatsApp
          pelo botão “Fale por WhatsApp” no rodapé.
        </p>
      )}
    </fieldset>
  );
}
