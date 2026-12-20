import type { Dispatch, SetStateAction } from 'react';
import {
  AVISO_COMPROVANTE_PIX,
  ehCartaoCredito,
  montarEntradas,
  reais,
  textoEntrada,
} from '../utils/format';
import { Campo, classeInput } from './ui';
import { paraTexto } from './formulario-pedido-base';

/**
 * Bloco "Pagamento" do formulário de pedido (Passo 12, Rodada 3): só
 * apresentação — estado, prévia das entradas (montarEntradas, como
 * estava) e envio continuam no FormularioPedido, que passa tudo por
 * props. JSX movido na íntegra, sem mudar tela nem comportamento
 * (Pago 50%/Pago travados, valor a pagar nunca zerado/como pago e
 * cliente sem valor manual iguais).
 */
export function FormularioPedidoPagamento({
  ehCliente,
  formas,
  jaPagou,
  setJaPagou,
  pagamentoUnico,
  setPagamentoUnico,
  manual1,
  setManual1,
  manual2,
  setManual2,
  forma1,
  setForma1,
  forma2,
  setForma2,
  parcelas1,
  setParcelas1,
  parcelas2,
  setParcelas2,
  calculo,
  entradas,
  faltaPagar,
  avisoPix,
}: {
  ehCliente: boolean;
  formas: string[];
  jaPagou: string;
  setJaPagou: Dispatch<SetStateAction<string>>;
  pagamentoUnico: boolean;
  setPagamentoUnico: Dispatch<SetStateAction<boolean>>;
  manual1: string;
  setManual1: Dispatch<SetStateAction<string>>;
  manual2: string;
  setManual2: Dispatch<SetStateAction<string>>;
  forma1: string;
  setForma1: Dispatch<SetStateAction<string>>;
  forma2: string;
  setForma2: Dispatch<SetStateAction<string>>;
  parcelas1: number;
  setParcelas1: Dispatch<SetStateAction<number>>;
  parcelas2: number;
  setParcelas2: Dispatch<SetStateAction<number>>;
  calculo: { total: number };
  entradas: ReturnType<typeof montarEntradas>;
  faltaPagar: string;
  avisoPix: boolean;
}) {
  const seletorForma = (
    rotulo: string,
    forma: string,
    setForma: (v: string) => void,
    parcelas: number,
    setParcelas: (v: number) => void,
    entrada: typeof entradas.entry1,
  ) => (
    <div className="space-y-2">
      <Campo rotulo={rotulo}>
        <select className={classeInput} value={forma} onChange={(e) => setForma(e.target.value)}>
          {formas.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </Campo>
      {ehCartaoCredito(forma) && entrada.amountCents > 0 && (
        <Campo rotulo="Parcelas no cartão (juros de 2,99% a.m.; 1x sem juros)">
          <select
            className={classeInput}
            value={parcelas}
            onChange={(e) => setParcelas(Number(e.target.value))}
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}× {n === 1 ? '(sem juros)' : ''}
              </option>
            ))}
          </select>
        </Campo>
      )}
      {entrada.amountCents > 0 && (
        <p className="text-sm font-semibold">{textoEntrada(rotulo.split(' — ')[0], entrada)}</p>
      )}
    </div>
  );

  // Pagamento travado: pago 50% / pago / parcela única bloqueiam o manual.
  const travado50 = jaPagou === 'pago_50' && !pagamentoUnico;
  const travadoTotal = jaPagou === 'pago' || pagamentoUnico;
  const valoresBloqueados = travado50 || travadoTotal;

  return (
    <fieldset className="min-w-0 space-y-3 rounded-2xl border cg-borda p-3 sm:p-4">
      <legend className="px-1 font-bold">Pagamento</legend>
      <div className="grid gap-3 lg:grid-cols-2">
        <Campo
          rotulo={ehCliente ? 'Sinal (cliente paga 50% para finalizar)' : 'O cliente já pagou?'}
        >
          <select
            className={classeInput}
            value={jaPagou}
            onChange={(e) => {
              setJaPagou(e.target.value);
              // Valor manual zera as duas entradas (0,00 editável):
              // nada é auto-completado, a pessoa digita o que pagou.
              if (e.target.value === 'manual') {
                setManual1('0,00');
                setManual2('0,00');
              } else {
                setManual1('');
                setManual2('');
              }
            }}
          >
            {(ehCliente
              ? [
                  { valor: 'pago_50', rotulo: 'Pago 50% (metade agora, metade depois)' },
                  { valor: 'pago', rotulo: 'Pago (tudo agora)' },
                ]
              : [
                  { valor: 'manual', rotulo: 'Valor manual (digitar quanto pagou)' },
                  { valor: 'pago_50', rotulo: 'Pago 50% (metade agora, metade depois)' },
                  { valor: 'pago', rotulo: 'Pago (tudo agora)' },
                ]
            ).map((op) => (
              <option key={op.valor} value={op.valor}>
                {op.rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <label className="flex min-w-0 items-center gap-2 self-end pb-2 font-medium">
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0"
            checked={pagamentoUnico}
            onChange={(e) => {
              setPagamentoUnico(e.target.checked);
              if (!e.target.checked && jaPagou === 'manual') {
                setManual1('0,00');
                setManual2('0,00');
              } else {
                setManual1('');
                setManual2('');
              }
            }}
          />
          <span className="min-w-0 break-words">
            Marque se o pagamento for de uma vez só, em uma única forma de pagamento
          </span>
        </label>
      </div>

      {travado50 && (
        <p className="cg-painel rounded-xl px-3 py-2.5 font-medium break-words" role="status">
          Você paga <strong>50% agora: {reais(entradas.entry1.amountCents)}</strong>. {faltaPagar}
        </p>
      )}
      {travadoTotal && (
        <p className="cg-painel rounded-xl px-3 py-2.5 font-medium break-words" role="status">
          Pago: <strong>{reais(entradas.entry1.amountCents)}</strong>
          {pagamentoUnico ? ', em uma única forma de pagamento' : ''}. Nada fica para pagar depois.
        </p>
      )}
      {jaPagou === 'manual' && !pagamentoUnico && (
        <p className="cg-painel rounded-xl px-3 py-2.5 font-medium break-words" role="status">
          Valor manual: digite quanto foi pago em cada entrada (começa em R$ 0,00, sem completar
          sozinho). {faltaPagar || 'Nada falta pagar.'}
        </p>
      )}
      {avisoPix && (
        <p
          className="rounded-xl bg-green-50 px-3 py-2.5 font-medium break-words text-green-900"
          role="status"
        >
          {AVISO_COMPROVANTE_PIX}
        </p>
      )}

      {/* Caixas do pagamento: total, 1ª e 2ª entrada lado a lado,
          cada metade setada na sua caixa e o texto embaixo dela. */}
      <div className={`grid grid-cols-2 gap-3 ${pagamentoUnico ? '' : 'lg:grid-cols-3'}`}>
        <div className="cg-painel col-span-2 min-w-0 rounded-xl p-3 lg:col-span-1">
          <p className="text-xl font-black break-words sm:text-2xl">{reais(calculo.total)}</p>
          <p className="mt-1 text-sm font-medium break-words">Valor total do pedido</p>
          {entradas.interestCents > 0 && (
            <p className="mt-1 text-sm break-words">
              Com juros do cartão: {reais(entradas.amountDueCents)}
            </p>
          )}
        </div>

        <div className="cg-painel min-w-0 space-y-2 rounded-xl p-3">
          <input
            aria-label={pagamentoUnico ? 'Valor do pagamento único' : 'Valor da 1ª entrada'}
            className={`${classeInput} text-lg font-bold`}
            inputMode="decimal"
            disabled={valoresBloqueados}
            placeholder={paraTexto(entradas.entry1.amountCents)}
            value={valoresBloqueados ? paraTexto(entradas.entry1.amountCents) : manual1}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setManual1(e.target.value)}
          />
          <p className="text-sm font-medium break-words">
            {pagamentoUnico
              ? 'Pagamento único (total do pedido)'
              : travado50
                ? '1ª entrada (sinal) — metade do total, paga agora'
                : travadoTotal
                  ? '1ª entrada — total do pedido, pago agora'
                  : '1ª entrada (sinal) — digite quanto foi pago'}
          </p>
          {(entradas.entry1.amountCents > 0 || pagamentoUnico || jaPagou === 'manual') &&
            seletorForma(
              pagamentoUnico ? 'Forma de pagamento' : 'Forma da 1ª entrada',
              forma1,
              setForma1,
              parcelas1,
              setParcelas1,
              entradas.entry1,
            )}
        </div>

        {/* Parcela única: a 2ª entrada/forma some — fica uma forma só. */}
        {!pagamentoUnico && (
          <div className="cg-painel min-w-0 space-y-2 rounded-xl p-3">
            <input
              aria-label="Valor da 2ª entrada"
              className={`${classeInput} text-lg font-bold`}
              inputMode="decimal"
              disabled={valoresBloqueados}
              placeholder={paraTexto(
                valoresBloqueados ? entradas.remainingCents : entradas.entry2.amountCents,
              )}
              value={valoresBloqueados ? paraTexto(entradas.remainingCents) : manual2}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setManual2(e.target.value)}
            />
            <p className="text-sm font-medium break-words">
              {valoresBloqueados
                ? travado50
                  ? '2ª entrada — a pagar na retirada ou antes da entrega (ainda não pago)'
                  : '2ª entrada — nada a pagar, já está pago'
                : '2ª entrada — digite quanto foi pago'}
            </p>
            {(entradas.entry2.amountCents > 0 || jaPagou === 'manual') &&
              seletorForma(
                'Forma da 2ª entrada',
                forma2,
                setForma2,
                parcelas2,
                setParcelas2,
                entradas.entry2,
              )}
          </div>
        )}
      </div>
      {ehCliente && entradas.entry1.amountCents < Math.round(calculo.total / 2) && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
          Para finalizar, a 1ª entrada precisa ser de pelo menos 50% do total (
          {reais(Math.round(calculo.total / 2))}).
        </p>
      )}
    </fieldset>
  );
}
