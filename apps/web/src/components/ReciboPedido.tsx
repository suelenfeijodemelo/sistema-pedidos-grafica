import { useEffect, useId, useRef, useState } from 'react';
import { Botao, Campo, ModalFormulario, classeInput } from './ui';
import { useToasts } from './Toasts';
import { ordersService } from '../services/cardgrafService';
import { ApiError } from '../services/apiClient';
import type {
  DadosEntregaPedido,
  Pedido,
  PontoAssinatura,
  ReciboPedido as Recibo,
  Usuario,
} from '../types';
import { dataHoraBR, faltaPagarCents, reais } from '../utils/format';
import { temPermissao } from '../utils/permissoes';
import {
  motivoAmigavelEmailRecibo,
  textoResultadoReenvioRecibo,
} from '@cardgraf/regras/recibo';

/**
 * Recibo de entrega/retirada assinado (Rodada 3B).
 * - "Entregue" só pelo modal de entrega (recebedor + assinatura),
 *   nunca por PATCH direto de status;
 * - pedido antigo já entregue sem recibo gera recibo retroativo,
 *   sem inventar data/recebedor;
 * - correção é nova versão com motivo + nova assinatura, sem
 *   sobrescrever a versão assinada;
 * - documento do recebedor só fica guardado mascarado;
 * - cliente dono vê/baixa o próprio recibo, sem ações da equipe.
 */

type ModoModalRecibo = 'entrega' | 'retroativo' | 'correcao';

function novaChaveIdempotencia(): string {
  const aleatorio =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `recibo-${aleatorio}`;
}

function rotuloStatus(status: string): string {
  const rotulos: Record<string, string> = {
    vigente: 'Vigente',
    ativo: 'Vigente',
    gerado: 'Gerado',
    corrigido: 'Corrigido',
    substituido: 'Substituído por versão mais nova',
    substituida: 'Substituída por versão mais nova',
    cancelado: 'Cancelado',
    enviado: 'Enviado',
    pendente: 'Pendente de envio',
    aguardando: 'Aguardando envio',
    na_fila: 'Na fila de envio',
    nao_enviado: 'Não enviado',
    nao_configurado: 'Não enviado — e-mail ainda não configurado',
    sem_email_verificado: 'Não enviado — sem e-mail verificado',
    falhou: 'Falhou ao enviar',
    registrado: 'Registrado',
  };
  return rotulos[status] ?? status.replaceAll('_', ' ');
}

function nomeArquivoRecibo(pedido: Pedido, versao: number): string {
  const codigo = pedido.code.replace(/[^\w-]+/g, '-');
  return `recibo-${codigo}-v${versao}.pdf`;
}

/** Assinatura válida: traço de verdade, não só um toque/ponto. */
function assinaturaValida(tracos: PontoAssinatura[][]): boolean {
  const pontos = tracos.flat();
  if (pontos.length < 4) return false;
  let comprimento = 0;
  for (const traco of tracos) {
    for (let i = 1; i < traco.length; i++) {
      comprimento += Math.hypot(traco[i].x - traco[i - 1].x, traco[i].y - traco[i - 1].y);
    }
  }
  const xs = pontos.map((p) => p.x);
  const ys = pontos.map((p) => p.y);
  const largura = Math.max(...xs) - Math.min(...xs);
  const altura = Math.max(...ys) - Math.min(...ys);
  return comprimento > 0.04 && largura + altura > 0.03;
}

/**
 * Quadro de assinatura com Pointer Events (mouse, toque e caneta),
 * resolução pelo devicePixelRatio e pontos normalizados de 0 a 1 —
 * o servidor guarda os traços vetoriais, não uma imagem da tela.
 */
function QuadroAssinatura({
  tracos,
  aoMudar,
  disabled,
}: {
  tracos: PontoAssinatura[][];
  aoMudar: (tracos: PontoAssinatura[][]) => void;
  disabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const desenhandoRef = useRef<number | null>(null);
  const tracosRef = useRef(tracos);
  tracosRef.current = tracos;
  const [tamanho, setTamanho] = useState({ largura: 0, altura: 0, dpr: 1 });
  const idAjuda = useId();

  // Mede o quadro (celular gira/redimensiona) e ajusta a resolução.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const medir = () => {
      const retangulo = canvas.getBoundingClientRect();
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      setTamanho((atual) =>
        Math.abs(atual.largura - retangulo.width) < 1 &&
        Math.abs(atual.altura - retangulo.height) < 1 &&
        atual.dpr === dpr
          ? atual
          : { largura: retangulo.width, altura: retangulo.height, dpr },
      );
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(canvas);
    window.addEventListener('orientationchange', medir);
    return () => {
      observador.disconnect();
      window.removeEventListener('orientationchange', medir);
    };
  }, []);

  // Redesenha tudo a cada mudança de traço/tamanho (desfazer, limpar,
  // girar o celular): a assinatura nunca some nem distorce.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || tamanho.largura === 0) return;
    canvas.width = Math.round(tamanho.largura * tamanho.dpr);
    canvas.height = Math.round(tamanho.altura * tamanho.dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Linha-guia da assinatura.
    ctx.strokeStyle = '#d4d4d4';
    ctx.lineWidth = Math.max(1, tamanho.dpr);
    ctx.setLineDash([6 * tamanho.dpr, 6 * tamanho.dpr]);
    ctx.beginPath();
    ctx.moveTo(16 * tamanho.dpr, canvas.height * 0.82);
    ctx.lineTo(canvas.width - 16 * tamanho.dpr, canvas.height * 0.82);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 2.5 * tamanho.dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const traco of tracos) {
      if (traco.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(traco[0].x * canvas.width, traco[0].y * canvas.height);
      if (traco.length === 1) {
        ctx.lineTo(traco[0].x * canvas.width + 0.1, traco[0].y * canvas.height + 0.1);
      } else {
        for (const ponto of traco.slice(1)) {
          ctx.lineTo(ponto.x * canvas.width, ponto.y * canvas.height);
        }
      }
      ctx.stroke();
    }
  }, [tracos, tamanho]);

  function pontoDoEvento(e: React.PointerEvent<HTMLCanvasElement>): PontoAssinatura {
    const retangulo = e.currentTarget.getBoundingClientRect();
    const limitar = (valor: number) => Math.min(1, Math.max(0, Math.round(valor * 10000) / 10000));
    return {
      x: limitar((e.clientX - retangulo.left) / Math.max(1, retangulo.width)),
      y: limitar((e.clientY - retangulo.top) / Math.max(1, retangulo.height)),
    };
  }

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Quadro de assinatura de quem recebeu o pedido"
        aria-describedby={idAjuda}
        className="h-44 w-full touch-none rounded-2xl border-2 cg-borda bg-white select-none sm:h-52"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          if (disabled || desenhandoRef.current !== null) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          desenhandoRef.current = e.pointerId;
          aoMudar([...tracosRef.current, [pontoDoEvento(e)]]);
        }}
        onPointerMove={(e) => {
          if (disabled || desenhandoRef.current !== e.pointerId) return;
          e.preventDefault();
          const ponto = pontoDoEvento(e);
          const atuais = tracosRef.current;
          const ultimo = atuais[atuais.length - 1];
          if (!ultimo || ultimo.length === 0) return;
          const anterior = ultimo[ultimo.length - 1];
          if (Math.hypot(ponto.x - anterior.x, ponto.y - anterior.y) < 0.0015) return;
          aoMudar([...atuais.slice(0, -1), [...ultimo, ponto]]);
        }}
        onPointerUp={(e) => {
          if (desenhandoRef.current === e.pointerId) desenhandoRef.current = null;
        }}
        onPointerCancel={(e) => {
          if (desenhandoRef.current === e.pointerId) desenhandoRef.current = null;
        }}
      />
      <p id={idAjuda} className="cg-descricao">
        Assine com o dedo, a caneta ou o mouse dentro do quadro. A assinatura fica guardada no
        recibo do pedido.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Botao
          type="button"
          variante="claro"
          className="min-h-11"
          disabled={disabled || tracos.length === 0}
          onClick={() => aoMudar(tracos.slice(0, -1))}
        >
          Desfazer último traço
        </Botao>
        <Botao
          type="button"
          variante="claro"
          className="min-h-11"
          disabled={disabled || tracos.length === 0}
          onClick={() => aoMudar([])}
        >
          Limpar assinatura
        </Botao>
        <span className="cg-descricao" role="status" aria-live="polite">
          {tracos.length === 0
            ? 'Nenhuma assinatura ainda.'
            : assinaturaValida(tracos)
              ? 'Assinatura registrada no quadro.'
              : 'Continue assinando: o traço ainda está muito curto.'}
        </span>
      </div>
    </div>
  );
}

const TITULOS_MODAL: Record<ModoModalRecibo, string> = {
  entrega: 'Entregar pedido com recibo assinado',
  retroativo: 'Gerar recibo retroativo',
  correcao: 'Corrigir recibo (nova versão)',
};
const ROTULOS_CONFIRMAR: Record<ModoModalRecibo, string> = {
  entrega: 'Confirmar entrega e gerar recibo',
  retroativo: 'Gerar recibo retroativo',
  correcao: 'Gerar nova versão do recibo',
};

/**
 * Modal de entrega/retroativo/correção: quem recebeu, documento
 * opcional (só mascarado fica guardado), tipo vindo do pedido, aviso
 * de saldo pendente e assinatura. A chave de idempotência nasce com
 * o modal e é a mesma em qualquer retry desta tentativa.
 */
export function ModalEntregaPedido({
  pedido,
  modo,
  reciboAtual,
  aoFechar,
  aoConcluir,
}: {
  pedido: Pedido;
  modo: ModoModalRecibo;
  reciboAtual?: Recibo | null;
  aoFechar: () => void;
  aoConcluir: (recibo: Recibo) => void;
}) {
  const toasts = useToasts();
  const [recebedor, setRecebedor] = useState(
    modo === 'correcao' ? (reciboAtual?.receiverName ?? '') : '',
  );
  const [documento, setDocumento] = useState('');
  const [motivoCorrecao, setMotivoCorrecao] = useState('');
  const [dataEntrega, setDataEntrega] = useState('');
  const [tracos, setTracos] = useState<PontoAssinatura[][]>([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  // Estável por tentativa/modal: toque duplo e retry reusam a chave.
  const chaveRef = useRef(novaChaveIdempotencia());

  const saldoPendente = faltaPagarCents(pedido);
  const retirada = (reciboAtual?.deliveryType ?? pedido.deliveryType) === 'retirada';
  const pontoNome = reciboAtual?.pickupPointName || pedido.pickupPointName;
  const pontoEndereco = reciboAtual?.pickupPointAddress;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviandoRef.current) return;
    setErro('');
    if (!recebedor.trim()) {
      setErro('Informe quem recebeu o pedido (nome de quem assina o recibo).');
      return;
    }
    if (modo === 'correcao' && !motivoCorrecao.trim()) {
      setErro('Informe o motivo da correção: ele fica registrado na nova versão do recibo.');
      return;
    }
    if (!assinaturaValida(tracos)) {
      setErro('A assinatura é obrigatória: peça para quem recebeu assinar no quadro.');
      return;
    }
    let entregueEm: string | undefined;
    if (modo === 'retroativo' && dataEntrega) {
      const data = new Date(dataEntrega);
      if (Number.isNaN(data.getTime())) {
        setErro('Informe uma data de entrega válida ou deixe o campo vazio.');
        return;
      }
      if (data.getTime() > Date.now()) {
        setErro('A data da entrega retroativa não pode ser no futuro.');
        return;
      }
      entregueEm = data.toISOString();
    }
    const dados: DadosEntregaPedido = {
      receiverName: recebedor.trim(),
      ...(documento.trim() ? { receiverDocument: documento.trim() } : {}),
      signature: { strokes: tracos },
      idempotencyKey: chaveRef.current,
      ...(entregueEm ? { deliveredAt: entregueEm } : {}),
      ...(modo === 'correcao' ? { correctionReason: motivoCorrecao.trim() } : {}),
    };
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const resposta =
        modo === 'correcao'
          ? await ordersService.correctReceipt(pedido.id, dados)
          : await ordersService.deliverOrder(pedido.id, dados);
      const recibo = resposta.receipt ?? resposta.order?.receipt;
      if (!recibo) throw new Error('O servidor não devolveu o recibo gerado. Confira o pedido.');
      toasts.sucesso(
        modo === 'entrega'
          ? `Pedido ${pedido.code} entregue! Recibo versão ${recibo.version} gerado (código de conferência ${recibo.verificationCode}).`
          : modo === 'retroativo'
            ? `Recibo retroativo gerado (versão ${recibo.version}, código de conferência ${recibo.verificationCode}).`
            : `Nova versão do recibo gerada (versão ${recibo.version}, código de conferência ${recibo.verificationCode}).`,
      );
      aoConcluir(recibo);
      aoFechar();
    } catch (err) {
      // Retry mantém a mesma chave: se a 1ª tentativa gravou e a
      // resposta se perdeu, o servidor devolve o mesmo recibo.
      setErro(
        `${err instanceof Error ? err.message : 'Não foi possível gerar o recibo.'} Você pode tentar de novo sem duplicar o recibo.`,
      );
      toasts.erro(err, 'Não foi possível concluir a entrega');
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  return (
    <ModalFormulario
      titulo={`${TITULOS_MODAL[modo]} — ${pedido.code}`}
      descricao={
        modo === 'entrega'
          ? 'O pedido só muda para Entregue com este recibo assinado.'
          : modo === 'retroativo'
            ? 'Este pedido já estava entregue sem recibo. Nada é inventado: só entra o que você informar agora.'
            : 'A versão assinada anterior fica guardada; a correção gera uma nova versão.'
      }
      tamanho="lg"
      processando={enviando}
      aoFechar={aoFechar}
    >
      <form onSubmit={enviar} className="space-y-3" aria-label={TITULOS_MODAL[modo]}>
        <p className="rounded-2xl border cg-borda p-3 text-sm break-words">
          <strong>{retirada ? 'Retirada' : 'Entrega'}</strong>
          {retirada
            ? `: ${pontoNome || 'ponto a combinar'}${pontoEndereco ? ` — ${pontoEndereco}` : ''}`
            : pedido.address
              ? ` no endereço do pedido: ${pedido.address}`
              : ' no endereço do pedido'}
          {' • '}Cliente: {pedido.clientName} • Total: {reais(pedido.totalCents)}
        </p>

        {saldoPendente > 0 && (
          <p
            className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold break-words text-amber-950"
            role="alert"
          >
            Atenção: ainda falta pagar {reais(saldoPendente)} neste pedido. Entregar não quita esse
            saldo — ele continua registrado como a receber.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Quem recebeu (obrigatório)">
            <input
              className={classeInput}
              value={recebedor}
              required
              data-autofocus
              onChange={(e) => setRecebedor(e.target.value)}
              placeholder="Nome de quem está recebendo e assinando"
              autoComplete="off"
            />
          </Campo>
          <Campo rotulo="Documento de quem recebeu (opcional)">
            <input
              className={classeInput}
              value={documento}
              onChange={(e) => setDocumento(e.target.value)}
              placeholder="CPF ou outro documento"
              autoComplete="off"
              inputMode="numeric"
              aria-describedby="ajuda-documento-recibo"
            />
          </Campo>
        </div>
        <p id="ajuda-documento-recibo" className="cg-descricao">
          O documento é opcional e só a versão mascarada fica guardada no recibo — o número completo
          não é salvo.
          {modo === 'correcao'
            ? ' Na correção, informe de novo se quiser documento na nova versão.'
            : ''}
        </p>

        {modo === 'retroativo' && (
          <div>
            <Campo rotulo="Data e hora da entrega (opcional)">
              <input
                type="datetime-local"
                className={classeInput}
                value={dataEntrega}
                onChange={(e) => setDataEntrega(e.target.value)}
                aria-describedby="ajuda-data-retroativa"
              />
            </Campo>
            <p id="ajuda-data-retroativa" className="cg-descricao mt-1">
              Se não souber, deixe vazio: o recibo mostra a data da entrega como não registrada, sem
              inventar uma data. A assinatura é de agora.
            </p>
          </div>
        )}

        {modo === 'correcao' && (
          <Campo rotulo="Motivo da correção (obrigatório)">
            <input
              className={classeInput}
              value={motivoCorrecao}
              required
              onChange={(e) => setMotivoCorrecao(e.target.value)}
              placeholder="Ex.: nome do recebedor estava errado"
              autoComplete="off"
            />
          </Campo>
        )}

        <fieldset className="space-y-2">
          <legend className="font-bold">Assinatura de quem recebeu</legend>
          <QuadroAssinatura tracos={tracos} aoMudar={setTracos} disabled={enviando} />
        </fieldset>

        {erro && (
          <p
            className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium break-words text-red-800"
            role="alert"
          >
            {erro}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Botao
            type="button"
            variante="claro"
            className="min-h-11"
            disabled={enviando}
            onClick={aoFechar}
          >
            Cancelar
          </Botao>
          <Botao type="submit" className="min-h-11" disabled={enviando}>
            {enviando ? 'Gerando recibo...' : ROTULOS_CONFIRMAR[modo]}
          </Botao>
        </div>
      </form>
    </ModalFormulario>
  );
}

/** Card do recibo no detalhe do pedido (equipe e cliente dono). */
export function CardReciboPedido({
  pedido,
  usuario,
  recarregar,
}: {
  pedido: Pedido;
  usuario: Usuario;
  recarregar: () => void;
}) {
  const toasts = useToasts();
  const equipe = usuario.role !== 'cliente';
  const [recibo, setRecibo] = useState<Recibo | null>(pedido.receipt);
  const [historico, setHistorico] = useState<Recibo[]>([]);
  const [erroHistorico, setErroHistorico] = useState('');
  const [modal, setModal] = useState<ModoModalRecibo | null>(null);
  const [baixando, setBaixando] = useState<number | null>(null);
  const [reenviando, setReenviando] = useState(false);
  const [resultadoEmail, setResultadoEmail] = useState('');
  const reenviandoRef = useRef(false);

  const entregue =
    pedido.productionStatus === 'entregue' ||
    pedido.status === 'entregue' ||
    Boolean(pedido.deliveredAt) ||
    Boolean(recibo);
  const clienteDono =
    !equipe && (pedido.clientUserId == null || pedido.clientUserId === usuario.id);
  const podeBaixar = clienteDono || (equipe && temPermissao(usuario, 'pedidos.recibo_gerar'));
  const podeCorrigir = equipe && temPermissao(usuario, 'pedidos.recibo_gerar');
  const podeReenviar = equipe && temPermissao(usuario, 'pedidos.recibo_enviar');
  const podeRetroativo = equipe && temPermissao(usuario, 'pedidos.recibo_gerar');

  // Resumo que acompanha o pedido é a fonte inicial/atualizada.
  useEffect(() => {
    setRecibo(pedido.receipt);
  }, [pedido.id, pedido.receipt]);

  // Histórico completo: só quem pode baixar (equipe c/ permissão ou
  // cliente dono) — sem permissão, nada de chamada que só dá 403.
  const versaoAtual = recibo?.version;
  useEffect(() => {
    if (!versaoAtual || !podeBaixar) return;
    let vivo = true;
    ordersService
      .getReceipt(pedido.id)
      .then((resposta) => {
        if (!vivo) return;
        if (resposta.receipt) setRecibo(resposta.receipt);
        setHistorico([...(resposta.history ?? [])].sort((a, b) => b.version - a.version));
        setErroHistorico('');
      })
      .catch((erro) => {
        if (!vivo) return;
        if (erro instanceof ApiError && erro.codigo === 'SENHA_TEMPORARIA_TROCA_OBRIGATORIA')
          return;
        setErroHistorico('Não foi possível carregar o histórico de versões do recibo agora.');
      });
    return () => {
      vivo = false;
    };
  }, [pedido.id, versaoAtual, podeBaixar]);

  if (!entregue) return null;

  async function baixar(versao: number) {
    if (baixando !== null) return;
    setBaixando(versao);
    try {
      await ordersService.downloadReceipt(pedido.id, versao, nomeArquivoRecibo(pedido, versao));
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível baixar o recibo');
    } finally {
      setBaixando(null);
    }
  }

  async function reenviarEmail() {
    if (reenviandoRef.current) return;
    reenviandoRef.current = true;
    setReenviando(true);
    setResultadoEmail('');
    try {
      const resposta = await ordersService.resendReceiptEmail(pedido.id);
      setRecibo(resposta.receipt);
      setHistorico((atuais) =>
        atuais.map((item) => (item.version === resposta.receipt.version ? resposta.receipt : item)),
      );
      const status = resposta.receipt.email?.status ?? 'registrado';
      const texto = textoResultadoReenvioRecibo(
        status,
        resposta.email?.destination ?? resposta.receipt.email?.destination,
        resposta.receipt.email?.reason,
      );
      setResultadoEmail(texto);
      if (['enviado', 'registrado', 'pendente', 'na_fila', 'aguardando'].includes(status)) {
        toasts.sucesso(texto);
      } else {
        toasts.erro(new Error(texto), 'Recibo não enviado por e-mail');
      }
      recarregar();
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível reenviar o recibo por e-mail');
    } finally {
      reenviandoRef.current = false;
      setReenviando(false);
    }
  }

  function aoConcluirModal(novoRecibo: Recibo) {
    setRecibo(novoRecibo);
    setHistorico((atuais) =>
      [novoRecibo, ...atuais.filter((item) => item.version !== novoRecibo.version)].sort(
        (a, b) => b.version - a.version,
      ),
    );
    setModal(null);
    recarregar();
  }

  return (
    <section
      aria-label="Recibo de entrega"
      className="space-y-3 rounded-2xl border-2 border-green-300 bg-green-50 p-3 text-green-950 sm:p-4"
    >
      {modal && (
        <ModalEntregaPedido
          pedido={pedido}
          modo={modal}
          reciboAtual={recibo}
          aoFechar={() => setModal(null)}
          aoConcluir={aoConcluirModal}
        />
      )}
      <p className="font-bold">Recibo de entrega</p>

      {!recibo ? (
        <div className="space-y-2 text-sm">
          <p className="break-words">
            Este pedido já está como entregue, mas ainda não tem recibo assinado.
            {pedido.deliveredAt
              ? ` Entrega registrada em ${dataHoraBR(pedido.deliveredAt)}${pedido.deliveredByName ? ` por ${pedido.deliveredByName}` : ''}.`
              : ''}
            {pedido.receiverName ? ` Recebido por ${pedido.receiverName}.` : ''}
          </p>
          {podeRetroativo ? (
            <Botao type="button" className="min-h-11" onClick={() => setModal('retroativo')}>
              Gerar recibo retroativo
            </Botao>
          ) : equipe ? (
            <p className="cg-descricao">
              Você não tem a permissão de gerar recibo para criar o recibo retroativo.
            </p>
          ) : (
            <p className="cg-descricao">
              O recibo ainda não foi gerado. Se precisar dele, fale com a loja.
            </p>
          )}
        </div>
      ) : (
        <>
          <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 xl:grid-cols-3">
            {[
              {
                rotulo: 'Versão atual',
                valor: `Versão ${recibo.version} — ${rotuloStatus(recibo.status)}`,
              },
              { rotulo: 'Código de conferência', valor: recibo.verificationCode },
              {
                rotulo: 'Entregue em',
                valor: recibo.deliveredAt ? dataHoraBR(recibo.deliveredAt) : 'não registrado',
              },
              {
                rotulo: 'Assinado em',
                valor: recibo.signedAt ? dataHoraBR(recibo.signedAt) : 'não registrado',
              },
              {
                rotulo: 'Funcionário que entregou',
                valor: recibo.deliveredByName || pedido.deliveredByName || 'não registrado',
              },
              { rotulo: 'Quem recebeu', valor: recibo.receiverName },
              {
                rotulo: 'Documento de quem recebeu',
                valor: recibo.receiverDocumentMasked || 'não informado',
              },
              {
                rotulo: 'Tipo',
                valor:
                  recibo.deliveryType === 'retirada'
                    ? `Retirada${recibo.pickupPointName ? `: ${recibo.pickupPointName}` : ''}${recibo.pickupPointAddress ? ` — ${recibo.pickupPointAddress}` : ''}`
                    : 'Entrega no endereço do pedido',
              },
              { rotulo: 'Recibo gerado em', valor: dataHoraBR(recibo.generatedAt) },
              ...(recibo.correctionReason
                ? [{ rotulo: 'Motivo da correção', valor: recibo.correctionReason }]
                : []),
            ].map((item) => (
              <div key={item.rotulo} className="min-w-0">
                <dt className="cg-descricao">{item.rotulo}</dt>
                <dd className="font-semibold break-words">{item.valor}</dd>
              </div>
            ))}
          </dl>

          <div className="rounded-xl bg-white/70 p-3 text-sm">
            <p className="font-bold">E-mail do recibo</p>
            {recibo.email ? (
              <p className="break-words">
                Status: <strong>{rotuloStatus(recibo.email.status)}</strong>
                {recibo.email.reason
                  ? ` — ${motivoAmigavelEmailRecibo(recibo.email.reason)}`
                  : ''}
                {` • tentativas: ${recibo.email.attempts}`}
                {recibo.email.sentAt ? ` • enviado em ${dataHoraBR(recibo.email.sentAt)}` : ''}
                {recibo.email.nextAttemptAt
                  ? ` • próxima tentativa em ${dataHoraBR(recibo.email.nextAttemptAt)}`
                  : ''}
                .
              </p>
            ) : (
              <p>Nenhum envio de e-mail registrado para esta versão do recibo.</p>
            )}
            {resultadoEmail && (
              <p className="mt-1 font-semibold break-words" role="status">
                {resultadoEmail}
              </p>
            )}
            {podeReenviar && (
              <p className="cg-descricao mt-1 break-words">
                {pedido.receiptEmailDestination
                  ? `Destino do reenvio: ${pedido.receiptEmailDestination}.`
                  : (pedido.receiptEmailBlockedReason ??
                    'Sem e-mail válido para reenviar o recibo.')}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {podeBaixar ? (
              <Botao
                type="button"
                className="min-h-11"
                disabled={baixando !== null}
                onClick={() => void baixar(recibo.version)}
              >
                {baixando === recibo.version ? 'Baixando...' : 'Baixar recibo (PDF)'}
              </Botao>
            ) : (
              equipe && (
                <p className="cg-descricao self-center">
                  Você não tem a permissão de baixar recibo.
                </p>
              )
            )}
            {podeReenviar && (
              <Botao
                type="button"
                variante="claro"
                className="min-h-11"
                disabled={reenviando || !pedido.receiptEmailDestination}
                title={
                  pedido.receiptEmailDestination
                    ? undefined
                    : (pedido.receiptEmailBlockedReason ??
                      'Sem e-mail válido para reenviar o recibo.')
                }
                onClick={() => void reenviarEmail()}
              >
                {reenviando ? 'Reenviando...' : 'Reenviar recibo por e-mail'}
              </Botao>
            )}
            {podeCorrigir && (
              <Botao
                type="button"
                variante="claro"
                className="min-h-11"
                onClick={() => setModal('correcao')}
              >
                Corrigir recibo (nova versão)
              </Botao>
            )}
          </div>

          {erroHistorico && (
            <p className="text-sm font-medium break-words" role="status">
              {erroHistorico}
            </p>
          )}
          {historico.length > 0 && (
            <div>
              <p className="font-bold">Histórico de versões</p>
              <ul className="mt-1 space-y-1.5 text-sm">
                {historico.map((versao) => (
                  <li
                    key={versao.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/70 px-3 py-2"
                  >
                    <span className="min-w-0 break-words">
                      <strong>
                        Versão {versao.version}
                        {versao.version === recibo.version ? ' (atual)' : ''}
                      </strong>{' '}
                      • código {versao.verificationCode} • recebido por {versao.receiverName} •
                      gerado em {dataHoraBR(versao.generatedAt)}
                      {versao.correctionReason ? ` • correção: ${versao.correctionReason}` : ''}
                    </span>
                    {podeBaixar && (
                      <button
                        type="button"
                        className="min-h-11 shrink-0 font-bold cg-texto-primaria underline disabled:opacity-50"
                        disabled={baixando !== null}
                        aria-label={`Baixar recibo versão ${versao.version} do pedido ${pedido.code}`}
                        onClick={() => void baixar(versao.version)}
                      >
                        {baixando === versao.version ? 'Baixando...' : 'Baixar'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {equipe && !podeBaixar && (
            <p className="cg-descricao">
              O histórico completo e o download do recibo precisam da permissão de gerar/baixar
              recibo.
            </p>
          )}
        </>
      )}
    </section>
  );
}
