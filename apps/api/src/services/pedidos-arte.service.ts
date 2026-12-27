import { BusinessRuleError, forbidden, notFound } from '../http/errors';
import { ehEquipe, podeAprovarArte, temPermissao } from '../domain/permissions';
import {
  VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS,
  somarArteItensCentavos,
  dataPrevistaEntrega,
  montarDuasEntradas,
  resumirPagamentos,
} from '@cardgraf/regras/pagamento';
import {
  eixosDoPedido,
  statusLegadoDosEixos,
  statusPagamentoPorConfirmado,
  type StatusProducao,
} from '@cardgraf/regras/status';
import { AVISO_PRAZO_PRODUCAO } from '../domain/rodape';
import { rotuloStatus } from '../domain/notifications';
import type { TokenPayload } from '../security/auth';
import { arquivoDto, type PedidoDto, type TipoArquivoPedido } from '../dto/orders.dto';
import { PedidosBase, agora } from './pedidos-base';

/** Arte e arquivos do pedido (Passo 12, Rodada 2): aprovar arte só com layout, contratar criação sem marcar pago e anexos (layout/produção/comprovante) — corpos movidos na íntegra, sem mudar comportamento. */
export class ArtePedidoService extends PedidosBase {
  /**
   * Aprova a arte só com layout anexado; registra quem aprovou e quando.
   * O pedido vai para 'arte_aprovada' (etapa própria do fluxo, antes da
   * produção) e é aqui que o prazo de entrega nasce: dias ÚTEIS de
   * produção (productionDays do pedido, padrão 7) a partir da aprovação.
   * Reaprovar mantém a aprovação e o prazo originais.
   */
  /**
   * Aprova a arte só com layout anexado; registra quem aprovou e quando.
   * O pedido vai para 'arte_aprovada' (etapa própria do fluxo, antes da
   * produção). O prazo de produção só conta com arte aprovada E
   * pagamento confirmado: aprovar com o sinal mínimo registrado
   * confirma o pagamento; sem sinal, o prazo fica aguardando a
   * confirmação (sem data enganosa). Reaprovar mantém os originais.
   */
  async aprovarArte(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    if (!temPermissao(usuario, 'pedidos.aprovar_arte')) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    this.exigirPedidoAberto(pedido, 'ter a arte aprovada de novo');
    const temLayout = await this.orders.temArquivoDoTipo(id, 'layout_aprovacao');
    if (!podeAprovarArte(temLayout)) {
      throw new BusinessRuleError('ARTE_SEM_LAYOUT');
    }
    const aprovadoEm = pedido.approvedAt ?? agora();
    // Aprovar a arte é ato da equipe: confirma pagamentos pendentes
    // até o sinal mínimo. Sem 50% confirmado, prazo não conta.
    const pagamentosAprovacao = await this.pagamentosDoPedido(id);
    if (
      pagamentosAprovacao?.some((pagamento) => pagamento.status === 'pendente') &&
      !temPermissao(usuario, 'pedidos.pagamentos_confirmar')
    ) {
      throw forbidden('Você não tem permissão para confirmar pagamentos.');
    }
    if (pagamentosAprovacao) {
      let confirmado = resumirPagamentos(pagamentosAprovacao, pedido.totalCents).confirmedCents;
      for (const pagamento of pagamentosAprovacao) {
        if (confirmado * 2 >= pedido.totalCents) break;
        if (pagamento.status !== 'pendente') continue;
        const carimbo = agora();
        await this.orders.atualizarPagamento?.(pagamento.id, {
          status: 'confirmado',
          confirmedById: usuario.sub,
          confirmedByName: usuario.name,
          confirmedAt: carimbo,
          updatedAt: carimbo,
        });
        pagamento.status = 'confirmado';
        confirmado += pagamento.amountCents;
      }
    }
    const resumoAprovacao = this.resumoDosPagamentos(pedido, pagamentosAprovacao);
    const sinalMinimo =
      pedido.totalCents > 0 && resumoAprovacao.confirmedCents * 2 >= pedido.totalCents;
    const confirmadoEm = sinalMinimo ? (pedido.paymentConfirmedAt ?? agora()) : null;
    const contando = Boolean(confirmadoEm);
    const prazo = !contando
      ? null
      : pedido.approvedAt && pedido.dueDate && pedido.paymentConfirmedAt
        ? pedido.dueDate
        : dataPrevistaEntrega(
            pedido.productionDays ?? 7,
            new Date(
              Math.max(
                new Date(aprovadoEm).getTime(),
                new Date(confirmadoEm ?? aprovadoEm).getTime(),
              ),
            ),
            await this.fusoAtual(),
          );
    const eixosAprovacao = eixosDoPedido(pedido);
    const pagamentoAprovacao = statusPagamentoPorConfirmado({
      totalCents: pedido.totalCents,
      confirmedCents: resumoAprovacao.confirmedCents,
      pendingCents: resumoAprovacao.pendingCents,
      statusAtual: eixosAprovacao.paymentStatus,
    });
    const atualizado = await this.orders.atualizar(id, {
      status: 'arte_aprovada',
      productionStatus: 'arte_aprovada',
      paymentStatus: pagamentoAprovacao,
      customStatusId: null,
      approvedBy: pedido.approvedBy ?? usuario.name,
      approvedAt: aprovadoEm,
      paymentConfirmedAt: confirmadoEm,
      paymentConfirmedBy: confirmadoEm ? (pedido.paymentConfirmedBy ?? usuario.name) : null,
      paymentFinalConfirmedAt:
        resumoAprovacao.confirmedCents >= pedido.totalCents
          ? (pedido.paymentFinalConfirmedAt ?? confirmadoEm)
          : null,
      paymentFinalConfirmedBy:
        resumoAprovacao.confirmedCents >= pedido.totalCents
          ? (pedido.paymentFinalConfirmedBy ?? usuario.name)
          : null,
      dueDate: prazo,
      updatedAt: agora(),
    });
    await this.notifications?.notificarPedido(usuario, atualizado!, {
      tipo: 'arte_aprovada',
      titulo: `Arte aprovada: ${atualizado!.code}`,
      mensagem: contando
        ? `Arte aprovada por ${usuario.name} e pagamento confirmado. O prazo de produção começou a contar: previsão para ${prazo}.`
        : `Arte aprovada por ${usuario.name}. ${AVISO_PRAZO_PRODUCAO} Falta confirmar o pagamento (mínimo de 50%).`,
      dedupe: `arte_aprovada:${id}:${atualizado!.approvedAt}`,
    });
    const dtoAprovado = await this.montarUm(atualizado!, undefined, usuario);
    if (eixosAprovacao.productionStatus !== 'arte_aprovada' || pedido.customStatusId !== null) {
      await this.externas?.notificarStatusAlterado(
        dtoAprovado,
        pedido.status,
        atualizado!.updatedAt,
        `Arte aprovada · ${rotuloStatus(pagamentoAprovacao)}`,
      );
      await this.emitirWebhook(
        dtoAprovado,
        'order.status_changed',
        `order.status_changed:${id}:arte_aprovada:${atualizado!.updatedAt}`,
        { previousProductionStatus: eixosAprovacao.productionStatus },
      );
      if (confirmadoEm && !pedido.paymentConfirmedAt) {
        await this.emitirWebhook(
          dtoAprovado,
          'order.payment_confirmed',
          `order.payment_confirmed:${id}:arte:${atualizado!.updatedAt}`,
        );
      }
    }
    return dtoAprovado;
  }

  async anexarArquivo(usuario: TokenPayload, id: number, kind: TipoArquivoPedido, arquivo: File) {
    // Cliente envia a arte (layout) e o comprovante do próprio pedido;
    // arquivo de produção continua sendo só da equipe.
    if (ehEquipe(usuario) && !temPermissao(usuario, 'pedidos.arquivos_enviar')) throw forbidden();
    if (!ehEquipe(usuario) && kind === 'producao') throw forbidden();
    const pedidoArquivo = await this.buscarAcessivel(usuario, id);
    if (arquivo.size > 25 * 1024 * 1024) {
      throw new BusinessRuleError(
        'CORPO_MUITO_GRANDE',
        'Arquivo maior que 25 MB. Envie uma versão menor ou fale com a gráfica.',
      );
    }
    const chave = `pedidos/${id}/${kind}-${crypto.randomUUID()}-${arquivo.name}`;
    await this.storage.put(chave, arquivo.stream(), arquivo.type || 'application/octet-stream');
    const registro = await this.orders.registrarArquivo({
      orderId: id,
      kind,
      r2Key: chave,
      fileName: arquivo.name,
      contentType: arquivo.type || 'application/octet-stream',
      sizeBytes: arquivo.size,
      uploadedBy: usuario.name,
      createdAt: agora(),
    });
    await this.notifications?.notificarPedido(usuario, pedidoArquivo, {
      tipo: kind === 'comprovante' ? 'pagamento' : 'arquivo',
      titulo:
        kind === 'layout_aprovacao'
          ? `Layout da arte enviado: ${pedidoArquivo.code}`
          : kind === 'comprovante'
            ? `Comprovante enviado: ${pedidoArquivo.code}`
            : `Arquivo enviado: ${pedidoArquivo.code}`,
      mensagem: `${arquivo.name} foi anexado ao pedido.`,
      dedupe: `arquivo:${registro.id}`,
    });
    return arquivoDto(registro);
  }

  async baixarArquivo(usuario: TokenPayload, id: number, fileId: number) {
    if (ehEquipe(usuario) && !temPermissao(usuario, 'pedidos.arquivos_baixar')) throw forbidden();
    await this.buscarAcessivel(usuario, id);
    const arquivo = await this.orders.buscarArquivo(id, fileId);
    if (!arquivo) throw notFound('Arquivo');
    const objeto = await this.storage.get(arquivo.r2Key);
    if (!objeto) throw notFound('Arquivo');
    return { ...objeto, contentType: arquivo.contentType, fileName: arquivo.fileName };
  }

  async excluirArquivo(usuario: TokenPayload, id: number, fileId: number): Promise<void> {
    if (!temPermissao(usuario, 'pedidos.arquivos_excluir')) throw forbidden();
    await this.buscarAcessivel(usuario, id);
    const arquivo = await this.orders.buscarArquivo(id, fileId);
    if (!arquivo) throw notFound('Arquivo');
    await this.storage.delete(arquivo.r2Key);
    await this.orders.excluirArquivo(fileId);
  }

  /**
   * Contratar criação de arte num pedido já criado, uma única vez.
   * Valor de cada produto (painel da adm; 0 = grátis), uma vez por item
   * do pedido. Já contratada — inclusive grátis, total 0 — não cobra de
   * novo: quem distingue é artOption, não o valor.
   */
  async contratarArte(usuario: TokenPayload, id: number): Promise<PedidoDto> {
    if (ehEquipe(usuario) && !temPermissao(usuario, 'pedidos.editar')) throw forbidden();
    const pedido = await this.buscarAcessivel(usuario, id);
    this.exigirPedidoAberto(pedido, 'contratar criação de arte');
    if (pedido.artOption === 'contratar' || pedido.artFeeCents > 0) return this.montarUm(pedido, undefined, usuario);
    const itens = await this.orders.itensDosPedidos([id]);
    const idsProdutos = [...new Set(itens.map((i) => i.productId).filter((v) => v != null))];
    const produtos = idsProdutos.length ? await this.products.buscarPorIds(idsProdutos) : [];
    const artePorProduto = new Map(
      produtos.map((produto) => [
        produto.id,
        produto.artFeeCents ?? VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS,
      ]),
    );
    const retratos = itens.map((item) => ({
      id: item.id,
      // Produto excluído depois: sem valor atual, vale o padrão antigo.
      artFeeCents:
        item.productId != null
          ? (artePorProduto.get(item.productId) ?? VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS)
          : VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS,
    }));
    const artFeeCents = somarArteItensCentavos(retratos.map((item) => item.artFeeCents));
    const totalCents = pedido.totalCents + artFeeCents;
    // Passo 7: contratar a arte NÃO é pagamento. A 1ª entrada (o que já
    // foi pago) fica exatamente como estava — nunca recalculada a partir
    // de 'pago'/'pago_50' sobre o total novo, o que marcava a arte como
    // paga sem pagamento. A arte entra inteira no falta pagar
    // (total novo − pagamentos confirmados),
    // sem somar em nenhuma entrada/pagamento. Por isso a opção
    // travada deixa de valer e o pedido volta ao modo manual ('').
    const entradas = montarDuasEntradas({
      totalCents,
      paidOption: '',
      entry1AmountCents: pedido.entry1AmountCents,
      entry2AmountCents: pedido.entry2AmountCents,
      entry1Method: pedido.entry1Method || 'Pix',
      entry2Method: pedido.entry2Method || pedido.entry1Method || 'Pix',
      entry1Installments: pedido.entry1Installments,
      entry2Installments: pedido.entry2Installments,
    });
    // Contratar a criação (também em pedido já criado) leva o pedido a
    // "Pedido em verificação" — etapa 4 do fluxo com arte, independente
    // do valor pago. Pedido já com arte aprovada não volta de etapa.
    const eixosArte = eixosDoPedido(pedido);
    const novaProducao: StatusProducao = pedido.approvedAt
      ? eixosArte.productionStatus
      : 'pedido_em_verificacao';
    // Pagamento recalculado sobre o total novo, sem marcar a arte como
    // paga: pago 50% pode virar pendente se a entrada ficou abaixo do
    // sinal do total novo; pago pode virar pago 50%.
    const pagamentosArte = await this.pagamentosDoPedido(id);
    const resumoArte = this.resumoDosPagamentos(pedido, pagamentosArte, totalCents);
    const novoPagamento = statusPagamentoPorConfirmado({
      totalCents,
      confirmedCents: resumoArte.confirmedCents,
      pendingCents: resumoArte.pendingCents,
      manualZeradoPendente: true,
    });
    const novoStatus = pedido.approvedAt
      ? statusLegadoDosEixos(novaProducao, novoPagamento)
      : 'pedido_em_verificacao';
    const atualizado = await this.orders.atualizar(id, {
      totalCents,
      status: novoStatus,
      productionStatus: novaProducao,
      paymentStatus: novoPagamento,
      customStatusId: pedido.approvedAt ? pedido.customStatusId : null,
      artOption: 'contratar',
      paidOption: '',
      artFeeCents,
      entry1AmountCents: entradas.entry1.amountCents,
      entry1Method: entradas.entry1.method,
      entry1InterestCents: entradas.entry1.interestCents,
      entry2AmountCents: entradas.entry2.amountCents,
      entry2Method: entradas.entry2.method,
      entry2InterestCents: entradas.entry2.interestCents,
      interestCents: entradas.interestCents,
      amountDueCents: entradas.amountDueCents,
      depositPercent:
        totalCents > 0 ? Math.round((resumoArte.confirmedCents / totalCents) * 100) : 0,
      // Carimbos acompanham a soma confirmada sobre o total novo.
      paymentConfirmedAt:
        resumoArte.confirmedCents * 2 >= totalCents ? pedido.paymentConfirmedAt : null,
      paymentConfirmedBy:
        resumoArte.confirmedCents * 2 >= totalCents ? pedido.paymentConfirmedBy : null,
      paymentFinalConfirmedAt:
        resumoArte.confirmedCents >= totalCents ? pedido.paymentFinalConfirmedAt : null,
      paymentFinalConfirmedBy:
        resumoArte.confirmedCents >= totalCents ? pedido.paymentFinalConfirmedBy : null,
      dueDate: resumoArte.confirmedCents * 2 >= totalCents ? pedido.dueDate : null,
      updatedAt: agora(),
    });
    await this.orders.atualizarArteItens?.(retratos);
    const criadoEmBruto = new Date(pedido.createdAt);
    const criadoEm = Number.isNaN(criadoEmBruto.getTime()) ? new Date() : criadoEmBruto;
    if (novoStatus === 'pedido_em_verificacao') {
      await this.notifications?.notificarPedido(usuario, atualizado!, {
        tipo: 'pedido_em_verificacao',
        titulo: `Pedido em verificação: ${atualizado!.code}`,
        mensagem: `Criação de arte contratada: o pedido entra em verificação (independente do valor pago); o designer entra em contato até ${dataPrevistaEntrega(1, criadoEm, await this.fusoAtual())} (1 dia útil) e a arte fica para aprovação até ${dataPrevistaEntrega(4, criadoEm, await this.fusoAtual())} (4 dias úteis).`,
        dedupe: `pedido_em_verificacao:${id}:arte`,
      });
    }
    const dtoContratado = await this.montarUm(atualizado!, undefined, usuario);
    if (novaProducao !== eixosArte.productionStatus || novoPagamento !== eixosArte.paymentStatus) {
      await this.externas?.notificarStatusAlterado(
        dtoContratado,
        pedido.status,
        atualizado!.updatedAt,
        `${rotuloStatus(novaProducao)} · ${rotuloStatus(novoPagamento)}`,
      );
      await this.emitirWebhook(
        dtoContratado,
        'order.status_changed',
        `order.status_changed:${id}:arte-contratada:${atualizado!.updatedAt}`,
        {
          previousProductionStatus: eixosArte.productionStatus,
          previousPaymentStatus: eixosArte.paymentStatus,
        },
      );
    }
    return dtoContratado;
  }
}
