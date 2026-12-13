import { useMemo, useState } from 'react';
import type { Pedido, Produto, Usuario } from '../types';
import { FORMAS_PAGAMENTO, descontoPorQuantidade, precoUnitario, reais } from '../utils/format';
import { ordersService } from '../services/cardgrafService';
import { Botao, Campo, classeInput } from './ui';
import { useToasts } from './Toasts';

/** Formulário de novo pedido (equipe e cliente usam o mesmo). */
interface LinhaItem {
  productId: number;
  size: string;
  colors: number;
  quantity: number;
}

export function FormularioPedido({
  produtos,
  usuario,
  produtoInicial,
  aoSalvar,
}: {
  produtos: Produto[];
  usuario: Usuario;
  produtoInicial?: number;
  aoSalvar: (pedido: Pedido) => void;
}) {
  const ehCliente = usuario.role === 'cliente';
  const [cliente, setCliente] = useState(ehCliente ? usuario.name : '');
  const [whatsapp, setWhatsapp] = useState('');
  const [endereco, setEndereco] = useState('');
  const [documento, setDocumento] = useState('');
  const [pagamento, setPagamento] = useState('Pix');
  const [prazo, setPrazo] = useState('');
  const [sinalPercent, setSinalPercent] = useState(50);
  const [jaPagou, setJaPagou] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const toasts = useToasts();
  const [itens, setItens] = useState<LinhaItem[]>([
    { productId: produtoInicial ?? produtos[0]?.id ?? 0, size: '', colors: 1, quantity: 100 },
  ]);

  // Ajusta tamanho/cores padrão quando o produto muda.
  function trocarProduto(indice: number, productId: number) {
    const produto = produtos.find((p) => p.id === productId);
    setItens((atuais) =>
      atuais.map((item, i) =>
        i === indice
          ? {
              ...item,
              productId,
              size: produto?.sizes[1]?.label ?? produto?.sizes[0]?.label ?? '',
              colors: produto?.colorOptions[0]?.colors ?? 1,
            }
          : item,
      ),
    );
  }

  const calculo = useMemo(() => {
    let subtotal = 0;
    let quantidadeTotal = 0;
    for (const item of itens) {
      const produto = produtos.find((p) => p.id === item.productId);
      if (!produto) continue;
      subtotal += precoUnitario(produto, item.size, item.colors) * item.quantity;
      quantidadeTotal += item.quantity;
    }
    const desconto = Math.round(subtotal * descontoPorQuantidade(quantidadeTotal));
    return { subtotal, desconto, total: subtotal - desconto };
  }, [itens, produtos]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      const resposta = await ordersService.criar({
        clientName: cliente,
        whatsapp,
        address: endereco,
        document: documento,
        paymentMethod: pagamento,
        items: itens,
        depositPercent: sinalPercent,
        paidOption: jaPagou,
        dueDate: prazo,
        notes: obs,
      });
      aoSalvar(resposta.order);
    } catch (err) {
      toasts.erro(err, 'Não foi possível salvar o pedido');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-4 rounded-3xl bg-white p-5 shadow">
      <h2 className="text-lg font-bold">Registrar pedido</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome do cliente">
          <input
            className={classeInput}
            value={cliente}
            onChange={(e) => setCliente(e.target.value)}
            required
            disabled={ehCliente}
          />
        </Campo>
        <Campo rotulo="WhatsApp do cliente">
          <input
            className={classeInput}
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="(81) 90000-0000"
          />
        </Campo>
        <Campo rotulo="Endereço do cliente">
          <input
            className={classeInput}
            value={endereco}
            onChange={(e) => setEndereco(e.target.value)}
          />
        </Campo>
        <Campo rotulo="CPF/CNPJ (opcional)">
          <input
            className={classeInput}
            value={documento}
            onChange={(e) => setDocumento(e.target.value)}
          />
        </Campo>
        <Campo rotulo="Forma de pagamento">
          <select
            className={classeInput}
            value={pagamento}
            onChange={(e) => setPagamento(e.target.value)}
          >
            {FORMAS_PAGAMENTO.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Prazo de entrega">
          <input
            type="date"
            className={classeInput}
            value={prazo}
            onChange={(e) => setPrazo(e.target.value)}
          />
        </Campo>
      </div>

      <div className="space-y-3">
        {itens.map((item, indice) => {
          const produto = produtos.find((p) => p.id === item.productId);
          return (
            <div key={indice} className="rounded-2xl border border-neutral-200 p-3">
              <div className="flex gap-3">
                {produto?.photoUrl ? (
                  <img
                    loading="lazy"
                    decoding="async"
                    src={produto.photoUrl}
                    alt={produto.name}
                    className="h-20 w-20 rounded-xl object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-neutral-100 text-2xl">
                    📦
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <Campo rotulo="Produto">
                    <select
                      className={classeInput}
                      value={item.productId}
                      onChange={(e) => trocarProduto(indice, Number(e.target.value))}
                    >
                      {produtos.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — a partir de {reais(p.basePriceCents)}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  {produto?.description && (
                    <p className="mt-1 text-xs text-neutral-500">{produto.description}</p>
                  )}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Campo rotulo="Tamanho">
                  <select
                    className={classeInput}
                    value={item.size}
                    disabled={!produto?.sizes.length}
                    onChange={(e) =>
                      setItens(
                        itens.map((it, i) => (i === indice ? { ...it, size: e.target.value } : it)),
                      )
                    }
                  >
                    {produto?.sizes.length ? (
                      produto.sizes.map((s) => <option key={s.label}>{s.label}</option>)
                    ) : (
                      <option value="">Único</option>
                    )}
                  </select>
                </Campo>
                <Campo rotulo="Cores">
                  <select
                    className={classeInput}
                    value={item.colors}
                    onChange={(e) =>
                      setItens(
                        itens.map((it, i) =>
                          i === indice ? { ...it, colors: Number(e.target.value) } : it,
                        ),
                      )
                    }
                  >
                    {(produto?.colorOptions ?? [{ colors: 1, factor: 1 }]).map((c) => (
                      <option key={c.colors} value={c.colors}>
                        {c.colors} cor{c.colors > 1 ? 'es' : ''}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo rotulo="Quantidade">
                  <input
                    type="number"
                    min={1}
                    className={classeInput}
                    value={item.quantity}
                    onChange={(e) =>
                      setItens(
                        itens.map((it, i) =>
                          i === indice
                            ? { ...it, quantity: Math.max(1, Number(e.target.value) || 1) }
                            : it,
                        ),
                      )
                    }
                  />
                </Campo>
              </div>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span>
                  Unitário:{' '}
                  <strong>
                    {produto ? reais(precoUnitario(produto, item.size, item.colors)) : '—'}
                  </strong>
                </span>
                {itens.length > 1 && (
                  <button
                    type="button"
                    className="font-semibold text-red-600"
                    onClick={() => setItens(itens.filter((_, i) => i !== indice))}
                  >
                    Remover item
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <Botao
          type="button"
          variante="claro"
          onClick={() =>
            setItens([
              ...itens,
              { productId: produtos[0]?.id ?? 0, size: '', colors: 1, quantity: 100 },
            ])
          }
        >
          + Adicionar outro produto
        </Botao>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Campo rotulo="Sinal (%)">
          <input
            type="number"
            min={0}
            max={100}
            className={classeInput}
            value={sinalPercent}
            onChange={(e) => setSinalPercent(Number(e.target.value))}
          />
        </Campo>
        <Campo rotulo="O cliente já pagou? (opcional)">
          <select
            className={classeInput}
            value={jaPagou}
            onChange={(e) => setJaPagou(e.target.value)}
          >
            <option value="">Ainda não</option>
            <option value="pago_50">Pago 50%</option>
            <option value="pago">Pago</option>
          </select>
        </Campo>
        <Campo rotulo="Observações">
          <input className={classeInput} value={obs} onChange={(e) => setObs(e.target.value)} />
        </Campo>
      </div>

      <div className="rounded-2xl bg-[#111111] p-4 text-white">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{reais(calculo.subtotal)}</span>
        </div>
        {calculo.desconto > 0 && (
          <div className="flex justify-between text-green-400">
            <span>Desconto por quantidade</span>
            <span>-{reais(calculo.desconto)}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between text-xl font-black">
          <span>Total</span>
          <span className="text-[#ffc400]">{reais(calculo.total)}</span>
        </div>
        <div className="flex justify-between text-sm opacity-90">
          <span>Sinal ({sinalPercent}%)</span>
          <span>{reais(Math.round((calculo.total * sinalPercent) / 100))}</span>
        </div>
      </div>

      {erro && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{erro}</p>
      )}
      <Botao type="submit" className="w-full py-3 text-base" disabled={salvando}>
        {salvando ? 'Salvando...' : 'Salvar pedido e gerar orçamento'}
      </Botao>
      <p className="text-center text-xs text-neutral-500">
        O pedido nasce em “Arte em aprovação”. Anexos e aprovação ficam dentro do pedido, ao clicar
        nele na lista.
      </p>
    </form>
  );
}
