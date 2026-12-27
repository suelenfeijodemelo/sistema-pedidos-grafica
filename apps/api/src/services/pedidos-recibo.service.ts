import { AppError, BusinessRuleError, ConflictError, forbidden } from '../http/errors';
import { ehEquipe, temPermissao } from '../domain/permissions';
import {
  eixosDoPedido,
  statusLegadoDosEixos,
  statusPagamentoPorConfirmado,
} from '@cardgraf/regras/status';
import { resumirPagamentos } from '@cardgraf/regras/pagamento';
import {
  assinaturaValida,
  canonicalizarAssinatura,
  codigoConferencia,
  gerarPdfRecibo,
  jsonCanonico,
  mascararDocumento,
  sha256Hex,
  type SnapshotRecibo,
} from '../domain/recibo';
import type { PagamentoRegistro, PedidoRegistro } from '../repositories/orders.repository';
import type { ReciboRegistro } from '../repositories/receipts.repository';
import type { TokenPayload } from '../security/auth';
import {
  itemDto,
  reciboResumoDto,
  type EmailReciboDto,
  type EntregarPedidoDto,
  type NovaVersaoReciboDto,
  type PedidoDto,
  type ReciboResumoDto,
} from '../dto/orders.dto';
import { PedidosBase, agora } from './pedidos-base';

/**
 * Entrega com recibo assinado (Rodada 3B).
 *
 * - Entregar é ato da equipe com `pedidos.alterar_status`; o PATCH
 *   genérico não marca entregue sem recibo (trava em pedidos-status).
 * - A assinatura é vetor validado/canonicalizado/hash; documento do
 *   recebedor só mascarado. Snapshot congelado + PDF determinístico
 *   vão p/ o R2 em chave endereçada por conteúdo ANTES do batch.
 * - Um vigente por pedido + versão/idempotência únicas no banco:
 *   clique duplo com a mesma chave devolve o recibo existente;
 *   corrida com assinaturas diferentes tem um vencedor só e o
 *   perdedor recebe 409 claro, sem v2 nem e-mail duplicado.
 * - Pedido antigo já entregue sem recibo gera retroativo sem
 *   inventar data/recebedor (null = não registrado), signedAt=agora.
 * - Correção é nova versão (motivo + nova assinatura/recebedor,
 *   `pedidos.recibo_gerar`), nunca sobrescreve o PDF assinado.
 * - E-mail automático pela fila externa no mesmo batch; reenvio
 *   manual (`pedidos.recibo_enviar`) é nova linha, sem recibo novo.
 */
export class ReciboPedidoService extends PedidosBase {
  private exigirRecibos() {
    if (!this.receipts) {
      throw new AppError(
        'ARMAZENAMENTO_INDISPONIVEL',
        'O recibo de entrega ainda não está disponível neste ambiente. Fale com a gráfica.',
      );
    }
    return this.receipts;
  }

  /** Entrega/retirada com assinatura (ou retroativo do já entregue). */
  async entregar(
    usuario: TokenPayload,
    id: number,
    dto: EntregarPedidoDto,
  ): Promise<{ order: PedidoDto; receipt: ReciboResumoDto }> {
    if (!ehEquipe(usuario) || !temPermissao(usuario, 'pedidos.alterar_status')) {
      throw forbidden('Você não tem permissão para entregar pedidos.');
    }
    const pedido = await this.buscarAcessivel(usuario, id);
    return this.gerar(usuario, pedido, dto, 'entrega');
  }

  /** Correção: nova versão do recibo, anterior substituída. */
  async novaVersao(
    usuario: TokenPayload,
    id: number,
    dto: NovaVersaoReciboDto,
  ): Promise<{ order: PedidoDto; receipt: ReciboResumoDto }> {
    if (!ehEquipe(usuario) || !temPermissao(usuario, 'pedidos.recibo_gerar')) {
      throw forbidden('Você não tem permissão para gerar/corrigir recibo de entrega.');
    }
    const pedido = await this.buscarAcessivel(usuario, id);
    return this.gerar(usuario, pedido, dto, 'correcao');
  }

  /** Recibo vigente + histórico (cliente dono ou equipe com acesso). */
  async obterRecibo(
    usuario: TokenPayload,
    id: number,
  ): Promise<{ receipt: ReciboResumoDto | null; history: ReciboResumoDto[] }> {
    const pedido = await this.buscarAcessivel(usuario, id);
    this.exigirLeituraRecibo(usuario);
    const historico = await this.exigirRecibos().listarDoPedido(pedido.id);
    const emails = await this.emailsPorRecibo(pedido.id);
    const resumos = historico.map((recibo) =>
      reciboResumoDto(recibo, emails.get(recibo.id) ?? null),
    );
    return {
      receipt: resumos.find((resumo) => resumo.status === 'vigente') ?? null,
      history: resumos,
    };
  }

  /**
   * Download do PDF (vigente ou versão pedida): cliente dono baixa o
   * próprio; equipe precisa de `pedidos.recibo_gerar`. O objeto do
   * R2 é conferido por hash/tamanho antes de sair — divergência é
   * erro claro, nunca arquivo trocado.
   */
  async baixarRecibo(usuario: TokenPayload, id: number, version?: number) {
    const pedido = await this.buscarAcessivel(usuario, id);
    if (ehEquipe(usuario) && !temPermissao(usuario, 'pedidos.recibo_gerar')) {
      throw forbidden('Você não tem permissão para baixar recibo de entrega.');
    }
    const recibos = this.exigirRecibos();
    const recibo =
      version === undefined
        ? await recibos.vigenteDoPedido(pedido.id)
        : await recibos.buscarVersao(pedido.id, version);
    if (!recibo) {
      throw new AppError(
        version === undefined ? 'RECIBO_NAO_ENCONTRADO' : 'RECIBO_VERSAO_NAO_ENCONTRADA',
      );
    }
    if (!recibo.pdfR2Key || !recibo.pdfHash || recibo.pdfSizeBytes === null) {
      throw new AppError('RECIBO_ARQUIVO_AUSENTE');
    }
    const objeto = await this.storage.get(recibo.pdfR2Key).catch(() => null);
    if (!objeto) throw new AppError('RECIBO_ARQUIVO_AUSENTE');
    const bytes = new Uint8Array(await new Response(objeto.body).arrayBuffer());
    if (bytes.length !== recibo.pdfSizeBytes || (await sha256Hex(bytes)) !== recibo.pdfHash) {
      throw new AppError('RECIBO_ARQUIVO_DIVERGENTE');
    }
    return {
      bytes,
      fileName: nomeArquivoRecibo(pedido.code, recibo.version),
      pdfHash: recibo.pdfHash,
      sizeBytes: bytes.length,
    };
  }

  /** Reenvio manual do e-mail do recibo vigente (nova tentativa). */
  async reenviarEmail(
    usuario: TokenPayload,
    id: number,
  ): Promise<{ receipt: ReciboResumoDto; email: EmailReciboDto | null }> {
    if (!ehEquipe(usuario) || !temPermissao(usuario, 'pedidos.recibo_enviar')) {
      throw forbidden('Você não tem permissão para enviar recibo por e-mail.');
    }
    const pedido = await this.buscarAcessivel(usuario, id);
    const recibo = await this.exigirRecibos().vigenteDoPedido(pedido.id);
    if (!recibo) throw new AppError('RECIBO_NAO_ENCONTRADO');
    if (!recibo.pdfR2Key || !recibo.pdfHash || recibo.pdfSizeBytes === null) {
      throw new AppError('RECIBO_ARQUIVO_AUSENTE');
    }
    // Confere o objeto antes de enfileirar: divergência não envia.
    const objeto = await this.storage.get(recibo.pdfR2Key).catch(() => null);
    if (!objeto) throw new AppError('RECIBO_ARQUIVO_AUSENTE');
    const bytes = new Uint8Array(await new Response(objeto.body).arrayBuffer());
    if (bytes.length !== recibo.pdfSizeBytes || (await sha256Hex(bytes)) !== recibo.pdfHash) {
      throw new AppError('RECIBO_ARQUIVO_DIVERGENTE');
    }
    const snapshot = lerSnapshot(recibo);
    const linha = await this.externas?.enfileirarReenvioRecibo({
      orderId: pedido.id,
      code: pedido.code,
      clientName: pedido.clientName,
      clientUserId: (await this.contaClienteDoPedido(pedido))?.id ?? null,
      clientEmail: pedido.clientEmail || null,
      receiptId: recibo.id,
      version: recibo.version,
      pdfHash: recibo.pdfHash,
      pdfR2Key: recibo.pdfR2Key,
      pdfSizeBytes: recibo.pdfSizeBytes,
      fileName: nomeArquivoRecibo(pedido.code, recibo.version),
      deliveredAt: recibo.deliveredAt || null,
      receiverName: recibo.receiverName || null,
      deliveryType: recibo.deliveryType,
      remainingCents: snapshot?.resumoPagamento.remainingCents ?? 0,
    });
    const email: EmailReciboDto | null = linha
      ? {
          status: linha.status,
          reason: linha.lastError,
          destination: linha.destination || null,
          attempts: linha.attempts,
          sentAt: linha.sentAt,
          nextAttemptAt: linha.nextAttemptAt,
        }
      : null;
    return { receipt: reciboResumoDto(recibo, email), email };
  }

  /** Equipe lê resumo/histórico com ver_todos ou recibo_gerar. */
  private exigirLeituraRecibo(usuario: TokenPayload) {
    if (
      ehEquipe(usuario) &&
      !temPermissao(usuario, 'pedidos.ver_todos') &&
      !temPermissao(usuario, 'pedidos.recibo_gerar')
    ) {
      throw forbidden('Você não tem permissão para ver o recibo deste pedido.');
    }
  }

  /** Último e-mail de cada recibo do pedido (payload pina receiptId). */
  private async emailsPorRecibo(orderId: number): Promise<Map<number, EmailReciboDto>> {
    const linhas = (await this.externas?.ultimosEmailsRecibo([orderId])) ?? [];
    const porRecibo = new Map<number, EmailReciboDto>();
    for (const linha of linhas) {
      let receiptId: number | undefined;
      try {
        receiptId = (JSON.parse(linha.payload) as { recibo?: { receiptId?: number } }).recibo
          ?.receiptId;
      } catch {
        receiptId = undefined;
      }
      if (receiptId === undefined || porRecibo.has(receiptId)) continue;
      porRecibo.set(receiptId, {
        status: linha.status,
        reason: linha.lastError,
        destination: linha.destination || null,
        attempts: linha.attempts,
        sentAt: linha.sentAt,
        nextAttemptAt: linha.nextAttemptAt,
      });
    }
    return porRecibo;
  }

  private async gerar(
    usuario: TokenPayload,
    pedido: PedidoRegistro,
    dto: EntregarPedidoDto | NovaVersaoReciboDto,
    modo: 'entrega' | 'correcao',
  ): Promise<{ order: PedidoDto; receipt: ReciboResumoDto }> {
    const recibos = this.exigirRecibos();
    const assinatura = canonicalizarAssinatura(dto.signature);
    if (!assinaturaValida(assinatura)) {
      throw new BusinessRuleError('RECIBO_ASSINATURA_INVALIDA');
    }
    const receiverName = dto.receiverName.trim();
    const receiverDocumentMasked = mascararDocumento(dto.receiverDocument);
    const correctionReason = modo === 'correcao' ? (dto.correctionReason ?? '').trim() : null;
    if (modo === 'correcao' && (!correctionReason || correctionReason.length < 3)) {
      throw new BusinessRuleError('RECIBO_CORRECAO_MOTIVO_OBRIGATORIO');
    }
    if (dto.deliveredAt && new Date(dto.deliveredAt).getTime() > Date.now() + 5 * 60_000) {
      throw new BusinessRuleError(
        'VALIDACAO',
        'A data/hora da entrega não pode estar no futuro. Confira o relógio e tente de novo.',
      );
    }

    // Idempotência escopada por pedido (a chave é única no banco):
    // mesma chave + mesmo payload devolve o recibo já gravado;
    // mesma chave + payload diferente é conflito 409.
    const chaveEscopada = `o${pedido.id}:${dto.idempotencyKey}`;
    const signatureJson = jsonCanonico(assinatura);
    const signatureHash = await sha256Hex(signatureJson);
    const requestHash = await sha256Hex(
      jsonCanonico({
        acao: modo,
        orderId: pedido.id,
        receiverName,
        receiverDocumentMasked,
        // Hash do documento informado (nunca o documento gravado):
        // trocar o documento com a mesma chave é payload diferente.
        receiverDocumentHash: dto.receiverDocument
          ? await sha256Hex(dto.receiverDocument.replace(/[^0-9A-Za-z]/g, '').toUpperCase())
          : null,
        signatureHash,
        deliveredAt: dto.deliveredAt ?? null,
        correctionReason,
      }),
    );
    const repetido = await recibos.buscarPorIdempotencia(chaveEscopada);
    if (repetido) {
      if (repetido.requestHash !== requestHash) {
        throw new ConflictError('RECIBO_IDEMPOTENCIA_CONFLITO');
      }
      return this.resposta(usuario, pedido.id, repetido);
    }

    const eixos = eixosDoPedido(pedido);
    if (eixos.productionStatus === 'cancelado') {
      throw new BusinessRuleError('RECIBO_PEDIDO_CANCELADO');
    }
    const vigente = await recibos.vigenteDoPedido(pedido.id);
    const jaEntregue = eixos.productionStatus === 'entregue';
    if (modo === 'entrega' && vigente) {
      throw new ConflictError('RECIBO_JA_EMITIDO');
    }
    if (modo === 'correcao' && !vigente) {
      throw new AppError(
        'RECIBO_NAO_ENCONTRADO',
        'Este pedido ainda não tem recibo para corrigir. Entregue com recibo primeiro.',
      );
    }
    // Retroativo: já entregue sem recibo. Não inventa data nem
    // recebedor; a assinatura coletada agora é a prova.
    const retroativo = modo === 'entrega' && jaEntregue && !vigente;
    if (!receiverName && !retroativo) {
      throw new BusinessRuleError('RECIBO_RECEBEDOR_OBRIGATORIO');
    }

    const carimbo = agora();
    const signedAt = carimbo;
    const generatedAt = carimbo;
    const deliveredAt =
      modo === 'correcao'
        ? (dto.deliveredAt ?? (vigente!.deliveredAt || null))
        : retroativo
          ? (dto.deliveredAt ?? null)
          : (dto.deliveredAt ?? carimbo);
    const version = vigente ? vigente.version + 1 : 1;

    // Pagamentos: entregar confirma os pendentes, como o fluxo
    // atual fazia ao marcar entregue — de forma idempotente (só
    // pendente -> confirmado, no mesmo batch) e com a mesma trava
    // de permissão de confirmar. Correção/retroativo não mexem em
    // pagamento: o snapshot mostra pendente/falta pagar como está.
    const pagamentosGravados = await this.pagamentosDoPedido(pedido.id);
    const pagamentosAntes = pagamentosGravados ?? this.pagamentosLegados(pedido);
    const confirmarPendentes = modo === 'entrega' && !jaEntregue;
    if (
      confirmarPendentes &&
      pagamentosAntes.some((pagamento) => pagamento.status === 'pendente') &&
      !temPermissao(usuario, 'pedidos.pagamentos_confirmar')
    ) {
      throw forbidden('Você não tem permissão para confirmar pagamentos.');
    }
    const pagamentosDepois: PagamentoRegistro[] = pagamentosAntes.map((pagamento) =>
      confirmarPendentes && pagamento.status === 'pendente'
        ? {
            ...pagamento,
            status: 'confirmado',
            confirmedById: usuario.sub,
            confirmedByName: usuario.name,
            confirmedAt: carimbo,
            updatedAt: carimbo,
          }
        : pagamento,
    );
    const resumo = resumirPagamentos(pagamentosDepois, pedido.totalCents);

    const [itens, retratos, ponto, conta] = await Promise.all([
      this.orders.itensDosPedidos([pedido.id]),
      this.orders.acabamentosDosPedidos?.([pedido.id]) ?? Promise.resolve([]),
      pedido.pickupPointId
        ? this.extras?.config.buscarPontoRetirada(pedido.pickupPointId)
        : undefined,
      this.contaClienteDoPedido(pedido),
    ]);
    const retirada = pedido.deliveryType === 'retirada';
    const pickupPointName = retirada ? pedido.pickupPointName || ponto?.name || null : null;
    const pickupPointAddress = retirada ? ponto?.address || null : null;
    const enderecoEntrega = retirada ? '' : enderecoCompleto(pedido);

    // Eixos depois da entrega: produção entregue; pagamento
    // recalculado só dos confirmados (saldo pendente não bloqueia
    // e nunca consta como pago).
    const paymentStatus = statusPagamentoPorConfirmado({
      totalCents: pedido.totalCents,
      confirmedCents: resumo.confirmedCents,
      pendingCents: resumo.pendingCents,
      statusAtual: eixos.paymentStatus,
    });
    const sinalConfirmado = pedido.totalCents > 0 && resumo.confirmedCents * 2 >= pedido.totalCents;
    const totalConfirmado = pedido.totalCents > 0 && resumo.confirmedCents >= pedido.totalCents;

    const identidade = await this.identidadeAtual();
    const snapshot: SnapshotRecibo = {
      formato: 1,
      loja: {
        nome: identidade.businessName,
        nomeCurto: identidade.shortName,
        instagram: identidade.instagram,
        whatsapp: identidade.whatsapp,
        publicUrl: identidade.publicUrl,
        cidade: identidade.city,
        uf: identidade.state,
        timezone: identidade.timezone,
        legalName: identidade.legalName,
        document: identidade.document,
        address: identidade.address,
      },
      pedido: {
        id: pedido.id,
        code: pedido.code,
        createdAt: pedido.createdAt,
        dueDate: pedido.dueDate,
        productionStatus: 'entregue',
        paymentStatus,
        artOption: pedido.artOption,
      },
      cliente: {
        name: pedido.clientName,
        whatsapp: pedido.whatsapp,
        email: pedido.clientEmail?.trim() || conta?.email || null,
        documentMasked: mascararDocumento(pedido.document),
        address: enderecoCompleto(pedido),
      },
      itens: itens.map((item) => {
        const dtoItem = itemDto(item, retratos);
        return {
          productName: dtoItem.productName,
          variationLabel: dtoItem.variationLabel,
          size: dtoItem.size,
          colors: dtoItem.colors,
          quantity: dtoItem.quantity,
          unitPriceCents: dtoItem.unitPriceCents,
          totalCents: dtoItem.totalCents,
          widthMeters: dtoItem.widthMeters,
          heightMeters: dtoItem.heightMeters,
          areaM2: dtoItem.areaM2,
          pricePerM2Cents: dtoItem.pricePerM2Cents,
          cutExtraPerM2Cents: dtoItem.cutExtraPerM2Cents,
          cutOption: dtoItem.cutOption,
          artFeeCents: dtoItem.artFeeCents,
          baseUnitPriceCents: dtoItem.baseUnitPriceCents,
          priceTierMinQuantity: dtoItem.priceTierMinQuantity,
          priceTierDiscountPercentX100: dtoItem.priceTierDiscountPercentX100,
          priceTierCountedQuantity: dtoItem.priceTierCountedQuantity,
          priceTierDiscountCents: dtoItem.priceTierDiscountCents,
          chargedAreaM2: dtoItem.chargedAreaM2,
          finishes: dtoItem.finishes.map((acabamento) => ({
            name: acabamento.name,
            pricingMode: acabamento.pricingMode,
            priceCents: acabamento.priceCents,
            quantityPerUnit: acabamento.quantityPerUnit,
            totalQuantity: acabamento.totalQuantity,
            chargedAreaM2X10000: acabamento.chargedAreaM2X10000,
            totalCents: acabamento.totalCents,
            additionalDays: acabamento.additionalDays,
            chargedOnce: acabamento.chargedOnce,
          })),
          finishesTotalCents: dtoItem.finishesTotalCents,
        };
      }),
      valores: {
        subtotalCents: pedido.subtotalCents,
        tierDiscountCents: pedido.tierDiscountCents ?? 0,
        globalDiscountCents: pedido.globalDiscountCents ?? pedido.discountCents,
        discountCents: pedido.discountCents,
        finishesTotalCents: pedido.finishesTotalCents ?? 0,
        artFeeCents: pedido.artFeeCents,
        totalCents: pedido.totalCents,
        interestCents: pedido.interestCents,
        amountDueCents: pedido.amountDueCents,
      },
      pagamentos: pagamentosDepois.map((pagamento) => ({
        amountCents: pagamento.amountCents,
        method: pagamento.method,
        installments: pagamento.installments,
        interestCents: pagamento.interestCents,
        status: pagamento.status,
        confirmedAt: pagamento.confirmedAt,
        createdAt: pagamento.createdAt,
      })),
      resumoPagamento: {
        confirmedCents: resumo.confirmedCents,
        pendingCents: resumo.pendingCents,
        reversedCents: resumo.reversedCents,
        remainingCents: resumo.remainingCents,
      },
      entrega: {
        deliveryType: pedido.deliveryType,
        address: enderecoEntrega,
        pickupPointName,
        pickupPointAddress,
        deliveredAt,
        deliveredByName: usuario.name,
        receiverName: receiverName || null,
        receiverDocumentMasked,
        signedAt,
        generatedAt,
        version,
        correctionReason,
        retroativo,
      },
      assinaturaHash: signatureHash,
    };
    const snapshotJson = jsonCanonico(snapshot);
    const snapshotHash = await sha256Hex(snapshotJson);
    const verificationCode = codigoConferencia(snapshotHash);
    const pdf = gerarPdfRecibo(snapshot, assinatura, verificationCode);
    const pdfHash = await sha256Hex(pdf);
    const pdfR2Key = `pedidos/${pedido.id}/recibo/v${version}-${pdfHash}.pdf`;
    const fileName = nomeArquivoRecibo(pedido.code, version);

    // PDF no R2 antes do batch, endereçado por conteúdo: retry com
    // os mesmos dados regrava o mesmo objeto; corrida perdedora
    // deixa no máximo um objeto órfão nunca apontado.
    if (!this.storage.disponivel) throw new AppError('ARMAZENAMENTO_INDISPONIVEL');
    await this.storage.put(
      pdfR2Key,
      pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer,
      'application/pdf',
    );

    const email = this.externas
      ? await this.externas.prepararEmailRecibo({
          orderId: pedido.id,
          code: pedido.code,
          clientName: pedido.clientName,
          clientUserId: conta?.id ?? null,
          clientEmail: pedido.clientEmail || null,
          // Marcador único pinado por subconsulta no batch (id real).
          receiptId: '__RECIBO_ID__' as unknown as number,
          version,
          pdfHash,
          pdfR2Key,
          pdfSizeBytes: pdf.length,
          fileName,
          deliveredAt,
          receiverName: receiverName || null,
          deliveryType: pedido.deliveryType,
          remainingCents: resumo.remainingCents,
        })
      : undefined;

    let gravado: ReciboRegistro;
    try {
      gravado = await recibos.gravar({
        recibo: {
          orderId: pedido.id,
          version,
          status: 'vigente',
          idempotencyKey: chaveEscopada,
          requestHash,
          snapshotJson,
          snapshotHash,
          verificationCode,
          signatureJson,
          signatureHash,
          pdfR2Key,
          pdfHash,
          pdfSizeBytes: pdf.length,
          // Colunas NOT NULL (V23): '' = não registrado (retroativo).
          deliveredAt: deliveredAt ?? '',
          deliveredById: usuario.sub,
          deliveredByName: usuario.name,
          receiverName,
          receiverDocumentMasked,
          deliveryType: pedido.deliveryType,
          pickupPointName,
          pickupPointAddress,
          signedAt,
          generatedAt,
          supersedesId: vigente?.id ?? null,
          correctionReason,
          createdAt: carimbo,
          updatedAt: carimbo,
        },
        alteracoesPedido: {
          productionStatus: 'entregue',
          paymentStatus,
          status: statusLegadoDosEixos('entregue', paymentStatus),
          customStatusId: null,
          deliveredAt,
          deliveredById: usuario.sub,
          deliveredByName: usuario.name,
          receiverName: receiverName || null,
          receiverDocumentMasked,
          paymentConfirmedAt: sinalConfirmado
            ? (pedido.paymentConfirmedAt ?? carimbo)
            : pedido.paymentConfirmedAt,
          paymentConfirmedBy: sinalConfirmado
            ? (pedido.paymentConfirmedBy ?? usuario.name)
            : pedido.paymentConfirmedBy,
          paymentFinalConfirmedAt: totalConfirmado
            ? (pedido.paymentFinalConfirmedAt ?? pedido.paymentConfirmedAt ?? carimbo)
            : pedido.paymentFinalConfirmedAt,
          paymentFinalConfirmedBy: totalConfirmado
            ? (pedido.paymentFinalConfirmedBy ?? usuario.name)
            : pedido.paymentFinalConfirmedBy,
          depositPercent:
            pedido.totalCents > 0
              ? Math.round((resumo.confirmedCents / pedido.totalCents) * 100)
              : pedido.depositPercent,
          abandonedAt: null,
          updatedAt: carimbo,
        },
        pagamentosConfirmar:
          confirmarPendentes && pagamentosGravados !== undefined
            ? pagamentosAntes
                .filter((pagamento) => pagamento.status === 'pendente')
                .map((pagamento) => ({
                  id: pagamento.id,
                  confirmedById: usuario.sub,
                  confirmedByName: usuario.name,
                  confirmedAt: carimbo,
                }))
            : [],
        substituirReciboId: modo === 'correcao' ? vigente!.id : undefined,
        email,
        cancelarEmailsPendentesPrefixo:
          modo === 'correcao' && vigente ? `recibo:${pedido.id}:v${vigente.version}:` : undefined,
        agoraISO: carimbo,
      });
    } catch (erro) {
      // Corrida: outro clique/assinatura venceu. Replay idempotente
      // devolve o vencedor se for a mesma tentativa; senão 409
      // claro — sem v2, sem e-mail duplicado (batch desfez tudo).
      const vencedor = await recibos.buscarPorIdempotencia(chaveEscopada);
      if (vencedor && vencedor.requestHash === requestHash) {
        return this.resposta(usuario, pedido.id, vencedor);
      }
      const vigenteAgora = await recibos.vigenteDoPedido(pedido.id);
      if (vigenteAgora && vigenteAgora.id !== vigente?.id) {
        throw new ConflictError(
          modo === 'correcao' ? 'RECIBO_IDEMPOTENCIA_CONFLITO' : 'RECIBO_JA_EMITIDO',
        );
      }
      throw erro;
    }

    // Avisos depois do batch (falha aqui não desfaz a entrega):
    // sino interno + WhatsApp de status; o e-mail da entrega é só o
    // do recibo (linha já gravada), sem duplicar o genérico.
    const pedidoDepois = (await this.orders.buscarPorId(pedido.id)) ?? pedido;
    if (modo === 'entrega' && !jaEntregue) {
      await this.notifications?.notificarPedido(usuario, pedidoDepois, {
        tipo: 'status_alterado',
        titulo: `Pedido ${pedido.code}: entregue com recibo assinado`,
        mensagem:
          `Recebido por ${receiverName || 'não registrado'}; recibo v${version} ` +
          `(${verificationCode}). Falta pagar: ${resumo.remainingCents > 0 ? 'há saldo pendente no recibo' : 'nada'}.`,
        dedupe: `entrega_recibo:${pedido.id}:v${version}`,
      });
      const dtoDepois = await this.montarUm(pedidoDepois, undefined, usuario);
      await this.externas?.notificarStatusAlterado(dtoDepois, pedido.status, carimbo, undefined, {
        somenteWhatsapp: true,
      });
      await this.emitirWebhook(
        dtoDepois,
        'order.delivered',
        `order.delivered:${pedido.id}:v${version}`,
      );
      await this.emitirWebhook(
        dtoDepois,
        'order.status_changed',
        `order.status_changed:${pedido.id}:entregue:${carimbo}`,
      );
    }
    await this.externas?.agendarProcessamento();
    return this.resposta(usuario, pedido.id, gravado);
  }

  private async resposta(
    usuario: TokenPayload,
    orderId: number,
    recibo: ReciboRegistro,
  ): Promise<{ order: PedidoDto; receipt: ReciboResumoDto }> {
    const pedido = (await this.orders.buscarPorId(orderId))!;
    const [order, emails] = await Promise.all([
      this.montarUm(pedido, undefined, usuario),
      this.emailsPorRecibo(orderId),
    ]);
    return { order, receipt: reciboResumoDto(recibo, emails.get(recibo.id) ?? null) };
  }
}

/** Nome do anexo/download, sanitizado: recibo-<code>-v<n>.pdf. */
export function nomeArquivoRecibo(code: string, version: number): string {
  const limpo = code.replace(/[^A-Za-z0-9._-]/g, '-');
  return `recibo-${limpo}-v${version}.pdf`;
}

function enderecoCompleto(pedido: PedidoRegistro): string {
  const partes = [
    pedido.address,
    pedido.addressNumber ? `nº ${pedido.addressNumber}` : '',
    pedido.addressReference,
    pedido.cep ? `CEP ${pedido.cep}` : '',
  ].filter(Boolean);
  return partes.join(', ');
}

function lerSnapshot(recibo: ReciboRegistro): SnapshotRecibo | null {
  try {
    return JSON.parse(recibo.snapshotJson) as SnapshotRecibo;
  } catch {
    return null;
  }
}
