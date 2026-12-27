import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClienteCadastrado,
  ClienteDuplicadoDetalhes,
  Pedido,
  PontoRetirada,
  Produto,
  Usuario,
} from '../types';
import {
  FORMAS_PAGAMENTO,
  ehPorM2,
  montarEntradas,
  reais,
  statusAoConcluir,
  temPixComValor,
  textoImpressaoApos50,
  textoEntrada,
  textoAPagarSegundaEntrada,
  textoFaltaPagar,
} from '../utils/format';
import {
  calcularTotaisCarrinho,
  produtoDisponivel,
  type AcabamentosItemSalvo,
} from '../utils/carrinho';
import { reconciliarEscolhasAcabamentos, vinculosAcabamentoAplicaveis } from '../utils/acabamentos';
import { configService, ordersService } from '../services/cardgrafService';
import { ApiError } from '../services/apiClient';
import { Botao, Campo, classeInput, classeModal, classeModalFundo } from './ui';
import { FluxoPedido } from './FluxoPedido';
import { useToasts } from './Toasts';
import {
  linhaPadrao,
  mascararCep,
  paraCentavos,
  paraMetros,
  type LinhaItem,
} from './formulario-pedido-base';
import { FormularioPedidoArte } from './FormularioPedidoArte';
import { FormularioPedidoEntrega } from './FormularioPedidoEntrega';
import { FormularioPedidoItens } from './FormularioPedidoItens';
import { FormularioPedidoPagamento } from './FormularioPedidoPagamento';

/**
 * Formulário de novo pedido (equipe e cliente).
 * Fase 2: cliente cadastrado selecionável; cliente logado usa os dados do
 * perfil; duas entradas com forma própria e valor manual; cartão parcelado
 * com juros; entrega ou retirada; arte enviada ou contratada (valor de cada produto);
 * prazo vem do produto/variação (cliente não escolhe).
 * Carrinho: cada clique em "Adicionar ao carrinho" no catálogo acrescenta
 * UM item aqui (prop adicaoCarrinho), sem desmontar o formulário — voltar
 * ao catálogo e adicionar mais não perde o que já foi configurado.
 * Passo 12, Rodada 3: a apresentação foi dividida por blocos
 * (FormularioPedidoItens/Entrega/Arte/Pagamento + formulario-pedido-base)
 * sem mudar tela nem comportamento; estado, cálculo, validações e
 * envio continuam neste arquivo.
 */

/** Aplica escolhas do configurador só se ainda existirem no produto. */
function aplicarConfiguracao(
  linha: LinhaItem,
  produto: Produto,
  config?: import('../utils/carrinho').ConfiguracaoItemSalvo,
): LinhaItem {
  if (!config) return linha;
  return {
    ...linha,
    size: produto.sizes.some((t) => t.label === config.size) ? config.size! : linha.size,
    colors: produto.colorOptions.some((c) => c.colors === config.colors)
      ? config.colors!
      : linha.colors,
    quantity:
      config.quantity && config.quantity > 0 ? Math.min(100000, config.quantity) : linha.quantity,
    variationId: produto.variations.some((v) => v.id === config.variationId)
      ? config.variationId!
      : linha.variationId,
    largura: config.largura || linha.largura,
    altura: config.altura || linha.altura,
    comRecorte: typeof config.comRecorte === 'boolean' ? config.comRecorte : linha.comRecorte,
  };
}

export function FormularioPedido({
  produtos,
  usuario,
  produtoInicial,
  produtosIniciais,
  acabamentosIniciais,
  adicaoCarrinho,
  aoContinuarEscolhendo,
  aoMudarItens,
  aoMudarItensIds,
  aoMudarAcabamentosItens,
  aoMudarTotalCarrinho,
  aoSalvar,
}: {
  produtos: Produto[];
  usuario: Usuario;
  produtoInicial?: number;
  /** Itens já no carrinho ao montar (um por clique no catálogo). */
  produtosIniciais?: number[];
  /** Escolhas de acabamento salvas, alinhadas a produtosIniciais. */
  acabamentosIniciais?: AcabamentosItemSalvo[];
  /** Novo item vindo do catálogo, sem desmontar o formulário. */
  adicaoCarrinho?: {
    produtoId: number;
    nonce: number;
    config?: import('../utils/carrinho').ConfiguracaoItemSalvo;
  } | null;
  /** Cliente: volta ao catálogo mantendo o carrinho (form segue montado). */
  aoContinuarEscolhendo?: () => void;
  aoMudarItens?: (quantidade: number) => void;
  /** Ids dos itens atuais, p/ manter o carrinho guardado em sincronia. */
  aoMudarItensIds?: (ids: number[]) => void;
  /** Escolhas de acabamento atuais, p/ guardar junto do carrinho salvo. */
  aoMudarAcabamentosItens?: (itens: AcabamentosItemSalvo[]) => void;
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
  // E-mail do cliente (V24): selecionar cadastrado preenche o da
  // conta; e-mail digitado pela equipe não é sobrescrito na seleção.
  const [emailCliente, setEmailCliente] = useState(ehCliente ? (usuario.email ?? '') : '');
  const emailClienteEditado = useRef(false);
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
  // Duplicidade (Fase 1, Rodada 2): servidor recusou criar ficha nova
  // porque o WhatsApp já é de outro cadastro — modal oferece usar o
  // cadastro existente sem redigitar o pedido.
  const [duplicado, setDuplicado] = useState<ClienteDuplicadoDetalhes | null>(null);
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
    if (produtosIniciais?.length)
      return iniciais.map((p, indice) => {
        const linha = linhaPadrao(p);
        const salvo = acabamentosIniciais?.[indice];
        // Escolha salva volta como estava (inclusive a que saiu do
        // catálogo, marcada no item); obrigatórios que faltam entram.
        if (!salvo || salvo.productId !== p.id) return linha;
        const configurada = aplicarConfiguracao(linha, p, salvo.config);
        return {
          ...configurada,
          finishes: reconciliarEscolhasAcabamentos(p, configurada.variationId, salvo.finishes),
        };
      });
    const inicial = produtos.find((p) => p.id === produtoInicial);
    const primeiro =
      inicial && produtoDisponivel(inicial)
        ? inicial
        : (produtos.find((p) => produtoDisponivel(p)) ?? produtos[0]);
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
    if (produto && produtoDisponivel(produto)) {
      const nova = aplicarConfiguracao(linhaPadrao(produto), produto, adicaoCarrinho.config);
      setItens((atuais) => [...atuais, nova]);
      setItensExpandidos((atuais) => new Set(atuais).add(nova.uid));
    }
    // produtos é a lista estável do catálogo; reagir só à nova adição.
  }, [adicaoCarrinho]);
  useEffect(() => {
    aoMudarItens?.(itens.length);
    aoMudarItensIds?.(itens.map((i) => i.productId));
    aoMudarAcabamentosItens?.(
      itens.map((i) => ({
        productId: i.productId,
        finishes: i.finishes,
        config: {
          size: i.size,
          colors: i.colors,
          quantity: i.quantity,
          variationId: i.variationId,
          largura: i.largura,
          altura: i.altura,
          comRecorte: i.comRecorte,
        },
      })),
    );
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
      if (!emailClienteEditado.current) setEmailCliente(encontrado.email ?? '');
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
    if (!produto || !produtoDisponivel(produto)) {
      toasts.erro(
        new Error(
          `"${produto?.name ?? 'Produto'}" está indisponível e não pode entrar no pedido. Escolha outro produto.`,
        ),
        'Produto indisponível',
      );
      return;
    }
    setItens((atuais) =>
      atuais.map((item, i) =>
        // Mantém o uid: trocar o produto não recria a linha/card.
        i === indice ? { ...linhaPadrao(produto, item.quantity), uid: item.uid } : item,
      ),
    );
  }

  function alterarItem(indice: number, mudanca: Partial<LinhaItem>) {
    setItens((atuais) =>
      atuais.map((it, i) => {
        if (i !== indice) return it;
        const proximo = { ...it, ...mudanca };
        // Trocar a variação troca os acabamentos aplicáveis: mantém as
        // escolhas (a que não vale mais fica marcada no item) e
        // acrescenta os obrigatórios da nova variação.
        if (mudanca.variationId != null && mudanca.variationId !== it.variationId) {
          const produto = produtos.find((p) => p.id === it.productId);
          if (produto) {
            proximo.finishes = reconciliarEscolhasAcabamentos(
              produto,
              mudanca.variationId,
              it.finishes,
            );
          }
        }
        return proximo;
      }),
    );
  }

  const itensIndisponiveis = itens.flatMap((item) => {
    const produto = produtos.find((p) => p.id === item.productId);
    return produto && !produtoDisponivel(produto) ? [produto] : [];
  });

  const calculo = useMemo(() => {
    const configurados = itens.flatMap((item) => {
      const produto = produtos.find((p) => p.id === item.productId);
      if (!produto) return [];
      const variacao = produto.variations.find((v) => v.id === item.variationId);
      return [
        {
          produto,
          quantidade: item.quantity,
          tamanho: item.size,
          cores: item.colors,
          fatorVariacao: variacao?.factor ?? 1,
          variationId: item.variationId,
          larguraMetros: paraMetros(item.largura) || 0,
          alturaMetros: paraMetros(item.altura) || 0,
          comRecorte: item.comRecorte,
          finishes: item.finishes,
          prazoBase: variacao?.productionDays ?? produto.productionDays ?? 7,
        },
      ];
    });
    // Mesma conta do ícone do carrinho no topo (utils/carrinho):
    // soma dos totais dos itens, nunca dos unitários.
    const totais = calcularTotaisCarrinho(configurados, arteOpcao === 'contratar');
    // Prévia da contratação (mesmo antes de escolher): arte de cada
    // linha disponível, uma vez por item — indisponível fora.
    const arteItens = configurados
      .filter((item) => produtoDisponivel(item.produto))
      .map((item) => ({
        nome: item.produto.name,
        artFeeCents: Math.max(0, item.produto.artFeeCents ?? 4000),
      }));
    const arteSeContratar = arteItens.reduce((soma, item) => soma + item.artFeeCents, 0);
    // Prazo estimado: por item, prazo base + MAIOR adicional de
    // acabamento (decisão 8A, sem somar); o pedido usa o maior item.
    let maiorPrazo = 0;
    let maiorAdicionalAcabamento = 0;
    configurados.forEach((item, indice) => {
      if (!produtoDisponivel(item.produto)) return;
      const adicional = totais.linhas[indice]?.prazoAdicionalAcabamentos ?? 0;
      maiorAdicionalAcabamento = Math.max(maiorAdicionalAcabamento, adicional);
      maiorPrazo = Math.max(maiorPrazo, item.prazoBase + adicional);
    });
    const problemasAcabamentos = totais.linhas.flatMap((linha) => linha.problemasAcabamentos);
    const temAcabamentoEscolhido = totais.linhas.some((linha) => linha.acabamentos.length > 0);
    return {
      ...totais,
      maiorPrazo,
      maiorAdicionalAcabamento,
      problemasAcabamentos,
      temAcabamentoEscolhido,
      arteItens,
      arteSeContratar,
    };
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
    if (itensIndisponiveis.length > 0) {
      toasts.erro(
        new Error(
          `Remova do carrinho o item indisponível (${[...new Set(itensIndisponiveis.map((p) => p.name))].join(', ')}) para finalizar. Ele não entra no total.`,
        ),
        'Produto indisponível no carrinho',
      );
      return;
    }
    if (calculo.problemasAcabamentos.length > 0) {
      toasts.erro(
        new Error(calculo.problemasAcabamentos.map((p) => p.mensagem).join(' ')),
        'Confira os acabamentos',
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
    // Contato obrigatório no pedido: o servidor confere de novo
    // (CONTATO_PEDIDO_OBRIGATORIO), mas avisar aqui evita viagem perdida.
    if (whatsapp.replace(/\D/g, '').length < 10) {
      toasts.erro(
        new Error(
          'Informe o WhatsApp/telefone do cliente (campo WhatsApp) com DDD para registrar o pedido, ex.: (81) 99999-9999.',
        ),
        'WhatsApp do cliente',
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
        clientEmail: emailCliente.trim(),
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
            // Só escolhas aplicáveis agora; indisponível já bloqueou acima.
            finishes: produto
              ? i.finishes.flatMap((escolha) => {
                  const vinculo = vinculosAcabamentoAplicaveis(produto, i.variationId).find(
                    (v) => v.finishId === escolha.finishId,
                  );
                  if (!vinculo) return [];
                  return [
                    {
                      finishId: escolha.finishId,
                      ...(vinculo.finish.quantityEnabled
                        ? { quantityPerUnit: escolha.quantityPerUnit }
                        : {}),
                    },
                  ];
                })
              : [],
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
                'Seu pedido foi criado, mas o envio de arquivos ainda não está ativado. Envie a arte pelo nosso WhatsApp (botão “Fale por WhatsApp” no rodapé) ou contrate a criação de arte dentro do pedido em "Meus pedidos".',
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
      if (err instanceof ApiError && err.codigo === 'CLIENTE_DUPLICADO') {
        const detalhes = err.detalhes as ClienteDuplicadoDetalhes | undefined;
        if (detalhes?.clienteExistente) {
          setDuplicado(detalhes);
          return;
        }
      }
      toasts.erro(err, 'Não foi possível salvar o pedido');
    } finally {
      setSalvando(false);
      setPopupArte(false);
    }
  }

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
        <Campo rotulo="WhatsApp do cliente (obrigatório)">
          <input
            className={classeInput}
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="(81) 99999-9999"
            required
            inputMode="tel"
            autoComplete="tel"
          />
        </Campo>
        <Campo rotulo="E-mail do cliente (opcional)">
          <input
            className={classeInput}
            value={emailCliente}
            onChange={(e) => {
              emailClienteEditado.current = true;
              setEmailCliente(e.target.value);
            }}
            placeholder="cliente@email.com"
            type="email"
            autoComplete="email"
            disabled={ehCliente}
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
          confirmação de pagamento ({calculo.maiorPrazo} dias úteis
          {calculo.maiorAdicionalAcabamento > 0
            ? `, já com o maior adicional de acabamento de +${calculo.maiorAdicionalAcabamento} dia(s) úteis`
            : ''}
          ). Não há data para escolher agora — ela nasce quando a arte for aprovada e o pagamento
          for confirmado.
        </div>
      </div>

      <FormularioPedidoEntrega
        entregaTipo={entregaTipo}
        setEntregaTipo={setEntregaTipo}
        cep={cep}
        aoDigitarCep={aoDigitarCep}
        buscarCep={buscarCep}
        buscandoCep={buscandoCep}
        cepMensagem={cepMensagem}
        numeroEndereco={numeroEndereco}
        setNumeroEndereco={setNumeroEndereco}
        numeroEnderecoRef={numeroEnderecoRef}
        referenciaEndereco={referenciaEndereco}
        setReferenciaEndereco={setReferenciaEndereco}
        endereco={endereco}
        setEndereco={setEndereco}
        pontos={pontos}
        pontoId={pontoId}
        setPontoId={setPontoId}
      />

      <FormularioPedidoItens
        produtos={produtos}
        itens={itens}
        setItens={setItens}
        ehCliente={ehCliente}
        itensExpandidos={itensExpandidos}
        setItensExpandidos={setItensExpandidos}
        itensSelecionados={itensSelecionados}
        setItensSelecionados={setItensSelecionados}
        alternarSelecionado={alternarSelecionado}
        alternarExpandido={alternarExpandido}
        trocarProduto={trocarProduto}
        alterarItem={alterarItem}
        aoContinuarEscolhendo={aoContinuarEscolhendo}
        toasts={toasts}
      />

      <FormularioPedidoArte
        ehCliente={ehCliente}
        arteOpcao={arteOpcao}
        setArteOpcao={setArteOpcao}
        armazenamentoOk={armazenamentoOk}
        setArteArquivo={setArteArquivo}
        arteItens={calculo.arteItens}
        arteTotalCents={calculo.arteSeContratar}
      />

      {/* Fluxo que o pedido vai seguir, conforme a arte escolhida,
          mostrado antes de concluir p/ cliente e equipe. Antes do
          registro ele começa do zero: nenhuma etapa marcada; a etapa
          atual só aparece depois de registrar o pedido. */}
      <FluxoPedido
        dados={{ artOption: arteOpcao }}
        titulo="Como seu pedido vai andar"
        antesDoRegistro
        simplificado={ehCliente}
      />
      <p className="cg-descricao -mt-1 break-words">
        O fluxo começa após registrar o pedido: aí a etapa atual passa a ser marcada conforme
        pagamento e arte. Prazo de entrega: o prazo de produção conta após a aprovação da arte e
        confirmação de pagamento ({calculo.maiorPrazo} dias úteis, sábado, domingo e feriado não
        contam).
      </p>

      <FormularioPedidoPagamento
        ehCliente={ehCliente}
        formas={formas}
        jaPagou={jaPagou}
        setJaPagou={setJaPagou}
        pagamentoUnico={pagamentoUnico}
        setPagamentoUnico={setPagamentoUnico}
        manual1={manual1}
        setManual1={setManual1}
        manual2={manual2}
        setManual2={setManual2}
        forma1={forma1}
        setForma1={setForma1}
        forma2={forma2}
        setForma2={setForma2}
        parcelas1={parcelas1}
        setParcelas1={setParcelas1}
        parcelas2={parcelas2}
        setParcelas2={setParcelas2}
        calculo={calculo}
        entradas={entradas}
        faltaPagar={faltaPagar}
        avisoPix={avisoPix}
      />

      <Campo rotulo="Observações">
        <input className={classeInput} value={obs} onChange={(e) => setObs(e.target.value)} />
      </Campo>

      {/* Resumo escuro: fontes brancas + amarelo de destaque, só 2 cores. */}
      <div className="cg-resumo rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap justify-between gap-x-4">
          <span>Subtotal</span>
          <span>{reais(calculo.subtotal)}</span>
        </div>
        {calculo.descontoFaixas > 0 && (
          <div className="flex flex-wrap justify-between gap-x-4">
            <span>Desconto das faixas por quantidade</span>
            <span>-{reais(calculo.descontoFaixas)}</span>
          </div>
        )}
        {calculo.descontoGeral > 0 && (
          <div className="flex flex-wrap justify-between gap-x-4">
            <span>Desconto geral por quantidade</span>
            <span>-{reais(calculo.descontoGeral)}</span>
          </div>
        )}
        {calculo.temAcabamentoEscolhido && (
          <div className="flex flex-wrap justify-between gap-x-4">
            <span>Acabamentos (total)</span>
            <span>{calculo.acabamentos > 0 ? reais(calculo.acabamentos) : 'grátis'}</span>
          </div>
        )}
        {arteOpcao === 'contratar' && (
          <div className="flex flex-wrap justify-between gap-x-4">
            <span>Criação de arte (total)</span>
            <span>{calculo.arte > 0 ? reais(calculo.arte) : 'grátis'}</span>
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

      {itensIndisponiveis.length > 0 && (
        <p
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 font-semibold break-words text-red-900"
          role="alert"
        >
          Há item indisponível no carrinho (
          {[...new Set(itensIndisponiveis.map((p) => p.name))].join(', ')}). Ele não entra no total.
          Remova esse item para finalizar o pedido.
        </p>
      )}
      {calculo.problemasAcabamentos.length > 0 && (
        <div
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 font-semibold break-words text-red-900"
          role="alert"
        >
          {calculo.problemasAcabamentos.map((problema) => (
            <p key={problema.mensagem}>{problema.mensagem}</p>
          ))}
        </div>
      )}
      <Botao
        type="submit"
        className="w-full py-3 text-base"
        disabled={
          salvando || itensIndisponiveis.length > 0 || calculo.problemasAcabamentos.length > 0
        }
      >
        {salvando
          ? 'Salvando...'
          : itensIndisponiveis.length > 0
            ? 'Remova o item indisponível para finalizar'
            : calculo.problemasAcabamentos.length > 0
              ? 'Confira os acabamentos para finalizar'
              : 'Salvar pedido e gerar orçamento'}
      </Botao>
      <p className="text-center cg-descricao break-words">
        Anexos e aprovação ficam dentro do pedido, ao clicar nele na lista.
      </p>

      {duplicado && (
        <div className={`${classeModalFundo} z-[70] items-center bg-black/60`} role="alertdialog">
          <div className={`${classeModal('md')} cg-card rounded-3xl p-5 shadow-xl sm:p-6`}>
            <h3 className="cg-titulo">Cliente já cadastrado</h3>
            <p className="mt-2 cg-descricao">
              Este WhatsApp já pertence ao cadastro de{' '}
              <strong>{duplicado.clienteExistente.name}</strong>
              {duplicado.clienteExistente.whatsapp
                ? ` (${duplicado.clienteExistente.whatsapp})`
                : ''}
              {duplicado.clienteExistente.email ? ` • ${duplicado.clienteExistente.email}` : ''}.
              Para não duplicar a pessoa, use o cadastro existente — o pedido continua como está,
              sem redigitar.
            </p>
            <div className="mt-4 space-y-2">
              <Botao
                type="button"
                className="w-full"
                onClick={() => {
                  const existente = duplicado.clienteExistente;
                  const id = existente.customerId ?? existente.id;
                  if (id != null) {
                    if (!clientes.some((c) => c.id === id)) {
                      setClientes((atuais) => [
                        ...atuais,
                        {
                          id,
                          userId: existente.userId ?? null,
                          customerId: id,
                          clientUserId: existente.userId ?? null,
                          email: existente.email ?? null,
                          name: existente.name,
                          whatsapp: existente.whatsapp ?? '',
                          address: '',
                          document: '',
                          birthDate: null,
                          personType: null,
                          orders: 0,
                          totalCents: 0,
                          receivableCents: 0,
                          lastOrderAt: null,
                        },
                      ]);
                    }
                    setCustomerId(id);
                    setCliente(existente.name);
                    if (!emailClienteEditado.current) setEmailCliente(existente.email ?? '');
                    if (existente.whatsapp) setWhatsapp(existente.whatsapp);
                  }
                  setDuplicado(null);
                  toasts.sucesso(
                    `Cadastro de ${existente.name} selecionado. Confira e toque em salvar de novo.`,
                  );
                }}
              >
                Usar cadastro existente
              </Botao>
              <Botao
                type="button"
                variante="claro"
                className="w-full"
                onClick={() => setDuplicado(null)}
              >
                Corrigir o WhatsApp digitado
              </Botao>
            </div>
          </div>
        </div>
      )}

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
                Contratar criação de arte —{' '}
                {calculo.arteSeContratar > 0 ? reais(calculo.arteSeContratar) : 'grátis'}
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
