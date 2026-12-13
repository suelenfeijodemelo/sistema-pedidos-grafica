import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClienteCadastrado, Pedido, PontoRetirada, Produto, Usuario } from '../types';
import {
  FORMAS_PAGAMENTO,
  VALOR_CRIACAO_ARTE_CENTAVOS,
  calcularItemPorM2,
  descontoPorQuantidade,
  ehCartaoCredito,
  ehPorM2,
  formatarAreaM2,
  formatarNumero,
  montarEntradas,
  precoM2Aplicado,
  precoUnitario,
  reais,
  rotuloPrecoProduto,
  textoEntrada,
} from '../utils/format';
import { configService, ordersService } from '../services/cardgrafService';
import { ApiError } from '../services/apiClient';
import { Botao, Campo, classeInput } from './ui';
import { useToasts } from './Toasts';

/**
 * Formulário de novo pedido (equipe e cliente).
 * Fase 2: cliente cadastrado selecionável; cliente logado usa os dados do
 * perfil; duas entradas com forma própria e valor manual; cartão parcelado
 * com juros; entrega ou retirada; arte enviada ou contratada (R$ 40);
 * prazo vem do produto/variação (cliente não escolhe).
 */
interface LinhaItem {
  productId: number;
  size: string;
  colors: number;
  quantity: number;
  variationId: string;
  /** Produto por m² (banner/adesivo): medidas em metros, como texto
   *  p/ aceitar vírgula decimal ("1,20"). */
  largura: string;
  altura: string;
  /** Adesivo: com recorte soma o adicional por m² do produto. */
  comRecorte: boolean;
}

/** "1,20" / "1.20" -> 1.2 (metros). NaN se não for número. */
const paraMetros = (texto: string) => parseFloat(texto.replace(',', '.'));

/** Linha nova já com os padrões do produto (m² começa com 1 peça, 1,00 × 1,00 m). */
function linhaPadrao(produto: Produto | undefined, quantidadeAtual?: number): LinhaItem {
  const porM2 = produto ? ehPorM2(produto) : false;
  return {
    productId: produto?.id ?? 0,
    size: produto?.sizes[1]?.label ?? produto?.sizes[0]?.label ?? '',
    colors: produto?.colorOptions[0]?.colors ?? 1,
    quantity: porM2 ? 1 : quantidadeAtual && quantidadeAtual > 1 ? quantidadeAtual : 100,
    variationId: produto?.variations[0]?.id ?? '',
    largura: '1,00',
    altura: '1,00',
    comRecorte: produto?.supportsCut ?? false,
  };
}

const paraCentavos = (texto: string) => {
  const valor = parseFloat(texto.replace(/\./g, '').replace(',', '.'));
  return Number.isNaN(valor) ? null : Math.round(valor * 100);
};
const paraTexto = (centavos: number) => (centavos / 100).toFixed(2).replace('.', ',');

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
  const formas = ehCliente ? FORMAS_PAGAMENTO.filter((f) => f !== 'A combinar') : FORMAS_PAGAMENTO;
  const [clientes, setClientes] = useState<ClienteCadastrado[]>([]);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [cliente, setCliente] = useState(usuario.name ?? '');
  const [whatsapp, setWhatsapp] = useState(usuario.whatsapp ?? '');
  const [endereco, setEndereco] = useState(usuario.address ?? '');
  const [documento, setDocumento] = useState(usuario.document ?? '');
  const [prazoManual, setPrazoManual] = useState('');
  const [jaPagou, setJaPagou] = useState(ehCliente ? 'pago_50' : '');
  const [forma1, setForma1] = useState('Pix');
  const [forma2, setForma2] = useState('Pix');
  const [parcelas1, setParcelas1] = useState(1);
  const [parcelas2, setParcelas2] = useState(1);
  const [manual1, setManual1] = useState('');
  const [manual2, setManual2] = useState('');
  const [pagamentoUnico, setPagamentoUnico] = useState(false);
  const [entregaTipo, setEntregaTipo] = useState<'entrega' | 'retirada'>('entrega');
  const [pontos, setPontos] = useState<PontoRetirada[]>([]);
  const [pontoId, setPontoId] = useState<number | null>(null);
  const [arteOpcao, setArteOpcao] = useState<'enviar' | 'contratar'>(
    ehCliente ? 'enviar' : 'enviar',
  );
  const [arteArquivo, setArteArquivo] = useState<File | null>(null);
  const [armazenamentoOk, setArmazenamentoOk] = useState<boolean | null>(null);
  const [popupArte, setPopupArte] = useState(false);
  const confirmouSemArquivo = useRef(false);
  const [obs, setObs] = useState('');
  const [salvando, setSalvando] = useState(false);
  const toasts = useToasts();
  const primeiro = produtos.find((p) => p.id === produtoInicial) ?? produtos[0];
  const [itens, setItens] = useState<LinhaItem[]>([linhaPadrao(primeiro)]);

  useEffect(() => {
    configService
      .pontosRetirada()
      .then((r) => {
        setPontos(r.pickupPoints);
        setPontoId(r.pickupPoints[0]?.id ?? null);
      })
      .catch(() => undefined);
    ordersService
      .statusArmazenamento()
      .then((r) => setArmazenamentoOk(r.disponivel))
      .catch(() => setArmazenamentoOk(null));
    if (!ehCliente) {
      configService
        .clientesCadastrados()
        .then((r) => setClientes(r.customers))
        .catch(() => undefined);
    }
  }, [ehCliente]);

  function selecionarCliente(id: number | null) {
    setCustomerId(id);
    const encontrado = clientes.find((c) => c.id === id);
    if (encontrado) {
      setCliente(encontrado.name);
      setWhatsapp(encontrado.whatsapp);
      setEndereco(encontrado.address);
      setDocumento(encontrado.document);
    }
  }

  function trocarProduto(indice: number, productId: number) {
    const produto = produtos.find((p) => p.id === productId);
    setItens((atuais) =>
      atuais.map((item, i) => (i === indice ? linhaPadrao(produto, item.quantity) : item)),
    );
  }

  function alterarItem(indice: number, mudanca: Partial<LinhaItem>) {
    setItens((atuais) => atuais.map((it, i) => (i === indice ? { ...it, ...mudanca } : it)));
  }

  const calculo = useMemo(() => {
    let subtotal = 0;
    let quantidadeTotal = 0;
    let maiorPrazo = 0;
    for (const item of itens) {
      const produto = produtos.find((p) => p.id === item.productId);
      if (!produto) continue;
      const variacao = produto.variations.find((v) => v.id === item.variationId);
      const unitario = ehPorM2(produto)
        ? Math.round(
            calcularItemPorM2(
              produto,
              paraMetros(item.largura) || 0,
              paraMetros(item.altura) || 0,
              item.comRecorte,
            ).unitarioCents * (variacao?.factor ?? 1),
          )
        : Math.round(precoUnitario(produto, item.size, item.colors) * (variacao?.factor ?? 1));
      subtotal += unitario * item.quantity;
      quantidadeTotal += item.quantity;
      maiorPrazo = Math.max(maiorPrazo, variacao?.productionDays ?? produto.productionDays ?? 7);
    }
    const desconto = Math.round(subtotal * descontoPorQuantidade(quantidadeTotal));
    const arte = arteOpcao === 'contratar' ? VALOR_CRIACAO_ARTE_CENTAVOS : 0;
    return { subtotal, desconto, arte, total: subtotal - desconto + arte, maiorPrazo };
  }, [itens, produtos, arteOpcao]);

  const entradas = useMemo(
    () =>
      montarEntradas({
        totalCents: calculo.total,
        paidOption: jaPagou,
        entry1AmountCents: manual1 ? paraCentavos(manual1) : null,
        entry2AmountCents: manual2 ? paraCentavos(manual2) : null,
        entry1Method: forma1,
        entry2Method: forma2,
        entry1Installments: parcelas1,
        entry2Installments: parcelas2,
        singlePayment: pagamentoUnico,
      }),
    [
      calculo.total,
      jaPagou,
      manual1,
      manual2,
      forma1,
      forma2,
      parcelas1,
      parcelas2,
      pagamentoUnico,
    ],
  );

  const previsao = useMemo(() => {
    const data = new Date();
    data.setDate(data.getDate() + calculo.maiorPrazo);
    return data.toLocaleDateString('pt-BR');
  }, [calculo.maiorPrazo]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    // Banner/adesivo por m² precisa de largura e altura válidas.
    for (const item of itens) {
      const produto = produtos.find((p) => p.id === item.productId);
      if (
        produto &&
        ehPorM2(produto) &&
        !(paraMetros(item.largura) > 0 && paraMetros(item.altura) > 0)
      ) {
        toasts.erro(
          new Error(
            `Informe a largura e a altura (em metros) de "${produto.name}", maiores que zero, para calcular a área em m².`,
          ),
          'Medidas do item por m²',
        );
        return;
      }
    }
    // Cliente que vai enviar a arte com R2 indisponível: pop-up claro com
    // saída (contratar a criação ou seguir e enviar pelo WhatsApp).
    if (
      ehCliente &&
      arteOpcao === 'enviar' &&
      armazenamentoOk === false &&
      !confirmouSemArquivo.current
    ) {
      setPopupArte(true);
      return;
    }
    setSalvando(true);
    try {
      const resposta = await ordersService.criar({
        clientName: cliente,
        customerId,
        whatsapp,
        address: endereco,
        document: documento,
        paymentMethod: forma1,
        items: itens.map((i) => {
          const produto = produtos.find((p) => p.id === i.productId);
          const variacao = produto?.variations.find((v) => v.id === i.variationId);
          const porM2 = produto ? ehPorM2(produto) : false;
          return {
            productId: i.productId,
            size: i.size,
            colors: i.colors,
            quantity: i.quantity,
            variationId: i.variationId,
            variationLabel: variacao?.label ?? '',
            // Por m²: medidas em metros + recorte; o servidor recalcula tudo.
            widthMeters: porM2 ? paraMetros(i.largura) : null,
            heightMeters: porM2 ? paraMetros(i.altura) : null,
            cutOption:
              porM2 && produto?.supportsCut ? (i.comRecorte ? 'com_recorte' : 'sem_recorte') : '',
          };
        }),
        depositPercent: 50,
        paidOption: jaPagou,
        entry1AmountCents: manual1 ? paraCentavos(manual1) : null,
        entry2AmountCents: manual2 ? paraCentavos(manual2) : null,
        entry1Method: forma1,
        entry2Method: forma2,
        entry1Installments: parcelas1,
        entry2Installments: parcelas2,
        singlePayment: pagamentoUnico,
        deliveryType: entregaTipo,
        pickupPointId: entregaTipo === 'retirada' ? pontoId : null,
        artOption: arteOpcao,
        dueDate: ehCliente ? '' : prazoManual,
        notes: obs,
      });
      const pedido = resposta.order;
      if (arteOpcao === 'enviar' && arteArquivo) {
        const formulario = new FormData();
        formulario.append('arquivo', arteArquivo);
        formulario.append('kind', 'layout_aprovacao');
        try {
          await ordersService.anexarArquivo(pedido.id, formulario);
          toasts.sucesso('Pedido criado e arte enviada!');
        } catch (err) {
          // Não trava o cliente: o pedido existe; explica e oferece a saída.
          if (err instanceof ApiError && err.codigo === 'ARMAZENAMENTO_INDISPONIVEL') {
            toasts.erro(
              new ApiError(
                err.codigo,
                'Seu pedido foi criado, mas o envio de arquivos ainda não está ativado. Envie a arte pelo WhatsApp (81) 99658-7414 ou contrate a criação de arte por R$ 40,00 dentro do pedido em "Meus pedidos".',
                err.status,
              ),
              'Pedido criado — arte não enviada',
            );
          } else {
            toasts.erro(err, 'Pedido criado, mas a arte não foi enviada');
          }
        }
      }
      aoSalvar(pedido);
    } catch (err) {
      toasts.erro(err, 'Não foi possível salvar o pedido');
    } finally {
      setSalvando(false);
      setPopupArte(false);
    }
  }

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

  return (
    <form onSubmit={enviar} className="space-y-4 rounded-3xl bg-white p-5 shadow">
      <h2 className="text-lg font-bold">Registrar pedido</h2>

      {!ehCliente && (
        <Campo rotulo="Cliente já cadastrado (opcional)">
          <select
            className={classeInput}
            value={customerId ?? ''}
            onChange={(e) => selecionarCliente(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Novo cliente (digitar abaixo)</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.whatsapp ? `• ${c.whatsapp}` : ''} • {c.orders} pedido(s)
              </option>
            ))}
          </select>
        </Campo>
      )}
      {ehCliente && (
        <p className="rounded-2xl bg-neutral-50 px-4 py-3 text-sm text-neutral-700">
          Pedido em nome de <strong>{usuario.name}</strong> (dados do seu perfil — sem precisar
          recadastrar). Confira WhatsApp e endereço abaixo.
        </p>
      )}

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
        <Campo rotulo="CPF/CNPJ (opcional)">
          <input
            className={classeInput}
            value={documento}
            onChange={(e) => setDocumento(e.target.value)}
          />
        </Campo>
        {!ehCliente && (
          <Campo rotulo="Prazo manual (opcional — senão vale o do produto)">
            <input
              type="date"
              className={classeInput}
              value={prazoManual}
              onChange={(e) => setPrazoManual(e.target.value)}
            />
          </Campo>
        )}
      </div>

      <fieldset className="space-y-2 rounded-2xl border border-neutral-200 p-3">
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
                entregaTipo === op.valor
                  ? 'bg-[#ff2e88] text-white'
                  : 'border border-neutral-300 bg-white'
              }`}
            >
              {op.rotulo}
            </button>
          ))}
        </div>
        {entregaTipo === 'entrega' ? (
          <Campo rotulo="Endereço de entrega">
            <input
              className={classeInput}
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
            />
          </Campo>
        ) : pontos.length ? (
          <div className="space-y-2">
            {pontos.map((ponto) => (
              <label
                key={ponto.id}
                className={`flex cursor-pointer gap-2 rounded-xl border p-3 ${
                  pontoId === ponto.id ? 'border-[#ff2e88] bg-pink-50' : 'border-neutral-200'
                }`}
              >
                <input
                  type="radio"
                  name="ponto-retirada"
                  checked={pontoId === ponto.id}
                  onChange={() => setPontoId(ponto.id)}
                />
                <span>
                  <strong>{ponto.name}</strong>
                  {ponto.address && <span className="block text-sm">{ponto.address}</span>}
                  {ponto.notes && (
                    <span className="block text-xs text-neutral-500">{ponto.notes}</span>
                  )}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-sm text-neutral-600">
            Nenhum ponto de retirada cadastrado ainda — escolha entrega ou fale conosco no WhatsApp
            (81) 99658-7414.
          </p>
        )}
      </fieldset>

      <div className="space-y-3">
        {itens.map((item, indice) => {
          const produto = produtos.find((p) => p.id === item.productId);
          const variacao = produto?.variations.find((v) => v.id === item.variationId);
          const porM2 = produto ? ehPorM2(produto) : false;
          const calculoM2 =
            produto && porM2
              ? calcularItemPorM2(
                  produto,
                  paraMetros(item.largura) || 0,
                  paraMetros(item.altura) || 0,
                  item.comRecorte,
                )
              : null;
          const unitario = produto
            ? Math.round(
                (calculoM2
                  ? calculoM2.unitarioCents
                  : precoUnitario(produto, item.size, item.colors)) * (variacao?.factor ?? 1),
              )
            : 0;
          const foto = variacao?.photoUrl ?? produto?.photoUrl;
          return (
            <div key={indice} className="rounded-2xl border border-neutral-200 p-3">
              <div className="flex gap-3">
                {foto ? (
                  <img
                    loading="lazy"
                    decoding="async"
                    src={foto}
                    alt={variacao?.label ?? produto?.name ?? ''}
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
                          {p.name} — {rotuloPrecoProduto(p)} • prazo {p.productionDays} dia(s)
                        </option>
                      ))}
                    </select>
                  </Campo>
                  {(variacao?.description || produto?.description) && (
                    <p className="mt-1 text-xs text-neutral-500">
                      {variacao?.description || produto?.description}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {produto && produto.variations.length > 0 && (
                  <Campo rotulo="Variação (cor/modelo)">
                    <select
                      className={classeInput}
                      value={item.variationId}
                      onChange={(e) => alterarItem(indice, { variationId: e.target.value })}
                    >
                      {produto.variations.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </Campo>
                )}
                {porM2 && produto ? (
                  <>
                    {/* Banner/adesivo por m²: largura × altura em metros. */}
                    <Campo rotulo="Largura (m)">
                      <input
                        className={classeInput}
                        inputMode="decimal"
                        placeholder="1,20"
                        value={item.largura}
                        onChange={(e) => alterarItem(indice, { largura: e.target.value })}
                      />
                    </Campo>
                    <Campo rotulo="Altura (m)">
                      <input
                        className={classeInput}
                        inputMode="decimal"
                        placeholder="0,80"
                        value={item.altura}
                        onChange={(e) => alterarItem(indice, { altura: e.target.value })}
                      />
                    </Campo>
                    {produto.supportsCut && (
                      <Campo rotulo="Recorte">
                        <select
                          className={classeInput}
                          value={item.comRecorte ? 'com_recorte' : 'sem_recorte'}
                          onChange={(e) =>
                            alterarItem(indice, { comRecorte: e.target.value === 'com_recorte' })
                          }
                        >
                          <option value="sem_recorte">
                            Sem recorte — {reais(precoM2Aplicado(produto, false))}/m²
                          </option>
                          <option value="com_recorte">
                            Com recorte — {reais(precoM2Aplicado(produto, true))}/m² (+
                            {reais(produto.cutExtraPerM2Cents)}/m²)
                          </option>
                        </select>
                      </Campo>
                    )}
                  </>
                ) : (
                  <>
                    <Campo rotulo="Tamanho">
                      <select
                        className={classeInput}
                        value={item.size}
                        disabled={!produto?.sizes.length}
                        onChange={(e) => alterarItem(indice, { size: e.target.value })}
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
                        onChange={(e) => alterarItem(indice, { colors: Number(e.target.value) })}
                      >
                        {(produto?.colorOptions ?? [{ colors: 1, factor: 1 }]).map((c) => (
                          <option key={c.colors} value={c.colors}>
                            {c.colors} cor{c.colors > 1 ? 'es' : ''}
                          </option>
                        ))}
                      </select>
                    </Campo>
                  </>
                )}
                <Campo rotulo={porM2 ? 'Quantidade (peças)' : 'Quantidade'}>
                  <input
                    type="number"
                    min={1}
                    className={classeInput}
                    value={item.quantity}
                    onChange={(e) =>
                      alterarItem(indice, {
                        quantity: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                  />
                </Campo>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {porM2 && produto && calculoM2 ? (
                    <>
                      Cálculo por m²: {formatarNumero(paraMetros(item.largura) || 0)} m ×{' '}
                      {formatarNumero(paraMetros(item.altura) || 0)} m ={' '}
                      <strong>{formatarAreaM2(calculoM2.areaM2)}</strong> ×{' '}
                      <strong>{reais(calculoM2.precoM2Cents)}/m²</strong>
                      {produto.supportsCut &&
                        (item.comRecorte
                          ? ` (com recorte: ${reais(produto.pricePerM2Cents)} + ${reais(produto.cutExtraPerM2Cents)} do recorte, por m²)`
                          : ' (sem recorte)')}{' '}
                      = <strong>{reais(unitario)}</strong> por peça ×{' '}
                      <strong>{item.quantity}</strong> ={' '}
                      <strong>{reais(unitario * item.quantity)}</strong>
                    </>
                  ) : (
                    <>
                      Cálculo: <strong>{reais(unitario)}</strong> (unitário) ×{' '}
                      <strong>{item.quantity}</strong> ={' '}
                      <strong>{reais(unitario * item.quantity)}</strong>
                    </>
                  )}
                  {' • '}prazo de produção:{' '}
                  <strong>{variacao?.productionDays ?? produto?.productionDays ?? 7} dia(s)</strong>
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
          onClick={() => setItens([...itens, linhaPadrao(produtos[0])])}
        >
          + Adicionar outro produto
        </Botao>
      </div>

      <fieldset className="space-y-2 rounded-2xl border border-neutral-200 p-3">
        <legend className="px-1 font-bold">Arte do pedido</legend>
        <label className="flex cursor-pointer gap-2 rounded-xl border border-neutral-200 p-3">
          <input
            type="radio"
            name="arte"
            checked={arteOpcao === 'enviar'}
            onChange={() => setArteOpcao('enviar')}
          />
          <span>
            <strong>Vou enviar o arquivo da minha arte</strong>
            <span className="block text-sm text-neutral-600">
              {armazenamentoOk === false
                ? 'O envio de arquivos ainda não está ativado: você pode concluir o pedido e enviar a arte pelo WhatsApp (81) 99658-7414.'
                : 'JPG, PNG, PDF, CDR e outros formatos.'}
            </span>
            {arteOpcao === 'enviar' && (
              <input
                type="file"
                className="mt-2 block text-sm"
                accept=".jpg,.jpeg,.png,.webp,.pdf,.cdr,.ai,.eps,.psd"
                onChange={(e) => setArteArquivo(e.target.files?.[0] ?? null)}
              />
            )}
          </span>
        </label>
        <label className="flex cursor-pointer gap-2 rounded-xl border border-neutral-200 p-3">
          <input
            type="radio"
            name="arte"
            checked={arteOpcao === 'contratar'}
            onChange={() => setArteOpcao('contratar')}
          />
          <span>
            <strong>Contratar criação de arte — {reais(VALOR_CRIACAO_ARTE_CENTAVOS)}</strong>
            <span className="block text-sm text-neutral-600">
              Nossa equipe cria a arte e soma {reais(VALOR_CRIACAO_ARTE_CENTAVOS)} ao total do
              pedido.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl border border-neutral-200 p-3">
        <legend className="px-1 font-bold">Pagamento em duas entradas</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo
            rotulo={ehCliente ? 'Sinal (cliente paga 50% para finalizar)' : 'O cliente já pagou?'}
          >
            <select
              className={classeInput}
              value={jaPagou}
              onChange={(e) => {
                setJaPagou(e.target.value);
                setManual1('');
                setManual2('');
              }}
            >
              {!ehCliente && <option value="">Ainda não pagou (1ª entrada zerada)</option>}
              <option value="pago_50">Pago 50% (metade na 1ª entrada)</option>
              <option value="pago">Pago 100% (restante zerado)</option>
            </select>
          </Campo>
          <label className="flex items-end gap-2 pb-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={pagamentoUnico}
              onChange={(e) => setPagamentoUnico(e.target.checked)}
            />
            Parcela única (uma forma de pagamento só)
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
            <p className="font-bold">1ª entrada (sinal): {reais(entradas.entry1.totalCents)}</p>
            <Campo rotulo="Valor manual da 1ª entrada (R$, opcional)">
              <input
                className={classeInput}
                inputMode="decimal"
                placeholder={paraTexto(entradas.entry1.amountCents)}
                value={manual1}
                onChange={(e) => setManual1(e.target.value)}
              />
            </Campo>
            {entradas.entry1.amountCents > 0 &&
              seletorForma(
                'Forma da 1ª entrada',
                forma1,
                setForma1,
                parcelas1,
                setParcelas1,
                entradas.entry1,
              )}
          </div>
          <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
            <p className="font-bold">2ª entrada (restante): {reais(entradas.entry2.totalCents)}</p>
            <Campo rotulo="Valor manual da 2ª entrada (R$, opcional)">
              <input
                className={classeInput}
                inputMode="decimal"
                placeholder={paraTexto(entradas.entry2.amountCents)}
                value={manual2}
                onChange={(e) => setManual2(e.target.value)}
              />
            </Campo>
            {entradas.entry2.amountCents > 0 &&
              seletorForma(
                'Forma da 2ª entrada',
                forma2,
                setForma2,
                parcelas2,
                setParcelas2,
                entradas.entry2,
              )}
          </div>
        </div>
        {ehCliente && entradas.entry1.amountCents < Math.ceil(calculo.total / 2) && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            Para finalizar, a 1ª entrada precisa ser de pelo menos 50% do total (
            {reais(Math.ceil(calculo.total / 2))}).
          </p>
        )}
      </fieldset>

      <Campo rotulo="Observações">
        <input className={classeInput} value={obs} onChange={(e) => setObs(e.target.value)} />
      </Campo>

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
        {calculo.arte > 0 && (
          <div className="flex justify-between">
            <span>Criação de arte</span>
            <span>{reais(calculo.arte)}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between text-xl font-black">
          <span>Total</span>
          <span className="text-[#ffc400]">{reais(calculo.total)}</span>
        </div>
        <p className="text-sm opacity-90">{textoEntrada('1ª entrada (sinal)', entradas.entry1)}</p>
        <p className="text-sm opacity-90">
          {textoEntrada('2ª entrada (restante)', entradas.entry2)}
        </p>
        {entradas.interestCents > 0 && (
          <p className="text-sm opacity-90">
            Juros do cartão: {reais(entradas.interestCents)} • total com juros:{' '}
            {reais(entradas.amountDueCents)}
          </p>
        )}
        <p className="mt-1 text-sm opacity-90">
          Prazo de produção: {calculo.maiorPrazo} dia(s) • previsão de{' '}
          {entregaTipo === 'retirada' ? 'retirada' : 'entrega'}: {previsao}
        </p>
      </div>

      <Botao type="submit" className="w-full py-3 text-base" disabled={salvando}>
        {salvando ? 'Salvando...' : 'Salvar pedido e gerar orçamento'}
      </Botao>
      <p className="text-center text-xs text-neutral-500">
        O pedido nasce em “Arte em aprovação”. Anexos e aprovação ficam dentro do pedido, ao clicar
        nele na lista.
      </p>

      {popupArte && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
          role="alertdialog"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-black">Envio de arte ainda não ativado</h3>
            <p className="mt-2 text-sm text-neutral-700">
              O armazenamento de arquivos ainda não foi ativado, então não conseguimos receber o
              arquivo da arte por aqui agora. Você não fica travado: escolha uma saída abaixo.
            </p>
            <div className="mt-4 space-y-2">
              <Botao
                type="button"
                className="w-full"
                onClick={() => {
                  setArteOpcao('contratar');
                  setPopupArte(false);
                }}
              >
                Contratar criação de arte por {reais(VALOR_CRIACAO_ARTE_CENTAVOS)}
              </Botao>
              <Botao
                type="button"
                variante="verde"
                className="w-full"
                onClick={() => {
                  confirmouSemArquivo.current = true;
                  setPopupArte(false);
                  // segue o envio normal (sem arquivo) na próxima confirmação
                  setTimeout(() => {
                    const form = document.querySelector('form');
                    form?.requestSubmit();
                  }, 50);
                }}
              >
                Concluir pedido e enviar a arte pelo WhatsApp
              </Botao>
              <Botao
                type="button"
                variante="claro"
                className="w-full"
                onClick={() => setPopupArte(false)}
              >
                Voltar
              </Botao>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
