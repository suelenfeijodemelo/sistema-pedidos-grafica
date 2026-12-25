import { temPermissao } from '../utils/permissoes';
import { useState } from 'react';
import { Botao, Campo, classeInput } from './ui';
import { useToasts } from './Toasts';
import { ordersService } from '../services/cardgrafService';
import type { PagamentoPedido, Pedido, Usuario } from '../types';
import { FORMAS_PAGAMENTO, dataBR, reais } from '../utils/format';

/**
 * Passo 8, Rodada 3 — tela "Registrar pagamento" no detalhe do pedido.
 *
 * Equipe registra e já confirma (viu o dinheiro); cliente só INFORMA:
 * nasce pendente, não conta como pago e a equipe confirma ou recusa.
 * Histórico completo (pendente/confirmado/estornado/recusado) com quem
 * registrou/confirmou/estornou e datas; estorno sai da conta sem
 * apagar a linha. "Pago" e "falta pagar" vêm do servidor, calculados
 * só dos pagamentos confirmados (tabela payments, Rodada 2).
 */

const paraCentavos = (texto: string) => {
  const valor = parseFloat(texto.replace(/\./g, '').replace(',', '.'));
  return Number.isNaN(valor) ? null : Math.round(valor * 100);
};
const paraTexto = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

/** Recusado = estornado sem nunca ter sido confirmado (informado e negado). */
function situacao(p: PagamentoPedido): { rotulo: string; cor: string } {
  if (p.status === 'pendente') return { rotulo: 'Aguardando confirmação', cor: '#b45309' };
  if (p.status === 'confirmado') return { rotulo: 'Confirmado', cor: '#15803d' };
  if (!p.confirmedAt) return { rotulo: 'Recusado', cor: '#b91c1c' };
  return { rotulo: 'Estornado', cor: '#b91c1c' };
}

export function PagamentosPedido({
  pedido,
  equipe,
  usuario,
  recarregar,
}: {
  pedido: Pedido;
  equipe: boolean;
  usuario?: Usuario;
  recarregar: () => void;
}) {
  const toasts = useToasts();
  const pagamentos = pedido.payments ?? [];
  const pagoCents = pedido.paidCents ?? 0;
  const pendenteCents = pedido.pendingPaymentCents ?? 0;
  const faltaCents = pedido.remainingCents;
  // Teto do próximo registro: o que falta menos o já informado e
  // aguardando confirmação (o servidor confere de novo, em centavos).
  const tetoCents = Math.max(0, faltaCents - pendenteCents);
  const cancelado = pedido.productionStatus === 'cancelado';
  const podeRegistrar =
    !cancelado &&
    tetoCents > 0 &&
    (!equipe || temPermissao(usuario, 'pedidos.pagamentos_registrar'));

  const formas = equipe ? FORMAS_PAGAMENTO : FORMAS_PAGAMENTO.filter((f) => f !== 'A combinar');
  const [valor, setValor] = useState(() => paraTexto(tetoCents));
  const [forma, setForma] = useState('Pix');
  const [parcelas, setParcelas] = useState(1);
  const [observacao, setObservacao] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');

  async function registrar() {
    const amountCents = paraCentavos(valor);
    if (!amountCents || amountCents <= 0) {
      toasts.erro(new Error('Informe um valor maior que R$ 0,00.'));
      return;
    }
    if (amountCents > tetoCents) {
      toasts.erro(
        new Error(
          `O valor passa do que pode ser ${equipe ? 'registrado' : 'informado'} agora (${reais(tetoCents)}).`,
        ),
      );
      return;
    }
    setOcupado(true);
    setAviso('');
    try {
      const { payment, order } = await ordersService.registrarPagamento(pedido.id, {
        amountCents,
        method: forma,
        installments: forma === 'Cartão de crédito' ? parcelas : 1,
        notes: observacao.trim(),
      });
      setObservacao('');
      setAviso(
        payment.status === 'confirmado'
          ? `Pagamento de ${reais(payment.amountCents)} (${payment.method}) registrado e confirmado. Falta pagar ${reais(order.remainingCents)}.`
          : `Pagamento de ${reais(payment.amountCents)} (${payment.method}) informado. Ele fica aguardando a confirmação da equipe e ainda não conta como pago — falta pagar ${reais(order.remainingCents)}.`,
      );
      recarregar();
    } catch (err) {
      toasts.erro(err);
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar(p: PagamentoPedido) {
    setOcupado(true);
    setAviso('');
    try {
      const { order } = await ordersService.confirmarPagamento(pedido.id, p.id);
      setAviso(
        `Pagamento de ${reais(p.amountCents)} (${p.method}) confirmado. Falta pagar ${reais(order.remainingCents)}.`,
      );
      recarregar();
    } catch (err) {
      toasts.erro(err);
    } finally {
      setOcupado(false);
    }
  }

  async function estornarOuRecusar(p: PagamentoPedido) {
    const recusando = p.status === 'pendente';
    const pergunta = recusando
      ? `Recusar o pagamento informado de ${reais(p.amountCents)} (${p.method})? Ele não conta como pago e o cliente pode informar de novo.`
      : `Estornar o pagamento confirmado de ${reais(p.amountCents)} (${p.method})? Ele sai da conta do pago, o falta pagar volta a mostrar o valor e o histórico continua visível.`;
    if (!confirm(pergunta)) return;
    setOcupado(true);
    setAviso('');
    try {
      const { order } = await ordersService.estornarPagamento(
        pedido.id,
        p.id,
        recusando ? 'Pagamento informado recusado pela equipe.' : '',
      );
      setAviso(
        recusando
          ? `Pagamento informado de ${reais(p.amountCents)} recusado. Falta pagar ${reais(order.remainingCents)}.`
          : `Pagamento de ${reais(p.amountCents)} estornado. Falta pagar ${reais(order.remainingCents)}.`,
      );
      recarregar();
    } catch (err) {
      toasts.erro(err);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border cg-borda p-3">
      <p className="font-bold">Pagamentos</p>
      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <dt className="cg-descricao">Total do pedido</dt>
          <dd className="font-semibold">{reais(pedido.totalCents)}</dd>
        </div>
        <div>
          <dt className="cg-descricao">Pago (confirmado)</dt>
          <dd className="font-semibold">{reais(pagoCents)}</dd>
        </div>
        {pendenteCents > 0 && (
          <div>
            <dt className="cg-descricao">Aguardando confirmação</dt>
            <dd className="font-semibold">{reais(pendenteCents)}</dd>
          </div>
        )}
        <div>
          <dt className="cg-descricao">Falta pagar</dt>
          <dd className="font-semibold">
            {faltaCents > 0 ? reais(faltaCents) : 'nada — pedido pago'}
          </dd>
        </div>
      </dl>
      <p className="cg-descricao text-sm">
        Só pagamento confirmado conta como pago. O pedido só é colocado para impressão após o
        pagamento confirmado de no mínimo 50% do valor total.
      </p>

      {aviso && (
        <p className="rounded-xl bg-green-50 px-3 py-2 text-sm font-medium text-green-800">
          {aviso}
        </p>
      )}

      {podeRegistrar ? (
        <div className="space-y-3 rounded-xl border cg-borda p-3">
          <p className="font-semibold">{equipe ? 'Registrar pagamento' : 'Informar pagamento'}</p>
          {!equipe && (
            <p className="text-sm">
              Informe o pagamento que você fez (por exemplo, o Pix do restante). Ele fica{' '}
              <strong>aguardando a confirmação da equipe</strong> e só conta como pago depois que a
              equipe confirmar.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo={`Valor (até ${reais(tetoCents)})`}>
              <input
                className={classeInput}
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="0,00"
              />
            </Campo>
            <Campo rotulo="Forma de pagamento">
              <select
                className={classeInput}
                value={forma}
                onChange={(e) => setForma(e.target.value)}
              >
                {formas.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </Campo>
            {forma === 'Cartão de crédito' && (
              <Campo rotulo="Parcelas no cartão">
                <select
                  className={classeInput}
                  value={parcelas}
                  onChange={(e) => setParcelas(Number(e.target.value))}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
              </Campo>
            )}
            <Campo rotulo="Observação (opcional)">
              <input
                className={classeInput}
                value={observacao}
                maxLength={300}
                onChange={(e) => setObservacao(e.target.value)}
                placeholder={equipe ? 'Ex.: recebido no balcão' : 'Ex.: Pix feito agora'}
              />
            </Campo>
          </div>
          <Botao className="min-h-11 w-full sm:w-auto" disabled={ocupado} onClick={registrar}>
            {equipe ? 'Registrar pagamento' : 'Informar pagamento'}
          </Botao>
        </div>
      ) : (
        !cancelado &&
        faltaCents > 0 && (
          <p className="text-sm font-medium">
            Todo o valor que falta já foi informado e está aguardando a confirmação da equipe.
          </p>
        )
      )}

      <div className="space-y-2">
        <p className="font-semibold">Histórico de pagamentos</p>
        {pagamentos.length === 0 && (
          <p className="cg-descricao text-sm">Nenhum pagamento registrado ainda.</p>
        )}
        {pagamentos.map((p) => {
          const s = situacao(p);
          return (
            <div key={p.id} className="rounded-xl border cg-borda p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">
                  {reais(p.amountCents)} • {p.method}
                  {p.installments > 1 ? ` em ${p.installments}x` : ''}
                  {p.interestCents > 0 ? ` (juros ${reais(p.interestCents)})` : ''}
                </span>
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-white"
                  style={{ background: s.cor }}
                >
                  ● {s.rotulo}
                </span>
              </div>
              <p className="cg-descricao mt-1 break-words">
                Registrado por {p.createdByName || '—'} em {dataBR(p.createdAt)}
                {p.origin === 'cliente' ? ' (informado pelo cliente)' : ''}
                {p.confirmedAt
                  ? ` • confirmado por ${p.confirmedByName || '—'} em ${dataBR(p.confirmedAt)}`
                  : ''}
                {p.reversedAt
                  ? ` • ${p.confirmedAt ? 'estornado' : 'recusado'} por ${p.reversedByName || '—'} em ${dataBR(p.reversedAt)}`
                  : ''}
              </p>
              {p.notes && <p className="mt-1 break-words">Obs.: {p.notes}</p>}
              {equipe && p.status === 'pendente' && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Botao
                    variante="verde"
                    disabled={ocupado || !temPermissao(usuario, 'pedidos.pagamentos_confirmar')}
                    onClick={() => void confirmar(p)}
                  >
                    Confirmar pagamento
                  </Botao>
                  <Botao
                    variante="claro"
                    className="!text-red-600"
                    disabled={ocupado || !temPermissao(usuario, 'pedidos.pagamentos_estornar')}
                    onClick={() => void estornarOuRecusar(p)}
                  >
                    Recusar
                  </Botao>
                </div>
              )}
              {equipe && p.status === 'confirmado' && (
                <div className="mt-2">
                  <Botao
                    variante="claro"
                    className="!text-red-600"
                    disabled={ocupado || !temPermissao(usuario, 'pedidos.pagamentos_estornar')}
                    onClick={() => void estornarOuRecusar(p)}
                  >
                    Estornar
                  </Botao>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
