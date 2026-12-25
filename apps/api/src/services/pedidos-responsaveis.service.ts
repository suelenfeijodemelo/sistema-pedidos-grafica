import { AppError, BusinessRuleError, forbidden } from '../http/errors';
import { ehFuncionario, temPermissao } from '../domain/permissions';
import {
  eixosDoPedido,
  ehEtapaResponsavelPedido,
  etapaResponsavelDaProducao,
  rotuloEtapaResponsavel,
} from '@cardgraf/regras/status';
import type { TokenPayload } from '../security/auth';
import type {
  AtribuirResponsavelDto,
  ResponsaveisPedidoDto,
} from '../dto/orders.dto';
import { PedidosBase, agora } from './pedidos-base';

/**
 * Responsáveis por etapa (Fase 1, Rodada 7): pessoa específica por
 * etapa interna, visível só para a equipe. Qualquer funcionário
 * (admin/atendente/designer) pode assumir, atribuir, trocar e remover;
 * cliente/visitante não vê nem altera. Falta de responsável nunca
 * trava status/pedido — só aparece como aviso p/ a equipe.
 */
export class ResponsaveisPedidoService extends PedidosBase {
  private exigirEquipe(usuario: TokenPayload): void {
    if (!temPermissao(usuario, 'pedidos.responsaveis')) {
      throw forbidden('Só a equipe da CardGraf vê e altera os responsáveis do pedido.');
    }
  }

  async listarResponsaveis(
    usuario: TokenPayload,
    id: number,
  ): Promise<ResponsaveisPedidoDto> {
    this.exigirEquipe(usuario);
    const pedido = await this.buscarAcessivel(usuario, id);
    const [resumidos, historico, employees] = await Promise.all([
      this.responsaveisResumidos([pedido]),
      this.orders.historicoResponsaveis?.(id) ?? Promise.resolve([]),
      this.funcionariosResponsaveis(),
    ]);
    return {
      orderId: pedido.id,
      currentStage: etapaResponsavelDaProducao(eixosDoPedido(pedido).productionStatus),
      assignments: resumidos.get(pedido.id) ?? [],
      history: this.historicoResponsavelDto(historico),
      employees,
    };
  }

  async atribuirResponsavel(
    usuario: TokenPayload,
    id: number,
    etapa: string,
    dto: AtribuirResponsavelDto,
  ): Promise<{ order: Awaited<ReturnType<PedidosBase['montarUm']>>; responsaveis: ResponsaveisPedidoDto }> {
    this.exigirEquipe(usuario);
    if (!ehEtapaResponsavelPedido(etapa)) throw new AppError('RESPONSAVEL_ETAPA_INVALIDA');
    const pedido = await this.buscarAcessivel(usuario, id);
    const eixos = eixosDoPedido(pedido);
    // Cancelado não tem responsável atual: dá p/ remover/limpar, mas
    // não atribuir uma nova pessoa a um pedido encerrado.
    if (eixos.productionStatus === 'cancelado' && dto.responsibleUserId !== null) {
      throw new BusinessRuleError(
        'PEDIDO_ENCERRADO',
        'Este pedido está cancelado e não recebe novo responsável. O histórico continua guardado.',
      );
    }
    if (!this.orders.atribuirResponsavel || !this.orders.responsaveisDosPedidos) {
      throw new AppError('ERRO_INTERNO');
    }
    const atuais = await this.orders.responsaveisDosPedidos([id]);
    const atual = atuais.find((a) => a.stage === etapa);
    const novoId = dto.responsibleUserId;

    // Sem mudança real (mesma pessoa válida, ou remover quem já não
    // está): devolve o estado atual sem inventar histórico/sininho.
    // Atribuição inválida (conta excluída/rebaixada) removida conta
    // como mudança e fica registrada.
    if (novoId === null) {
      const jaSemResponsavel =
        !atual || (atual.responsibleUserId === null && !atual.responsibleName);
      if (jaSemResponsavel) {
        return {
          order: await this.montarUm(pedido, undefined, usuario),
          responsaveis: await this.listarResponsaveis(usuario, id),
        };
      }
    } else if (atual?.responsibleUserId === novoId) {
      const existente = await this.extras?.users.buscarPorId(novoId);
      if (existente && ehFuncionario(existente.role)) {
        return {
          order: await this.montarUm(pedido, undefined, usuario),
          responsaveis: await this.listarResponsaveis(usuario, id),
        };
      }
    }

    let novoNome = '';
    let novoPapel = '';
    if (novoId !== null) {
      const alvo = await this.extras?.users.buscarPorId(novoId);
      if (!alvo || !ehFuncionario(alvo.role)) throw new AppError('RESPONSAVEL_INVALIDO');
      novoNome = alvo.name;
      novoPapel = alvo.role;
    }
    const tinhaResponsavel = Boolean(atual?.responsibleUserId || atual?.responsibleName);
    const action =
      novoId === null
        ? 'remocao'
        : novoId === usuario.sub && atual?.responsibleUserId !== usuario.sub
          ? 'assumiu'
          : tinhaResponsavel
            ? 'troca'
            : 'atribuicao';
    const gravada = await this.orders.atribuirResponsavel({
      orderId: id,
      stage: etapa,
      responsibleUserId: novoId,
      responsibleName: novoNome,
      responsibleRole: novoPapel,
      previousUserId: atual?.responsibleUserId ?? null,
      previousName: atual?.responsibleName ?? '',
      previousRole: atual?.responsibleRole ?? '',
      assignedById: usuario.sub,
      assignedByName: usuario.name,
      action,
      isCurrent: 1,
      createdAt: agora(),
      endedAt: null,
    });
    // Sininho interno só p/ a nova pessoa (sem e-mail/WhatsApp e sem
    // autonotificar quem assumiu). Falha aqui não desfaz a troca.
    if (novoId !== null) {
      await this.notifications?.notificarResponsavel(usuario, novoId, pedido, {
        tipo: 'responsavel_etapa',
        titulo: `Você é responsável: ${pedido.code}`,
        mensagem: `${usuario.name} colocou você como responsável pela etapa ${rotuloEtapaResponsavel(etapa)} do pedido ${pedido.code} (${pedido.clientName}).`,
        dedupe: `responsavel_etapa:${gravada.id}`,
      });
    }
    return {
      order: await this.montarUm(pedido, undefined, usuario),
      responsaveis: await this.listarResponsaveis(usuario, id),
    };
  }
}
