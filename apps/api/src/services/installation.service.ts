import {
  IDENTIDADE_NEUTRA,
  VERSAO_SISTEMA,
  identidadePublica,
  iniciaisIdentidade,
  normalizarIdentidade,
  type IdentidadeInstalacao,
  type IdentidadePublica,
  type ModoCatalogoInstalacao,
} from '@cardgraf/regras/identidade';
import { AppError, forbidden } from '../http/errors';
import { temPermissao } from '../domain/permissions';
import type { TokenPayload } from '../security/auth';
import type { IdentidadeEntradaDto } from '../dto/installation.dto';
import type {
  IdentidadeDados,
  IdentidadeRegistro,
  InstallationRepository,
} from '../repositories/installation.repository';

const agora = () => new Date().toISOString();
const VALIDADE_REIVINDICACAO_MS = 10 * 60_000;

export type ProvedorIdentidade = Pick<InstallationService, 'identidade'>;

export interface ConfiguracaoTokenSetup {
  /** Segredo temporário do ambiente (alternativa ao hash no banco). */
  token?: string;
  expiresAt?: string;
  /** Nome configurado da instalação antiga, só se a linha V28 faltar. */
  appName?: string;
}

async function sha256Hex(texto: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function iguaisEmTempoConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

function registroParaIdentidade(registro: IdentidadeRegistro): IdentidadeInstalacao {
  return normalizarIdentidade({
    installationId: registro.installationId,
    // A versão que responde é a do código rodando; a gravada registra
    // a última versão que tocou a identidade/setup.
    systemVersion: VERSAO_SISTEMA,
    businessName: registro.businessName,
    shortName: registro.shortName,
    publicUrl: registro.publicUrl,
    whatsapp: registro.whatsapp,
    instagram: registro.instagram,
    senderName: registro.senderName,
    senderEmail: registro.senderEmail,
    city: registro.city,
    state: registro.state,
    timezone: registro.timezone,
    orderPrefix: registro.orderPrefix,
    legalName: registro.legalName,
    document: registro.document,
    address: registro.address,
    termsNotes: registro.termsNotes,
    catalogMode: registro.catalogMode as ModoCatalogoInstalacao,
    setupCompletedAt: registro.setupCompletedAt,
  });
}

function identidadeParaDados(identidade: IdentidadeInstalacao): Partial<IdentidadeDados> {
  return {
    installationId: identidade.installationId,
    systemVersion: VERSAO_SISTEMA,
    businessName: identidade.businessName,
    shortName: identidade.shortName,
    publicUrl: identidade.publicUrl,
    whatsapp: identidade.whatsapp,
    instagram: identidade.instagram,
    senderName: identidade.senderName,
    senderEmail: identidade.senderEmail,
    city: identidade.city,
    state: identidade.state,
    timezone: identidade.timezone,
    orderPrefix: identidade.orderPrefix,
    legalName: identidade.legalName,
    document: identidade.document,
    address: identidade.address,
    termsNotes: identidade.termsNotes,
    catalogMode: identidade.catalogMode,
    setupCompletedAt: identidade.setupCompletedAt,
    updatedAt: agora(),
  };
}

/**
 * Identidade da instalação (5A): leitura pública mínima, configuração
 * só com `site.identidade` (sensível, só administradora) e setup com
 * token temporário de uso único. Sem linha/tabela (ambiente antigo),
 * devolve padrão neutro — nunca nome/contato de outra gráfica.
 */
export class InstallationService {
  private cache: Promise<IdentidadeInstalacao> | null = null;

  constructor(
    private repo?: InstallationRepository,
    private config: ConfiguracaoTokenSetup = {},
  ) {}

  private async registro(): Promise<IdentidadeRegistro | undefined> {
    if (!this.repo) return undefined;
    try {
      const existente = await this.repo.buscar();
      if (existente) return existente;
      const instante = agora();
      return await this.repo.criar({
        id: 1,
        installationId: crypto.randomUUID().replaceAll('-', ''),
        ...identidadeParaDados(IDENTIDADE_NEUTRA),
        setupCompletedAt: null,
        createdAt: instante,
        updatedAt: instante,
      });
    } catch {
      // Tabela ainda não migrada neste ambiente: neutro, sem derrubar.
      return undefined;
    }
  }

  identidade(): Promise<IdentidadeInstalacao> {
    this.cache ??= (async () => {
      const registro = await this.registro();
      if (registro) return registroParaIdentidade(registro);
      return normalizarIdentidade({
        ...IDENTIDADE_NEUTRA,
        businessName: this.config.appName || IDENTIDADE_NEUTRA.businessName,
        shortName: this.config.appName || IDENTIDADE_NEUTRA.shortName,
        senderName: this.config.appName || IDENTIDADE_NEUTRA.senderName,
      });
    })();
    return this.cache;
  }

  async publica(): Promise<IdentidadePublica> {
    return identidadePublica(await this.identidade());
  }

  async configuracao(usuario: TokenPayload): Promise<{
    installation: IdentidadeInstalacao;
    senderEmailNeedsProviderAlignment: boolean;
  }> {
    if (!temPermissao(usuario, 'site.identidade')) {
      throw forbidden('Você não tem permissão para gerenciar a identidade da instalação.');
    }
    return {
      installation: await this.identidade(),
      // Trocar o e-mail aqui não troca sozinho o remetente verificado
      // do provedor (EMAIL_FROM): a tela avisa, sem fingir alinhamento.
      senderEmailNeedsProviderAlignment: true,
    };
  }

  async atualizar(
    usuario: TokenPayload,
    entrada: IdentidadeEntradaDto,
  ): Promise<{ installation: IdentidadeInstalacao }> {
    if (!temPermissao(usuario, 'site.identidade')) {
      throw forbidden('Você não tem permissão para gerenciar a identidade da instalação.');
    }
    const atual = await this.identidade();
    const nova = normalizarIdentidade({ ...atual, ...entrada });
    if (!this.repo) throw new AppError('IDENTIDADE_INVALIDA');
    await this.registro();
    const gravada = await this.repo.atualizar(identidadeParaDados(nova));
    if (!gravada) throw new AppError('IDENTIDADE_INVALIDA');
    this.cache = Promise.resolve(registroParaIdentidade(gravada));
    return { installation: await this.cache };
  }

  /** Setup pendente exige token; concluído nunca pede de novo. */
  async statusSetup(precisaAdmin: boolean): Promise<{
    needsAdmin: boolean;
    setupRequired: boolean;
    setupTokenRequired: boolean;
  }> {
    const identidade = await this.identidade();
    const setupRequired = precisaAdmin && !identidade.setupCompletedAt;
    return { needsAdmin: precisaAdmin, setupRequired, setupTokenRequired: setupRequired };
  }

  /**
   * Valida o token e reivindica o setup atomicamente. Token aceito:
   * hash+expiração no banco (provisionamento) ou segredo temporário do
   * ambiente com expiração. Expirado/usado/errado/ausente é recusado
   * sem revelar qual parte falhou além do código próprio de expiração.
   */
  async validarEReivindicarSetup(tokenInformado: string | undefined): Promise<string> {
    const registro = await this.registro();
    if (!registro || !this.repo) throw new AppError('SETUP_TOKEN_INVALIDO');
    if (registro.setupCompletedAt || registro.setupTokenUsedAt) {
      throw new AppError('SETUP_JA_CONCLUIDO');
    }
    const token = tokenInformado?.trim() ?? '';
    if (!token) throw new AppError('SETUP_TOKEN_INVALIDO');
    const hashInformado = await sha256Hex(token);
    const candidatos: { hash: string; expiresAt: string | null }[] = [];
    if (registro.setupTokenHash) {
      candidatos.push({ hash: registro.setupTokenHash, expiresAt: registro.setupTokenExpiresAt });
    }
    if (this.config.token) {
      candidatos.push({
        hash: await sha256Hex(this.config.token),
        expiresAt: this.config.expiresAt ?? null,
      });
    }
    const correspondente = candidatos.find((c) => iguaisEmTempoConstante(c.hash, hashInformado));
    if (!correspondente) throw new AppError('SETUP_TOKEN_INVALIDO');
    if (!correspondente.expiresAt || Date.parse(correspondente.expiresAt) <= Date.now()) {
      throw new AppError('SETUP_TOKEN_EXPIRADO');
    }
    const claimId = crypto.randomUUID();
    const reivindicou = await this.repo.reivindicarSetup(
      claimId,
      new Date(Date.now() + VALIDADE_REIVINDICACAO_MS).toISOString(),
      agora(),
    );
    if (!reivindicou) throw new AppError('SETUP_EM_ANDAMENTO');
    return claimId;
  }

  async concluirSetup(
    claimId: string,
    entrada: IdentidadeEntradaDto,
    catalogMode: ModoCatalogoInstalacao,
  ): Promise<IdentidadeInstalacao> {
    if (!this.repo) throw new AppError('SETUP_TOKEN_INVALIDO');
    const atual = await this.identidade();
    const instante = agora();
    const nova = normalizarIdentidade({
      ...atual,
      ...entrada,
      catalogMode,
      setupCompletedAt: instante,
    });
    const gravada = await this.repo.concluirSetup(claimId, {
      ...identidadeParaDados(nova),
      setupTokenUsedAt: instante,
      setupTokenHash: null,
      setupTokenExpiresAt: null,
    });
    if (!gravada) throw new AppError('SETUP_EM_ANDAMENTO');
    this.cache = Promise.resolve(registroParaIdentidade(gravada));
    return this.cache;
  }

  async liberarSetup(claimId: string): Promise<void> {
    await this.repo?.liberarSetup(claimId).catch(() => undefined);
  }

  /** Ícone dinâmico por iniciais (favicon/logo sem imagem enviada). */
  async iconeSvg(): Promise<string> {
    const identidade = await this.identidade();
    const iniciais = iniciaisIdentidade(identidade);
    const nome = identidade.shortName
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('"', '&quot;');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" role="img" aria-label="${nome}"><rect width="640" height="640" rx="128" fill="#111111"/><text x="320" y="392" text-anchor="middle" font-family="Arial, sans-serif" font-size="260" font-weight="900" fill="#ffffff">${iniciais}</text><rect x="96" y="472" width="448" height="28" rx="14" fill="#ff2e88"/></svg>`;
  }

  async manifest(): Promise<Record<string, unknown>> {
    const identidade = await this.identidade();
    return {
      name: `${identidade.businessName} — Pedidos e orçamentos`,
      short_name: identidade.shortName,
      description: `Pedidos e orçamentos da ${identidade.businessName}.`,
      lang: 'pt-BR',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#111111',
      theme_color: '#111111',
      icons: [
        { src: '/api/installation/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      ],
    };
  }
}
