import {
  bytesParaBase64,
  gerarPdfOrcamento,
  mensagemPedidoRegistrado,
  mensagemStatusAlterado,
  type MensagemExterna,
  type PedidoExterno,
} from '../domain/notificacoes-externas';
import { normalizarWhatsappBr } from '../domain/whatsapp';
import type { ConfigRepository } from '../repositories/config.repository';
import type {
  ExternalNotificationsRepository,
  NotificacaoExternaRegistro,
} from '../repositories/external-notifications.repository';
import type { UsersRepository } from '../repositories/users.repository';
import type { EmailService } from './email.service';
import type { WhatsappCodigoService } from './whatsapp-codigo.service';

/**
 * Notificações externas ao cliente: e-mail (Brevo, já ativo) e WhatsApp
 * (WAHA, quando conectado) — pedido registrado (com orçamento em PDF) e
 * cada atualização de status. Pedido da dona, manual §31.
 *
 * Garantias:
 * - falha aqui NUNCA derruba criar/atualizar pedido (tudo em try/catch);
 * - anti-duplicação por evento: dedupe_key único na fila (V11) — retry
 *   do mesmo evento não reenvia;
 * - canal inativo/sem destinatário válido/sem consentimento/desligado
 *   no Personalizar vira linha 'nao_enviado' com o motivo (log honesto,
 *   nada de fingir envio);
 * - retry leve: tentativa imediata + fila 'pendente' com backoff,
 *   processada de forma oportunista nos próximos eventos de pedido e
 *   pelo Cron Trigger a cada 30 min (Passo 9; 48 invocações/dia,
 *   folgado na cota gratuita — no dev os canais seguem desligados e
 *   pendente vira 'nao_enviado' sem enviar nada real);
 * - envio fora do caminho da resposta (Passo 9): com ctx.waitUntil
 *   do Worker, registrar/atualizar pedido responde sem esperar
 *   e-mail/WhatsApp; sem waitUntil (local/testes), aguarda inline
 *   como antes;
 * - teto do Brevo gratuito (300 e-mails/dia, contando códigos): a
 *   partir de 290 enviados no dia, o restante espera o dia seguinte.
 */

const MAX_TENTATIVAS = 5;
const TETO_EMAILS_DIA = 290;
const agora = () => new Date().toISOString();
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface PayloadExterno {
  mensagem: MensagemExterna;
  /** Retrato p/ regenerar o PDF no retry (só pedido registrado). */
  pedido?: PedidoExterno;
  comPdf?: boolean;
  /** Recuperação (4.6): ciclo e destinatário p/ revalidar antes de enviar. */
  recuperacao?: { cycleStartedAt: string; recipientUserId: number };
}

export interface PedidoRecuperacaoExterno {
  orderId: number;
  code: string;
  clientName: string;
  cycleStartedAt: string;
  recipientUserId: number;
  email: string | null;
  whatsapp: string | null;
  mensagem: MensagemExterna;
}

export type ResultadoValidacaoRecuperacao =
  | { acao: 'enviar'; destinoAtualizado?: string }
  | { acao: 'adiar'; proximoEm: string; motivo: string }
  | { acao: 'nao_enviado'; motivo: string };

export type ValidadorRecuperacao = (
  linha: NotificacaoExternaRegistro,
  cycleStartedAt: string,
) => Promise<ResultadoValidacaoRecuperacao>;

interface Destinatario {
  userId: number | null;
  email: string | null;
  whatsapp: string | null;
  /** Motivo p/ não enviar (null = pode enviar). */
  bloqueio: string | null;
}

export class NotificacoesExternasService {
  constructor(
    private fila: ExternalNotificationsRepository,
    private email: EmailService,
    private whatsapp: WhatsappCodigoService,
    private config?: ConfigRepository,
    private users?: UsersRepository,
    /**
     * Passo 9: agenda a tarefa para depois da resposta
     * (ctx.waitUntil no Worker). Ausente no local/testes = inline.
     */
    private agendarPosResposta?: (tarefa: Promise<void>) => void,
  ) {}

  private validadorRecuperacao?: ValidadorRecuperacao;

  /** Liga a revalidação da recuperação (evita dependência circular). */
  definirValidadorRecuperacao(validador: ValidadorRecuperacao) {
    this.validadorRecuperacao = validador;
  }

  /** Últimas mensagens de recuperação p/ o detalhe da equipe. */
  async ultimasRecuperacao(orderIds: number[]) {
    return (await this.fila.ultimasRecuperacao?.(orderIds)) ?? [];
  }

  /**
   * Roda o aviso sem travar a resposta quando há waitUntil: a tarefa
   * continua em segundo plano com a garantia do Worker de terminar.
   * Se agendar falhar, volta ao caminho inline — aviso não se perde
   * por causa do agendamento.
   */
  private async despachar(tarefa: () => Promise<void>): Promise<void> {
    const promessa = tarefa();
    if (this.agendarPosResposta) {
      try {
        this.agendarPosResposta(promessa);
        return;
      } catch {
        // cai para o await abaixo
      }
    }
    await promessa;
  }

  /** Pedido registrado: e-mail com PDF anexo + aviso no WhatsApp. */
  async notificarPedidoRegistrado(pedido: PedidoExterno): Promise<void> {
    return this.despachar(async () => {
      try {
        const mensagem = mensagemPedidoRegistrado(pedido);
        await this.enfileirar(pedido, 'pedido_registrado', `pedido_registrado:${pedido.id}`, {
          mensagem,
          pedido,
          comPdf: true,
        });
        await this.processarPendentes();
      } catch (erro) {
        console.error('Falha na notificação externa de pedido registrado', pedido.code, erro);
      }
    });
  }

  /** Cada atualização de status avisa o cliente nos dois canais. */
  async notificarStatusAlterado(
    pedido: PedidoExterno,
    statusAnterior: string,
    carimbo: string,
    rotuloNovo?: string,
  ): Promise<void> {
    return this.despachar(async () => {
      try {
        const mensagem = mensagemStatusAlterado(pedido, statusAnterior, rotuloNovo);
        await this.enfileirar(
          pedido,
          'status_alterado',
          `status:${pedido.id}:${pedido.customStatusId ? `custom:${pedido.customStatusId}` : `${pedido.productionStatus ?? pedido.status}:${pedido.paymentStatus ?? ''}`}:${carimbo}`,
          { mensagem },
        );
        await this.processarPendentes();
      } catch (erro) {
        console.error('Falha na notificação externa de status', pedido.code, erro);
      }
    });
  }

  /**
   * Recuperação (4.6): UM canal por ciclo — WhatsApp se o WAHA do
   * sistema estiver ativo e houver número, senão e-mail Brevo. Sem
   * canal viável, registra uma linha 'nao_enviado' com o motivo (o
   * ciclo é consumido sem fingir envio). Dedupe pedido+ciclo+canal.
   */
  async enfileirarRecuperacao(dados: PedidoRecuperacaoExterno): Promise<boolean> {
    const ativos = await this.canaisAtivos();
    const whatsappViavel = Boolean(ativos.whatsapp && this.whatsapp.configurado && dados.whatsapp);
    const emailViavel = Boolean(ativos.email && this.email.configurado && dados.email);
    let channel: 'email' | 'whatsapp';
    let destination = '';
    let motivo: string | null = null;
    if (whatsappViavel) {
      channel = 'whatsapp';
      destination = dados.whatsapp!;
    } else if (emailViavel) {
      channel = 'email';
      destination = dados.email!;
    } else if (dados.whatsapp) {
      channel = 'whatsapp';
      destination = dados.whatsapp;
      motivo = !ativos.whatsapp ? 'DESLIGADO_NO_PERSONALIZAR' : 'WHATSAPP_NAO_CONFIGURADO';
    } else if (dados.email) {
      channel = 'email';
      destination = dados.email;
      motivo = !ativos.email ? 'DESLIGADO_NO_PERSONALIZAR' : 'EMAIL_NAO_CONFIGURADO';
    } else {
      channel = 'email';
      motivo = 'SEM_CANAL_VALIDO';
    }
    const linha = await this.fila.reservar({
      orderId: dados.orderId,
      channel,
      eventType: 'recuperacao_pagamento',
      dedupeKey: `recuperacao:${dados.orderId}:${dados.cycleStartedAt}:${channel}`,
      recipientUserId: dados.recipientUserId,
      destination,
      status: motivo ? 'nao_enviado' : 'pendente',
      attempts: 0,
      lastError: motivo,
      nextAttemptAt: motivo ? null : agora(),
      payload: JSON.stringify({
        mensagem: dados.mensagem,
        recuperacao: {
          cycleStartedAt: dados.cycleStartedAt,
          recipientUserId: dados.recipientUserId,
        },
      } satisfies PayloadExterno),
      createdAt: agora(),
      updatedAt: agora(),
      sentAt: null,
    });
    return linha !== null;
  }

  /** Interruptores do Personalizar (JSON da aparência; ausente = ligado). */
  /** Interruptores atuais (recuperação revalida antes de enviar). */
  async canaisRecuperacaoAtivos() {
    return this.canaisAtivos();
  }

  private async canaisAtivos(): Promise<{ email: boolean; whatsapp: boolean }> {
    try {
      const bruto = await this.config?.lerConfig('aparencia_fase2');
      if (!bruto) return { email: true, whatsapp: true };
      const salva = JSON.parse(bruto) as Record<string, unknown>;
      return {
        email: salva.notificacoesEmailAtivas !== false,
        whatsapp: salva.notificacoesWhatsappAtivas !== false,
      };
    } catch {
      return { email: true, whatsapp: true };
    }
  }

  /**
   * Quem recebe: só o cliente do pedido. Com conta, exige e-mail
   * verificado p/ e-mail e aceite LGPD registrado; sem conta (equipe
   * registrou), o WhatsApp informado no pedido é o contato transacional
   * e não há e-mail na ficha. Equipe nunca recebe cópia.
   */
  private async destinatario(pedido: PedidoExterno): Promise<Destinatario> {
    const conta = pedido.clientUserId
      ? await this.users?.buscarPorId(pedido.clientUserId)
      : undefined;
    if (conta) {
      const email =
        conta.email && conta.emailVerifiedAt && EMAIL_VALIDO.test(conta.email) ? conta.email : null;
      return {
        userId: conta.id,
        email,
        whatsapp: normalizarWhatsappBr(conta.whatsapp || pedido.whatsapp),
        bloqueio: conta.lgpdAcceptedAt ? null : 'SEM_CONSENTIMENTO_LGPD',
      };
    }
    return {
      userId: null,
      email: null,
      whatsapp: normalizarWhatsappBr(pedido.whatsapp),
      bloqueio: null,
    };
  }

  private async enfileirar(
    pedido: PedidoExterno,
    evento: string,
    dedupeBase: string,
    payload: PayloadExterno,
  ): Promise<void> {
    const [ativos, destino] = await Promise.all([this.canaisAtivos(), this.destinatario(pedido)]);
    const canais = [
      {
        channel: 'email' as const,
        ativo: ativos.email,
        configurado: this.email.configurado,
        endereco: destino.email,
        motivoInativo: 'EMAIL_NAO_CONFIGURADO',
        motivoSemDestino: 'SEM_EMAIL_VERIFICADO',
      },
      {
        channel: 'whatsapp' as const,
        ativo: ativos.whatsapp,
        configurado: this.whatsapp.configurado,
        endereco: destino.whatsapp,
        motivoInativo: 'WHATSAPP_NAO_CONFIGURADO',
        motivoSemDestino: 'SEM_WHATSAPP_VALIDO',
      },
    ];
    for (const canal of canais) {
      const motivo = !canal.ativo
        ? 'DESLIGADO_NO_PERSONALIZAR'
        : destino.bloqueio
          ? destino.bloqueio
          : !canal.endereco
            ? canal.motivoSemDestino
            : !canal.configurado
              ? canal.motivoInativo
              : null;
      await this.fila.reservar({
        orderId: pedido.id,
        channel: canal.channel,
        eventType: evento,
        dedupeKey: `${dedupeBase}:${canal.channel}`,
        recipientUserId: destino.userId,
        destination: canal.endereco ?? '',
        status: motivo ? 'nao_enviado' : 'pendente',
        attempts: 0,
        lastError: motivo,
        nextAttemptAt: motivo ? null : agora(),
        payload: JSON.stringify(payload),
        createdAt: agora(),
        updatedAt: agora(),
        sentAt: null,
      });
    }
  }

  /**
   * Processa a fila: reivindica pendentes vencidas e tenta enviar.
   * Chamado após cada evento de pedido (oportunista) e pelo Cron
   * Trigger a cada 30 min (Passo 9, ver src/index.ts). Linha já
   * 'enviado' nunca é reivindicada — reenvio não duplica aviso.
   */
  async processarPendentes(limite = 10): Promise<void> {
    let linhas: NotificacaoExternaRegistro[];
    try {
      linhas = await this.fila.reivindicarPendentes(agora(), limite);
    } catch (erro) {
      console.error('Falha ao ler fila de notificações externas', erro);
      return;
    }
    for (const linha of linhas) {
      try {
        await this.enviarLinha(linha);
      } catch (erro) {
        console.error('Falha ao enviar notificação externa', linha.id, erro);
      }
    }
  }

  private async enviarLinha(linha: NotificacaoExternaRegistro): Promise<void> {
    const payload = JSON.parse(linha.payload) as PayloadExterno;
    // Recuperação revalida TUDO antes de enviar: pagou/cancelou/
    // pendente/opt-out/horário/canal podem ter mudado desde a fila.
    if (linha.eventType === 'recuperacao_pagamento' && this.validadorRecuperacao) {
      const resultado = await this.validadorRecuperacao(
        linha,
        payload.recuperacao?.cycleStartedAt ?? '',
      );
      if (resultado.acao === 'adiar') {
        await this.fila.atualizar(linha.id, {
          status: 'pendente',
          attempts: linha.attempts,
          lastError: resultado.motivo,
          nextAttemptAt: resultado.proximoEm,
          updatedAt: agora(),
        });
        return;
      }
      if (resultado.acao === 'nao_enviado') return this.marcarNaoEnviado(linha, resultado.motivo);
      if (resultado.destinoAtualizado && resultado.destinoAtualizado !== linha.destination) {
        linha = { ...linha, destination: resultado.destinoAtualizado };
        await this.fila.atualizar(linha.id, {
          destination: resultado.destinoAtualizado,
          updatedAt: agora(),
        });
      }
    }
    const tentativas = linha.attempts + 1;
    try {
      if (linha.channel === 'email') {
        if (!this.email.configurado) return this.marcarNaoEnviado(linha, 'EMAIL_NAO_CONFIGURADO');
        // Teto honesto do Brevo gratuito (300/dia c/ códigos): segura
        // o excedente p/ o dia seguinte em vez de estourar a cota.
        const inicioDia = inicioDoDiaRecife();
        const enviadosHoje = await this.fila.contarEnviadosDesde('email', inicioDia);
        if (enviadosHoje >= TETO_EMAILS_DIA) {
          await this.fila.atualizar(linha.id, {
            status: 'pendente',
            attempts: linha.attempts,
            lastError: 'LIMITE_DIARIO_EMAIL',
            nextAttemptAt: new Date(new Date(inicioDia).getTime() + 24 * 3600_000).toISOString(),
            updatedAt: agora(),
          });
          return;
        }
        const anexos =
          payload.comPdf && payload.pedido
            ? [
                {
                  nome: `orcamento-${payload.pedido.code}.pdf`,
                  conteudoBase64: bytesParaBase64(gerarPdfOrcamento(payload.pedido)),
                  tipo: 'application/pdf',
                },
              ]
            : undefined;
        const resultado = await this.email.enviar({
          para: linha.destination,
          assunto: payload.mensagem.assunto,
          texto: payload.mensagem.texto,
          html: payload.mensagem.html,
          anexos,
        });
        if (!resultado.enviado) return this.marcarNaoEnviado(linha, 'EMAIL_NAO_CONFIGURADO');
      } else {
        if (!this.whatsapp.configurado) {
          return this.marcarNaoEnviado(linha, 'WHATSAPP_NAO_CONFIGURADO');
        }
        if (payload.comPdf && payload.pedido) {
          // PDF pelo WAHA quando ele aceita arquivo; se recusar, cai p/
          // texto com o resumo (o orçamento continua no e-mail/sistema).
          try {
            const arquivo = await this.whatsapp.enviarArquivo(
              linha.destination,
              {
                nome: `orcamento-${payload.pedido.code}.pdf`,
                tipo: 'application/pdf',
                conteudoBase64: bytesParaBase64(gerarPdfOrcamento(payload.pedido)),
              },
              payload.mensagem.whatsapp,
            );
            if (!arquivo.enviado) throw new Error('arquivo nao enviado');
          } catch {
            const texto = await this.whatsapp.enviarTexto(
              linha.destination,
              payload.mensagem.whatsapp,
            );
            if (!texto.enviado) throw new Error('texto nao enviado');
          }
        } else {
          const resultado = await this.whatsapp.enviarTexto(
            linha.destination,
            payload.mensagem.whatsapp,
          );
          if (!resultado.enviado) return this.marcarNaoEnviado(linha, 'WHATSAPP_NAO_CONFIGURADO');
        }
      }
      await this.fila.atualizar(linha.id, {
        status: 'enviado',
        attempts: tentativas,
        lastError: null,
        nextAttemptAt: null,
        sentAt: agora(),
        updatedAt: agora(),
      });
    } catch (erro) {
      const codigo =
        erro && typeof erro === 'object' && 'codigo' in erro
          ? String((erro as { codigo: unknown }).codigo)
          : linha.channel === 'email'
            ? 'EMAIL_ENVIO_FALHOU'
            : 'WHATSAPP_ENVIO_FALHOU';
      const esgotou = tentativas >= MAX_TENTATIVAS;
      await this.fila.atualizar(linha.id, {
        status: esgotou ? 'falhou' : 'pendente',
        attempts: tentativas,
        lastError: codigo,
        // Backoff: 5, 10, 20, 40 min (teto no nº de tentativas).
        nextAttemptAt: esgotou
          ? null
          : new Date(Date.now() + 5 * 60_000 * 2 ** (tentativas - 1)).toISOString(),
        updatedAt: agora(),
      });
    }
  }

  private async marcarNaoEnviado(linha: NotificacaoExternaRegistro, motivo: string) {
    await this.fila.atualizar(linha.id, {
      status: 'nao_enviado',
      lastError: motivo,
      nextAttemptAt: null,
      updatedAt: agora(),
    });
  }
}

/** Início do dia em America/Recife (UTC-3 fixo, sem horário de verão). */
function inicioDoDiaRecife(agoraData = new Date()): string {
  const recife = new Date(agoraData.getTime() - 3 * 3600_000);
  const meiaNoiteUtc = Date.UTC(recife.getUTCFullYear(), recife.getUTCMonth(), recife.getUTCDate());
  return new Date(meiaNoiteUtc + 3 * 3600_000).toISOString();
}
