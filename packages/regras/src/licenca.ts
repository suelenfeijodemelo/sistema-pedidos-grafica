/**
 * Planos e licença local (Fase 5, Rodada 5C).
 *
 * A licença é um token assinado (Ed25519) conferido LOCALMENTE com a
 * chave pública configurada no ambiente. Nenhuma consulta a servidor
 * central acontece no login/pedido: central fora do ar não derruba a
 * gráfica. A chave privada nunca entra na instalação, no repositório
 * nem no chat — ela só existe na ferramenta local de emissão.
 *
 * Regra de negócio aprovada: vencer não tranca a gráfica. Há carência
 * de 30 dias com tudo funcionando; depois dela, só recursos NOVOS do
 * plano pago deixam de nascer (ex.: nova integração, novo usuário de
 * equipe acima do gratuito). Leitura, pedidos existentes, login e
 * exportação continuam sempre, e nenhum dado é apagado por limite.
 */
export const PLANOS_LICENCA = ['teste', 'gratuito', 'pago'] as const;
export type PlanoLicenca = (typeof PLANOS_LICENCA)[number];
export const RECURSOS_LICENCA = ['integracoes', 'suporte_prioritario'] as const;
export type RecursoLicenca = (typeof RECURSOS_LICENCA)[number];
export const CARENCIA_LICENCA_DIAS = 30;
export const PREFIXO_TOKEN_LICENCA = 'lic1';

export interface LimitesPlano {
  /** Usuários de equipe (admin/atendente/designer); cliente não conta. */
  teamUsers: number | null;
  /** Pedidos por mês: referência de uso/aviso, nunca bloqueia pedido. */
  ordersPerMonth: number | null;
  /** Armazenamento aproximado conhecido: aviso, nunca apaga arquivo. */
  storageBytes: number | null;
  integrations: number | null;
}
export interface DefinicaoPlano {
  plano: PlanoLicenca | 'legado';
  rotulo: string;
  recursos: RecursoLicenca[];
  limites: LimitesPlano;
  suporte: string;
  descricao: string;
}

/**
 * Padrões iniciais configuráveis pela licença assinada (limites do
 * payload vencem estes). Preço não é definido aqui: valores comerciais
 * seguem decisão futura da dona, fora do código.
 */
export const DEFINICOES_PLANO: Record<PlanoLicenca | 'legado', DefinicaoPlano> = {
  teste: {
    plano: 'teste',
    rotulo: 'Teste completo',
    recursos: ['integracoes', 'suporte_prioritario'],
    limites: { teamUsers: 20, ordersPerMonth: 5000, storageBytes: 10 * 1024 ** 3, integrations: 20 },
    suporte: 'Prioritário durante o teste',
    descricao: 'Todos os recursos pelo período assinado na licença.',
  },
  gratuito: {
    plano: 'gratuito',
    rotulo: 'Gratuito',
    recursos: [],
    limites: { teamUsers: 2, ordersPerMonth: 100, storageBytes: 200 * 1024 ** 2, integrations: 0 },
    suporte: 'Documentação e comunidade',
    descricao: 'Operação essencial, sem novas integrações; exportação sempre liberada.',
  },
  pago: {
    plano: 'pago',
    rotulo: 'Pago',
    recursos: ['integracoes', 'suporte_prioritario'],
    limites: { teamUsers: 20, ordersPerMonth: 5000, storageBytes: 10 * 1024 ** 3, integrations: 20 },
    suporte: 'Prioritário',
    descricao: 'Mais equipe, volume, armazenamento, integrações e suporte.',
  },
  legado: {
    plano: 'legado',
    rotulo: 'Instalação atual sem licença',
    recursos: ['integracoes', 'suporte_prioritario'],
    limites: { teamUsers: null, ordersPerMonth: null, storageBytes: null, integrations: null },
    suporte: 'Como hoje',
    descricao: 'Instalação que já existia antes da licença: nada é trancado sem licença.',
  },
};

export interface PayloadLicenca {
  v: 1;
  licenseId: string;
  installationId: string;
  plan: PlanoLicenca;
  features: RecursoLicenca[];
  limits: Partial<LimitesPlano>;
  support?: string;
  issuedAt: string;
  startsAt: string;
  expiresAt: string;
  graceDays: number;
}

export type EstadoLicenca =
  | 'sem_licenca_legado'
  | 'sem_licenca_gratuito'
  | 'ainda_nao_comecou'
  | 'ativa'
  | 'vencendo'
  | 'carencia'
  | 'vencida'
  | 'invalida';

export interface UsoPlano {
  teamUsers: number;
  ordersThisMonth: number;
  ordersTotal: number;
  storageBytesApprox: number;
  integrations: number;
  products: number;
}

export interface AvaliacaoLicenca {
  estado: EstadoLicenca;
  planoContratado: PlanoLicenca | 'legado' | 'gratuito';
  planoEfetivo: PlanoLicenca | 'legado';
  definicaoEfetiva: DefinicaoPlano;
  recursosEfetivos: RecursoLicenca[];
  limitesEfetivos: LimitesPlano;
  suporteEfetivo: string;
  graceEndsAt: string | null;
  daysToExpire: number | null;
  daysInGraceLeft: number | null;
  avisos: string[];
  /** Sempre verdadeiros por regra: limite/licença nunca trancam isto. */
  leituraLiberada: true;
  exportacaoLiberada: true;
  pedidosExistentesLiberados: true;
  loginLiberado: true;
}

const DIA_MS = 86_400_000;
const dataValida = (valor: unknown): valor is string =>
  typeof valor === 'string' && Number.isFinite(Date.parse(valor));
const limiteValido = (valor: unknown): valor is number | null =>
  valor === null || (typeof valor === 'number' && Number.isInteger(valor) && valor >= 0);

/** Valida forma do payload (assinatura é conferida no servidor). */
export function validarPayloadLicenca(bruto: unknown): PayloadLicenca | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const p = bruto as Record<string, unknown>;
  if (p.v !== 1) return null;
  if (typeof p.licenseId !== 'string' || !p.licenseId.trim() || p.licenseId.length > 80) return null;
  if (typeof p.installationId !== 'string' || !p.installationId.trim() || p.installationId.length > 80)
    return null;
  if (!(PLANOS_LICENCA as readonly string[]).includes(String(p.plan))) return null;
  if (!Array.isArray(p.features) || p.features.some((f) => !(RECURSOS_LICENCA as readonly string[]).includes(String(f))))
    return null;
  if (!p.limits || typeof p.limits !== 'object' || Array.isArray(p.limits)) return null;
  const limits = p.limits as Record<string, unknown>;
  for (const chave of ['teamUsers', 'ordersPerMonth', 'storageBytes', 'integrations']) {
    if (limits[chave] !== undefined && !limiteValido(limits[chave])) return null;
  }
  if (!dataValida(p.issuedAt) || !dataValida(p.startsAt) || !dataValida(p.expiresAt)) return null;
  if (Date.parse(p.startsAt) > Date.parse(p.expiresAt)) return null;
  if (Date.parse(p.issuedAt) > Date.parse(p.expiresAt)) return null;
  const graceDays = p.graceDays === undefined ? CARENCIA_LICENCA_DIAS : p.graceDays;
  if (typeof graceDays !== 'number' || !Number.isInteger(graceDays) || graceDays < 0 || graceDays > CARENCIA_LICENCA_DIAS)
    return null;
  return {
    v: 1,
    licenseId: p.licenseId.trim(),
    installationId: p.installationId.trim(),
    plan: p.plan as PlanoLicenca,
    features: [...new Set(p.features as RecursoLicenca[])],
    limits: {
      ...(limits.teamUsers !== undefined ? { teamUsers: limits.teamUsers as number | null } : {}),
      ...(limits.ordersPerMonth !== undefined
        ? { ordersPerMonth: limits.ordersPerMonth as number | null }
        : {}),
      ...(limits.storageBytes !== undefined
        ? { storageBytes: limits.storageBytes as number | null }
        : {}),
      ...(limits.integrations !== undefined
        ? { integrations: limits.integrations as number | null }
        : {}),
    },
    ...(typeof p.support === 'string' && p.support.trim()
      ? { support: p.support.trim().slice(0, 120) }
      : {}),
    issuedAt: new Date(p.issuedAt).toISOString(),
    startsAt: new Date(p.startsAt).toISOString(),
    expiresAt: new Date(p.expiresAt).toISOString(),
    graceDays,
  };
}

function definicaoComPayload(payload: PayloadLicenca): DefinicaoPlano {
  const base = DEFINICOES_PLANO[payload.plan];
  return {
    ...base,
    recursos: payload.features,
    limites: { ...base.limites, ...payload.limits },
    suporte: payload.support ?? base.suporte,
  };
}

function montar(
  estado: EstadoLicenca,
  contratado: AvaliacaoLicenca['planoContratado'],
  definicao: DefinicaoPlano,
  extras: Partial<AvaliacaoLicenca> = {},
): AvaliacaoLicenca {
  return {
    estado,
    planoContratado: contratado,
    planoEfetivo: definicao.plano,
    definicaoEfetiva: definicao,
    recursosEfetivos: definicao.recursos,
    limitesEfetivos: definicao.limites,
    suporteEfetivo: definicao.suporte,
    graceEndsAt: null,
    daysToExpire: null,
    daysInGraceLeft: null,
    avisos: [],
    leituraLiberada: true,
    exportacaoLiberada: true,
    pedidosExistentesLiberados: true,
    loginLiberado: true,
    ...extras,
  };
}

/**
 * Avalia sem rede. `ultimoVistoEm` impede voltar o relógio para
 * estender licença: o instante efetivo nunca anda para trás.
 */
export function avaliarLicenca(opcoes: {
  payload: PayloadLicenca | null;
  modoSemLicenca: 'legado' | 'gratuito';
  assinaturaValida?: boolean;
  agora?: Date;
  ultimoVistoEm?: string | null;
  uso?: UsoPlano;
}): AvaliacaoLicenca {
  const agoraReal = opcoes.agora ?? new Date();
  const ultimo = opcoes.ultimoVistoEm ? Date.parse(opcoes.ultimoVistoEm) : NaN;
  const agoraMs = Math.max(agoraReal.getTime(), Number.isFinite(ultimo) ? ultimo : 0);
  const avisosRelogio: string[] = [];
  if (Number.isFinite(ultimo) && ultimo - agoraReal.getTime() > DIA_MS) {
    avisosRelogio.push(
      'O relógio do servidor parece atrasado em relação ao último uso registrado; a licença foi avaliada sem voltar no tempo.',
    );
  }
  const avisosUso = (definicao: DefinicaoPlano): string[] => {
    if (!opcoes.uso) return [];
    const avisos: string[] = [];
    const { limites } = definicao;
    if (limites.ordersPerMonth !== null && opcoes.uso.ordersThisMonth >= limites.ordersPerMonth)
      avisos.push(
        'Volume de pedidos do mês atingiu a referência do plano. Pedidos continuam sendo aceitos; avalie renovar/subir de plano.',
      );
    if (limites.storageBytes !== null && opcoes.uso.storageBytesApprox >= limites.storageBytes)
      avisos.push(
        'Armazenamento aproximado atingiu a referência do plano. Nenhum arquivo é apagado por isso.',
      );
    if (limites.teamUsers !== null && opcoes.uso.teamUsers > limites.teamUsers)
      avisos.push(
        'Equipe atual está acima do limite do plano. Ninguém perde acesso; só novo usuário de equipe fica pausado.',
      );
    return avisos;
  };

  if (!opcoes.payload) {
    const definicao =
      opcoes.modoSemLicenca === 'legado' ? DEFINICOES_PLANO.legado : DEFINICOES_PLANO.gratuito;
    return montar(
      opcoes.modoSemLicenca === 'legado' ? 'sem_licenca_legado' : 'sem_licenca_gratuito',
      opcoes.modoSemLicenca,
      definicao,
      {
        avisos: [
          ...avisosRelogio,
          opcoes.modoSemLicenca === 'legado'
            ? 'Instalação atual sem licença: nada está trancado. Importe uma licença quando o plano for definido.'
            : 'Sem licença importada: vale o plano gratuito. Leitura, pedidos e exportação continuam liberados.',
          ...avisosUso(definicao),
        ],
      },
    );
  }

  const payload = opcoes.payload;
  const graceEndsAt = new Date(Date.parse(payload.expiresAt) + payload.graceDays * DIA_MS).toISOString();
  if (opcoes.assinaturaValida === false) {
    const definicao = DEFINICOES_PLANO.gratuito;
    return montar('invalida', payload.plan, definicao, {
      graceEndsAt,
      avisos: [
        ...avisosRelogio,
        'A licença guardada não passou na conferência de assinatura. Recursos novos do plano pago ficam pausados, mas login, leitura, pedidos existentes e exportação continuam.',
        ...avisosUso(definicao),
      ],
    });
  }
  if (agoraReal.getTime() < Date.parse(payload.issuedAt) - DIA_MS) {
    avisosRelogio.push(
      'O relógio do servidor parece anterior à emissão da licença; confira a data/hora do ambiente.',
    );
  }
  const definicao = definicaoComPayload(payload);
  if (agoraMs < Date.parse(payload.startsAt)) {
    const gratuito = DEFINICOES_PLANO.gratuito;
    return montar('ainda_nao_comecou', payload.plan, gratuito, {
      graceEndsAt,
      daysToExpire: Math.ceil((Date.parse(payload.expiresAt) - agoraMs) / DIA_MS),
      avisos: [
        ...avisosRelogio,
        'A licença importada ainda não começou; até lá vale o gratuito para recursos novos.',
        ...avisosUso(gratuito),
      ],
    });
  }
  if (agoraMs <= Date.parse(payload.expiresAt)) {
    const dias = Math.ceil((Date.parse(payload.expiresAt) - agoraMs) / DIA_MS);
    return montar(dias <= 30 ? 'vencendo' : 'ativa', payload.plan, definicao, {
      graceEndsAt,
      daysToExpire: dias,
      avisos: [
        ...avisosRelogio,
        ...(dias <= 30
          ? [`A licença vence em ${dias} dia(s). Depois há ${payload.graceDays} dias de carência sem trancar a gráfica.`]
          : []),
        ...avisosUso(definicao),
      ],
    });
  }
  if (agoraMs <= Date.parse(graceEndsAt)) {
    const dias = Math.ceil((Date.parse(graceEndsAt) - agoraMs) / DIA_MS);
    return montar('carencia', payload.plan, definicao, {
      graceEndsAt,
      daysToExpire: 0,
      daysInGraceLeft: dias,
      avisos: [
        ...avisosRelogio,
        `Licença vencida, em carência por mais ${dias} dia(s): tudo continua funcionando. Renove para não pausar recursos novos do plano pago.`,
        ...avisosUso(definicao),
      ],
    });
  }
  const gratuito = DEFINICOES_PLANO.gratuito;
  return montar('vencida', payload.plan, gratuito, {
    graceEndsAt,
    daysToExpire: 0,
    daysInGraceLeft: 0,
    avisos: [
      ...avisosRelogio,
      'Licença vencida e carência encerrada: só recursos novos do plano pago ficam pausados. Login, leitura, pedidos existentes e exportação continuam liberados e nenhum dado é apagado.',
      ...avisosUso(gratuito),
    ],
  });
}

export const recursoLiberado = (avaliacao: AvaliacaoLicenca, recurso: RecursoLicenca) =>
  avaliacao.recursosEfetivos.includes(recurso);
