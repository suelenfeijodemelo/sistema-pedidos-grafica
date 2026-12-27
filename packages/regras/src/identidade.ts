/**
 * Identidade da instalação (Fase 5, Rodada 5A).
 *
 * Fonte única, pura e compartilhada entre tela e servidor, de quem é a
 * gráfica dona desta instalação: nome, contatos, cidade/fuso, prefixo
 * dos pedidos novos e dados que aparecem em termos/recibo/orçamento.
 * O padrão é NEUTRO: instalação nova nunca nasce com nome, contato ou
 * cidade de outra gráfica. A instalação que já existia antes da V28
 * recebe o retrato dela na migration e continua igual para o cliente.
 */
export const VERSAO_SISTEMA = '1.0.0';
/** Última migration conhecida por esta versão (registro p/ atualização 5B). */
export const SCHEMA_SISTEMA = 29;
export const FUSO_PADRAO_INSTALACAO = 'America/Sao_Paulo';
export const MODOS_CATALOGO_INSTALACAO = ['vazio', 'exemplo', 'importar'] as const;
export type ModoCatalogoInstalacao = (typeof MODOS_CATALOGO_INSTALACAO)[number];

export interface IdentidadeInstalacao {
  installationId: string;
  systemVersion: string;
  businessName: string;
  shortName: string;
  publicUrl: string;
  whatsapp: string;
  instagram: string;
  senderName: string;
  senderEmail: string;
  city: string;
  state: string;
  timezone: string;
  orderPrefix: string;
  legalName: string;
  document: string;
  address: string;
  termsNotes: string;
  catalogMode: ModoCatalogoInstalacao;
  setupCompletedAt: string | null;
}

/** Subconjunto público: sem e-mail operacional do remetente nem setup. */
export type IdentidadePublica = Omit<
  IdentidadeInstalacao,
  'senderEmail' | 'catalogMode' | 'setupCompletedAt'
>;

export const IDENTIDADE_NEUTRA: IdentidadeInstalacao = {
  installationId: '',
  systemVersion: VERSAO_SISTEMA,
  businessName: 'Minha Gráfica',
  shortName: 'Minha Gráfica',
  publicUrl: '',
  whatsapp: '',
  instagram: '',
  senderName: 'Minha Gráfica',
  senderEmail: '',
  city: '',
  state: '',
  timezone: FUSO_PADRAO_INSTALACAO,
  orderPrefix: 'PED',
  legalName: '',
  document: '',
  address: '',
  termsNotes: '',
  catalogMode: 'vazio',
  setupCompletedAt: null,
};

const texto = (valor: unknown, padrao: string, max: number): string => {
  if (typeof valor !== 'string') return padrao;
  return valor.trim().slice(0, max);
};

export function fusoValido(fuso: unknown): fuso is string {
  if (typeof fuso !== 'string' || !fuso.trim()) return false;
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: fuso.trim() }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function normalizarInstagram(valor: unknown): string {
  if (typeof valor !== 'string') return '';
  const limpo = valor
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@+/, '')
    .trim();
  return limpo ? `@${limpo.slice(0, 60)}` : '';
}

export function normalizarWhatsappIdentidade(valor: unknown): string {
  if (typeof valor !== 'string') return '';
  const digitos = valor.replace(/\D/g, '');
  if (!digitos) return '';
  return digitos.startsWith('55') ? digitos.slice(0, 13) : `55${digitos}`.slice(0, 13);
}

export function normalizarPrefixoPedido(valor: unknown): string {
  if (typeof valor !== 'string') return IDENTIDADE_NEUTRA.orderPrefix;
  const limpo = valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
  return limpo.length >= 2 ? limpo : IDENTIDADE_NEUTRA.orderPrefix;
}

export function normalizarIdentidade(
  bruto?: Partial<IdentidadeInstalacao> | Record<string, unknown> | null,
): IdentidadeInstalacao {
  const r = (bruto ?? {}) as Record<string, unknown>;
  const businessName = texto(r.businessName, IDENTIDADE_NEUTRA.businessName, 120) ||
    IDENTIDADE_NEUTRA.businessName;
  const shortName = texto(r.shortName, '', 60) || businessName;
  const catalogMode = (MODOS_CATALOGO_INSTALACAO as readonly string[]).includes(
    String(r.catalogMode),
  )
    ? (r.catalogMode as ModoCatalogoInstalacao)
    : IDENTIDADE_NEUTRA.catalogMode;
  return {
    installationId: texto(r.installationId, '', 80),
    systemVersion: texto(r.systemVersion, VERSAO_SISTEMA, 30) || VERSAO_SISTEMA,
    businessName,
    shortName,
    publicUrl: texto(r.publicUrl, '', 300).replace(/\/+$/, ''),
    whatsapp: normalizarWhatsappIdentidade(r.whatsapp),
    instagram: normalizarInstagram(r.instagram),
    senderName: texto(r.senderName, '', 120) || shortName,
    senderEmail: texto(r.senderEmail, '', 160).toLowerCase(),
    city: texto(r.city, '', 80),
    state: texto(r.state, '', 2).toUpperCase(),
    timezone: fusoValido(r.timezone) ? String(r.timezone).trim() : FUSO_PADRAO_INSTALACAO,
    orderPrefix: normalizarPrefixoPedido(r.orderPrefix),
    legalName: texto(r.legalName, '', 160),
    document: texto(r.document, '', 40),
    address: texto(r.address, '', 300),
    termsNotes: texto(r.termsNotes, '', 1000),
    catalogMode,
    setupCompletedAt:
      typeof r.setupCompletedAt === 'string' && r.setupCompletedAt ? r.setupCompletedAt : null,
  };
}

export function identidadePublica(identidade: IdentidadeInstalacao): IdentidadePublica {
  const { senderEmail: _senderEmail, catalogMode: _catalogMode, setupCompletedAt: _setup, ...publica } =
    normalizarIdentidade(identidade);
  return publica;
}

export function cidadeUfIdentidade(identidade: Partial<IdentidadeInstalacao>): string {
  const i = normalizarIdentidade(identidade);
  return [i.city, i.state].filter(Boolean).join('/');
}

export function linkWhatsappIdentidade(
  identidade: Partial<IdentidadeInstalacao>,
  mensagem?: string,
): string {
  const numero = normalizarWhatsappIdentidade(identidade.whatsapp);
  if (!numero) return '';
  return `https://wa.me/${numero}${mensagem ? `?text=${encodeURIComponent(mensagem)}` : ''}`;
}

export function linkSistemaIdentidade(identidade: Partial<IdentidadeInstalacao>): string {
  return normalizarIdentidade(identidade).publicUrl;
}

/** Iniciais do ícone/logo dinâmico: "Gráfica Exemplo" -> "GE". */
export function iniciaisIdentidade(identidade: Partial<IdentidadeInstalacao>): string {
  const nome = normalizarIdentidade(identidade).shortName;
  const palavras = nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (palavras.length === 0) return 'MG';
  if (palavras.length === 1) return palavras[0].slice(0, 2).toUpperCase();
  return `${palavras[0][0]}${palavras[1][0]}`.toUpperCase();
}

/** Slug seguro p/ nome de arquivo exportado e ID externo. */
export function slugIdentidade(identidade: Partial<IdentidadeInstalacao>): string {
  const slug = normalizarIdentidade(identidade)
    .shortName.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'grafica';
}

export function codigoPedidoIdentidade(
  identidade: Partial<IdentidadeInstalacao>,
  id: number,
): string {
  return `${normalizarIdentidade(identidade).orderPrefix}-${String(id).padStart(4, '0')}`;
}

/** Linhas de contato que existem de verdade; vazias são omitidas. */
export function linhasContatoIdentidade(
  identidade: Partial<IdentidadeInstalacao>,
): string[] {
  const i = normalizarIdentidade(identidade);
  const linhas: string[] = [];
  const link = linkWhatsappIdentidade(i);
  if (link) linhas.push(`Fale conosco no WhatsApp: ${link}`);
  if (i.instagram) linhas.push(`Instagram: ${i.instagram}`);
  if (i.publicUrl) linhas.push(i.publicUrl);
  return linhas;
}
