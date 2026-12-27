import {
  DEFINICOES_PLANO,
  PREFIXO_TOKEN_LICENCA,
  avaliarLicenca,
  recursoLiberado,
  validarPayloadLicenca,
  type PayloadLicenca,
  type RecursoLicenca,
} from '@cardgraf/regras/licenca';
import { temPermissao } from '../domain/permissions';
import { AppError, forbidden } from '../http/errors';
import type { TokenPayload } from '../security/auth';
import type { LicenseRepository, LicencaRegistro } from '../repositories/license.repository';
import type { InstallationService } from './installation.service';

const agora = () => new Date().toISOString();

function base64UrlParaBytes(texto: string): Uint8Array {
  const base64 = texto.replaceAll('-', '+').replaceAll('_', '/');
  const preenchido = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binario = atob(preenchido);
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}
async function sha256Hex(texto: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Chave pública confiável vem do ambiente/build (LICENSE_PUBLIC_KEY),
 * nunca da tela/banco: quem administra a gráfica não pode trocar a
 * chave e assinar a própria licença. Formatos aceitos: JWK JSON de
 * Ed25519 ou chave pública crua de 32 bytes em base64url. Sem chave
 * configurada, importar é recusado com aviso honesto e a instalação
 * atual continua sem trava.
 */
async function importarChavePublica(bruta?: string): Promise<CryptoKey | null> {
  const valor = bruta?.trim();
  if (!valor) return null;
  try {
    if (valor.startsWith('{')) {
      const jwk = JSON.parse(valor) as JsonWebKey;
      if (jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519' || !jwk.x) return null;
      return await crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['verify']);
    }
    const bytes = base64UrlParaBytes(valor);
    if (bytes.length !== 32) return null;
    return await crypto.subtle.importKey('raw', bytes as BufferSource, { name: 'Ed25519' }, false, [
      'verify',
    ]);
  } catch {
    return null;
  }
}

export interface TokenLicencaDecodificado {
  payload: PayloadLicenca;
  payloadBase64Url: string;
  assinatura: Uint8Array;
  token: string;
}

export function decodificarTokenLicenca(tokenBruto: string): TokenLicencaDecodificado | null {
  const token = tokenBruto.trim();
  const partes = token.split('.');
  if (partes.length !== 3 || partes[0] !== PREFIXO_TOKEN_LICENCA) return null;
  try {
    const payloadJson = new TextDecoder().decode(base64UrlParaBytes(partes[1]));
    const payload = validarPayloadLicenca(JSON.parse(payloadJson));
    const assinatura = base64UrlParaBytes(partes[2]);
    if (!payload || assinatura.length !== 64) return null;
    return { payload, payloadBase64Url: partes[1], assinatura, token };
  } catch {
    return null;
  }
}

export class LicenseService {
  constructor(
    private repo: LicenseRepository,
    private instalacao: InstallationService,
    private chavePublicaBruta?: string,
  ) {}

  private async registro(): Promise<LicencaRegistro> {
    try {
      const existente = await this.repo.buscar();
      if (existente) return existente;
      const instante = agora();
      // Sem linha (ambiente antes da V29): legado, sem trancar ninguém.
      return await this.repo.criar({
        id: 1,
        baseMode: 'legado',
        graceDays: 30,
        importedByName: '',
        createdAt: instante,
        updatedAt: instante,
      });
    } catch {
      const instante = agora();
      return {
        id: 1,
        baseMode: 'legado',
        licenseId: null,
        plan: null,
        payloadJson: null,
        token: null,
        issuedAt: null,
        startsAt: null,
        expiresAt: null,
        graceDays: 30,
        importedAt: null,
        importedById: null,
        importedByName: '',
        lastSeenAt: null,
        createdAt: instante,
        updatedAt: instante,
      };
    }
  }

  private async assinaturaValida(decodificado: TokenLicencaDecodificado): Promise<boolean> {
    const chave = await importarChavePublica(this.chavePublicaBruta);
    if (!chave) return false;
    try {
      return await crypto.subtle.verify(
        { name: 'Ed25519' },
        chave,
        decodificado.assinatura as BufferSource,
        new TextEncoder().encode(`${PREFIXO_TOKEN_LICENCA}.${decodificado.payloadBase64Url}`),
      );
    } catch {
      return false;
    }
  }

  private async tocarUltimoVisto(registro: LicencaRegistro): Promise<string> {
    const instante = agora();
    const ultimo = registro.lastSeenAt ? Date.parse(registro.lastSeenAt) : 0;
    // Grava no máximo de hora em hora; relógio para trás nunca reduz.
    if (Date.now() - ultimo >= 3_600_000) {
      try {
        await this.repo.atualizar({ lastSeenAt: instante, updatedAt: instante });
        return instante;
      } catch {
        return registro.lastSeenAt ?? instante;
      }
    }
    return registro.lastSeenAt ?? instante;
  }

  async avaliacaoAtual() {
    const registro = await this.registro();
    const ultimoVisto = await this.tocarUltimoVisto(registro);
    const decodificado = registro.token ? decodificarTokenLicenca(registro.token) : null;
    const payload = decodificado?.payload ?? null;
    const assinaturaValida = decodificado ? await this.assinaturaValida(decodificado) : undefined;
    const periodo = new Date().toISOString().slice(0, 7);
    let uso;
    try {
      uso = await this.repo.uso(periodo);
      await this.repo.gravarUso(periodo, uso, agora());
    } catch {
      uso = {
        teamUsers: 0,
        ordersThisMonth: 0,
        ordersTotal: 0,
        storageBytesApprox: 0,
        integrations: 0,
        products: 0,
      };
    }
    const avaliacao = avaliarLicenca({
      payload,
      modoSemLicenca: registro.baseMode === 'legado' ? 'legado' : 'gratuito',
      assinaturaValida: payload ? assinaturaValida : undefined,
      ultimoVistoEm: ultimoVisto,
      uso,
    });
    return { registro, payload, assinaturaValida, uso, periodo, avaliacao };
  }

  private exigirAdmin(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'site.licenca')) {
      throw forbidden('Só a administradora gerencia o plano e a licença.');
    }
  }

  async status(usuario: TokenPayload) {
    this.exigirAdmin(usuario);
    const { registro, payload, assinaturaValida, uso, periodo, avaliacao } =
      await this.avaliacaoAtual();
    const identidade = await this.instalacao.identidade();
    const historico = await this.repo.historico(20).catch(() => []);
    return {
      license: {
        installationId: identidade.installationId,
        baseMode: registro.baseMode,
        hasLicense: Boolean(payload),
        signatureValid: payload ? Boolean(assinaturaValida) : null,
        publicKeyConfigured: Boolean(await importarChavePublica(this.chavePublicaBruta)),
        licenseId: payload?.licenseId ?? null,
        plan: payload?.plan ?? null,
        startsAt: payload?.startsAt ?? null,
        expiresAt: payload?.expiresAt ?? null,
        graceDays: payload?.graceDays ?? 30,
        graceEndsAt: avaliacao.graceEndsAt,
        importedAt: registro.importedAt,
        importedByName: registro.importedByName || null,
        state: avaliacao.estado,
        contractedPlan: avaliacao.planoContratado,
        effectivePlan: avaliacao.planoEfetivo,
        effectivePlanLabel: avaliacao.definicaoEfetiva.rotulo,
        effectiveFeatures: avaliacao.recursosEfetivos,
        effectiveLimits: avaliacao.limitesEfetivos,
        support: avaliacao.suporteEfetivo,
        daysToExpire: avaliacao.daysToExpire,
        daysInGraceLeft: avaliacao.daysInGraceLeft,
        warnings: avaliacao.avisos,
        readingAllowed: true,
        exportAllowed: true,
        existingOrdersAllowed: true,
        loginAllowed: true,
        // Caminho de renovação/saída sem cobrança dentro do sistema.
        renewal: {
          mode: 'externo',
          instructions:
            'Renovação é fora do sistema nesta rodada: peça uma nova licença assinada para esta instalação e importe aqui. Exportar dados continua liberado a qualquer momento.',
          exportPath: '/api/data/exports/products',
        },
      },
      plans: Object.values(DEFINICOES_PLANO),
      usage: { period: periodo, ...uso, approximate: true },
      history: historico.map((h) => ({
        id: h.id,
        licenseId: h.licenseId,
        plan: h.plan,
        action: h.action,
        actorName: h.actorName,
        createdAt: h.createdAt,
      })),
    };
  }

  async importar(usuario: TokenPayload, tokenBruto: string) {
    this.exigirAdmin(usuario);
    const decodificado = decodificarTokenLicenca(tokenBruto ?? '');
    if (!decodificado) {
      throw new AppError(
        'LICENCA_INVALIDA',
        'Licença inválida: confira se colou o token completo, sem espaços no meio.',
      );
    }
    if (!(await importarChavePublica(this.chavePublicaBruta))) {
      throw new AppError(
        'LICENCA_CHAVE_PUBLICA_AUSENTE',
        'A chave pública de licenças ainda não foi configurada neste ambiente, então nenhuma licença pode ser importada agora. A instalação continua funcionando como está.',
      );
    }
    const identidade = await this.instalacao.identidade();
    if (decodificado.payload.installationId !== identidade.installationId) {
      throw new AppError(
        'LICENCA_OUTRA_INSTALACAO',
        'Esta licença foi emitida para outra instalação e não vale aqui.',
      );
    }
    if (!(await this.assinaturaValida(decodificado))) {
      throw new AppError(
        'LICENCA_ASSINATURA_INVALIDA',
        'A assinatura desta licença não conferiu. Ela pode ter sido alterada; peça uma nova licença.',
      );
    }
    const registro = await this.registro();
    const instante = agora();
    const payload = decodificado.payload;
    await this.repo.atualizar({
      licenseId: payload.licenseId,
      plan: payload.plan,
      payloadJson: JSON.stringify(payload),
      token: decodificado.token,
      issuedAt: payload.issuedAt,
      startsAt: payload.startsAt,
      expiresAt: payload.expiresAt,
      graceDays: payload.graceDays,
      importedAt: instante,
      importedById: usuario.sub,
      importedByName: usuario.name,
      lastSeenAt: instante,
      updatedAt: instante,
    });
    await this.repo.registrarHistorico({
      licenseId: payload.licenseId,
      plan: payload.plan,
      action: registro.licenseId ? 'licenca_substituida' : 'licenca_importada',
      payloadHash: await sha256Hex(decodificado.token),
      actorId: usuario.sub,
      actorName: usuario.name,
      detailsJson: JSON.stringify({
        startsAt: payload.startsAt,
        expiresAt: payload.expiresAt,
        graceDays: payload.graceDays,
        previousLicenseId: registro.licenseId,
      }),
      createdAt: instante,
    });
    return this.status(usuario);
  }

  /** Setup de instalação nova sem licença: vale o gratuito. */
  async marcarGratuitoSeSemLicenca() {
    const registro = await this.registro();
    if (!registro.token && registro.baseMode !== 'gratuito') {
      await this.repo.atualizar({ baseMode: 'gratuito', updatedAt: agora() });
    }
  }

  /**
   * Trava SOMENTE recurso novo pago. Falha interna da licença nunca
   * derruba operação essencial: na dúvida, libera e avisa no status.
   */
  async exigirRecursoNovo(recurso: RecursoLicenca, rotulo: string) {
    try {
      const { avaliacao } = await this.avaliacaoAtual();
      if (recursoLiberado(avaliacao, recurso)) return;
      throw new AppError(
        'PLANO_RECURSO_NAO_INCLUIDO',
        `${rotulo} é recurso do plano pago/teste e não está liberado no plano efetivo atual (${avaliacao.definicaoEfetiva.rotulo}). O que já existe continua funcionando; leitura, pedidos e exportação seguem liberados.`,
      );
    } catch (erro) {
      if (erro instanceof AppError) throw erro;
      // Banco/licença indisponível não tranca a gráfica.
    }
  }

  async exigirNovoUsuarioEquipe() {
    try {
      const { avaliacao, uso } = await this.avaliacaoAtual();
      const limite = avaliacao.limitesEfetivos.teamUsers;
      if (limite === null || uso.teamUsers < limite) return;
      throw new AppError(
        'PLANO_LIMITE_EQUIPE',
        `O plano efetivo atual (${avaliacao.definicaoEfetiva.rotulo}) permite ${limite} usuário(s) de equipe e já há ${uso.teamUsers}. Ninguém perde acesso; novo usuário de equipe só após renovar/subir de plano. Cliente novo continua liberado.`,
      );
    } catch (erro) {
      if (erro instanceof AppError) throw erro;
    }
  }
}
