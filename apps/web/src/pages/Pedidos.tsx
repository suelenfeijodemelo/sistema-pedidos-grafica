import { temAlgumaPermissao, temPermissao } from '../utils/permissoes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Botao, CaixaEntrega, Campo, SeloStatus, classeInput } from '../components/ui';
import { FluxoPedido } from '../components/FluxoPedido';
import { PagamentosPedido } from '../components/PagamentosPedido';
import { ResponsaveisPedido } from '../components/ResponsaveisPedido';
import { CardReciboPedido, ModalEntregaPedido } from '../components/ReciboPedido';
import { useToasts } from '../components/Toasts';
import { identidadeAtual } from '../utils/identidade-atual';
import { ordersService, productsService } from '../services/cardgrafService';
import type { Pedido, StatusPersonalizado, Usuario } from '../types';
import {
  AVISO_COMPROVANTE_PIX,
  STATUS_PAGAMENTO,
  STATUS_PRODUCAO,
  STATUS_ROTULOS,
  dataBR,
  descricaoItemPedido,
  faltaPagarCents,
  linhasAcabamentosPedido,
  linhasCriacaoArte,
  linkWhatsApp,
  pagamentoJaConfirmado,
  reais,
  statusClientePedido,
  textoPrazoEntrega,
  temPixComValor,
  textoEntrada,
  textoAPagarSegundaEntrada,
  textoFaltaPagar,
  textoImpressaoApos50,
} from '../utils/format';

/** Lista de pedidos compacta + detalhe ao clicar (anexos e aprovação). */
const ROTULOS_ARQUIVO: Record<string, string> = {
  layout_aprovacao: 'Layout da arte para aprovação',
  producao: 'Arquivo para produção',
  comprovante: 'Comprovante de pagamento',
};

/** Link de ligação com código do país (número salvo pode vir sem o 55). */
function linkLigacao(whatsapp: string): string {
  const digitos = whatsapp.replace(/\D/g, '');
  const completo = digitos.length <= 11 ? `55${digitos}` : digitos;
  return `tel:+${completo}`;
}

function DetalhePedido({
  pedido,
  usuario,
  personalizados,
  recarregar,
  abrirOrcamento,
}: {
  pedido: Pedido;
  usuario: Usuario;
  personalizados: StatusPersonalizado[];
  recarregar: () => void;
  abrirOrcamento: (p: Pedido) => void;
}) {
  const equipe = usuario.role !== 'cliente';
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  // Entrega com recibo assinado (3B): selecionar Entregue abre o modal.
  const [modalEntrega, setModalEntrega] = useState(false);
  const temLayout = pedido.files.some((f) => f.kind === 'layout_aprovacao');
  const toasts = useToasts();
  // Valor atual da arte p/ contratar depois: soma por item do pedido
  // (produto excluído vale o padrão antigo, igual ao servidor).
  const [arteContratarCents, setArteContratarCents] = useState<number | null>(null);
  useEffect(() => {
    if (equipe || pedido.artOption === 'contratar') return;
    let vivo = true;
    productsService
      .listar()
      .then((r) => {
        if (!vivo) return;
        const porId = new Map(
          r.products.map((produto) => [produto.id, produto.artFeeCents ?? 4000]),
        );
        setArteContratarCents(
          pedido.items.reduce(
            (soma, item) =>
              soma + (item.productId != null ? (porId.get(item.productId) ?? 4000) : 4000),
            0,
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [equipe, pedido.artOption, pedido.items]);
  const rotuloContratarArte =
    arteContratarCents == null
      ? 'valor da arte de cada produto'
      : arteContratarCents > 0
        ? reais(arteContratarCents)
        : 'grátis';

  async function mudarStatus(status: string) {
    // Entregue nunca é PATCH direto: abre o modal do recibo assinado.
    if (status === 'entregue') {
      setModalEntrega(true);
      return;
    }
    setErro('');
    try {
      await ordersService.atualizarStatus(pedido.id, status);
      recarregar();
    } catch (err) {
      toasts.erro(err);
    }
  }

  async function mudarEixo(eixos: { productionStatus?: string; paymentStatus?: string }) {
    if (eixos.productionStatus === 'entregue') {
      setModalEntrega(true);
      return;
    }
    setErro('');
    try {
      await ordersService.atualizarEixos(pedido.id, eixos);
      recarregar();
    } catch (err) {
      toasts.erro(err);
    }
  }

  async function aprovarArte() {
    setErro('');
    try {
      await ordersService.aprovarArte(pedido.id);
      setAviso(
        'Arte aprovada! O prazo de produção conta após a aprovação da arte e confirmação de pagamento. Quando começar a produzir, mude o status para “Em produção”.',
      );
      recarregar();
    } catch (err) {
      toasts.erro(err);
    }
  }

  async function anexar(kind: string, arquivo: File | null) {
    if (!arquivo) return;
    setErro('');
    const formulario = new FormData();
    formulario.append('arquivo', arquivo);
    formulario.append('kind', kind);
    try {
      await ordersService.anexarArquivo(pedido.id, formulario);
      setAviso('Arquivo anexado!');
      recarregar();
    } catch (err) {
      toasts.erro(err);
    }
  }

  async function excluirPedido() {
    if (!confirm(`Excluir o pedido ${pedido.code}? Essa ação não tem volta.`)) return;
    try {
      await ordersService.excluir(pedido.id);
      recarregar();
    } catch (err) {
      toasts.erro(err);
    }
  }

  async function recuperarAbandonado() {
    if (
      !confirm(
        `Recuperar o pedido ${pedido.code}? Ele volta para a lista principal e o relógio de abandono recomeça.`,
      )
    )
      return;
    try {
      await ordersService.recuperarAbandonado(pedido.id);
      setAviso('Pedido recuperado: voltou para a lista principal.');
      recarregar();
    } catch (err) {
      toasts.erro(err);
    }
  }

  async function alternarOptOut(scope: 'pedido' | 'cliente', optOut: boolean) {
    const alvo = scope === 'pedido' ? 'só neste pedido' : 'para este cliente';
    if (
      !confirm(
        optOut
          ? `Não enviar recuperação ${alvo}? Fica registrado quem pediu.`
          : `Voltar a enviar recuperação ${alvo}?`,
      )
    )
      return;
    try {
      await ordersService.optOutRecuperacao(pedido.id, scope, optOut);
      setAviso(optOut ? 'Recuperação desligada e registrada.' : 'Recuperação religada.');
      recarregar();
    } catch (err) {
      toasts.erro(err);
    }
  }

  const valorProducao = pedido.customStatusId
    ? `custom:${pedido.customStatusId}`
    : pedido.productionStatus;

  return (
    <div className="mt-3 space-y-3 border-t cg-borda pt-3">
      <FluxoPedido pedido={pedido} simplificado={!equipe} />
      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 xl:grid-cols-3">
        {[
          { rotulo: 'Pedido', valor: pedido.code },
          { rotulo: 'Cliente', valor: pedido.clientName },
          {
            rotulo: 'WhatsApp/telefone',
            valor:
              equipe && pedido.whatsapp ? (
                <a className="underline" href={linkLigacao(pedido.whatsapp)}>
                  {pedido.whatsapp}
                </a>
              ) : (
                pedido.whatsapp || 'não informado'
              ),
          },
          ...(equipe
            ? [
                {
                  rotulo: 'E-mail do cliente',
                  valor: pedido.clientEmail ? (
                    <a className="underline break-all" href={`mailto:${pedido.clientEmail}`}>
                      {pedido.clientEmail}
                    </a>
                  ) : (
                    'não informado'
                  ),
                },
              ]
            : []),
          { rotulo: 'Criado em', valor: dataBR(pedido.createdAt) },
          {
            rotulo: 'Arte',
            valor:
              pedido.artOption === 'contratar'
                ? `criação contratada (${pedido.artFeeCents > 0 ? reais(pedido.artFeeCents) : 'grátis'})`
                : pedido.artOption === 'enviar'
                  ? 'arquivo enviado pelo cliente'
                  : 'a definir',
          },
          {
            rotulo: 'Aprovação da arte',
            valor: pedido.approvedAt
              ? `aprovada em ${dataBR(pedido.approvedAt)}${pedido.approvedBy ? ` por ${pedido.approvedBy}` : ''}`
              : 'ainda não aprovada',
          },
          {
            rotulo: 'Confirmação de pagamento',
            valor: pedido.paymentConfirmedAt
              ? `confirmado em ${dataBR(pedido.paymentConfirmedAt)}${pedido.paymentConfirmedBy ? ` por ${pedido.paymentConfirmedBy}` : ''}`
              : 'ainda não confirmado',
          },
          ...(pedido.paymentFinalConfirmedAt
            ? [
                {
                  rotulo: 'Pagamento final confirmado em',
                  valor: dataBR(pedido.paymentFinalConfirmedAt),
                },
              ]
            : []),
          ...(equipe
            ? [
                { rotulo: 'Produção', valor: pedido.productionStatusLabel },
                { rotulo: 'Pagamento', valor: pedido.paymentStatusLabel },
              ]
            : [
                {
                  rotulo: 'Status',
                  valor: `${statusClientePedido(pedido).label} — ${statusClientePedido(pedido).detail}`,
                },
                { rotulo: 'Pagamento', valor: statusClientePedido(pedido).paymentLabel },
              ]),
          { rotulo: 'Atendente', valor: pedido.attendantName || '—' },
        ].map((item) => (
          <div key={item.rotulo} className="min-w-0">
            <dt className="cg-descricao">{item.rotulo}</dt>
            <dd className="font-semibold break-words">{item.valor}</dd>
          </div>
        ))}
      </dl>
      <div>
        <p className="font-bold">Descrição do pedido</p>
        {pedido.items.map((i) => (
          <div
            key={i.id}
            className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-sm break-words"
          >
            <span>{descricaoItemPedido(i)}</span>
            <strong>{reais(i.totalCents)}</strong>
          </div>
        ))}
        {linhasAcabamentosPedido(pedido).map((linha, indice) => (
          <p key={`acabamento-${indice}-${linha}`} className="text-sm break-words">
            {linha}
          </p>
        ))}
        {linhasCriacaoArte(pedido).map((linha, indice) => (
          <p key={`${indice}-${linha}`} className="text-sm">
            {linha}
          </p>
        ))}
        <p className="mt-1 text-sm">
          Total {reais(pedido.totalCents)}
          {(pedido.finishesTotalCents ?? 0) > 0
            ? ` (inclui acabamentos ${reais(pedido.finishesTotalCents ?? 0)})`
            : ''}
          {pedido.artOption === 'contratar'
            ? ` (inclui criação de arte ${pedido.artFeeCents > 0 ? reais(pedido.artFeeCents) : 'grátis'})`
            : pedido.artFeeCents > 0
              ? ` (inclui criação de arte ${reais(pedido.artFeeCents)})`
              : ''}
          {pedido.interestCents > 0
            ? ` • com juros do cartão: ${reais(pedido.amountDueCents)}`
            : ''}
        </p>
        <p className="text-sm">
          {textoEntrada('1ª entrada (sinal)', {
            amountCents: pedido.entry1AmountCents,
            method: pedido.entry1Method,
            installments: pedido.entry1Installments,
            interestCents: pedido.entry1InterestCents,
            totalCents: pedido.entry1AmountCents + pedido.entry1InterestCents,
            installmentValueCents:
              pedido.entry1Installments > 0
                ? Math.round(
                    (pedido.entry1AmountCents + pedido.entry1InterestCents) /
                      pedido.entry1Installments,
                  )
                : 0,
          })}
        </p>
        {pedido.entry2AmountCents > 0 && (
          <p className="text-sm">
            {textoEntrada('2ª entrada (restante)', {
              amountCents: pedido.entry2AmountCents,
              method: pedido.entry2Method,
              installments: pedido.entry2Installments,
              interestCents: pedido.entry2InterestCents,
              totalCents: pedido.entry2AmountCents + pedido.entry2InterestCents,
              installmentValueCents:
                pedido.entry2Installments > 0
                  ? Math.round(
                      (pedido.entry2AmountCents + pedido.entry2InterestCents) /
                        pedido.entry2Installments,
                    )
                  : 0,
            })}
          </p>
        )}
        {textoAPagarSegundaEntrada(pedido) && (
          <p className="text-sm break-words">{textoAPagarSegundaEntrada(pedido)}</p>
        )}
        {textoFaltaPagar(pedido) && (
          <p className="text-sm font-semibold break-words">{textoFaltaPagar(pedido)}</p>
        )}
        <p className="text-sm break-words">
          {textoImpressaoApos50({
            entry1AmountCents: pedido.entry1AmountCents,
            totalCents: pedido.totalCents,
          })}
        </p>
        {temPixComValor([
          { amountCents: pedido.entry1AmountCents, method: pedido.entry1Method },
          { amountCents: pedido.entry2AmountCents, method: pedido.entry2Method },
        ]) && <p className="text-sm break-words">{AVISO_COMPROVANTE_PIX}</p>}
        <p className="text-sm">
          {pedido.deliveryType === 'retirada'
            ? `Retirada: ${pedido.pickupPointName || 'ponto a combinar'}`
            : `Entrega${pedido.address ? ` em: ${pedido.address}` : ''}`}
        </p>
        <p className="text-sm font-semibold break-words">{textoPrazoEntrega(pedido)}</p>
        {(pedido.cep || pedido.addressNumber || pedido.addressReference) && (
          <p className="text-sm break-words">
            {[
              pedido.cep ? `CEP: ${pedido.cep}` : '',
              pedido.addressNumber ? `Número: ${pedido.addressNumber}` : '',
              pedido.addressReference ? `Referência: ${pedido.addressReference}` : '',
            ]
              .filter(Boolean)
              .join(' • ')}
          </p>
        )}
        <p className="text-sm">
          Arte:{' '}
          {pedido.artOption === 'contratar'
            ? `criação contratada (${pedido.artFeeCents > 0 ? reais(pedido.artFeeCents) : 'grátis'})`
            : pedido.artOption === 'enviar'
              ? 'arquivo enviado pelo cliente'
              : 'a definir'}
        </p>
        {pedido.artOption === 'contratar' && (
          <div className="mt-2 min-w-0 rounded-xl border border-purple-300 bg-purple-50 p-3 text-sm break-words text-purple-950">
            <p className="font-bold">Criação de arte contratada</p>
            <p>
              Nossa equipe cria a arte e envia para aprovação em até 4 dias úteis (sábado e domingo
              não contam)
              {pedido.artApprovalDueDate ? ` — previsão: ${dataBR(pedido.artApprovalDueDate)}` : ''}
              .
            </p>
            <p>
              O designer entra em contato no WhatsApp em até 1 dia útil para receber os dados da
              arte
              {pedido.designerContactDueDate
                ? ` — previsão: ${dataBR(pedido.designerContactDueDate)}`
                : ''}
              .
            </p>
          </div>
        )}
        {pedido.document && <p className="text-sm">CPF/CNPJ: {pedido.document}</p>}
        {pedido.notes && <p className="text-sm">Obs.: {pedido.notes}</p>}
        {pedido.attendantName && <p className="cg-descricao">Atendente: {pedido.attendantName}</p>}
      </div>

      <CaixaEntrega pedido={pedido} />

      {(!equipe || temPermissao(usuario, 'pedidos.pagamentos_ver')) && (
        <PagamentosPedido
          pedido={pedido}
          equipe={equipe}
          usuario={usuario}
          recarregar={recarregar}
        />
      )}

      <CardReciboPedido pedido={pedido} usuario={usuario} recarregar={recarregar} />

      {modalEntrega && (
        <ModalEntregaPedido
          pedido={pedido}
          modo="entrega"
          reciboAtual={pedido.receipt}
          aoFechar={() => setModalEntrega(false)}
          aoConcluir={() => {
            setModalEntrega(false);
            setAviso('Pedido entregue com recibo assinado. O recibo aparece no card acima.');
            recarregar();
          }}
        />
      )}

      {equipe && temPermissao(usuario, 'pedidos.responsaveis') && (
        <ResponsaveisPedido pedido={pedido} usuario={usuario} recarregar={recarregar} />
      )}

      {equipe && pedido.recovery && (
        <section
          aria-label="Abandono e recuperação"
          className={`space-y-2 rounded-2xl border-2 p-3 ${
            pedido.recovery.isAbandoned
              ? 'border-red-300 bg-red-50 text-red-950'
              : 'cg-borda cg-painel'
          }`}
        >
          <p className="font-bold">
            {pedido.recovery.isAbandoned
              ? 'Pedido abandonado (sem sinal confirmado há mais de 5 dias)'
              : 'Abandono e recuperação'}
          </p>
          <p className="text-sm break-words">
            Ciclo atual desde {dataBR(pedido.recovery.cycleStartedAt)}
            {pedido.recovery.abandonedAt
              ? ` • carimbado como abandonado em ${dataBR(pedido.recovery.abandonedAt)}`
              : ''}
            {pedido.recovery.recoveredAt
              ? ` • recuperado em ${dataBR(pedido.recovery.recoveredAt)}${pedido.recovery.recoveredByName ? ` por ${pedido.recovery.recoveredByName}` : ''}`
              : ''}
            .
          </p>
          <p className="text-sm break-words">
            {pedido.recovery.message
              ? `Mensagem de recuperação: ${pedido.recovery.message.channel === 'whatsapp' ? 'WhatsApp' : 'e-mail'} • ${pedido.recovery.message.status}${pedido.recovery.message.reason ? ` (${pedido.recovery.message.reason})` : ''} • registrada em ${dataBR(pedido.recovery.message.createdAt)}${pedido.recovery.message.sentAt ? ` • enviada em ${dataBR(pedido.recovery.message.sentAt)}` : ''}.`
              : 'Nenhuma mensagem automática de recuperação registrada neste ciclo.'}
          </p>
          {(pedido.recovery.orderOptOutAt ||
            pedido.recovery.customerOptOutAt ||
            pedido.recovery.accountOptOutAt) && (
            <p className="text-sm font-semibold break-words">
              Não enviar recuperação
              {pedido.recovery.orderOptOutAt
                ? ` neste pedido (registrado${pedido.recovery.orderOptOutByName ? ` por ${pedido.recovery.orderOptOutByName}` : ''})`
                : ''}
              {pedido.recovery.customerOptOutAt || pedido.recovery.accountOptOutAt
                ? ' para este cliente'
                : ''}
              .
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {pedido.recovery.isAbandoned &&
              temPermissao(usuario, 'pedidos.recuperar_abandonado') && (
                <Botao className="min-h-11" onClick={() => void recuperarAbandonado()}>
                  Recuperar pedido
                </Botao>
              )}
            <Botao
              variante="claro"
              className="min-h-11"
              disabled={!temPermissao(usuario, 'pedidos.recuperacao_optout')}
              onClick={() => void alternarOptOut('pedido', !pedido.recovery?.orderOptOutAt)}
            >
              {pedido.recovery.orderOptOutAt
                ? 'Voltar a enviar neste pedido'
                : 'Não enviar recuperação neste pedido'}
            </Botao>
            <Botao
              variante="claro"
              className="min-h-11"
              disabled={!temPermissao(usuario, 'pedidos.recuperacao_optout')}
              onClick={() =>
                void alternarOptOut(
                  'cliente',
                  !(pedido.recovery?.customerOptOutAt || pedido.recovery?.accountOptOutAt),
                )
              }
            >
              {pedido.recovery.customerOptOutAt || pedido.recovery.accountOptOutAt
                ? 'Voltar a enviar para o cliente'
                : 'Não enviar recuperação para o cliente'}
            </Botao>
          </div>
          {pedido.recovery.isAbandoned &&
            !temPermissao(usuario, 'pedidos.recuperar_abandonado') && (
              <p className="cg-descricao">
                Você não tem permissão para recuperar pedido abandonado.
              </p>
            )}
        </section>
      )}

      {pedido.approvedBy && (
        <div className="rounded-xl border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
          ✅ <strong>Arte aprovada</strong> por {pedido.approvedBy} em {dataBR(pedido.approvedAt)}
        </div>
      )}

      {erro && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{erro}</p>
      )}
      {aviso && (
        <p className="rounded-xl bg-green-50 px-3 py-2 text-sm font-medium text-green-800">
          {aviso}
        </p>
      )}

      {equipe && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Status de produção">
              <select
                className={classeInput}
                value={valorProducao}
                disabled={!temPermissao(usuario, 'pedidos.alterar_status')}
                onChange={(e) =>
                  e.target.value.startsWith('custom:')
                    ? void mudarStatus(e.target.value)
                    : void mudarEixo({ productionStatus: e.target.value })
                }
              >
                {STATUS_PRODUCAO.map((chave) => (
                  <option key={chave} value={chave}>
                    {STATUS_ROTULOS[chave]?.rotulo ?? chave}
                  </option>
                ))}
                {personalizados.map((s) => (
                  <option key={s.id} value={`custom:${s.id}`}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Status de pagamento">
              <select
                className={classeInput}
                value={pedido.paymentStatus}
                disabled={!temPermissao(usuario, 'pedidos.alterar_status')}
                onChange={(e) => void mudarEixo({ paymentStatus: e.target.value })}
              >
                {STATUS_PAGAMENTO.map((chave) => (
                  <option key={chave} value={chave}>
                    {STATUS_ROTULOS[chave]?.rotulo ?? chave}
                  </option>
                ))}
              </select>
            </Campo>
          </div>
          <div className="flex flex-wrap gap-2">
            {!pedido.paymentConfirmedAt && (
              <Botao variante="claro" onClick={() => void mudarStatus('pagamento_confirmado')}>
                Confirmar pagamento do sinal
              </Botao>
            )}
            {!pedido.paymentFinalConfirmedAt && (
              <Botao
                variante="claro"
                onClick={() => void mudarStatus('pagamento_confirmado_final')}
              >
                Confirmar pagamento total
              </Botao>
            )}
          </div>

          {!pedido.approvedBy &&
            !['cancelado', 'entregue', 'arte_aprovada', 'em_producao', 'pronto'].includes(
              pedido.productionStatus,
            ) && (
              <div className="rounded-2xl border-2 border-orange-300 bg-orange-50 p-3">
                <p className="font-bold text-orange-900">Arte em aprovação</p>
                <p className="text-sm text-orange-900">
                  {temLayout
                    ? 'Layout anexado. Se a arte estiver ok, aprove abaixo: o pedido vai para “Arte aprovada”. O prazo de produção conta após a aprovação da arte e confirmação de pagamento. Depois, quando começar a produzir, mude o status para “Em produção”.'
                    : 'Anexe o layout da arte abaixo para poder aprovar. Sem layout anexado, a aprovação fica bloqueada. Ao aprovar, o pedido vai para “Arte aprovada” e o prazo de produção conta após a aprovação da arte e confirmação de pagamento.'}
                </p>
                <Botao
                  className="mt-2 min-h-11 w-full"
                  disabled={!temLayout || !temPermissao(usuario, 'pedidos.aprovar_arte')}
                  onClick={aprovarArte}
                >
                  Aprovar arte
                </Botao>
              </div>
            )}

          {pedido.productionStatus === 'arte_aprovada' && (
            <div className="rounded-2xl border-2 border-green-300 bg-green-50 p-3">
              <p className="font-bold text-green-950">
                {pagamentoJaConfirmado(pedido)
                  ? 'Arte aprovada — prazo contando'
                  : 'Arte aprovada — aguardando confirmação de pagamento'}
              </p>
              <p className="text-sm break-words text-green-950">{textoPrazoEntrega(pedido)}</p>
              <Botao
                className="mt-2 min-h-11 w-full"
                onClick={() => void mudarStatus('em_producao')}
              >
                Começar produção (mudar para “Em produção”)
              </Botao>
            </div>
          )}

          <div className="space-y-2">
            <p className="font-bold">Arquivos do pedido</p>
            {Object.entries(ROTULOS_ARQUIVO).map(([kind, rotulo]) => (
              <div key={kind} className="rounded-xl border cg-borda p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{rotulo}</span>
                  {temPermissao(usuario, 'pedidos.arquivos_enviar') && (
                    <label className="cursor-pointer rounded-lg cg-primaria px-3 py-1.5 text-sm font-bold text-white">
                      + Adicionar
                      <input
                        type="file"
                        className="hidden"
                        accept={
                          kind === 'layout_aprovacao'
                            ? '.jpg,.jpeg,.png,.webp,.pdf,.cdr,.ai,.eps,.psd'
                            : undefined
                        }
                        onChange={(e) => anexar(kind, e.target.files?.[0] ?? null)}
                      />
                    </label>
                  )}
                </div>
                {kind === 'layout_aprovacao' && (
                  <p className="cg-descricao">JPG, PNG, PDF, CDR e outros</p>
                )}
                {pedido.files
                  .filter((f) => f.kind === kind)
                  .map((f) => (
                    <div
                      key={f.id}
                      className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span className="min-w-0 truncate">📎 {f.fileName}</span>
                      <span className="flex gap-2">
                        <button
                          disabled={!temPermissao(usuario, 'pedidos.arquivos_baixar')}
                          className="font-semibold cg-texto-primaria disabled:opacity-50"
                          onClick={() =>
                            ordersService
                              .baixarArquivo(pedido.id, f.id, f.fileName)
                              .catch((erro) => toasts.erro(erro))
                          }
                        >
                          Baixar
                        </button>
                        <button
                          disabled={!temPermissao(usuario, 'pedidos.arquivos_excluir')}
                          className="font-semibold text-red-600 disabled:opacity-50"
                          onClick={async () => {
                            await ordersService.excluirArquivo(pedido.id, f.id);
                            recarregar();
                          }}
                        >
                          Excluir
                        </button>
                      </span>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </>
      )}

      {!equipe && !pedido.approvedBy && pedido.artOption !== 'contratar' && (
        <div className="space-y-2 rounded-2xl border-2 border-orange-300 bg-orange-50 p-3">
          <p className="font-bold text-orange-900">Arte em aprovação</p>
          <p className="text-sm text-orange-900">
            Envie o arquivo da sua arte ou contrate a criação ({rotuloContratarArte}). Se o envio
            não estiver disponível, mande pelo nosso WhatsApp (botão “Fale por WhatsApp” no rodapé).
          </p>
          <div className="flex flex-wrap gap-2">
            <label className="cursor-pointer rounded-xl cg-primaria px-4 py-2.5 font-bold text-white">
              Enviar arquivo da arte
              <input
                type="file"
                className="hidden"
                accept=".jpg,.jpeg,.png,.webp,.pdf,.cdr,.ai,.eps,.psd"
                onChange={(e) => anexar('layout_aprovacao', e.target.files?.[0] ?? null)}
              />
            </label>
            {pedido.artOption !== 'contratar' && (
              <Botao
                variante="preto"
                onClick={async () => {
                  try {
                    await ordersService.contratarArte(pedido.id);
                    setAviso(
                      `Criação de arte contratada (${rotuloContratarArte}) e somada ao pedido.`,
                    );
                    recarregar();
                  } catch (err) {
                    toasts.erro(err);
                  }
                }}
              >
                Contratar criação de arte ({rotuloContratarArte})
              </Botao>
            )}
          </div>
          {pedido.files
            .filter((f) => f.kind === 'layout_aprovacao')
            .map((f) => (
              <p key={f.id} className="text-sm">
                📎 {f.fileName}
              </p>
            ))}
        </div>
      )}

      {!equipe &&
        temPixComValor([
          { amountCents: pedido.entry1AmountCents, method: pedido.entry1Method },
          { amountCents: pedido.entry2AmountCents, method: pedido.entry2Method },
        ]) && (
          <div className="min-w-0 space-y-2 rounded-2xl border-2 border-green-300 bg-green-50 p-3">
            <p className="font-bold break-words text-green-950">Comprovante Pix</p>
            <p className="text-sm break-words text-green-950">{AVISO_COMPROVANTE_PIX}</p>
            <label className="inline-block max-w-full cursor-pointer rounded-xl bg-[#1faa55] px-4 py-2.5 font-bold break-words text-white">
              Anexar imagem do comprovante Pix
              <input
                type="file"
                className="hidden"
                accept="image/*,.pdf"
                onChange={(e) => anexar('comprovante', e.target.files?.[0] ?? null)}
              />
            </label>
            {pedido.files
              .filter((f) => f.kind === 'comprovante')
              .map((f) => (
                <p key={f.id} className="text-sm break-words">
                  📎 {f.fileName}
                </p>
              ))}
          </div>
        )}

      <div className="flex flex-wrap gap-2">
        <Botao variante="claro" onClick={() => abrirOrcamento(pedido)}>
          Orçamento
        </Botao>
        {pedido.whatsapp && (
          <a
            href={linkWhatsApp(
              pedido.whatsapp,
              `Olá, ${pedido.clientName}! Aqui é da ${identidadeAtual().shortName}, sobre o pedido ${pedido.code}.`,
            )}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl bg-[#1faa55] px-4 py-2.5 font-bold text-white"
          >
            WhatsApp do cliente
          </a>
        )}
        {equipe && pedido.whatsapp && (
          <a
            href={linkLigacao(pedido.whatsapp)}
            className="rounded-xl cg-painel px-4 py-2.5 font-bold"
          >
            Ligar para o cliente
          </a>
        )}
        {equipe && pedido.clientEmail && (
          <a
            href={`mailto:${pedido.clientEmail}?subject=${encodeURIComponent(
              `${identidadeAtual().shortName} — pedido ${pedido.code}`,
            )}`}
            className="rounded-xl cg-painel px-4 py-2.5 font-bold"
          >
            E-mail do cliente
          </a>
        )}
        {equipe &&
          temAlgumaPermissao(usuario, [
            'pedidos.excluir_cancelado',
            'pedidos.excluir_qualquer',
          ]) && (
            <Botao
              variante="claro"
              className="!text-red-600"
              disabled={Boolean(pedido.receipt)}
              title={
                pedido.receipt
                  ? 'Pedido com recibo de entrega assinado não pode ser excluído'
                  : undefined
              }
              onClick={excluirPedido}
            >
              Excluir pedido
            </Botao>
          )}
      </div>
      {equipe && pedido.receipt && (
        <p className="cg-descricao">
          Pedido com recibo de entrega assinado não pode ser excluído (o recibo é o comprovante da
          entrega).
        </p>
      )}
      {equipe &&
        temPermissao(usuario, 'pedidos.excluir_cancelado') &&
        !temPermissao(usuario, 'pedidos.excluir_qualquer') &&
        pedido.productionStatus !== 'cancelado' && (
          <p className="cg-descricao">
            Para excluir, o pedido precisa estar com status “Cancelado”.
          </p>
        )}
    </div>
  );
}

export function ListaPedidos({
  usuario,
  personalizados,
  abrirOrcamento,
  abrirPedidoId,
  abrirPedidoNonce = 0,
}: {
  usuario: Usuario;
  personalizados: StatusPersonalizado[];
  abrirOrcamento: (p: Pedido) => void;
  /** Pedido p/ abrir direto (notificação ou clique num cliente). */
  abrirPedidoId?: number | null;
  /** Muda a cada clique, p/ reabrir mesmo o mesmo pedido. */
  abrirPedidoNonce?: number;
}) {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('');
  const [ordenar, setOrdenar] = useState('data_desc');
  // Responsáveis (Rodada 7), só equipe e combináveis com o resto.
  const [meusPedidos, setMeusPedidos] = useState(false);
  const [semResponsavel, setSemResponsavel] = useState(false);
  const [abandonados, setAbandonados] = useState(false);
  const [abandonadosTotal, setAbandonadosTotal] = useState(0);
  const equipe = usuario.role !== 'cliente';
  // Seleção em massa (excluir vários de uma vez): só equipe que pode
  // excluir algum pedido vê as caixinhas; permissão final é do servidor.
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const [excluindoLote, setExcluindoLote] = useState(false);
  const podeSelecionar = temAlgumaPermissao(usuario, [
    'pedidos.excluir_cancelado',
    'pedidos.excluir_qualquer',
  ]);
  const [abertoId, setAbertoId] = useState<number | null>(null);
  const [carregando, setCarregando] = useState(true);
  const toasts = useToasts();

  // Ao abrir um pedido direto, a limpeza de busca/filtro não deve
  // disparar uma segunda listagem concorrendo com a da abertura.
  const suprimirRecargaRef = useRef(false);
  const recarregar = useCallback(async () => {
    const resposta = await ordersService.listar(busca, equipe ? filtro : '', {
      ordenar,
      meusPedidos: equipe && meusPedidos,
      semResponsavel: equipe && semResponsavel,
      clientStatus: !equipe && filtro ? filtro : undefined,
      abandonados: equipe && abandonados,
    });
    setPedidos(resposta.orders);
    if (resposta.abandonadosTotal != null) setAbandonadosTotal(resposta.abandonadosTotal);
    setCarregando(false);
    // Seleção só vale p/ pedidos ainda na lista (filtro/busca mudou).
    setSelecionados((atuais) => {
      const visiveis = new Set(resposta.orders.map((o) => o.id));
      return new Set([...atuais].filter((id) => visiveis.has(id)));
    });
  }, [busca, filtro, ordenar, equipe, meusPedidos, semResponsavel, abandonados]);

  useEffect(() => {
    if (suprimirRecargaRef.current) {
      suprimirRecargaRef.current = false;
      return;
    }
    recarregar().catch((erro) => {
      toasts.erro(erro, 'Não foi possível carregar os pedidos');
      setCarregando(false);
    });
  }, [recarregar]);

  // Abertura direta (notificação/cliente): limpa busca/filtro p/ o
  // pedido aparecer, abre o detalhe e rola até ele.
  useEffect(() => {
    if (!abrirPedidoId) return;
    if (busca || filtro || meusPedidos || semResponsavel || abandonados)
      suprimirRecargaRef.current = true;
    setBusca('');
    setFiltro('');
    setMeusPedidos(false);
    setSemResponsavel(false);
    setAbandonados(false);
    setAbertoId(abrirPedidoId);
    setCarregando(true);
    ordersService
      .listar('', '', { limit: 100 })
      .then(async (resposta) => {
        if (resposta.abandonadosTotal != null) setAbandonadosTotal(resposta.abandonadosTotal);
        if (resposta.orders.some((p) => p.id === abrirPedidoId)) {
          setPedidos(resposta.orders);
        } else {
          // Abandonado fica fora da lista principal: busca direto pelo
          // id p/ o clique da notificação continuar abrindo o detalhe.
          try {
            const { order } = await ordersService.obter(abrirPedidoId);
            setPedidos([order, ...resposta.orders]);
          } catch {
            setPedidos(resposta.orders);
            toasts.erro(
              new Error('Não encontramos esse pedido na lista. Ele pode ter sido excluído.'),
              'Pedido não encontrado',
            );
          }
        }
        setCarregando(false);
        requestAnimationFrame(() => {
          document
            .getElementById(`pedido-${abrirPedidoId}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      })
      .catch((erro) => {
        toasts.erro(erro, 'Não foi possível abrir o pedido');
        setCarregando(false);
      });
  }, [abrirPedidoId, abrirPedidoNonce]);

  // Cliente vê só estes filtros; equipe vê todos + personalizados.
  const filtrosCliente = [
    { valor: '', rotulo: 'Todos' },
    { valor: 'recebido', rotulo: 'Recebido' },
    { valor: 'arte', rotulo: 'Arte' },
    { valor: 'producao', rotulo: 'Produção' },
    { valor: 'pronto', rotulo: 'Pronto' },
    { valor: 'entregue', rotulo: 'Entregue' },
    { valor: 'cancelado', rotulo: 'Cancelado' },
  ];
  const filtros: { valor: string; rotulo: string }[] =
    usuario.role === 'cliente'
      ? filtrosCliente
      : [
          { valor: '', rotulo: 'Todos' },
          ...Object.entries(STATUS_ROTULOS).map(([valor, { rotulo }]) => ({ valor, rotulo })),
          ...personalizados.map((s) => ({ valor: `custom:${s.id}`, rotulo: s.name })),
        ];

  const todosSelecionados = pedidos.length > 0 && pedidos.every((o) => selecionados.has(o.id));
  const rotuloFiltro = filtros.find((f) => f.valor === filtro)?.rotulo ?? 'Todos';
  function alternarSelecao(id: number) {
    setSelecionados((atuais) => {
      const novo = new Set(atuais);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }
  async function excluirSelecionados() {
    const ids = [...selecionados];
    if (!ids.length || excluindoLote) return;
    if (
      !confirm(
        `Excluir ${ids.length} pedido(s) selecionado(s)? Essa ação não tem volta.` +
          (usuario.role === 'admin'
            ? ''
            : ' Atenção: você só exclui pedido cancelado — os demais serão pulados.'),
      )
    )
      return;
    setExcluindoLote(true);
    try {
      const { resultado } = await ordersService.excluirEmLote(ids);
      setSelecionados(new Set());
      if (resultado.naoExcluidos === 0) {
        toasts.sucesso(`${resultado.excluidos} pedido(s) excluído(s).`);
      } else {
        toasts.erro(
          new Error(
            `${resultado.excluidos} pedido(s) excluído(s) e ${resultado.naoExcluidos} não excluído(s) ` +
              `(sem permissão ou já excluído): ${resultado.detalhesNaoExcluidos
                .map((d) => d.codigo ?? `#${d.id}`)
                .join(', ')}.`,
          ),
          'Exclusão em massa parcial',
        );
      }
      await recarregar();
    } catch (erro) {
      toasts.erro(erro, 'Não foi possível excluir os pedidos selecionados');
    } finally {
      setExcluindoLote(false);
    }
  }

  return (
    <div className="space-y-2.5">
      <input
        className={classeInput}
        placeholder="Buscar por cliente ou código do pedido..."
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
      />
      <div className="cg-abas flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
        {filtros.map((f) => (
          <button
            key={f.valor || 'todos'}
            onClick={() => setFiltro(f.valor)}
            className={`min-h-11 shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap ${
              filtro === f.valor ? 'cg-menu' : 'cg-card border cg-borda'
            }`}
          >
            {f.rotulo}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          Ordenar por
          <select
            className={`${classeInput} !w-auto py-2`}
            value={ordenar}
            onChange={(e) => setOrdenar(e.target.value)}
            aria-label="Ordenar pedidos"
          >
            <option value="data_desc">Data: mais recentes</option>
            <option value="data_asc">Data: mais antigos</option>
            <option value="nome_asc">Nome: A a Z</option>
            <option value="nome_desc">Nome: Z a A</option>
          </select>
        </label>
        {equipe && (
          <>
            <button
              type="button"
              aria-pressed={meusPedidos}
              onClick={() => setMeusPedidos((v) => !v)}
              className={`min-h-11 shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap ${
                meusPedidos ? 'cg-menu' : 'cg-card border cg-borda'
              }`}
            >
              Meus pedidos
            </button>
            <button
              type="button"
              aria-pressed={semResponsavel}
              onClick={() => setSemResponsavel((v) => !v)}
              className={`min-h-11 shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap ${
                semResponsavel ? 'cg-menu' : 'cg-card border cg-borda'
              }`}
            >
              Sem responsável
            </button>
            <button
              type="button"
              aria-pressed={abandonados}
              onClick={() => setAbandonados((v) => !v)}
              className={`min-h-11 shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold whitespace-nowrap ${
                abandonados ? 'bg-red-600 text-white' : 'cg-card border cg-borda'
              }`}
            >
              Pedidos abandonados ({abandonadosTotal})
            </button>
          </>
        )}
        {podeSelecionar && pedidos.length > 0 && (
          <>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0"
                checked={todosSelecionados}
                onChange={(e) =>
                  setSelecionados(e.target.checked ? new Set(pedidos.map((o) => o.id)) : new Set())
                }
              />
              Selecionar todos de “{rotuloFiltro}” ({pedidos.length})
            </label>
            {selecionados.size > 0 && (
              <>
                <span className="text-sm font-bold" role="status">
                  {selecionados.size} selecionado(s)
                </span>
                <button
                  className="min-h-11 rounded-full px-3 py-1.5 text-sm font-semibold cg-card border cg-borda"
                  onClick={() => setSelecionados(new Set())}
                >
                  Limpar seleção
                </button>
                <button
                  className="min-h-11 rounded-full bg-red-600 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-60"
                  disabled={excluindoLote}
                  onClick={() => void excluirSelecionados()}
                >
                  {excluindoLote ? 'Excluindo...' : `Excluir selecionados (${selecionados.size})`}
                </button>
              </>
            )}
          </>
        )}
      </div>

      {carregando && <p className="cg-descricao">Carregando pedidos...</p>}
      {!carregando && pedidos.length === 0 && (
        <p className="cg-card rounded-2xl p-5 cg-descricao shadow">Nenhum pedido por aqui ainda.</p>
      )}

      <div className="grid min-w-0 gap-2 md:grid-cols-2 2xl:grid-cols-3">
        {pedidos.map((pedido) => {
          const aberto = abertoId === pedido.id;
          const restante = faltaPagarCents(pedido);
          return (
            <article
              key={pedido.id}
              id={`pedido-${pedido.id}`}
              className={`cg-card min-w-0 scroll-mt-28 rounded-2xl p-3 shadow ${aberto ? 'cg-anel md:col-span-2 2xl:col-span-3' : ''} ${selecionados.has(pedido.id) ? 'outline-2 outline-red-400' : ''}`}
            >
              <div className="flex items-start gap-2">
                {podeSelecionar && (
                  <label
                    className="flex min-h-11 shrink-0 cursor-pointer items-center"
                    aria-label={`Selecionar pedido ${pedido.code}`}
                  >
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={selecionados.has(pedido.id)}
                      onChange={() => alternarSelecao(pedido.id)}
                    />
                  </label>
                )}
                <button
                  className="min-h-11 min-w-0 flex-1 text-left"
                  aria-expanded={aberto}
                  aria-label={`${aberto ? 'Fechar' : 'Abrir'} detalhes do pedido ${pedido.code} de ${pedido.clientName}`}
                  onClick={() => setAbertoId(aberto ? null : pedido.id)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">
                        {pedido.code} • {pedido.clientName}
                      </p>
                      <p className="truncate cg-descricao">
                        {pedido.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-black">{reais(pedido.totalCents)}</p>
                      <p className="cg-descricao">
                        {restante > 0 ? `falta pagar ${reais(restante)}` : 'pago'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <SeloStatus
                      pedido={pedido}
                      personalizados={personalizados}
                      simplificado={!equipe}
                    />
                    {equipe && pedido.recovery?.isAbandoned && (
                      <span className="inline-flex items-center rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white">
                        Abandonado
                      </span>
                    )}
                    <span className="cg-descricao">{dataBR(pedido.createdAt)}</span>
                    <span className="ml-auto cg-descricao">{aberto ? '▲' : '▼'}</span>
                  </div>
                  {equipe && pedido.currentStageResponsible && (
                    <p
                      className={`mt-1.5 text-sm break-words ${
                        pedido.needsResponsible ? 'font-bold text-red-700' : 'cg-descricao'
                      }`}
                    >
                      Responsável ({pedido.currentStageResponsible.label}):{' '}
                      {pedido.currentStageResponsible.isValid
                        ? pedido.currentStageResponsible.responsibleName
                        : pedido.currentStageResponsible.responsibleName
                          ? `${pedido.currentStageResponsible.responsibleName} (precisa trocar)`
                          : 'sem responsável'}
                      {pedido.paymentStatus !== 'pago' &&
                        pedido.paymentStageResponsible &&
                        (!pedido.paymentStageResponsible.isValid ||
                          pedido.paymentStageResponsible.responsibleUserId !==
                            pedido.currentStageResponsible.responsibleUserId) &&
                        ` · Pagamento: ${
                          pedido.paymentStageResponsible.isValid
                            ? pedido.paymentStageResponsible.responsibleName
                            : pedido.paymentStageResponsible.responsibleName
                              ? `${pedido.paymentStageResponsible.responsibleName} (precisa trocar)`
                              : 'sem responsável'
                        }`}
                    </p>
                  )}
                </button>
              </div>
              {aberto && (
                <DetalhePedido
                  pedido={pedido}
                  usuario={usuario}
                  personalizados={personalizados}
                  recarregar={recarregar}
                  abrirOrcamento={abrirOrcamento}
                />
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
