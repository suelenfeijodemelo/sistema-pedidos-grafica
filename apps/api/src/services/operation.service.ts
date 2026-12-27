import { temPermissao } from '../domain/permissions';
import { AppError, forbidden } from '../http/errors';
import type { TokenPayload } from '../security/auth';
import type {
  DrizzleOperationRepository,
  ExitRequestRegistro,
  SupportGrantRegistro,
} from '../repositories/operation.repository';
import type { DadosService } from './dados.service';
import type { ProvedorIdentidade } from './installation.service';
import type { CriarSuporteDto } from '../dto/operation.dto';

/**
 * Operação comercial/LGPD/saída (Fase 5, Rodada 5E).
 *
 * - Termos aqui são MINUTA operacional, não parecer jurídico: venda
 *   real exige revisão profissional e aceite da gráfica.
 * - Suporte nunca ganha conta permanente: a administradora da gráfica
 *   autoriza nome/escopo/motivo/prazo curto e recebe um código de uso
 *   temporário mostrado uma vez (banco guarda só o hash). Revogar ou
 *   vencer fecha a conferência na hora.
 * - Cobrança continua fora do sistema (Pix/link/boleto externo) e o
 *   central só registra metadados do pagamento manual.
 * - Saída gera exportação completa para baixar, guarda só contagens
 *   e hash, e confirmar apagamento antes do prazo/checklist é recusado.
 *   Confirmar aqui registra a decisão; apagar Worker/D1/R2 continua
 *   ação operacional separada, com backup e conferência.
 */

const agora = () => new Date().toISOString();
const CHECKLIST_SAIDA = [
  'exportacaoBaixada',
  'arquivosConferidos',
  'canaisDesligados',
  'acessosRevogados',
  'cobrancaEncerrada',
] as const;

async function sha256Hex(texto: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function codigoAleatorio() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binario = '';
  for (const b of bytes) binario += String.fromCharCode(b);
  return `sup_${btoa(binario).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`;
}

const parseJson = (texto: string) => {
  try {
    return JSON.parse(texto) as Record<string, unknown>;
  } catch {
    return {};
  }
};

export class OperationService {
  constructor(
    private repo: DrizzleOperationRepository,
    private dados: DadosService,
    private instalacao?: ProvedorIdentidade,
  ) {}

  private exigir(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'site.operacao')) {
      throw forbidden('Só a administradora gerencia suporte consentido e saída.');
    }
  }

  private suporteDto(g: SupportGrantRegistro) {
    const instante = Date.now();
    const status = g.revokedAt
      ? 'revogado'
      : Date.parse(g.expiresAt) <= instante
        ? 'expirado'
        : 'ativo';
    return {
      id: g.id,
      supportName: g.supportName,
      supportContact: g.supportContact,
      scope: g.scope,
      reason: g.reason,
      status,
      startsAt: g.startsAt,
      expiresAt: g.expiresAt,
      revokedAt: g.revokedAt,
      revokedByName: g.revokedByName || null,
      lastUsedAt: g.lastUsedAt,
      useCount: g.useCount,
      grantedByName: g.grantedByName,
      createdAt: g.createdAt,
    };
  }

  private saidaDto(s: ExitRequestRegistro | null) {
    if (!s) return null;
    const checklist = parseJson(s.checklistJson);
    return {
      id: s.id,
      status: s.status,
      reason: s.reason,
      requestedByName: s.requestedByName,
      requestedAt: s.requestedAt,
      downloadUntil: s.downloadUntil,
      deletionNotBefore: s.deletionNotBefore,
      exportedAt: s.exportedAt,
      exportCounts: parseJson(s.exportCountsJson),
      exportSha256: s.exportSha256 || null,
      checklist: Object.fromEntries(CHECKLIST_SAIDA.map((k) => [k, checklist[k] === true])),
      checklistComplete: CHECKLIST_SAIDA.every((k) => checklist[k] === true),
      deletionConfirmedAt: s.deletionConfirmedAt,
      deletionConfirmedByName: s.deletionConfirmedByName || null,
    };
  }

  async status(usuario: TokenPayload) {
    this.exigir(usuario);
    const [suportes, saida, auditoria, identidade] = await Promise.all([
      this.repo.listarSuportes(),
      this.repo.saidaAtual(),
      this.repo.auditoria(),
      this.instalacao?.identidade(),
    ]);
    return {
      terms: {
        draft: true,
        warning:
          'Minuta operacional para piloto/plano. Não é parecer jurídico: antes de vender de verdade, revise com profissional e registre o aceite da gráfica.',
        controller:
          'A gráfica é controladora dos dados dos clientes dela; quem fornece o sistema atua como operador somente para operar, proteger, dar suporte autorizado e cumprir o contrato.',
        purposes: [
          'operar pedidos, catálogo, arte, produção, entrega e recibos',
          'autenticar usuários e prevenir abuso',
          'enviar avisos contratados e suporte autorizado',
          'backup, segurança, exportação e encerramento',
        ],
        retention:
          'Manter enquanto durar a relação e pelo prazo legal/contratual aplicável; na saída, exportar, aguardar o prazo de download e só então apagar ambiente e backups conforme o checklist.',
        subprocessors: [
          { name: 'Cloudflare', use: 'Worker, banco D1 e arquivos R2 da instalação' },
          { name: 'Brevo', use: 'e-mail transacional, quando ativado pela gráfica' },
          { name: 'WAHA', use: 'WhatsApp, somente quando a gráfica ativar e autorizar' },
        ],
        rights:
          'Titulares pedem acesso, correção, exportação e eliminação à gráfica controladora; o operador ajuda dentro do prazo e escopo combinados, sem usar os dados para finalidade própria.',
        support:
          'Sem conta permanente de suporte: autorização temporária da administradora, escopo e prazo curtos, registro e revogação imediata.',
        billing:
          'Cobrança fora do sistema no início (Pix/link/boleto externo); o central registra só metadados do pagamento manual, sem conteúdo da gráfica.',
        exit: 'Exportação completa para baixar, prazo combinado, checklist e confirmação antes de apagar; central guarda só datas, contagens e hash.',
      },
      installationId: identidade?.installationId ?? null,
      supportGrants: suportes.map((g) => this.suporteDto(g)),
      exit: this.saidaDto(saida),
      audit: auditoria.map((a) => ({
        id: a.id,
        action: a.action,
        actorName: a.actorName,
        subjectId: a.subjectId,
        details: parseJson(a.detailsJson),
        createdAt: a.createdAt,
      })),
    };
  }

  async criarSuporte(usuario: TokenPayload, dto: CriarSuporteDto) {
    this.exigir(usuario);
    const code = codigoAleatorio();
    const inicio = new Date();
    const grant = await this.repo.criarSuporte({
      supportName: dto.supportName,
      supportContact: dto.supportContact ?? '',
      scope: dto.scope,
      reason: dto.reason,
      codeHash: await sha256Hex(code),
      startsAt: inicio.toISOString(),
      expiresAt: new Date(inicio.getTime() + dto.durationHours * 3_600_000).toISOString(),
      grantedById: usuario.sub,
      grantedByName: usuario.name,
      createdAt: inicio.toISOString(),
      updatedAt: inicio.toISOString(),
    });
    await this.repo.auditar({
      action: 'suporte_autorizado',
      actorId: usuario.sub,
      actorName: usuario.name,
      subjectId: grant.id,
      detailsJson: JSON.stringify({ scope: dto.scope, durationHours: dto.durationHours }),
      createdAt: agora(),
    });
    return { grant: this.suporteDto(grant), code, codeShownOnce: true };
  }

  async revogarSuporte(usuario: TokenPayload, id: number) {
    this.exigir(usuario);
    const grant = await this.repo.suportePorId(id);
    if (!grant) throw new AppError('NAO_ENCONTRADO');
    if (!grant.revokedAt) {
      await this.repo.atualizarSuporte(id, {
        revokedAt: agora(),
        revokedById: usuario.sub,
        revokedByName: usuario.name,
        updatedAt: agora(),
      });
      await this.repo.auditar({
        action: 'suporte_revogado',
        actorId: usuario.sub,
        actorName: usuario.name,
        subjectId: id,
        detailsJson: '{}',
        createdAt: agora(),
      });
    }
    return { grant: this.suporteDto((await this.repo.suportePorId(id))!) };
  }

  /** Conferência pública do código: não cria conta nem devolve dado. */
  async conferirSuporte(code: string) {
    const grant = await this.repo.suportePorHash(await sha256Hex(code.trim()));
    const instante = Date.now();
    if (
      !grant ||
      grant.revokedAt ||
      Date.parse(grant.startsAt) > instante ||
      Date.parse(grant.expiresAt) <= instante
    ) {
      throw new AppError('SUPORTE_NAO_AUTORIZADO');
    }
    await this.repo.atualizarSuporte(grant.id, {
      lastUsedAt: agora(),
      useCount: grant.useCount + 1,
      updatedAt: agora(),
    });
    await this.repo.auditar({
      action: 'suporte_codigo_conferido',
      actorId: null,
      actorName: grant.supportName,
      subjectId: grant.id,
      detailsJson: JSON.stringify({ scope: grant.scope }),
      createdAt: agora(),
    });
    return {
      authorized: true,
      supportName: grant.supportName,
      scope: grant.scope,
      expiresAt: grant.expiresAt,
      permanentAccount: false,
    };
  }

  async iniciarSaida(usuario: TokenPayload, reason: string, downloadDays: number) {
    this.exigir(usuario);
    const atual = await this.repo.saidaAtual();
    if (atual && (atual.status === 'aberta' || atual.status === 'exportada')) {
      return { exit: this.saidaDto(atual), alreadyOpen: true };
    }
    const inicio = new Date();
    const prazo = new Date(inicio.getTime() + downloadDays * 86_400_000).toISOString();
    const saida = await this.repo.criarSaida({
      status: 'aberta',
      reason,
      requestedById: usuario.sub,
      requestedByName: usuario.name,
      requestedAt: inicio.toISOString(),
      downloadUntil: prazo,
      deletionNotBefore: prazo,
      checklistJson: JSON.stringify(Object.fromEntries(CHECKLIST_SAIDA.map((k) => [k, false]))),
      createdAt: inicio.toISOString(),
      updatedAt: inicio.toISOString(),
    });
    await this.repo.auditar({
      action: 'saida_aberta',
      actorId: usuario.sub,
      actorName: usuario.name,
      subjectId: saida.id,
      detailsJson: JSON.stringify({ downloadDays }),
      createdAt: agora(),
    });
    return { exit: this.saidaDto(saida), alreadyOpen: false };
  }

  async exportarSaida(usuario: TokenPayload) {
    this.exigir(usuario);
    const saida = await this.repo.saidaAtual();
    if (!saida || (saida.status !== 'aberta' && saida.status !== 'exportada')) {
      throw new AppError('SAIDA_NAO_ABERTA');
    }
    const [produtos, pedidos, clientes] = await Promise.all([
      this.dados.exportarProdutos(usuario, 'json'),
      this.dados.exportarPedidos(usuario, {}),
      this.dados.exportarClientes(usuario, {}),
    ]);
    const identidade = await this.instalacao?.identidade();
    const counts = {
      products: produtos.linhas,
      orders: pedidos.linhas,
      customers: clientes.linhas,
    };
    const conteudo = JSON.stringify(
      {
        formatVersion: 1,
        kind: 'exportacao-completa-saida',
        generatedAt: agora(),
        installationId: identidade?.installationId ?? null,
        businessName: identidade?.businessName ?? null,
        counts,
        warning:
          'Arquivo com dados da gráfica e de clientes. Guarde fora do sistema, com acesso restrito. O central não recebe este conteúdo.',
        products: JSON.parse(produtos.conteudo) as unknown,
        ordersCsv: pedidos.conteudo,
        customersCsv: clientes.conteudo,
      },
      null,
      2,
    );
    const hash = await sha256Hex(conteudo);
    await this.repo.atualizarSaida(saida.id, {
      status: 'exportada',
      exportedAt: agora(),
      exportCountsJson: JSON.stringify(counts),
      exportSha256: hash,
      updatedAt: agora(),
    });
    await this.repo.auditar({
      action: 'saida_exportada',
      actorId: usuario.sub,
      actorName: usuario.name,
      subjectId: saida.id,
      detailsJson: JSON.stringify({ counts, sha256: hash }),
      createdAt: agora(),
    });
    return {
      nome: `exportacao-saida-${agora().slice(0, 10)}.json`,
      tipo: 'application/json; charset=utf-8',
      conteudo,
      linhas: produtos.linhas + pedidos.linhas + clientes.linhas,
    };
  }

  async atualizarSaida(
    usuario: TokenPayload,
    checklist: Partial<Record<(typeof CHECKLIST_SAIDA)[number], boolean>> | undefined,
    confirmDeletion: boolean,
  ) {
    this.exigir(usuario);
    const saida = await this.repo.saidaAtual();
    if (!saida || saida.status === 'encerrada' || saida.status === 'cancelada') {
      throw new AppError('SAIDA_NAO_ABERTA');
    }
    const atual = parseJson(saida.checklistJson);
    const novo = Object.fromEntries(
      CHECKLIST_SAIDA.map((k) => [k, checklist?.[k] ?? atual[k] === true]),
    );
    if (confirmDeletion) {
      if (Date.parse(saida.deletionNotBefore) > Date.now()) {
        throw new AppError('SAIDA_PRAZO_NAO_VENCEU');
      }
      if (!saida.exportedAt || !CHECKLIST_SAIDA.every((k) => novo[k] === true)) {
        throw new AppError('SAIDA_CHECKLIST_INCOMPLETO');
      }
    }
    const atualizada = await this.repo.atualizarSaida(saida.id, {
      checklistJson: JSON.stringify(novo),
      ...(confirmDeletion
        ? {
            status: 'encerrada',
            deletionConfirmedAt: agora(),
            deletionConfirmedById: usuario.sub,
            deletionConfirmedByName: usuario.name,
          }
        : {}),
      updatedAt: agora(),
    });
    await this.repo.auditar({
      action: confirmDeletion ? 'saida_apagamento_confirmado' : 'saida_checklist_atualizado',
      actorId: usuario.sub,
      actorName: usuario.name,
      subjectId: saida.id,
      detailsJson: JSON.stringify({ checklist: novo }),
      createdAt: agora(),
    });
    return { exit: this.saidaDto(atualizada) };
  }
}
