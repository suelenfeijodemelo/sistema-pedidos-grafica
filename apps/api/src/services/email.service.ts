import { AppError } from '../http/errors';
import type { ProvedorIdentidade } from './installation.service';

/**
 * email.service.ts — envio de e-mail plugável (Resend ou Brevo).
 *
 * Configuração por variáveis de ambiente (nunca no código):
 * - EMAIL_PROVIDER: 'resend' | 'brevo'
 * - EMAIL_API_KEY: chave do provedor (SEGREDO: .dev.vars local,
 *   `wrangler secret put EMAIL_API_KEY` em produção)
 * - EMAIL_FROM: remetente verificado no provedor
 * - EMAIL_FROM_NAME: nome exibido do remetente (opcional)
 *
 * Sem configuração completa, `configurado` é false e NENHUM envio é
 * fingido: quem chama avisa a pessoa (emailDeliveryConfigured=false) e a
 * conta fica pendente até o provedor ser configurado e o código reenviado.
 * Falha do provedor vira EMAIL_ENVIO_FALHOU, sem vazar a chave nem a
 * resposta crua do provedor.
 */
export interface ConfigEmail {
  provider?: string;
  apiKey?: string;
  from?: string;
  fromName?: string;
}

export interface AnexoEmail {
  nome: string;
  /** Conteúdo em base64 (ex.: PDF do orçamento gerado no servidor). */
  conteudoBase64: string;
  tipo: string;
}

export interface MensagemEmail {
  para: string;
  assunto: string;
  texto: string;
  html: string;
  anexos?: AnexoEmail[];
}

export interface ResultadoEnvio {
  configurado: boolean;
  enviado: boolean;
}

/** Assinatura do fetch injetável (testes usam um fetch falso, sem rede). */
export type FetchEmail = (url: string, init: RequestInit) => Promise<Response>;

const escaparHtml = (valor: string) =>
  valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export class EmailService {
  private readonly provider: string;
  private readonly apiKey: string;
  private readonly from: string;
  private readonly fromName: string;

  constructor(
    config: ConfigEmail = {},
    private readonly buscar: FetchEmail = (url, init) => fetch(url, init),
    private readonly instalacao?: ProvedorIdentidade,
  ) {
    this.provider = (config.provider ?? '').trim().toLowerCase();
    this.apiKey = (config.apiKey ?? '').trim();
    this.from = (config.from ?? '').trim();
    this.fromName = (config.fromName ?? '').trim();
  }

  /** Só é "configurado" com provedor conhecido + chave + remetente. */
  get configurado(): boolean {
    return (
      (this.provider === 'resend' || this.provider === 'brevo') &&
      this.apiKey.length > 0 &&
      this.from.length > 0
    );
  }

  private async nomeGrafica(): Promise<string> {
    if (this.instalacao) return (await this.instalacao.identidade()).senderName;
    return this.fromName || 'Minha Gráfica';
  }

  /** Envia; sem provedor devolve {configurado:false} sem fingir envio. */
  async enviar(mensagem: MensagemEmail): Promise<ResultadoEnvio> {
    if (!this.configurado) return { configurado: false, enviado: false };
    let resposta: Response;
    try {
      resposta =
        this.provider === 'resend'
          ? await this.enviarResend(mensagem, await this.nomeGrafica())
          : await this.enviarBrevo(mensagem, await this.nomeGrafica());
    } catch {
      // Erro de rede: não expõe detalhe interno nem a chave.
      throw new AppError('EMAIL_ENVIO_FALHOU');
    }
    if (!resposta.ok) {
      // Não lemos/devolvemos o corpo do provedor (pode conter detalhe da conta).
      throw new AppError('EMAIL_ENVIO_FALHOU');
    }
    return { configurado: true, enviado: true };
  }

  private enviarResend(mensagem: MensagemEmail, nomeRemetente: string): Promise<Response> {
    return this.buscar('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: nomeRemetente ? `${nomeRemetente} <${this.from}>` : this.from,
        to: mensagem.para,
        subject: mensagem.assunto,
        text: mensagem.texto,
        html: mensagem.html,
        ...(mensagem.anexos?.length
          ? {
              attachments: mensagem.anexos.map((a) => ({
                filename: a.nome,
                content: a.conteudoBase64,
              })),
            }
          : {}),
      }),
    });
  }

  private enviarBrevo(mensagem: MensagemEmail, nomeRemetente: string): Promise<Response> {
    return this.buscar('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': this.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: this.from, name: nomeRemetente },
        to: [{ email: mensagem.para }],
        subject: mensagem.assunto,
        textContent: mensagem.texto,
        htmlContent: mensagem.html,
        // Brevo: attachment = [{ name, content (base64) }].
        ...(mensagem.anexos?.length
          ? {
              attachment: mensagem.anexos.map((a) => ({
                name: a.nome,
                content: a.conteudoBase64,
              })),
            }
          : {}),
      }),
    });
  }

  /** Código de confirmação de cadastro (vale 30 minutos). */
  async enviarCodigoVerificacao(para: string, nome: string, codigo: string): Promise<ResultadoEnvio> {
    const grafica = await this.nomeGrafica();
    const primeiroNome = nome.trim().split(/\s+/)[0] || nome;
    return this.enviar({
      para,
      assunto: `${grafica} — confirme seu e-mail`,
      texto:
        `Olá, ${primeiroNome}!\n\n` +
        `Seu código de confirmação da ${grafica} é: ${codigo}\n\n` +
        'Ele vale por 30 minutos. Digite o código na tela de cadastro para ativar sua conta.\n' +
        'Se você não fez esse cadastro, ignore este e-mail.',
      html:
        `<p>Olá, ${escaparHtml(primeiroNome)}!</p>` +
        `<p>Seu código de confirmação da ${grafica} é: <strong style="font-size:24px;letter-spacing:4px">${codigo}</strong></p>` +
        '<p>Ele vale por 30 minutos. Digite o código na tela de cadastro para ativar sua conta.</p>' +
        '<p>Se você não fez esse cadastro, ignore este e-mail.</p>',
    });
  }

  /** Código de troca de e-mail (vale 30 minutos; enviado ao NOVO e-mail). */
  async enviarCodigoTrocaEmail(para: string, nome: string, codigo: string): Promise<ResultadoEnvio> {
    const grafica = await this.nomeGrafica();
    const primeiroNome = nome.trim().split(/\s+/)[0] || nome;
    return this.enviar({
      para,
      assunto: `${grafica} — confirme seu novo e-mail`,
      texto:
        `Olá, ${primeiroNome}!\n\n` +
        `Seu código para confirmar a troca de e-mail na ${grafica} é: ${codigo}\n\n` +
        'Ele vale por 30 minutos. Digite o código na tela Meu perfil para concluir a troca.\n' +
        'Se você não pediu essa troca, ignore este e-mail: seu e-mail atual continua o mesmo.',
      html:
        `<p>Olá, ${escaparHtml(primeiroNome)}!</p>` +
        `<p>Seu código para confirmar a troca de e-mail na ${grafica} é: <strong style="font-size:24px;letter-spacing:4px">${codigo}</strong></p>` +
        '<p>Ele vale por 30 minutos. Digite o código na tela Meu perfil para concluir a troca.</p>' +
        '<p>Se você não pediu essa troca, ignore este e-mail: seu e-mail atual continua o mesmo.</p>',
    });
  }

  /** Aviso ao e-mail ANTIGO quando uma troca de e-mail é pedida. */
  async enviarAvisoTrocaEmail(para: string, nome: string, novoEmail: string): Promise<ResultadoEnvio> {
    const grafica = await this.nomeGrafica();
    const primeiroNome = nome.trim().split(/\s+/)[0] || nome;
    return this.enviar({
      para,
      assunto: `${grafica} — troca de e-mail pedida na sua conta`,
      texto:
        `Olá, ${primeiroNome}!\n\n` +
        `Foi pedida a troca do e-mail da sua conta na ${grafica} para ${novoEmail}.\n` +
        'A troca só vale depois que o código enviado ao novo e-mail for confirmado. ' +
        `Se você não reconhece esse pedido, fale com a ${grafica} agora.`,
      html:
        `<p>Olá, ${escaparHtml(primeiroNome)}!</p>` +
        `<p>Foi pedida a troca do e-mail da sua conta na ${grafica} para <strong>${escaparHtml(novoEmail)}</strong>.</p>` +
        '<p>A troca só vale depois que o código enviado ao novo e-mail for confirmado. ' +
        `Se você não reconhece esse pedido, fale com a ${grafica} agora.</p>`,
    });
  }

  /**
   * Aviso de senha redefinida pela administradora (Rodada 3B): NUNCA
   * leva a senha temporária — ela é informada pela equipe por outro
   * caminho e trocada no primeiro acesso.
   */
  async enviarAvisoSenhaRedefinida(para: string, nome: string): Promise<ResultadoEnvio> {
    const grafica = await this.nomeGrafica();
    const primeiroNome = nome.trim().split(/\s+/)[0] || nome;
    return this.enviar({
      para,
      assunto: `${grafica} — sua senha foi redefinida`,
      texto:
        `Olá, ${primeiroNome}!\n\n` +
        `A administradora da ${grafica} redefiniu a senha da sua conta e encerrou as sessões abertas.\n` +
        'Entre com a senha temporária informada pela equipe e troque por uma senha definitiva ' +
        'logo no primeiro acesso: o sistema só libera o uso depois da troca.\n' +
        `Se você não reconhece essa redefinição, fale com a ${grafica} agora.`,
      html:
        `<p>Olá, ${escaparHtml(primeiroNome)}!</p>` +
        `<p>A administradora da ${grafica} redefiniu a senha da sua conta e encerrou as sessões abertas.</p>` +
        '<p>Entre com a senha temporária informada pela equipe e troque por uma senha definitiva ' +
        'logo no primeiro acesso: o sistema só libera o uso depois da troca.</p>' +
        `<p>Se você não reconhece essa redefinição, fale com a ${grafica} agora.</p>`,
    });
  }

  /** Código de recuperação de senha (vale 30 minutos). */
  async enviarCodigoRecuperacao(para: string, nome: string, codigo: string): Promise<ResultadoEnvio> {
    const grafica = await this.nomeGrafica();
    const primeiroNome = nome.trim().split(/\s+/)[0] || nome;
    return this.enviar({
      para,
      assunto: `${grafica} — recuperação de senha`,
      texto:
        `Olá, ${primeiroNome}!\n\n` +
        `Seu código para criar uma nova senha na ${grafica} é: ${codigo}\n\n` +
        'Ele vale por 30 minutos.\n' +
        'Se você não pediu a recuperação de senha, ignore este e-mail: sua senha continua a mesma.',
      html:
        `<p>Olá, ${escaparHtml(primeiroNome)}!</p>` +
        `<p>Seu código para criar uma nova senha na ${grafica} é: <strong style="font-size:24px;letter-spacing:4px">${codigo}</strong></p>` +
        '<p>Ele vale por 30 minutos.</p>' +
        '<p>Se você não pediu a recuperação de senha, ignore este e-mail: sua senha continua a mesma.</p>',
    });
  }
}

/** Monta o serviço a partir dos bindings/variáveis de ambiente. */
export function criarEmailService(
  env: {
  EMAIL_PROVIDER?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
    EMAIL_FROM_NAME?: string;
  },
  instalacao?: ProvedorIdentidade,
): EmailService {
  return new EmailService(
    {
      provider: env.EMAIL_PROVIDER,
      apiKey: env.EMAIL_API_KEY,
      from: env.EMAIL_FROM,
      fromName: env.EMAIL_FROM_NAME,
    },
    undefined,
    instalacao,
  );
}
