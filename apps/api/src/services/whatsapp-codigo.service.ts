import { AppError } from '../http/errors';
import { normalizarWhatsappBr } from '../domain/whatsapp';
import type { ProvedorIdentidade } from './installation.service';

/**
 * whatsapp-codigo.service.ts — código de verificação por WhatsApp (WAHA).
 *
 * O WAHA (WhatsApp HTTP API) roda FORA deste Worker (servidor/VPS da
 * dona, com o número conectado por QR code) e expõe uma API HTTP. Este
 * serviço só CHAMA essa API; nenhuma credencial fica no código:
 * - WAHA_BASE_URL: endereço público do WAHA (ex.: https://waha.seudominio.com)
 * - WAHA_API_KEY: chave do WAHA (SEGREDO: .dev.vars local,
 *   `wrangler secret put WAHA_API_KEY` em produção)
 * - WAHA_SESSION: nome da sessão conectada (padrão "default")
 *
 * Sem configuração completa, `configurado` é false e NENHUM envio é
 * fingido — igual ao e-mail: a tela avisa que o canal não está ativo e
 * a confirmação manual pela equipe continua sendo a reserva.
 */
export interface ConfigWhatsappCodigo {
  baseUrl?: string;
  apiKey?: string;
  session?: string;
}

export interface ResultadoEnvioWhatsapp {
  configurado: boolean;
  enviado: boolean;
}

export type FetchWhatsapp = (url: string, init: RequestInit) => Promise<Response>;

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] || nome;

export class WhatsappCodigoService {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly session: string;

  constructor(
    config: ConfigWhatsappCodigo = {},
    private readonly buscar: FetchWhatsapp = (url, init) => fetch(url, init),
    private readonly instalacao?: ProvedorIdentidade,
  ) {
    this.baseUrl = (config.baseUrl ?? '').trim().replace(/\/+$/, '');
    this.apiKey = (config.apiKey ?? '').trim();
    this.session = (config.session ?? '').trim() || 'default';
  }

  /** Só é "configurado" com URL válida do WAHA + chave. */
  get configurado(): boolean {
    if (!this.apiKey || !this.baseUrl) return false;
    try {
      const url = new URL(this.baseUrl);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      return false;
    }
  }

  private async nomeGrafica(): Promise<string> {
    return this.instalacao
      ? (await this.instalacao.identidade()).shortName
      : 'Minha Gráfica';
  }

  /** Envia texto pelo WAHA; sem configuração, não finge envio. */
  async enviarTexto(numeroWhatsapp: string, texto: string): Promise<ResultadoEnvioWhatsapp> {
    if (!this.configurado) return { configurado: false, enviado: false };
    const numero = normalizarWhatsappBr(numeroWhatsapp);
    if (!numero) throw new AppError('WHATSAPP_ENVIO_FALHOU');
    let resposta: Response;
    try {
      resposta = await this.buscar(`${this.baseUrl}/api/sendText`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': this.apiKey,
        },
        body: JSON.stringify({
          session: this.session,
          // WAHA endereça a conversa como <numero>@c.us (só dígitos, com DDI).
          chatId: `${numero}@c.us`,
          text: texto,
        }),
      });
    } catch {
      // Erro de rede: não expõe detalhe interno nem a chave.
      throw new AppError('WHATSAPP_ENVIO_FALHOU');
    }
    if (!resposta.ok) throw new AppError('WHATSAPP_ENVIO_FALHOU');
    return { configurado: true, enviado: true };
  }

  /**
   * Envia arquivo (ex.: PDF do orçamento) pelo WAHA (POST /api/sendFile,
   * conteúdo em base64) com legenda. Sem configuração, não finge envio;
   * quem chama decide a reserva (texto) se o arquivo for recusado.
   */
  async enviarArquivo(
    numeroWhatsapp: string,
    arquivo: { nome: string; tipo: string; conteudoBase64: string },
    legenda: string,
  ): Promise<ResultadoEnvioWhatsapp> {
    if (!this.configurado) return { configurado: false, enviado: false };
    const numero = normalizarWhatsappBr(numeroWhatsapp);
    if (!numero) throw new AppError('WHATSAPP_ENVIO_FALHOU');
    let resposta: Response;
    try {
      resposta = await this.buscar(`${this.baseUrl}/api/sendFile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': this.apiKey,
        },
        body: JSON.stringify({
          session: this.session,
          chatId: `${numero}@c.us`,
          file: {
            mimetype: arquivo.tipo,
            filename: arquivo.nome,
            data: arquivo.conteudoBase64,
          },
          caption: legenda,
        }),
      });
    } catch {
      throw new AppError('WHATSAPP_ENVIO_FALHOU');
    }
    if (!resposta.ok) throw new AppError('WHATSAPP_ENVIO_FALHOU');
    return { configurado: true, enviado: true };
  }

  async enviarCodigoVerificacao(
    numeroWhatsapp: string,
    nome: string,
    codigo: string,
  ): Promise<ResultadoEnvioWhatsapp> {
    const grafica = await this.nomeGrafica();
    return this.enviarTexto(
      numeroWhatsapp,
      `Olá, ${primeiroNome(nome)}! Seu código de confirmação da ${grafica} é: *${codigo}*\n` +
        'Ele vale por 30 minutos. Digite o código na tela de cadastro para ativar sua conta.\n' +
        'Se você não fez esse cadastro, ignore esta mensagem.',
    );
  }

  /**
   * Aviso de senha redefinida pela administradora (Rodada 3B): NUNCA
   * leva a senha temporária — ela é informada pela equipe por outro
   * caminho e trocada no primeiro acesso.
   */
  async enviarAvisoSenhaRedefinida(
    numeroWhatsapp: string,
    nome: string,
  ): Promise<ResultadoEnvioWhatsapp> {
    const grafica = await this.nomeGrafica();
    return this.enviarTexto(
      numeroWhatsapp,
      `Olá, ${primeiroNome(nome)}! A administradora da ${grafica} redefiniu a senha da sua conta ` +
        'e encerrou as sessões abertas.\n' +
        'Entre com a senha temporária informada pela equipe e troque por uma senha definitiva ' +
        'logo no primeiro acesso: o sistema só libera o uso depois da troca.\n' +
        `Se você não reconhece essa redefinição, fale com a ${grafica} agora.`,
    );
  }

  async enviarCodigoRecuperacao(
    numeroWhatsapp: string,
    nome: string,
    codigo: string,
  ): Promise<ResultadoEnvioWhatsapp> {
    const grafica = await this.nomeGrafica();
    return this.enviarTexto(
      numeroWhatsapp,
      `Olá, ${primeiroNome(nome)}! Seu código para criar uma nova senha na ${grafica} é: *${codigo}*\n` +
        'Ele vale por 30 minutos.\n' +
        'Se você não pediu a recuperação de senha, ignore esta mensagem: sua senha continua a mesma.',
    );
  }
}

/** Monta o serviço a partir dos bindings/variáveis de ambiente. */
export function criarWhatsappCodigoService(
  env: {
  WAHA_BASE_URL?: string;
  WAHA_API_KEY?: string;
    WAHA_SESSION?: string;
  },
  instalacao?: ProvedorIdentidade,
): WhatsappCodigoService {
  return new WhatsappCodigoService(
    {
      baseUrl: env.WAHA_BASE_URL,
      apiKey: env.WAHA_API_KEY,
      session: env.WAHA_SESSION,
    },
    undefined,
    instalacao,
  );
}
