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
import { Botao, Campo, classeInput, classeModal, classeModalFundo } from './ui';
import { useToasts } from './Toasts';

/**
 * Formulário de novo pedido (equipe e cliente).
 * Fase 2: cliente cadastrado selecionável; cliente logado usa os dados do
 * perfil; duas entradas com forma própria e valor manual; cartão parcelado
 * com juros; entrega ou retirada; arte enviada ou contratada (R$ 40);
 * prazo vem do produto/variação (cliente não escolhe).
 * Carrinho: cada clique em "Adicionar ao carrinho" no catálogo acrescenta
 * UM item aqui (prop adicaoCarrinho), sem desmontar o formulário — voltar
 * ao catálogo e adicionar mais não perde o que já foi configurado.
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

/** Máscara do CEP: 58000-000 (só dígitos, no máximo 8). */
const mascararCep = (texto: string) => {
  const digitos = texto.replace(/\D/g, '').slice(0, 8);
  return digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;
};

export function FormularioPedido({
  produtos,
  usuario,
  produtoInicial,
  produtosIniciais,
  adicaoCarrinho,
  aoContinuarEscolhendo,
  aoMudarItens,
  aoMudarItensIds,
  aoSalvar,
}: {
  produtos: Produto[];
  usuario: Usuario;
  produtoInicial?: number;
  /** Itens já no carrinho ao montar (um por clique no catálogo). */
  produtosIniciais?: number[];
  /** Novo item vindo do catálogo, sem desmontar o formulário. */
  adicaoCarrinho?: { produtoId: number; nonce: number } | null;
  /** Cliente: volta ao catálogo mantendo o carrinho (form segue montado). */
  aoContinuarEscolhendo?: () => void;
  aoMudarItens?: (quantidade: number) => void;
  /** Ids dos itens atuais, p/ manter o carrinho guardado em sincronia. */
  aoMudarItensIds?: (ids: number[]) => void;
  aoSalvar: (pedido: Pedido) => void;
}) {
  const ehCliente = usuario.role === 'cliente';
  const formas = ehCliente ? FORMAS_PAGAMENTO.filter((f) => f !== 'A combinar') : FORMAS_PAGAMENTO;
  const [clientes, setClientes] = useState<ClienteCadastrado[]>([]);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [cliente, setCliente] = useState(usuario.name ?? '');
  const [whatsapp, setWhatsapp] = useState(usuario.whatsapp ?? '');
  const [endereco, setEndereco] = useState(usuario.address ?? '');
  const [cep, setCep] = useState('');
  const [numeroEndereco, setNumeroEndereco] = useState('');
  const [referenciaEndereco, setReferenciaEndereco] = useState('');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [cepMensagem, setCepMensagem] = useState('');
  const ultimoCepBuscado = useRef('');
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
  const [itens, setItens] = useState<LinhaItem[]>(() => {
    const iniciais = (produtosIniciais ?? [])
      .map((id) => produtos.find((p) => p.id === id))
      .filter((p): p is Produto => Boolean(p));
    // Carrinho restaurado: só os itens dele (produto excluído não vira
    // item padrão fantasma; carrinho vazio mostra a mensagem de vazio).
    if (produtosIniciais?.length) return iniciais.map((p) => linhaPadrao(p));
    const primeiro = produtos.find((p) => p.id === produtoInicial) ?? produtos[0];
    return [linhaPadrao(primeiro)];
  });
  // Carrinho: item novo do catálogo entra sem perder os já configurados.
  const ultimaAdicao = useRef(adicaoCarrinho?.nonce ?? 0);
  useEffect(() => {
    if (!adicaoCarrinho || adicaoCarrinho.nonce === ultimaAdicao.current) return;
    ultimaAdicao.current = adicaoCarrinho.nonce;
    const produto = produtos.find((p) => p.id === adicaoCarrinho.produtoId);
    if (produto) setItens((atuais) => [...atuais, linhaPadrao(produto)]);
    // produtos é a lista estável do catálogo; reagir só à nova adição.
  }, [adicaoCarrinho]);
  useEffect(() => {
    aoMudarItens?.(itens.length);
    aoMudarItensIds?.(itens.map((i) => i.productId));
    // Callbacks do pai são estáveis o bastante; reagir só aos itens.
  }, [itens]);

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
      setCep('');
      setNumeroEndereco('');
      setReferenciaEndereco('');
      setCepMensagem('');
      ultimoCepBuscado.current = '';
      setDocumento(encontrado.document);
    }
  }

  /** CEP completo (8 dígitos): busca e preenche o endereço (editável). */
  async function aoDigitarCep(texto: string) {
    const mascarado = mascararCep(texto);
    setCep(mascarado);
    const digitos = mascarado.replace(/\D/g, '');
    if (digitos.length !== 8 || digitos === ultimoCepBuscado.current) return;
    ultimoCepBuscado.current = digitos;
    setBuscandoCep(true);
    setCepMensagem('');
    try {
      const achado = await ordersService.buscarCep(digitos);
      const cidadeUf = [achado.cidade, achado.uf].filter(Boolean).join('/');
      setEndereco(
        [achado.logradouro, achado.complemento, achado.bairro, cidadeUf].filter(Boolean).join(', '),
      );
      setCepMensagem(
        'Endereço encontrado pelo CEP. Confira, complete o número e ajuste se precisar.',
      );
    } catch (erro) {
      ultimoCepBuscado.current = ''; // permite tentar o mesmo CEP de novo
      // Reserva: preenchimento manual continua liberado.
      setCepMensagem('Não encontramos esse CEP. Preencha o endereço manualmente abaixo.');
      toasts.erro(erro, 'Não foi possível buscar o CEP');
    } finally {
      setBuscandoCep(false);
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
        // Valor manual só vale sem opção travada (pago 50%/pago/única).
        entry1AmountCents: !jaPagou && !pagamentoUnico && manual1 ? paraCentavos(manual1) : null,
        entry2AmountCents: !jaPagou && !pagamentoUnico && manual2 ? paraCentavos(manual2) : null,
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
    if (itens.length === 0) {
      toasts.erro(
        new Error('Adicione pelo menos um produto ao carrinho para registrar o pedido.'),
        'Carrinho vazio',
      );
      return;
    }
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
        // Endereço composto continua em address; CEP/número/referência
        // também vão nos campos próprios do pedido.
        address: [
          endereco.trim(),
          entregaTipo === 'entrega' && numeroEndereco.trim() ? `nº ${numeroEndereco.trim()}` : '',
          entregaTipo === 'entrega' && referenciaEndereco.trim()
            ? `Ref.: ${referenciaEndereco.trim()}`
            : '',
          entregaTipo === 'entrega' && cep ? `CEP ${cep}` : '',
        ]
          .filter(Boolean)
          .join(', '),
        cep: entregaTipo === 'entrega' ? cep.replace(/\D/g, '') : '',
        addressNumber: entregaTipo === 'entrega' ? numeroEndereco.trim() : '',
        addressReference: entregaTipo === 'entrega' ? referenciaEndereco.trim() : '',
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
        entry1AmountCents: !jaPagou && !pagamentoUnico && manual1 ? paraCentavos(manual1) : null,
        entry2AmountCents: !jaPagou && !pagamentoUnico && manual2 ? paraCentavos(manual2) : null,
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
                'Seu pedido foi criado, mas o envio de arquivos ainda não está ativado. Envie a arte pelo nosso WhatsApp (botão “Fale conosco” no topo da tela) ou contrate a criação de arte por R$ 40,00 dentro do pedido em "Meus pedidos".',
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

  // Pagamento travado: pago 50% / pago / parcela única bloqueiam o manual.
  const travado50 = jaPagou === 'pago_50' && !pagamentoUnico;
  const travadoTotal = jaPagou === 'pago' || pagamentoUnico;
  const valoresBloqueados = travado50 || travadoTotal;

  return (
    <form
      onSubmit={enviar}
      className="cg-card min-w-0 space-y-4 rounded-3xl p-4 shadow sm:p-5 lg:p-6"
    >
      <h2 className="cg-titulo">Registrar pedido</h2>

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
        <p className="rounded-2xl cg-painel px-4 py-3 cg-descricao">
          Pedido em nome de <strong>{usuario.name}</strong> (dados do seu perfil — sem precisar
          recadastrar). Confira WhatsApp e endereço abaixo.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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

      <fieldset className="space-y-2 rounded-2xl border cg-borda p-3">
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
                <input
                  className={classeInput}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder="58000-000"
                  value={cep}
                  onChange={(e) => aoDigitarCep(e.target.value)}
                />
              </Campo>
              <Campo rotulo="Número">
                <input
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
              <p className="cg-descricao" role="status">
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
                className={`flex cursor-pointer gap-2 rounded-xl border p-3 ${
                  pontoId === ponto.id ? 'cg-borda-primaria cg-painel' : 'cg-borda'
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
                  {ponto.notes && <span className="block cg-descricao">{ponto.notes}</span>}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="cg-descricao">
            Nenhum ponto de retirada cadastrado ainda — escolha entrega ou fale conosco no WhatsApp
            pelo botão “Fale conosco” no topo da tela.
          </p>
        )}
      </fieldset>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="cg-titulo">
            {ehCliente ? 'Seu carrinho' : 'Itens do pedido'} ({itens.length}{' '}
            {itens.length === 1 ? 'item' : 'itens'})
          </h3>
        </div>
        {itens.length === 0 && (
          <p className="cg-painel rounded-2xl px-4 py-3 cg-descricao">
            Carrinho vazio.{' '}
            {ehCliente
              ? 'Volte ao catálogo pelo botão "Continuar escolhendo" abaixo e adicione um produto.'
              : 'Adicione um produto abaixo.'}
          </p>
        )}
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
            <div key={indice} className="rounded-2xl border cg-borda p-3">
              <div className="flex flex-col gap-3 min-[420px]:flex-row">
                {foto ? (
                  <img
                    loading="lazy"
                    decoding="async"
                    src={foto}
                    alt={variacao?.label ?? produto?.name ?? ''}
                    className="h-20 w-20 rounded-xl object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-xl cg-painel text-2xl">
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
                    <p className="mt-1 cg-descricao">
                      {variacao?.description || produto?.description}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">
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
                <button
                  type="button"
                  className="shrink-0 font-semibold text-red-600"
                  onClick={() => setItens(itens.filter((_, i) => i !== indice))}
                >
                  Remover item
                </button>
              </div>
            </div>
          );
        })}
        {!ehCliente && (
          <Botao
            type="button"
            variante="claro"
            onClick={() => setItens([...itens, linhaPadrao(produtos[0])])}
          >
            + Adicionar outro produto
          </Botao>
        )}
        {ehCliente && aoContinuarEscolhendo && (
          <Botao type="button" variante="claro" onClick={aoContinuarEscolhendo}>
            + Continuar escolhendo (voltar ao catálogo)
          </Botao>
        )}
      </div>

      <fieldset className="space-y-2 rounded-2xl border cg-borda p-3">
        <legend className="px-1 font-bold">Arte do pedido</legend>
        <label className="flex cursor-pointer gap-2 rounded-xl border cg-borda p-3">
          <input
            type="radio"
            name="arte"
            checked={arteOpcao === 'enviar'}
            onChange={() => setArteOpcao('enviar')}
          />
          <span>
            <strong>Vou enviar o arquivo da minha arte</strong>
            <span className="block cg-descricao">
              {armazenamentoOk === false
                ? 'O envio de arquivos ainda não está ativado: você pode concluir o pedido e enviar a arte pelo nosso WhatsApp (botão “Fale conosco” no topo da tela).'
                : 'JPG, PNG, PDF, CDR e outros formatos.'}
            </span>
            {arteOpcao === 'enviar' && (
              <input
                type="file"
                className="mt-2 block max-w-full text-sm"
                accept=".jpg,.jpeg,.png,.webp,.pdf,.cdr,.ai,.eps,.psd"
                onChange={(e) => setArteArquivo(e.target.files?.[0] ?? null)}
              />
            )}
          </span>
        </label>
        <label className="flex cursor-pointer gap-2 rounded-xl border cg-borda p-3">
          <input
            type="radio"
            name="arte"
            checked={arteOpcao === 'contratar'}
            onChange={() => setArteOpcao('contratar')}
          />
          <span>
            <strong>Contratar criação de arte — {reais(VALOR_CRIACAO_ARTE_CENTAVOS)}</strong>
            <span className="block cg-descricao">
              Nossa equipe cria a arte e soma {reais(VALOR_CRIACAO_ARTE_CENTAVOS)} ao total do
              pedido.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl border cg-borda p-3 sm:p-4">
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
                setManual1('');
                setManual2('');
              }}
            >
              {!ehCliente && <option value="">Ainda não pagou</option>}
              <option value="pago_50">Pago 50% (metade agora, metade depois)</option>
              <option value="pago">Pago 100% (tudo agora)</option>
            </select>
          </Campo>
          <label className="flex items-center gap-2 self-end pb-2 font-medium">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0"
              checked={pagamentoUnico}
              onChange={(e) => {
                setPagamentoUnico(e.target.checked);
                setManual1('');
                setManual2('');
              }}
            />
            <span>Marque se o pagamento for de uma vez só, em uma única forma de pagamento</span>
          </label>
        </div>

        {travado50 && (
          <p className="cg-painel rounded-xl px-3 py-2.5 font-medium" role="status">
            Você paga <strong>50% agora: {reais(entradas.entry1.amountCents)}</strong>. O restante
            de <strong>{reais(entradas.remainingCents)}</strong> será pago na retirada ou antes da
            entrega do material.
          </p>
        )}
        {travadoTotal && (
          <p className="cg-painel rounded-xl px-3 py-2.5 font-medium" role="status">
            Pagamento de <strong>100% agora: {reais(entradas.entry1.amountCents)}</strong>
            {pagamentoUnico ? ', em uma única forma de pagamento' : ''}. Nada fica para pagar
            depois.
          </p>
        )}

        <div className={`grid gap-4 ${pagamentoUnico ? '' : 'lg:grid-cols-2'}`}>
          <div className="min-w-0 space-y-2 rounded-xl cg-painel p-3">
            <p className="font-bold">
              {pagamentoUnico ? 'Pagamento único' : '1ª entrada (sinal)'}:{' '}
              {reais(entradas.entry1.totalCents)}
            </p>
            <Campo
              rotulo={
                valoresBloqueados
                  ? travado50
                    ? 'Valor da 1ª entrada (fixo: 50% do total)'
                    : 'Valor do pagamento (fixo: 100% do total)'
                  : 'Valor manual da 1ª entrada (R$, opcional)'
              }
            >
              <input
                className={classeInput}
                inputMode="decimal"
                disabled={valoresBloqueados}
                placeholder={paraTexto(entradas.entry1.amountCents)}
                value={valoresBloqueados ? paraTexto(entradas.entry1.amountCents) : manual1}
                onChange={(e) => setManual1(e.target.value)}
              />
            </Campo>
            {(entradas.entry1.amountCents > 0 || pagamentoUnico) &&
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
            <div className="min-w-0 space-y-2 rounded-xl cg-painel p-3">
              <p className="font-bold">
                2ª entrada (restante): {reais(entradas.entry2.totalCents)}
              </p>
              <Campo
                rotulo={
                  valoresBloqueados
                    ? travado50
                      ? 'Valor da 2ª entrada (zerado: restante na retirada/entrega)'
                      : 'Valor da 2ª entrada (zerado: já pago 100%)'
                    : 'Valor manual da 2ª entrada (R$, opcional)'
                }
              >
                <input
                  className={classeInput}
                  inputMode="decimal"
                  disabled={valoresBloqueados}
                  placeholder={paraTexto(entradas.entry2.amountCents)}
                  value={valoresBloqueados ? paraTexto(entradas.entry2.amountCents) : manual2}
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
              {travado50 && (
                <p className="cg-descricao">
                  Restante de {reais(entradas.remainingCents)} pago na retirada ou antes da entrega
                  do material.
                </p>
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

      <Campo rotulo="Observações">
        <input className={classeInput} value={obs} onChange={(e) => setObs(e.target.value)} />
      </Campo>

      {/* Resumo escuro: fontes brancas + amarelo de destaque, só 2 cores. */}
      <div className="cg-resumo rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap justify-between gap-x-4">
          <span>Subtotal</span>
          <span>{reais(calculo.subtotal)}</span>
        </div>
        {calculo.desconto > 0 && (
          <div className="flex flex-wrap justify-between gap-x-4">
            <span>Desconto por quantidade</span>
            <span>-{reais(calculo.desconto)}</span>
          </div>
        )}
        {calculo.arte > 0 && (
          <div className="flex flex-wrap justify-between gap-x-4">
            <span>Criação de arte</span>
            <span>{reais(calculo.arte)}</span>
          </div>
        )}
        <div className="mt-1 flex flex-wrap justify-between gap-x-4 text-xl font-black">
          <span>Total</span>
          <span className="cg-resumo-destaque">{reais(calculo.total)}</span>
        </div>
        <p className="text-sm">{textoEntrada('1ª entrada (sinal)', entradas.entry1)}</p>
        {!pagamentoUnico && (
          <p className="text-sm">{textoEntrada('2ª entrada (restante)', entradas.entry2)}</p>
        )}
        {entradas.remainingCents > 0 && (
          <p className="text-sm">
            Restante de{' '}
            <strong className="cg-resumo-destaque">{reais(entradas.remainingCents)}</strong> pago na
            retirada ou antes da entrega do material.
          </p>
        )}
        {entradas.interestCents > 0 && (
          <p className="text-sm">
            Juros do cartão: {reais(entradas.interestCents)} • total com juros:{' '}
            {reais(entradas.amountDueCents)}
          </p>
        )}
        <p className="mt-1 text-sm">
          Prazo de produção: {calculo.maiorPrazo} dia(s) • previsão de{' '}
          {entregaTipo === 'retirada' ? 'retirada' : 'entrega'}: {previsao}
        </p>
      </div>

      <Botao type="submit" className="w-full py-3 text-base" disabled={salvando}>
        {salvando ? 'Salvando...' : 'Salvar pedido e gerar orçamento'}
      </Botao>
      <p className="text-center cg-descricao">
        O pedido nasce em “Arte em aprovação”. Anexos e aprovação ficam dentro do pedido, ao clicar
        nele na lista.
      </p>

      {popupArte && (
        <div className={`${classeModalFundo} z-[70] items-center bg-black/60`} role="alertdialog">
          <div className={`${classeModal('md')} cg-card rounded-3xl p-5 shadow-xl sm:p-6`}>
            <h3 className="cg-titulo">Envio de arte ainda não ativado</h3>
            <p className="mt-2 cg-descricao">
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
