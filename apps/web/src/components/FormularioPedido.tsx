import { useEffect, useMemo, useRef, useState } from 'react';
import type { ClienteCadastrado, Pedido, PontoRetirada, Produto, Usuario } from '../types';
import {
  AVISO_COMPROVANTE_PIX,
  FORMAS_PAGAMENTO,
  VALOR_CRIACAO_ARTE_CENTAVOS,
  calcularItemPorM2,
  ehCartaoCredito,
  ehPorM2,
  formatarAreaM2,
  formatarNumero,
  montarEntradas,
  precoM2Aplicado,
  precoUnitario,
  reais,
  rotuloPrazoDiasUteis,
  rotuloPrecoProduto,
  statusAoConcluir,
  temPixComValor,
  textoImpressaoApos50,
  textoEntrada,
  textoAPagarSegundaEntrada,
  textoFaltaPagar,
} from '../utils/format';
import { calcularTotaisCarrinho, removerSelecionadosDoCarrinho } from '../utils/carrinho';
import { configService, ordersService } from '../services/cardgrafService';
import { ApiError } from '../services/apiClient';
import { Botao, Campo, classeInput, classeModal, classeModalFundo } from './ui';
import { FluxoPedido } from './FluxoPedido';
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
  /** Identidade estável da linha (key do React): adicionar/remover
   *  outro item nunca embaralha a configuração deste. */
  uid: string;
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

let contadorUidItem = 0;
const novoUidItem = () =>
  `item-${Date.now().toString(36)}-${(contadorUidItem += 1)}-${Math.random().toString(36).slice(2, 8)}`;

/** Linha nova já com os padrões do produto (m² começa com 1 peça, 1,00 × 1,00 m). */
function linhaPadrao(produto: Produto | undefined, quantidadeAtual?: number): LinhaItem {
  const porM2 = produto ? ehPorM2(produto) : false;
  return {
    uid: novoUidItem(),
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
  aoMudarTotalCarrinho,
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
  /**
   * Valor total do pedido em montagem (soma dos totais dos itens já
   * configurados, com desconto/arte), p/ o ícone do carrinho no topo
   * mostrar o total — nunca a soma dos preços unitários.
   */
  aoMudarTotalCarrinho?: (totalCents: number) => void;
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
  const buscandoCepRef = useRef(false);
  const numeroEnderecoRef = useRef<HTMLInputElement | null>(null);
  const [documento, setDocumento] = useState(usuario.document ?? '');
  // Opções da caixa de sinal: Valor manual / Pago 50% / Pago.
  // Cliente começa em Pago 50%; equipe, em Valor manual (zerado).
  const [jaPagou, setJaPagou] = useState(ehCliente ? 'pago_50' : 'manual');
  const [forma1, setForma1] = useState('Pix');
  const [forma2, setForma2] = useState('Pix');
  const [parcelas1, setParcelas1] = useState(1);
  const [parcelas2, setParcelas2] = useState(1);
  const [manual1, setManual1] = useState(ehCliente ? '' : '0,00');
  const [manual2, setManual2] = useState(ehCliente ? '' : '0,00');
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
  // Passo 9: chave de idempotência da tentativa de finalizar. Toque
  // duplo ou retry após queda de rede reenvia a MESMA chave (o
  // servidor devolve o pedido já criado, sem duplicar); se a pessoa
  // mudar o formulário, a impressão digital muda e nasce chave nova.
  const tentativaEnvio = useRef<{ chave: string; impressao: string } | null>(null);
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
  // Cards compactos: itens iniciais recolhidos; recém-adicionado abre
  // expandido para configurar. Chave = uid estável da linha.
  const [itensExpandidos, setItensExpandidos] = useState<ReadonlySet<string>>(new Set());
  // Seleção p/ remover vários itens de uma vez (caixinhas nos cards).
  const [itensSelecionados, setItensSelecionados] = useState<ReadonlySet<string>>(new Set());
  const alternarSelecionado = (uid: string) =>
    setItensSelecionados((atuais) => {
      const proximos = new Set(atuais);
      if (proximos.has(uid)) proximos.delete(uid);
      else proximos.add(uid);
      return proximos;
    });
  const alternarExpandido = (uid: string) =>
    setItensExpandidos((atuais) => {
      const proximos = new Set(atuais);
      if (proximos.has(uid)) proximos.delete(uid);
      else proximos.add(uid);
      return proximos;
    });
  // Carrinho: item novo do catálogo entra sem perder os já configurados.
  const ultimaAdicao = useRef(adicaoCarrinho?.nonce ?? 0);
  useEffect(() => {
    if (!adicaoCarrinho || adicaoCarrinho.nonce === ultimaAdicao.current) return;
    ultimaAdicao.current = adicaoCarrinho.nonce;
    const produto = produtos.find((p) => p.id === adicaoCarrinho.produtoId);
    if (produto) {
      const nova = linhaPadrao(produto);
      setItens((atuais) => [...atuais, nova]);
      setItensExpandidos((atuais) => new Set(atuais).add(nova.uid));
    }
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
        .clientesSelecionaveis()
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

  /**
   * Busca de CEP de verdade: primeiro GET /api/cep (servidor); se falhar,
   * reserva direto no navegador no ViaCEP. Preenche logradouro/bairro/
   * cidade/uf (editável), avisa buscando/encontrado/não encontrado e,
   * ao encontrar, foca o campo Número. Se os dois falharem, não trava:
   * mensagem + toast com o código do erro e preenchimento manual livre.
   */
  async function buscarCep(digitos: string, forcar = false) {
    if (digitos.length !== 8 || buscandoCepRef.current) return;
    if (!forcar && digitos === ultimoCepBuscado.current) return;
    ultimoCepBuscado.current = digitos;
    buscandoCepRef.current = true;
    setBuscandoCep(true);
    setCepMensagem('Buscando endereço pelo CEP...');
    const aplicarEndereco = (
      logradouro: string,
      complemento: string,
      bairro: string,
      cidade: string,
      uf: string,
    ) => {
      const cidadeUf = [cidade, uf].filter(Boolean).join('/');
      setEndereco([logradouro, complemento, bairro, cidadeUf].filter(Boolean).join(', '));
      setCepMensagem('Endereço encontrado pelo CEP. Confira e complete o número.');
      // Foco no Número: é o próximo dado que falta.
      setTimeout(() => {
        numeroEnderecoRef.current?.focus();
        numeroEnderecoRef.current?.select();
      }, 50);
    };
    try {
      const achado = await ordersService.buscarCep(digitos);
      aplicarEndereco(
        achado.logradouro,
        achado.complemento,
        achado.bairro,
        achado.cidade,
        achado.uf,
      );
    } catch (erroApi) {
      // Reserva: ViaCEP direto do navegador (sem passar pelo servidor).
      try {
        const resposta = await fetch(`https://viacep.com.br/ws/${digitos}/json/`);
        if (!resposta.ok)
          throw new Error(`ViaCEP respondeu ${resposta.status}`, { cause: erroApi });
        const viaCep = (await resposta.json()) as {
          erro?: boolean | string;
          logradouro?: string;
          complemento?: string;
          bairro?: string;
          localidade?: string;
          uf?: string;
        };
        if (viaCep.erro) {
          ultimoCepBuscado.current = ''; // permite tentar de novo
          setCepMensagem(
            'CEP não encontrado. Confira os dígitos ou preencha o endereço manualmente abaixo.',
          );
          toasts.erro(erroApi, 'CEP não encontrado');
        } else {
          aplicarEndereco(
            viaCep.logradouro ?? '',
            viaCep.complemento ?? '',
            viaCep.bairro ?? '',
            viaCep.localidade ?? '',
            viaCep.uf ?? '',
          );
        }
      } catch {
        ultimoCepBuscado.current = ''; // permite tentar o mesmo CEP de novo
        setCepMensagem(
          'Não foi possível buscar o CEP agora. Preencha o endereço manualmente abaixo — o pedido não fica travado.',
        );
        toasts.erro(erroApi, 'Não foi possível buscar o CEP');
      }
    } finally {
      buscandoCepRef.current = false;
      setBuscandoCep(false);
    }
  }

  /** Digitar/colar/autofill: ao completar 8 dígitos, busca sozinho. */
  function aoDigitarCep(texto: string) {
    const mascarado = mascararCep(texto);
    setCep(mascarado);
    const digitos = mascarado.replace(/\D/g, '');
    if (digitos.length === 8) void buscarCep(digitos);
  }

  function trocarProduto(indice: number, productId: number) {
    const produto = produtos.find((p) => p.id === productId);
    setItens((atuais) =>
      atuais.map((item, i) =>
        // Mantém o uid: trocar o produto não recria a linha/card.
        i === indice ? { ...linhaPadrao(produto, item.quantity), uid: item.uid } : item,
      ),
    );
  }

  function alterarItem(indice: number, mudanca: Partial<LinhaItem>) {
    setItens((atuais) => atuais.map((it, i) => (i === indice ? { ...it, ...mudanca } : it)));
  }

  const calculo = useMemo(() => {
    let maiorPrazo = 0;
    const configurados = itens.flatMap((item) => {
      const produto = produtos.find((p) => p.id === item.productId);
      if (!produto) return [];
      const variacao = produto.variations.find((v) => v.id === item.variationId);
      maiorPrazo = Math.max(maiorPrazo, variacao?.productionDays ?? produto.productionDays ?? 7);
      return [
        {
          produto,
          quantidade: item.quantity,
          tamanho: item.size,
          cores: item.colors,
          fatorVariacao: variacao?.factor ?? 1,
          larguraMetros: paraMetros(item.largura) || 0,
          alturaMetros: paraMetros(item.altura) || 0,
          comRecorte: item.comRecorte,
        },
      ];
    });
    // Mesma conta do ícone do carrinho no topo (utils/carrinho):
    // soma dos totais dos itens, nunca dos unitários.
    const totais = calcularTotaisCarrinho(
      configurados,
      arteOpcao === 'contratar' ? VALOR_CRIACAO_ARTE_CENTAVOS : 0,
    );
    return { ...totais, maiorPrazo };
  }, [itens, produtos, arteOpcao]);

  // Total configurado sobe p/ o topo: o carrinho mostra o valor total
  // do pedido em montagem em todos os perfis.
  useEffect(() => {
    aoMudarTotalCarrinho?.(itens.length > 0 ? calculo.total : 0);
    // Callback do pai é estável o bastante; reagir só ao total/itens.
  }, [calculo.total, itens.length]);

  const entradas = useMemo(
    () =>
      montarEntradas({
        totalCents: calculo.total,
        paidOption: jaPagou,
        // Valor manual não auto-completa: 0/0 até digitar (número sempre,
        // nunca null, para o servidor não completar por conta própria).
        entry1AmountCents:
          jaPagou === 'manual' && !pagamentoUnico ? (paraCentavos(manual1) ?? 0) : null,
        entry2AmountCents:
          jaPagou === 'manual' && !pagamentoUnico ? (paraCentavos(manual2) ?? 0) : null,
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

  const statusPrevisto = statusAoConcluir({
    artOption: arteOpcao,
    paidOption: jaPagou,
    entry1AmountCents: entradas.entry1.amountCents,
    totalCents: calculo.total,
    singlePayment: pagamentoUnico,
  });
  const faltaPagar = textoFaltaPagar({
    totalCents: calculo.total,
    entry1AmountCents: entradas.entry1.amountCents,
    entry2AmountCents: entradas.entry2.amountCents,
    remainingCents: entradas.remainingCents,
  });
  const avisoPix = temPixComValor([entradas.entry1, entradas.entry2]);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (itens.length === 0) {
      toasts.erro(
        new Error('Adicione pelo menos um produto ao carrinho para registrar o pedido.'),
        'Carrinho vazio',
      );
      return;
    }
    // Regra: pedido com valor igual ou menor que zero não registra
    // (o servidor confere de novo e devolve PEDIDO_VALOR_INVALIDO).
    if (calculo.total <= 0) {
      toasts.erro(
        new Error(
          'O valor total do pedido precisa ser maior que R$ 0,00 para registrar. Confira os itens, quantidades e preços. (Código: PEDIDO_VALOR_INVALIDO)',
        ),
        'Valor do pedido inválido',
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
    // Cliente sem valor manual: pago 50%/pago travados, sinal mínimo.
    if (ehCliente && entradas.entry1.amountCents < Math.round(calculo.total / 2)) {
      toasts.erro(
        new Error(
          `Para finalizar, a 1ª entrada precisa ser de pelo menos 50% do total (${reais(Math.round(calculo.total / 2))}). Ajuste o valor manual ou escolha "Pago 50%".`,
        ),
        'Sinal mínimo de 50%',
      );
      return;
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
      const dadosPedido = {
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
        // 'manual' é estado da tela; na API o valor manual é paidOption ''.
        paidOption: jaPagou === 'manual' ? '' : jaPagou,
        entry1AmountCents:
          jaPagou === 'manual' && !pagamentoUnico ? (paraCentavos(manual1) ?? 0) : null,
        entry2AmountCents:
          jaPagou === 'manual' && !pagamentoUnico ? (paraCentavos(manual2) ?? 0) : null,
        entry1Method: forma1,
        entry2Method: forma2,
        entry1Installments: parcelas1,
        entry2Installments: parcelas2,
        singlePayment: pagamentoUnico,
        deliveryType: entregaTipo,
        pickupPointId: entregaTipo === 'retirada' ? pontoId : null,
        artOption: arteOpcao,
        // Sem prazo manual: a data nasce na aprovação da arte + confirmação do pagamento.
        dueDate: '',
        notes: obs,
      };
      const impressao = JSON.stringify(dadosPedido);
      if (!tentativaEnvio.current || tentativaEnvio.current.impressao !== impressao) {
        tentativaEnvio.current = { chave: crypto.randomUUID(), impressao };
      }
      const resposta = await ordersService.criar({
        ...dadosPedido,
        idempotencyKey: tentativaEnvio.current.chave,
      });
      // Pedido registrado: a próxima tentativa é um pedido novo.
      tentativaEnvio.current = null;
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
                'Seu pedido foi criado, mas o envio de arquivos ainda não está ativado. Envie a arte pelo nosso WhatsApp (botão “Fale por WhatsApp” no rodapé) ou contrate a criação de arte por R$ 40,00 dentro do pedido em "Meus pedidos".',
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
        <div className="cg-painel min-w-0 rounded-xl px-3 py-2.5 text-sm break-words" role="note">
          <strong>Prazo de entrega:</strong> o prazo de produção conta após a aprovação da arte e
          confirmação de pagamento ({calculo.maiorPrazo} dias úteis). Não há data para escolher
          agora — ela nasce quando a arte for aprovada e o pagamento for confirmado.
        </div>
      </div>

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

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="cg-titulo">
            {ehCliente ? 'Seu carrinho' : 'Itens do pedido'} ({itens.length}{' '}
            {itens.length === 1 ? 'item' : 'itens'})
          </h3>
          {itens.length > 0 && (
            <button
              type="button"
              className="min-h-11 rounded-xl border border-red-300 px-3 py-1.5 font-bold text-red-600"
              onClick={() => {
                if (
                  !confirm(
                    `Limpar o carrinho? Todos os ${itens.length} ${itens.length === 1 ? 'item será removido' : 'itens serão removidos'} de uma vez. Pedidos já registrados não são afetados.`,
                  )
                )
                  return;
                // Zera itens/expandidos: os efeitos sincronizam contador,
                // total do topo e o carrinho guardado (ids vazios).
                setItens([]);
                setItensExpandidos(new Set());
                setItensSelecionados(new Set());
                toasts.sucesso('Carrinho limpo.');
              }}
            >
              Limpar carrinho
            </button>
          )}
        </div>
        {itens.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={itensSelecionados.size === itens.length}
                onChange={(e) =>
                  setItensSelecionados(
                    e.target.checked ? new Set(itens.map((i) => i.uid)) : new Set(),
                  )
                }
              />
              Selecionar todos
            </label>
            <button
              type="button"
              disabled={itensSelecionados.size === 0}
              className="min-h-11 rounded-xl border border-red-300 px-3 py-1.5 font-bold text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
              onClick={() => {
                const n = itensSelecionados.size;
                if (
                  !confirm(
                    `Remover ${n} ${n === 1 ? 'item selecionado' : 'itens selecionados'} do carrinho? Os demais itens ficam.`,
                  )
                )
                  return;
                setItens((atuais) => removerSelecionadosDoCarrinho(atuais, itensSelecionados));
                setItensExpandidos(
                  (atuais) => new Set([...atuais].filter((uid) => !itensSelecionados.has(uid))),
                );
                setItensSelecionados(new Set());
                toasts.sucesso(
                  n === 1 ? 'Item removido do carrinho.' : `${n} itens removidos do carrinho.`,
                );
              }}
            >
              Remover selecionados ({itensSelecionados.size})
            </button>
          </div>
        )}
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
          const totalItem = unitario * item.quantity;
          const foto = variacao?.photoUrl ?? produto?.photoUrl;
          const expandido = itensExpandidos.has(item.uid);
          const resumoItem = [
            `${item.quantity}×`,
            variacao?.label,
            porM2
              ? `${formatarNumero(paraMetros(item.largura) || 0)} m × ${formatarNumero(paraMetros(item.altura) || 0)} m${produto?.supportsCut ? (item.comRecorte ? ' • com recorte' : ' • sem recorte') : ''}`
              : [item.size, `${item.colors} cor${item.colors > 1 ? 'es' : ''}`]
                  .filter(Boolean)
                  .join(' • '),
          ]
            .filter(Boolean)
            .join(' • ');
          return (
            <div key={item.uid} className="min-w-0 rounded-2xl border cg-borda p-3">
              {/* Card compacto (recolhido): foto pequena, nome, total em
                  destaque, 3x sem juros, unitário e resumo. Os seletores
                  só aparecem em Detalhes/Editar. */}
              <div className="flex min-w-0 gap-3">
                <label
                  className="flex shrink-0 cursor-pointer items-start pt-1"
                  aria-label={`Selecionar ${produto?.name ?? 'item'} para remover`}
                >
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={itensSelecionados.has(item.uid)}
                    onChange={() => alternarSelecionado(item.uid)}
                  />
                </label>
                {foto ? (
                  <img
                    loading="lazy"
                    decoding="async"
                    src={foto}
                    alt={variacao?.label ?? produto?.name ?? ''}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover sm:h-16 sm:w-16"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl cg-painel text-2xl sm:h-16 sm:w-16">
                    📦
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-bold break-words">{produto?.name ?? 'Produto'}</p>
                  <p className="text-lg leading-tight font-black break-words">{reais(totalItem)}</p>
                  <p className="text-sm break-words">
                    Em até 3x de {reais(Math.round(totalItem / 3))} sem juros
                  </p>
                  <p className="cg-descricao break-words">
                    Preço unitário: {reais(unitario)} • {resumoItem}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-expanded={expandido}
                  className="cg-card min-h-11 rounded-xl border cg-borda px-4 py-2 font-bold"
                  onClick={() => alternarExpandido(item.uid)}
                >
                  {expandido ? 'Recolher' : 'Detalhes / Editar'}
                </button>
                <button
                  type="button"
                  className="min-h-11 px-2 font-semibold text-red-600"
                  onClick={() => {
                    setItens((atuais) => atuais.filter((it) => it.uid !== item.uid));
                    setItensSelecionados(
                      (atuais) => new Set([...atuais].filter((uid) => uid !== item.uid)),
                    );
                  }}
                >
                  Remover item
                </button>
              </div>

              {expandido && (
                <div className="mt-3 min-w-0 border-t cg-borda pt-3">
                  <Campo rotulo="Produto">
                    <select
                      className={classeInput}
                      value={item.productId}
                      onChange={(e) => trocarProduto(indice, Number(e.target.value))}
                    >
                      {produtos.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {rotuloPrecoProduto(p)} • prazo{' '}
                          {rotuloPrazoDiasUteis(p.productionDays)}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  {(variacao?.description || produto?.description) && (
                    <p className="mt-1 cg-descricao break-words">
                      {variacao?.description || produto?.description}
                    </p>
                  )}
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
                                alterarItem(indice, {
                                  comRecorte: e.target.value === 'com_recorte',
                                })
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
                            onChange={(e) =>
                              alterarItem(indice, { colors: Number(e.target.value) })
                            }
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
                  <p className="mt-2 text-sm break-words">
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
                        <strong>{item.quantity}</strong> = <strong>{reais(totalItem)}</strong>
                      </>
                    ) : (
                      <>
                        Cálculo: <strong>{reais(unitario)}</strong> (unitário) ×{' '}
                        <strong>{item.quantity}</strong> = <strong>{reais(totalItem)}</strong>
                      </>
                    )}
                    {' • '}prazo de produção:{' '}
                    <strong>
                      {rotuloPrazoDiasUteis(
                        variacao?.productionDays ?? produto?.productionDays ?? 7,
                      )}
                    </strong>
                  </p>
                  <button
                    type="button"
                    aria-expanded={expandido}
                    className="cg-card mt-2 min-h-11 rounded-xl border cg-borda px-4 py-2 font-bold"
                    onClick={() => alternarExpandido(item.uid)}
                  >
                    Recolher
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {!ehCliente && (
          <Botao
            type="button"
            variante="claro"
            onClick={() => {
              const nova = linhaPadrao(produtos[0]);
              setItens((atuais) => [...atuais, nova]);
              setItensExpandidos((atuais) => new Set(atuais).add(nova.uid));
            }}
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

      <fieldset className="min-w-0 space-y-2 rounded-2xl border cg-borda p-3">
        <legend className="px-1 font-bold">Arte do pedido</legend>
        {ehCliente && arteOpcao === 'contratar' ? (
          /* Cliente contratou a criação: some a opção de enviar arquivo;
             fica só o bloco contratado + informativo + alterar escolha. */
          <div className="min-w-0 rounded-xl border cg-borda-primaria cg-painel p-3">
            <p className="font-bold break-words">
              Contratar criação de arte — {reais(VALOR_CRIACAO_ARTE_CENTAVOS)}
            </p>
            <p className="mt-1 cg-descricao break-words">
              Status ao concluir: <strong>Pedido em verificação</strong> (independente do valor
              pago). Nossa equipe cria a arte e envia para a sua aprovação em até{' '}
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
                <strong>Contratar criação de arte — {reais(VALOR_CRIACAO_ARTE_CENTAVOS)}</strong>
                <span className="block cg-descricao break-words">
                  Nossa equipe cria a arte e soma {reais(VALOR_CRIACAO_ARTE_CENTAVOS)} ao total do
                  pedido. Status ao concluir: Pedido em verificação (independente do valor pago),
                  com envio para aprovação em até 4 dias úteis (sábado, domingo e feriado não
                  contam) e contato do designer no WhatsApp em até 1 dia útil para receber os dados
                  da arte.
                </span>
              </span>
            </label>
          </>
        )}
      </fieldset>

      {/* Fluxo que o pedido vai seguir, conforme a arte escolhida,
          mostrado antes de concluir p/ cliente e equipe. Antes do
          registro ele começa do zero: nenhuma etapa marcada; a etapa
          atual só aparece depois de registrar o pedido. */}
      <FluxoPedido
        dados={{ artOption: arteOpcao }}
        titulo="Como seu pedido vai andar"
        antesDoRegistro
      />
      <p className="cg-descricao -mt-1 break-words">
        O fluxo começa após registrar o pedido: aí a etapa atual passa a ser marcada conforme
        pagamento e arte. Prazo de entrega: o prazo de produção conta após a aprovação da arte e
        confirmação de pagamento ({calculo.maiorPrazo} dias úteis, sábado, domingo e feriado não
        contam).
      </p>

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
            {pagamentoUnico ? ', em uma única forma de pagamento' : ''}. Nada fica para pagar
            depois.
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
        <p className="text-sm break-words">{textoEntrada('1ª entrada (sinal)', entradas.entry1)}</p>
        {!pagamentoUnico && entradas.entry2.amountCents > 0 && (
          <p className="text-sm break-words">
            {textoEntrada('2ª entrada (restante)', entradas.entry2)}
          </p>
        )}
        {!pagamentoUnico &&
          textoAPagarSegundaEntrada({
            totalCents: calculo.total,
            entry1AmountCents: entradas.entry1.amountCents,
            entry2AmountCents: entradas.entry2.amountCents,
            remainingCents: entradas.remainingCents,
          }) && (
            <p className="text-sm break-words">
              {textoAPagarSegundaEntrada({
                totalCents: calculo.total,
                entry1AmountCents: entradas.entry1.amountCents,
                entry2AmountCents: entradas.entry2.amountCents,
                remainingCents: entradas.remainingCents,
              })}
            </p>
          )}
        {faltaPagar && (
          <p className="text-sm break-words">
            <strong className="cg-resumo-destaque">{faltaPagar}</strong>
          </p>
        )}
        <p className="text-sm break-words">
          {textoImpressaoApos50({
            entry1AmountCents: entradas.entry1.amountCents,
            totalCents: calculo.total,
          })}
        </p>
        <p className="text-sm break-words">
          Status ao concluir:{' '}
          <strong className="cg-resumo-destaque">{statusPrevisto.rotulo}</strong>
        </p>
        {entradas.interestCents > 0 && (
          <p className="text-sm">
            Juros do cartão: {reais(entradas.interestCents)} • total com juros:{' '}
            {reais(entradas.amountDueCents)}
          </p>
        )}
        <p className="mt-1 text-sm break-words">
          Prazo de entrega: o prazo de produção conta após a aprovação da arte e confirmação de
          pagamento ({calculo.maiorPrazo} dias úteis) •{' '}
          {entregaTipo === 'retirada' ? 'retirada no ponto escolhido' : 'entrega no endereço'}
        </p>
      </div>

      <Botao type="submit" className="w-full py-3 text-base" disabled={salvando}>
        {salvando ? 'Salvando...' : 'Salvar pedido e gerar orçamento'}
      </Botao>
      <p className="text-center cg-descricao break-words">
        Anexos e aprovação ficam dentro do pedido, ao clicar nele na lista.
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
