/**
 * Estudo (Rodada 6B): exportar/importar é a porta de saída dos dados
 * — por isso permissão própria, registro de quem exportou (sem
 * guardar o conteúdo) e importação sempre com prévia antes de gravar.
 * Produto importado nasce inativo para revisão: arquivo de fora nunca
 * entra vendendo sozinho. CSV neutraliza célula que viraria fórmula
 * na planilha (proteção contra injeção de fórmula).
 */
import { lerCsv, montarCsv, normalizarNomeDados, type CelulaCsv } from '../domain/dados';
import { temPermissao } from '../domain/permissions';
import { AppError, ConflictError, ValidationError, forbidden } from '../http/errors';
import type { TokenPayload } from '../security/auth';
import type { DrizzleDadosRepository } from '../repositories/dados.repository';
import type { ProductsRepository, ProdutoRegistro } from '../repositories/products.repository';
import type { FinishesRepository } from '../repositories/finishes.repository';
import {
  atualizarProdutoSchema,
  criarProdutoSchema,
  parseVariations,
} from '../dto/products.dto';
import type {
  ConfirmarImportacaoProdutosDto,
  ExportacaoPeriodoQuery,
  FeedOlxConfigDto,
  FeedOlxExportDto,
  ImportarProdutosDto,
} from '../dto/dados.dto';
import {
  aplicarAjustePercentualCentavos,
  faixaPrecoVigente,
  menorPrecoProdutoCentavos,
} from '@cardgraf/regras/pricing';
import type { ProvedorIdentidade } from './installation.service';
import { IDENTIDADE_NEUTRA, slugIdentidade } from '@cardgraf/regras/identidade';
import { hojeNaLoja } from '@cardgraf/regras/datas';
import { inicioDoDiaNoFuso } from './notificacoes-externas.service';

/**
 * Exportação/importação (Fase 4, Rodada 4B — decisões A).
 *
 * - Produtos saem em CSV (Excel BR: BOM + ;) e JSON, com faixas,
 *   acabamentos vinculados, arte, área mínima, variações, preço,
 *   prazo, ativo e foto. Chave interna do R2 nunca sai.
 * - Pedidos/clientes saem em CSV com período e colunas escolhidas;
 *   contém dado pessoal, então exige `dados.exportar` (nasce só da
 *   administradora), registra quem/quando e não guarda o conteúdo.
 * - Feed OLX (4D) reaproveita o cadastro e o "a partir de" do
 *   catálogo, com seleção/ajuste da dona e conferência antes do
 *   download; não promete API da plataforma nem estoque.
 * - Importação é só de produtos, com prévia (entra/atualiza/recusa
 *   nomeando linha e campo) e nada grava antes da confirmação do
 *   MESMO arquivo (hash da prévia). Produto novo nasce INATIVO;
 *   duplicidade no arquivo ou contra o cadastro recusa a linha;
 *   sobrescrever preço de produto existente exige confirmação
 *   explícita separada. Foto/gabarito não são importados (endereço
 *   externo não é buscado pelo servidor): o existente preserva os
 *   dele e o novo nasce sem foto, para a administradora enviar.
 */

const MAX_LINHAS_IMPORTACAO = 500;
const MAX_COLUNAS_IMPORTACAO = 60;
const MAX_CELULA_IMPORTACAO = 20_000;
const MAX_LINHAS_EXPORTACAO = 5_000;

const agora = () => new Date().toISOString();
const dataArquivo = () => agora().slice(0, 10);

export interface ArquivoExportado {
  nome: string;
  tipo: string;
  conteudo: string;
  linhas: number;
}

export const COLUNAS_PEDIDOS = [
  'id',
  'codigo',
  'criado_em',
  'atualizado_em',
  'cliente',
  'email',
  'whatsapp',
  'documento',
  'endereco',
  'cep',
  'numero',
  'referencia',
  'status_producao',
  'status_pagamento',
  'subtotal_centavos',
  'desconto_centavos',
  'desconto_faixas_centavos',
  'desconto_geral_centavos',
  'acabamentos_centavos',
  'arte_centavos',
  'total_centavos',
  'falta_pagar_centavos',
  'forma_pagamento',
  'entrega_tipo',
  'ponto_retirada',
  'prazo',
  'atendente',
  'observacoes',
] as const;

export const COLUNAS_CLIENTES = [
  'id_ficha',
  'id_conta',
  'nome',
  'email',
  'whatsapp',
  'documento',
  'endereco',
  'nascimento',
  'tipo_pessoa',
  'arquivado',
  'criado_em',
  'atualizado_em',
] as const;

const COLUNAS_PRODUTOS_CSV = [
  'id',
  'nome',
  'categoria',
  'descricao',
  'ativo',
  'forma_cobranca',
  'preco_base_centavos',
  'preco_m2_centavos',
  'aceita_recorte',
  'recorte_extra_m2_centavos',
  'arte_centavos',
  'prazo_dias',
  'area_minima_m2_x10000',
  'largura_minima_mm',
  'altura_minima_mm',
  'desconto_geral_com_faixas',
  'foto_url',
  'tem_gabarito',
  'gabarito_nome',
  'tamanhos_json',
  'cores_json',
  'variacoes_json',
  'faixas_json',
  'acabamentos_json',
  'criado_em',
];

async function hashTexto(texto: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function periodoIso(query: ExportacaoPeriodoQuery, fuso = IDENTIDADE_NEUTRA.timezone) {
  const valida = (data: string | undefined, campo: string) => {
    if (!data) return null;
    const [ano, mes, dia] = data.split('-').map(Number);
    const d = new Date(Date.UTC(ano, mes - 1, dia));
    if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
      throw new ValidationError(`O campo ${campo} tem uma data inválida.`, undefined, 'VALIDACAO');
    }
    return data;
  };
  const de = valida(query.from, 'De (from)');
  const ate = valida(query.to, 'Até (to)');
  if (de && ate && de > ate) {
    throw new ValidationError(
      'O período está invertido: o campo De (from) precisa ser igual ou antes do Até (to).',
      undefined,
      'VALIDACAO',
    );
  }
  // Dia civil no fuso da instalação (fronteira real, sem UTC fixo).
  const inicio = de ? inicioDoDiaNoFuso(fuso, new Date(`${de}T12:00:00.000Z`)) : null;
  let fim: string | null = null;
  if (ate) {
    const [ano, mes, dia] = ate.split('-').map(Number);
    const seguinte = new Date(Date.UTC(ano, mes - 1, dia + 1, 12));
    fim = inicioDoDiaNoFuso(fuso, seguinte);
  }
  return { inicio, fim, filtros: { from: de, to: ate } };
}

function colunasEscolhidas(
  pedidas: string | undefined,
  disponiveis: readonly string[],
): string[] {
  if (!pedidas?.trim()) return [...disponiveis];
  const lista = pedidas.split(',').map((c) => c.trim()).filter(Boolean);
  const invalida = lista.find((c) => !disponiveis.includes(c));
  if (invalida) {
    throw new ValidationError(
      `A coluna "${invalida}" não existe nesta exportação. Colunas válidas: ${disponiveis.join(', ')}.`,
      undefined,
      'VALIDACAO',
    );
  }
  // Mantém a ordem oficial, sem repetir.
  return disponiveis.filter((c) => lista.includes(c));
}

type LinhaImportacao = {
  numero: number;
  bruto: Record<string, unknown>;
};

interface ProdutoNormalizado {
  id: number | null;
  dados: Record<string, unknown>;
}

interface ItemPrevia {
  linha: number;
  nome: string;
  acao: 'criar' | 'atualizar' | 'recusar';
  produtoId: number | null;
  mudaPreco: boolean;
  motivos: string[];
}

export class DadosService {
  constructor(
    private dados: DrizzleDadosRepository,
    private products: ProductsRepository,
    private finishes: FinishesRepository,
    private instalacao?: ProvedorIdentidade,
  ) {}

  private exigirExportar(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'dados.exportar')) {
      throw forbidden('Você não tem permissão para exportar dados.');
    }
  }

  private exigirImportar(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'dados.importar')) {
      throw forbidden('Você não tem permissão para importar produtos.');
    }
  }

  private async identidadeAtual() {
    return (await this.instalacao?.identidade()) ?? IDENTIDADE_NEUTRA;
  }

  private async slugAtual() {
    return slugIdentidade(await this.identidadeAtual());
  }

  private async registrar(
    usuario: TokenPayload,
    direcao: 'exportacao' | 'importacao',
    entidade: 'produtos' | 'pedidos' | 'clientes',
    formato: 'csv' | 'json',
    extras: {
      filtros?: unknown;
      colunas?: string[];
      linhas?: number;
      criados?: number;
      atualizados?: number;
      recusados?: number;
      arquivo?: string;
    },
  ) {
    await this.dados.registrar({
      direction: direcao,
      entity: entidade,
      format: formato,
      actorId: usuario.sub,
      actorName: usuario.name,
      filtersJson: JSON.stringify(extras.filtros ?? {}),
      columnsJson: JSON.stringify(extras.colunas ?? []),
      rowCount: extras.linhas ?? 0,
      createdCount: extras.criados ?? 0,
      updatedCount: extras.atualizados ?? 0,
      rejectedCount: extras.recusados ?? 0,
      fileName: extras.arquivo ?? '',
      createdAt: agora(),
    });
  }

  /** Produtos completos do cadastro (ativos e inativos), sem chave R2. */
  private async produtosCompletos() {
    const lista = await this.products.listarTodos();
    if (lista.length > MAX_LINHAS_EXPORTACAO) {
      throw new ValidationError(
        `Há produtos demais para exportar de uma vez (máx. ${MAX_LINHAS_EXPORTACAO}).`,
        undefined,
        'VALIDACAO',
      );
    }
    const ids = lista.map((p) => p.id);
    const [faixas, vinculos] = await Promise.all([
      this.products.faixasDosProdutos ? this.products.faixasDosProdutos(ids) : [],
      this.finishes.vinculosDosProdutos(ids),
    ]);
    return lista.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      description: p.description,
      active: p.active === 1,
      pricingMode: p.pricingMode === 'm2' ? 'm2' : 'unidade',
      basePriceCents: p.basePriceCents,
      pricePerM2Cents: p.pricePerM2Cents,
      supportsCut: p.supportsCut === 1,
      cutExtraPerM2Cents: p.cutExtraPerM2Cents,
      artFeeCents: p.artFeeCents,
      productionDays: p.productionDays,
      minAreaM2X10000: p.minAreaM2X10000,
      minWidthMm: p.minWidthMm,
      minHeightMm: p.minHeightMm,
      globalDiscountWithPriceTiers: p.globalDiscountWithPriceTiers === 1,
      photoUrl: p.photoKey ? `/api/products/${p.id}/photo` : null,
      hasTemplate: Boolean(p.templateKey),
      templateName: p.templateName,
      sizes: JSON.parse(p.sizes || '[]') as unknown,
      colorOptions: JSON.parse(p.colorOptions || '[]') as unknown,
      variations: parseVariations(p.variations).map((v) => ({
        id: v.id,
        label: v.label,
        description: v.description ?? '',
        productionDays: v.productionDays ?? null,
        factor: v.factor ?? 1,
        photoUrl: v.photoKey ? `/api/products/${p.id}/variations/${v.id}/photo` : null,
      })),
      priceTiers: faixas
        .filter((f) => f.productId === p.id)
        .map((f) => ({
          variationId: f.variationId,
          minQuantity: f.minQuantity,
          discountPercentX100: f.discountPercentX100,
          active: f.active === 1,
          startsOn: f.startsOn,
          endsOn: f.endsOn,
        })),
      finishes: vinculos
        .filter(({ vinculo }) => vinculo.productId === p.id)
        .map(({ vinculo, acabamento }) => ({
          finishId: vinculo.finishId,
          finishName: acabamento.name,
          finishActive: acabamento.active === 1,
          variationId: vinculo.variationId,
          priceOverrideCents: vinculo.priceOverrideCents,
          required: vinculo.required === 1,
          selectionMode: vinculo.selectionMode,
          groupKey: vinculo.groupKey,
          active: vinculo.active === 1,
          sortOrder: vinculo.sortOrder,
        })),
      createdAt: p.createdAt,
    }));
  }

  async exportarProdutos(
    usuario: TokenPayload,
    formato: 'csv' | 'json',
  ): Promise<ArquivoExportado> {
    this.exigirExportar(usuario);
    const produtos = await this.produtosCompletos();
    const nome = `${await this.slugAtual()}-produtos-${dataArquivo()}.${formato}`;
    let conteudo: string;
    if (formato === 'json') {
      conteudo = JSON.stringify(
        { formatVersion: 1, generatedAt: agora(), products: produtos },
        null,
        2,
      );
    } else {
      const linhas: Record<string, CelulaCsv>[] = produtos.map((p) => ({
        id: p.id,
        nome: p.name,
        categoria: p.category,
        descricao: p.description,
        ativo: p.active,
        forma_cobranca: p.pricingMode,
        preco_base_centavos: p.basePriceCents,
        preco_m2_centavos: p.pricePerM2Cents,
        aceita_recorte: p.supportsCut,
        recorte_extra_m2_centavos: p.cutExtraPerM2Cents,
        arte_centavos: p.artFeeCents,
        prazo_dias: p.productionDays,
        area_minima_m2_x10000: p.minAreaM2X10000,
        largura_minima_mm: p.minWidthMm,
        altura_minima_mm: p.minHeightMm,
        desconto_geral_com_faixas: p.globalDiscountWithPriceTiers,
        foto_url: p.photoUrl,
        tem_gabarito: p.hasTemplate,
        gabarito_nome: p.templateName,
        tamanhos_json: JSON.stringify(p.sizes),
        cores_json: JSON.stringify(p.colorOptions),
        variacoes_json: JSON.stringify(p.variations),
        faixas_json: JSON.stringify(p.priceTiers),
        acabamentos_json: JSON.stringify(p.finishes),
        criado_em: p.createdAt,
      }));
      conteudo = montarCsv(COLUNAS_PRODUTOS_CSV, linhas);
    }
    await this.registrar(usuario, 'exportacao', 'produtos', formato, {
      linhas: produtos.length,
      arquivo: nome,
    });
    return {
      nome,
      tipo: formato === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
      conteudo,
      linhas: produtos.length,
    };
  }

  async exportarPedidos(
    usuario: TokenPayload,
    query: ExportacaoPeriodoQuery,
  ): Promise<ArquivoExportado> {
    this.exigirExportar(usuario);
    const identidadePeriodo = await this.identidadeAtual();
    const { inicio, fim, filtros } = periodoIso(query, identidadePeriodo.timezone);
    const colunas = colunasEscolhidas(query.columns, COLUNAS_PEDIDOS);
    const pedidos = await this.dados.pedidosNoPeriodo(inicio, fim, MAX_LINHAS_EXPORTACAO + 1);
    if (pedidos.length > MAX_LINHAS_EXPORTACAO) {
      throw new ValidationError(
        `O período passa de ${MAX_LINHAS_EXPORTACAO} pedidos. Escolha um período menor.`,
        undefined,
        'VALIDACAO',
      );
    }
    const contas = await this.dados.contasClientes();
    const emailPorConta = new Map(contas.map((u) => [u.id, u.email ?? '']));
    const linhas: Record<string, CelulaCsv>[] = pedidos.map((o) => ({
      id: o.id,
      codigo: o.code,
      criado_em: o.createdAt,
      atualizado_em: o.updatedAt,
      cliente: o.clientName,
      email: o.clientEmail || (o.clientUserId ? (emailPorConta.get(o.clientUserId) ?? '') : ''),
      whatsapp: o.whatsapp,
      documento: o.document,
      endereco: o.address,
      cep: o.cep,
      numero: o.addressNumber,
      referencia: o.addressReference,
      status_producao: o.productionStatus,
      status_pagamento: o.paymentStatus,
      subtotal_centavos: o.subtotalCents,
      desconto_centavos: o.discountCents,
      desconto_faixas_centavos: o.tierDiscountCents,
      desconto_geral_centavos: o.globalDiscountCents,
      acabamentos_centavos: o.finishesTotalCents,
      arte_centavos: o.artFeeCents,
      total_centavos: o.totalCents,
      falta_pagar_centavos: o.amountDueCents,
      forma_pagamento: o.paymentMethod,
      entrega_tipo: o.deliveryType,
      ponto_retirada: o.pickupPointName,
      prazo: o.dueDate,
      atendente: o.attendantName,
      observacoes: o.notes,
    }));
    const nome = `${slugIdentidade(identidadePeriodo)}-pedidos-${dataArquivo()}.csv`;
    await this.registrar(usuario, 'exportacao', 'pedidos', 'csv', {
      filtros,
      colunas,
      linhas: pedidos.length,
      arquivo: nome,
    });
    return { nome, tipo: 'text/csv; charset=utf-8', conteudo: montarCsv(colunas, linhas), linhas: pedidos.length };
  }

  async exportarClientes(
    usuario: TokenPayload,
    query: ExportacaoPeriodoQuery,
  ): Promise<ArquivoExportado> {
    this.exigirExportar(usuario);
    const identidadePeriodo = await this.identidadeAtual();
    const { inicio, fim, filtros } = periodoIso(query, identidadePeriodo.timezone);
    const colunas = colunasEscolhidas(query.columns, COLUNAS_CLIENTES);
    const [fichas, contas] = await Promise.all([
      this.dados.fichasNoPeriodo(inicio, fim, MAX_LINHAS_EXPORTACAO + 1),
      this.dados.contasClientes(),
    ]);
    const contaPorId = new Map(contas.map((u) => [u.id, u]));
    const contasComFicha = new Set(fichas.map((f) => f.userId).filter(Boolean));
    const linhas: Record<string, CelulaCsv>[] = fichas.map((f) => {
      const conta = f.userId ? contaPorId.get(f.userId) : undefined;
      return {
        id_ficha: f.id,
        id_conta: f.userId,
        nome: f.name,
        email: conta?.email ?? '',
        whatsapp: f.whatsapp,
        documento: f.document,
        endereco: f.address,
        nascimento: f.birthDate,
        tipo_pessoa: f.personType,
        arquivado: Boolean(f.archivedAt),
        criado_em: f.createdAt,
        atualizado_em: f.updatedAt,
      };
    });
    // Conta de cliente sem ficha também é cliente: entra sem inventar ficha.
    for (const conta of contas) {
      if (contasComFicha.has(conta.id)) continue;
      if (inicio && conta.createdAt < inicio) continue;
      if (fim && conta.createdAt >= fim) continue;
      linhas.push({
        id_ficha: null,
        id_conta: conta.id,
        nome: conta.name,
        email: conta.email ?? '',
        whatsapp: conta.whatsapp ?? '',
        documento: conta.document ?? '',
        endereco: conta.address ?? '',
        nascimento: conta.birthDate,
        tipo_pessoa: conta.personType,
        arquivado: false,
        criado_em: conta.createdAt,
        atualizado_em: conta.createdAt,
      });
    }
    if (linhas.length > MAX_LINHAS_EXPORTACAO) {
      throw new ValidationError(
        `O período passa de ${MAX_LINHAS_EXPORTACAO} clientes. Escolha um período menor.`,
        undefined,
        'VALIDACAO',
      );
    }
    const nome = `${slugIdentidade(identidadePeriodo)}-clientes-${dataArquivo()}.csv`;
    await this.registrar(usuario, 'exportacao', 'clientes', 'csv', {
      filtros,
      colunas,
      linhas: linhas.length,
      arquivo: nome,
    });
    return { nome, tipo: 'text/csv; charset=utf-8', conteudo: montarCsv(colunas, linhas), linhas: linhas.length };
  }


  // ---------- Feed de produtos para a OLX (Rodada 4D) ----------

  private async configFeedOlx(produtos: { id: number }[]) {
    const bruto = await this.dados.lerConfig('feed_olx_config_v1');
    if (!bruto) {
      return {
        adjustmentPercentX100: 0,
        includedProductIds: produtos.map((p) => p.id),
        configured: false,
      };
    }
    try {
      const parsed = JSON.parse(bruto) as {
        adjustmentPercentX100?: unknown;
        includedProductIds?: unknown;
      };
      const ajuste = Number(parsed.adjustmentPercentX100);
      const ids = Array.isArray(parsed.includedProductIds)
        ? parsed.includedProductIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)
        : produtos.map((p) => p.id);
      return {
        adjustmentPercentX100:
          Number.isInteger(ajuste) && ajuste >= -9000 && ajuste <= 100_000 ? ajuste : 0,
        includedProductIds: [...new Set(ids)],
        configured: true,
      };
    } catch {
      // Configuração ilegível não derruba a tela: volta ao padrão
      // (todos selecionados, sem ajuste) e a dona salva de novo.
      return {
        adjustmentPercentX100: 0,
        includedProductIds: produtos.map((p) => p.id),
        configured: false,
      };
    }
  }

  private origemSegura(origem: string) {
    try {
      const url = new URL(origem);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
      return url.origin;
    } catch {
      return '';
    }
  }

  private async montarFeedOlx(origemBruta: string) {
    const origem = this.origemSegura(origemBruta);
    const produtos = await this.produtosCompletos();
    const config = await this.configFeedOlx(produtos);
    const selecionados = new Set(config.includedProductIds);
    const geradoEm = agora();
    const hojeFeed = hojeNaLoja(new Date(), (await this.identidadeAtual()).timezone);
    const percentual = (x100: number) =>
      `${(x100 / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
    const reais = (centavos: number) =>
      (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    const itens = produtos.map((p) => {
      const sizes = p.sizes as { label: string; factor: number }[];
      const colorOptions = p.colorOptions as { colors: number; factor: number }[];
      const faixasVigentes = p.priceTiers.filter((f) =>
        faixaPrecoVigente(
          {
            minQuantity: f.minQuantity,
            discountPercentX100: f.discountPercentX100,
            active: f.active,
            startsOn: f.startsOn,
            endsOn: f.endsOn,
          },
          hojeFeed,
        ),
      );
      const precoCatalogoCents = menorPrecoProdutoCentavos({
        pricingMode: p.pricingMode,
        basePriceCents: p.basePriceCents,
        pricePerM2Cents: p.pricePerM2Cents,
        sizes,
        colorOptions,
        variations: p.variations,
        priceTiers: p.priceTiers,
      });
      const precoFeedCents = aplicarAjustePercentualCentavos(
        precoCatalogoCents,
        config.adjustmentPercentX100,
      );
      const fotoRelativa =
        p.photoUrl ?? p.variations.find((v) => v.photoUrl)?.photoUrl ?? null;
      const fotoUrl = fotoRelativa ? `${origem}${fotoRelativa}` : null;
      const acabamentos = [
        ...new Set(
          p.finishes
            .filter((f) => f.active && f.finishActive)
            .map((f) => f.finishName),
        ),
      ];
      const variacoes = p.variations.map((v) => v.label).filter(Boolean);
      const tamanhos = sizes.map((t) => t.label).filter(Boolean);
      const cores = colorOptions.map((c) => `${c.colors} cor(es)`);
      const unidadePreco = p.pricingMode === 'm2' ? 'm²' : 'unidade';
      const linhasDescricao = [
        p.description.trim(),
        `Preço a partir de ${reais(precoFeedCents)} por ${unidadePreco}.`,
        p.pricingMode === 'm2' && p.supportsCut
          ? `Com recorte, o adicional é de ${reais(p.cutExtraPerM2Cents)} por m² sobre o preço do m².`
          : '',
        ...faixasVigentes
          .filter((f) => f.discountPercentX100 > 0)
          .map(
            (f) =>
              `Preço cai a partir de ${f.minQuantity} un. (${percentual(f.discountPercentX100)} de desconto na faixa vigente).`,
          ),
        variacoes.length ? `Variações: ${variacoes.join(', ')}.` : '',
        tamanhos.length ? `Tamanhos: ${tamanhos.join(', ')}.` : '',
        cores.length ? `Impressão: ${cores.join(', ')}.` : '',
        acabamentos.length ? `Acabamentos disponíveis: ${acabamentos.join(', ')}.` : '',
        p.artFeeCents > 0
          ? `Criação de arte: ${reais(p.artFeeCents)} por item do pedido, quando contratada.`
          : 'Criação de arte grátis neste produto, quando contratada.',
        `Prazo de produção: ${p.productionDays} dia(s) úteis após a aprovação da arte e a confirmação do pagamento.`,
        'Produto feito sob encomenda; disponibilidade conforme o prazo de produção informado.',
      ].filter(Boolean);

      const motivos: string[] = [];
      if (!selecionados.has(p.id)) motivos.push('Não selecionado para o feed.');
      if (!p.active) motivos.push('Produto inativo/indisponível no catálogo.');
      if (!fotoUrl) motivos.push('Sem foto do produto ou de uma variação.');
      if (!(precoCatalogoCents > 0) || !(precoFeedCents > 0)) {
        motivos.push('Sem preço válido no catálogo para anunciar.');
      }
      if (!p.name.trim()) motivos.push('Sem nome/título.');
      if (!p.category.trim()) motivos.push('Sem categoria.');

      return {
        productId: p.id,
        title: p.name,
        category: p.category,
        description: linhasDescricao.join('\n'),
        selected: selecionados.has(p.id),
        active: p.active,
        included: motivos.length === 0,
        reasons: motivos,
        catalogPriceFromCents: precoCatalogoCents,
        feedPriceFromCents: precoFeedCents,
        priceUnit: unidadePreco,
        photoUrl: fotoUrl,
        productionDays: p.productionDays,
        availability: p.active ? 'sob_encomenda' : 'indisponivel',
        priceTiers: faixasVigentes,
        variations: p.variations.map((v) => ({
          id: v.id,
          label: v.label,
          description: v.description,
          productionDays: v.productionDays,
          photoUrl: v.photoUrl ? `${origem}${v.photoUrl}` : null,
        })),
        finishes: acabamentos,
      };
    });

    const incluidos = itens.filter((i) => i.included);
    const excluidos = itens.filter((i) => !i.included);
    const previewHash = await hashTexto(
      JSON.stringify({ config, origem, itens }),
    );
    return {
      marketplace: 'OLX',
      generatedAt: geradoEm,
      previewHash,
      config,
      totals: {
        products: itens.length,
        included: incluidos.length,
        excluded: excluidos.length,
      },
      items: itens,
      includedItems: incluidos,
      excludedItems: excluidos,
      note: 'Arquivo estruturado para conferência e uso manual onde a plataforma aceitar; não é uma integração automática com a OLX e não informa estoque.',
    };
  }

  async previaFeedOlx(usuario: TokenPayload, origem: string) {
    this.exigirExportar(usuario);
    return this.montarFeedOlx(origem);
  }

  async salvarConfigFeedOlx(
    usuario: TokenPayload,
    dto: FeedOlxConfigDto,
    origem: string,
  ) {
    this.exigirExportar(usuario);
    const produtos = await this.products.listarTodos();
    const existentes = new Set(produtos.map((p) => p.id));
    const ids = [...new Set(dto.includedProductIds)];
    const inexistente = ids.find((id) => !existentes.has(id));
    if (inexistente !== undefined) {
      throw new ValidationError(
        `O produto ${inexistente} selecionado para o feed não existe mais. Atualize a conferência e tente de novo.`,
        undefined,
        'VALIDACAO',
      );
    }
    await this.dados.gravarConfig(
      'feed_olx_config_v1',
      JSON.stringify({
        adjustmentPercentX100: dto.adjustmentPercentX100,
        includedProductIds: ids,
        updatedById: usuario.sub,
        updatedByName: usuario.name,
        updatedAt: agora(),
      }),
    );
    return this.montarFeedOlx(origem);
  }

  async exportarFeedOlx(
    usuario: TokenPayload,
    dto: FeedOlxExportDto,
    origem: string,
  ): Promise<ArquivoExportado> {
    this.exigirExportar(usuario);
    const feed = await this.montarFeedOlx(origem);
    if (dto.previewHash !== feed.previewHash) {
      throw new ConflictError(
        'CONFLITO',
        'O catálogo ou as regras do feed mudaram depois da conferência. Faça a conferência de novo antes de baixar.',
      );
    }
    if (!feed.includedItems.length) {
      throw new ValidationError(
        'Nenhum produto entra no feed com as regras atuais. Confira os motivos na prévia.',
        undefined,
        'VALIDACAO',
      );
    }
    const slug = await this.slugAtual();
    const nome = `${slug}-feed-olx-${dataArquivo()}.${dto.format}`;
    let conteudo: string;
    if (dto.format === 'json') {
      conteudo = JSON.stringify(
        {
          formatVersion: 1,
          marketplace: 'OLX',
          generatedAt: feed.generatedAt,
          adjustmentPercentX100: feed.config.adjustmentPercentX100,
          availabilityNote:
            'Disponibilidade por produto ativo e prazo de produção; o sistema não controla estoque.',
          products: feed.includedItems.map((i) => ({
            externalId: `${slug}-${i.productId}`,
            title: i.title,
            category: i.category,
            description: i.description,
            priceFromCents: i.feedPriceFromCents,
            priceFromReais: Number((i.feedPriceFromCents / 100).toFixed(2)),
            catalogPriceFromCents: i.catalogPriceFromCents,
            priceUnit: i.priceUnit,
            photoUrl: i.photoUrl,
            availability: i.availability,
            productionDays: i.productionDays,
            priceTiers: i.priceTiers,
            variations: i.variations,
            finishes: i.finishes,
          })),
        },
        null,
        2,
      );
    } else {
      const colunas = [
        'id_externo',
        'titulo',
        'categoria',
        'descricao',
        'preco_a_partir_centavos',
        'preco_a_partir_reais',
        'preco_catalogo_centavos',
        'ajuste_percentual',
        'unidade_preco',
        'foto_url',
        'disponibilidade',
        'prazo_producao_dias_uteis',
        'gerado_em',
        'faixas_vigentes_json',
        'variacoes_json',
        'acabamentos_json',
      ];
      conteudo = montarCsv(
        colunas,
        feed.includedItems.map((i) => ({
          id_externo: `${slug}-${i.productId}`,
          titulo: i.title,
          categoria: i.category,
          descricao: i.description,
          preco_a_partir_centavos: i.feedPriceFromCents,
          preco_a_partir_reais: (i.feedPriceFromCents / 100).toFixed(2).replace('.', ','),
          preco_catalogo_centavos: i.catalogPriceFromCents,
          ajuste_percentual: (feed.config.adjustmentPercentX100 / 100)
            .toFixed(2)
            .replace('.', ','),
          unidade_preco: i.priceUnit,
          foto_url: i.photoUrl,
          disponibilidade: i.availability,
          prazo_producao_dias_uteis: i.productionDays,
          gerado_em: feed.generatedAt,
          faixas_vigentes_json: JSON.stringify(i.priceTiers),
          variacoes_json: JSON.stringify(i.variations),
          acabamentos_json: JSON.stringify(i.finishes),
        })),
      );
    }
    await this.registrar(usuario, 'exportacao', 'produtos', dto.format, {
      filtros: {
        feed: 'olx',
        adjustmentPercentX100: feed.config.adjustmentPercentX100,
        previewHash: feed.previewHash,
        generatedAt: feed.generatedAt,
      },
      colunas: ['feed_olx'],
      linhas: feed.includedItems.length,
      recusados: feed.excludedItems.length,
      arquivo: nome,
    });
    return {
      nome,
      tipo: dto.format === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
      conteudo,
      linhas: feed.includedItems.length,
    };
  }

  async historico(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'dados.exportar') && !temPermissao(usuario, 'dados.importar')) {
      throw forbidden('Você não tem permissão para ver o histórico de dados.');
    }
    const linhas = await this.dados.historico(50);
    return linhas.map((l) => ({
      id: l.id,
      direction: l.direction,
      entity: l.entity,
      format: l.format,
      actorId: l.actorId,
      actorName: l.actorName,
      filters: JSON.parse(l.filtersJson || '{}') as unknown,
      columns: JSON.parse(l.columnsJson || '[]') as unknown,
      rowCount: l.rowCount,
      createdCount: l.createdCount,
      updatedCount: l.updatedCount,
      rejectedCount: l.rejectedCount,
      fileName: l.fileName,
      createdAt: l.createdAt,
    }));
  }

  // ---------- Importação de produtos ----------

  private linhasDoArquivo(dto: ImportarProdutosDto): LinhaImportacao[] {
    if (dto.format === 'json') {
      let parsed: unknown;
      try {
        parsed = JSON.parse(dto.content);
      } catch {
        throw new ValidationError(
          'O arquivo JSON está inválido. Confira o conteúdo e tente de novo.',
          undefined,
          'IMPORTACAO_INVALIDA',
        );
      }
      const lista = Array.isArray(parsed)
        ? parsed
        : (parsed as { products?: unknown })?.products;
      if (!Array.isArray(lista)) {
        throw new ValidationError(
          'O JSON precisa ser uma lista de produtos ou um objeto com a lista em "products".',
          undefined,
          'IMPORTACAO_INVALIDA',
        );
      }
      if (lista.length > MAX_LINHAS_IMPORTACAO) {
        throw new ValidationError(
          `O arquivo passa de ${MAX_LINHAS_IMPORTACAO} produtos. Divida em arquivos menores.`,
          undefined,
          'IMPORTACAO_INVALIDA',
        );
      }
      return lista.map((item, i) => ({
        numero: i + 1,
        bruto: (item ?? {}) as Record<string, unknown>,
      }));
    }
    let lido;
    try {
      lido = lerCsv(dto.content, {
        maxLinhas: MAX_LINHAS_IMPORTACAO,
        maxColunas: MAX_COLUNAS_IMPORTACAO,
        maxCelula: MAX_CELULA_IMPORTACAO,
      });
    } catch (erro) {
      throw new ValidationError(
        erro instanceof Error ? erro.message : 'O arquivo CSV está inválido.',
        undefined,
        'IMPORTACAO_INVALIDA',
      );
    }
    return lido.linhas.map((linha) => ({ numero: linha.numero, bruto: linha.valores }));
  }

  /** Aceita os nomes exportados (PT no CSV, EN no JSON) e apelidos. */
  private normalizarLinha(bruto: Record<string, unknown>): ProdutoNormalizado {
    const pegar = (...nomes: string[]) => {
      for (const nome of nomes) {
        if (bruto[nome] !== undefined && bruto[nome] !== '') return bruto[nome];
      }
      return undefined;
    };
    const numero = (valor: unknown) => {
      if (valor === undefined || valor === null || valor === '') return undefined;
      if (typeof valor === 'number') return valor;
      const texto = String(valor).trim().replace(/\./g, '').replace(',', '.');
      const n = Number(texto);
      return Number.isFinite(n) ? n : Number.NaN;
    };
    const inteiro = (valor: unknown) => {
      const n = numero(valor);
      return n === undefined ? undefined : n;
    };
    const booleano = (valor: unknown) => {
      if (valor === undefined || valor === null || valor === '') return undefined;
      if (typeof valor === 'boolean') return valor;
      const texto = String(valor).trim().toLowerCase();
      if (['sim', 'true', '1', 's'].includes(texto)) return true;
      if (['não', 'nao', 'false', '0', 'n'].includes(texto)) return false;
      return undefined;
    };
    const json = (valor: unknown) => {
      if (valor === undefined || valor === null || valor === '') return undefined;
      if (typeof valor !== 'string') return valor;
      try {
        return JSON.parse(valor) as unknown;
      } catch {
        return '__JSON_INVALIDO__';
      }
    };
    const idBruto = pegar('id');
    const idNumero = idBruto === undefined ? null : Number(idBruto);
    const dados: Record<string, unknown> = {
      name: pegar('name', 'nome'),
      category: pegar('category', 'categoria'),
      description: pegar('description', 'descricao'),
      basePriceCents: inteiro(pegar('basePriceCents', 'preco_base_centavos')),
      sizes: json(pegar('sizes', 'tamanhos_json', 'tamanhos')),
      colorOptions: json(pegar('colorOptions', 'cores_json', 'cores')),
      productionDays: inteiro(pegar('productionDays', 'prazo_dias')),
      variations: json(pegar('variations', 'variacoes_json', 'variacoes')),
      pricingMode: pegar('pricingMode', 'forma_cobranca'),
      pricePerM2Cents: inteiro(pegar('pricePerM2Cents', 'preco_m2_centavos')),
      supportsCut: booleano(pegar('supportsCut', 'aceita_recorte')),
      cutExtraPerM2Cents: inteiro(pegar('cutExtraPerM2Cents', 'recorte_extra_m2_centavos')),
      artFeeCents: inteiro(pegar('artFeeCents', 'arte_centavos')),
      minAreaM2X10000: inteiro(pegar('minAreaM2X10000', 'area_minima_m2_x10000')) ?? null,
      minWidthMm: inteiro(pegar('minWidthMm', 'largura_minima_mm')) ?? null,
      minHeightMm: inteiro(pegar('minHeightMm', 'altura_minima_mm')) ?? null,
      globalDiscountWithPriceTiers: booleano(
        pegar('globalDiscountWithPriceTiers', 'desconto_geral_com_faixas'),
      ),
      priceTiers: json(pegar('priceTiers', 'faixas_json', 'faixas')),
      finishes: json(pegar('finishes', 'acabamentos_json', 'acabamentos')),
    };
    for (const chave of Object.keys(dados)) {
      if (dados[chave] === undefined) delete dados[chave];
    }
    return {
      id: idNumero !== null && Number.isInteger(idNumero) && idNumero > 0 ? idNumero : null,
      dados,
    };
  }

  private async analisarImportacao(dto: ImportarProdutosDto) {
    const linhas = this.linhasDoArquivo(dto);
    if (!linhas.length) {
      throw new ValidationError('O arquivo não tem nenhum produto.', undefined, 'IMPORTACAO_INVALIDA');
    }
    const existentes = await this.products.listarTodos();
    const porId = new Map(existentes.map((p) => [p.id, p]));
    const porNomeCategoria = new Map<string, ProdutoRegistro[]>();
    for (const p of existentes) {
      const chave = `${normalizarNomeDados(p.name)}|${normalizarNomeDados(p.category)}`;
      porNomeCategoria.set(chave, [...(porNomeCategoria.get(chave) ?? []), p]);
    }
    const acabamentos = await this.finishes.listarTodos();
    const acabamentoPorId = new Map(acabamentos.map((a) => [a.id, a]));
    const acabamentoPorNome = new Map(
      acabamentos.map((a) => [normalizarNomeDados(a.name), a]),
    );
    const faixasExistentes = this.products.faixasDosProdutos
      ? await this.products.faixasDosProdutos(existentes.map((p) => p.id))
      : [];
    const vinculosExistentes = await this.finishes.vinculosDosProdutos(
      existentes.map((p) => p.id),
    );

    const vistosArquivo = new Map<string, number>();
    const itens: (ItemPrevia & { normalizado: ProdutoNormalizado })[] = [];

    for (const linha of linhas) {
      const normalizado = this.normalizarLinha(linha.bruto);
      const motivos: string[] = [];
      const nome = typeof normalizado.dados.name === 'string' ? normalizado.dados.name : '';
      const categoria =
        typeof normalizado.dados.category === 'string' ? normalizado.dados.category : 'Geral';

      // JSON quebrado numa coluna aninhada recusa nomeando o campo.
      for (const [campo, rotulo] of [
        ['sizes', 'tamanhos_json'],
        ['colorOptions', 'cores_json'],
        ['variations', 'variacoes_json'],
        ['priceTiers', 'faixas_json'],
        ['finishes', 'acabamentos_json'],
      ] as const) {
        if (normalizado.dados[campo] === '__JSON_INVALIDO__') {
          motivos.push(`Campo ${rotulo}: JSON inválido.`);
          delete normalizado.dados[campo];
        }
      }
      // Variações exportadas trazem photoUrl: não importa foto.
      if (Array.isArray(normalizado.dados.variations)) {
        normalizado.dados.variations = (
          normalizado.dados.variations as Record<string, unknown>[]
        ).map(({ photoUrl: _foto, ...resto }) => resto);
      }
      // Acabamento pode vir só com nome: resolve p/ o cadastro real.
      if (Array.isArray(normalizado.dados.finishes)) {
        normalizado.dados.finishes = (
          normalizado.dados.finishes as Record<string, unknown>[]
        ).map((vinculo) => {
          const { finishName, ...resto } = vinculo;
          if (!resto.finishId && typeof finishName === 'string') {
            const achado = acabamentoPorNome.get(normalizarNomeDados(finishName));
            if (achado) resto.finishId = achado.id;
          }
          return resto;
        });
      }

      // Validação de forma pelo mesmo DTO do cadastro de produto.
      const schema = normalizado.id ? atualizarProdutoSchema : criarProdutoSchema;
      const validado = schema.safeParse({
        ...normalizado.dados,
        ...(normalizado.id ? {} : { basePriceCents: normalizado.dados.basePriceCents ?? 0 }),
      });
      if (!validado.success) {
        for (const problema of validado.error.issues.slice(0, 4)) {
          motivos.push(`Campo ${problema.path.join('.') || 'produto'}: ${problema.message}`);
        }
      } else {
        normalizado.dados = validado.data as Record<string, unknown>;
      }
      if (!nome.trim()) motivos.push('Campo nome: informe o nome do produto.');

      // Faixas: variação existe, vigência real e sem sobreposição.
      const variacoes = Array.isArray(normalizado.dados.variations)
        ? (normalizado.dados.variations as { id: string }[])
        : [];
      const idsVariacoes = new Set(variacoes.map((v) => v.id));
      const faixas = Array.isArray(normalizado.dados.priceTiers)
        ? (normalizado.dados.priceTiers as Record<string, unknown>[])
        : [];
      for (const faixa of faixas) {
        const variacaoId = String(faixa.variationId ?? '');
        if (variacaoId && variacoes.length && !idsVariacoes.has(variacaoId)) {
          motivos.push(`Campo faixas_json: variação "${variacaoId}" não existe neste produto.`);
        }
        const inicio = faixa.startsOn as string | null;
        const fim = faixa.endsOn as string | null;
        if (inicio && fim && inicio > fim) {
          motivos.push('Campo faixas_json: fim da vigência antes do início.');
        }
      }
      // Acabamentos: precisam existir no cadastro.
      const vinculos = Array.isArray(normalizado.dados.finishes)
        ? (normalizado.dados.finishes as Record<string, unknown>[])
        : [];
      for (const vinculo of vinculos) {
        const finishId = Number(vinculo.finishId);
        if (!acabamentoPorId.has(finishId)) {
          motivos.push(
            `Campo acabamentos_json: acabamento ${Number.isFinite(finishId) ? finishId : '(sem id)'} não existe no cadastro.`,
          );
        }
        const variacaoId = String(vinculo.variationId ?? '');
        if (variacaoId && variacoes.length && !idsVariacoes.has(variacaoId)) {
          motivos.push(`Campo acabamentos_json: variação "${variacaoId}" não existe neste produto.`);
        }
      }
      if (
        normalizado.dados.pricingMode === 'm2' &&
        !(Number(normalizado.dados.pricePerM2Cents) > 0)
      ) {
        motivos.push('Campo preco_m2_centavos: produto por m² precisa do preço do m².');
      }

      // Duplicidade dentro do arquivo.
      const chaveArquivo = normalizado.id
        ? `id:${normalizado.id}`
        : `nome:${normalizarNomeDados(nome)}|${normalizarNomeDados(categoria)}`;
      if (nome.trim() && vistosArquivo.has(chaveArquivo)) {
        motivos.push(
          `Produto repetido no arquivo (também na linha ${vistosArquivo.get(chaveArquivo)}).`,
        );
      } else if (nome.trim()) {
        vistosArquivo.set(chaveArquivo, linha.numero);
      }

      // Alvo: id manda; sem id, nome+categoria únicos atualizam.
      let alvo: ProdutoRegistro | undefined;
      if (normalizado.id) {
        alvo = porId.get(normalizado.id);
        if (!alvo) motivos.push(`Campo id: produto ${normalizado.id} não existe no cadastro.`);
        const mesmoNome = porNomeCategoria.get(
          `${normalizarNomeDados(nome)}|${normalizarNomeDados(categoria)}`,
        );
        if (alvo && mesmoNome?.some((p) => p.id !== alvo!.id)) {
          motivos.push('Já existe outro produto com este nome e categoria (duplicidade).');
        }
      } else if (nome.trim()) {
        const candidatos = porNomeCategoria.get(
          `${normalizarNomeDados(nome)}|${normalizarNomeDados(categoria)}`,
        );
        if (candidatos && candidatos.length > 1) {
          motivos.push(
            'Há mais de um produto com este nome e categoria; informe o id para atualizar o certo.',
          );
        } else if (candidatos?.length === 1) {
          alvo = candidatos[0];
        }
      }

      // Preço que sobrescreve o existente exige confirmação separada.
      let mudaPreco = false;
      if (alvo) {
        const d = normalizado.dados;
        const compara = (novo: unknown, atual: unknown) =>
          novo !== undefined && JSON.stringify(novo) !== JSON.stringify(atual);
        mudaPreco =
          compara(d.basePriceCents, alvo.basePriceCents) ||
          compara(d.pricePerM2Cents, alvo.pricePerM2Cents) ||
          compara(d.artFeeCents, alvo.artFeeCents) ||
          compara(d.cutExtraPerM2Cents, alvo.cutExtraPerM2Cents) ||
          compara(d.sizes, JSON.parse(alvo.sizes || '[]')) ||
          compara(d.colorOptions, JSON.parse(alvo.colorOptions || '[]')) ||
          (d.priceTiers !== undefined &&
            compara(
              (d.priceTiers as Record<string, unknown>[]).map((f) => [
                f.variationId ?? '',
                f.minQuantity,
                f.discountPercentX100,
                f.active ?? true,
                f.startsOn ?? null,
                f.endsOn ?? null,
              ]),
              faixasExistentes
                .filter((f) => f.productId === alvo!.id)
                .map((f) => [
                  f.variationId,
                  f.minQuantity,
                  f.discountPercentX100,
                  f.active === 1,
                  f.startsOn,
                  f.endsOn,
                ]),
            )) ||
          (d.finishes !== undefined &&
            compara(
              (d.finishes as Record<string, unknown>[]).map((v) => [
                v.finishId,
                v.variationId ?? '',
                v.priceOverrideCents ?? null,
              ]),
              vinculosExistentes
                .filter(({ vinculo }) => vinculo.productId === alvo!.id)
                .map(({ vinculo }) => [
                  vinculo.finishId,
                  vinculo.variationId,
                  vinculo.priceOverrideCents,
                ]),
            ));
      }

      itens.push({
        linha: linha.numero,
        nome: nome || '(sem nome)',
        acao: motivos.length ? 'recusar' : alvo ? 'atualizar' : 'criar',
        produtoId: alvo?.id ?? null,
        mudaPreco,
        motivos,
        normalizado,
      });
    }
    return itens;
  }

  async previaImportacaoProdutos(usuario: TokenPayload, dto: ImportarProdutosDto) {
    this.exigirImportar(usuario);
    const itens = await this.analisarImportacao(dto);
    const previewHash = await hashTexto(`${dto.format}\n${dto.content}`);
    return {
      previewHash,
      total: itens.length,
      criar: itens.filter((i) => i.acao === 'criar').length,
      atualizar: itens.filter((i) => i.acao === 'atualizar').length,
      recusar: itens.filter((i) => i.acao === 'recusar').length,
      mudamPreco: itens.filter((i) => i.mudaPreco).length,
      itens: itens.map(({ normalizado: _n, ...item }) => item),
    };
  }

  async confirmarImportacaoProdutos(
    usuario: TokenPayload,
    dto: ConfirmarImportacaoProdutosDto,
  ) {
    this.exigirImportar(usuario);
    const hash = await hashTexto(`${dto.format}\n${dto.content}`);
    if (hash !== dto.previewHash) {
      throw new AppError(
        'IMPORTACAO_PREVIA_DIFERENTE',
        'O arquivo mudou depois da prévia. Faça a prévia de novo antes de confirmar.',
      );
    }
    const itens = await this.analisarImportacao(dto);
    const recusados = itens.filter((i) => i.acao === 'recusar');
    if (recusados.length) {
      throw new AppError(
        'IMPORTACAO_COM_RECUSAS',
        `Nada foi importado: ${recusados.length} linha(s) recusada(s) na prévia. Corrija o arquivo e faça a prévia de novo.`,
        { itens: recusados.map(({ normalizado: _n, ...item }) => item) },
      );
    }
    const mudamPreco = itens.filter((i) => i.mudaPreco);
    if (mudamPreco.length && !dto.confirmPriceChanges) {
      throw new AppError(
        'IMPORTACAO_CONFIRMAR_PRECO',
        `Nada foi importado: ${mudamPreco.length} produto(s) existente(s) teriam o preço sobrescrito. Confirme explicitamente a troca de preços para continuar.`,
        { produtos: mudamPreco.map((i) => ({ linha: i.linha, nome: i.nome, produtoId: i.produtoId })) },
      );
    }

    let criados = 0;
    let atualizados = 0;
    for (const item of itens) {
      const d = item.normalizado.dados;
      const variacoes = Array.isArray(d.variations)
        ? (d.variations as Record<string, unknown>[]).map((v) => ({
            id: String(v.id),
            label: String(v.label),
            description: String(v.description ?? ''),
            productionDays: (v.productionDays as number | null) ?? null,
            factor: Number(v.factor ?? 1),
            photoKey: null as string | null,
          }))
        : undefined;
      if (item.acao === 'criar') {
        const novo = await this.products.criar({
          name: String(d.name),
          category: String(d.category || 'Geral'),
          description: String(d.description ?? ''),
          basePriceCents: Number(d.basePriceCents ?? 0),
          sizes: JSON.stringify(d.sizes ?? []),
          colorOptions: JSON.stringify(d.colorOptions ?? [{ colors: 1, factor: 1 }]),
          productionDays: Number(d.productionDays ?? 7),
          variations: JSON.stringify(variacoes ?? []),
          pricingMode: d.pricingMode === 'm2' ? 'm2' : 'unidade',
          pricePerM2Cents: Number(d.pricePerM2Cents ?? 0),
          supportsCut: d.supportsCut ? 1 : 0,
          cutExtraPerM2Cents: Number(d.cutExtraPerM2Cents ?? 2000),
          artFeeCents: Number(d.artFeeCents ?? 4000),
          minAreaM2X10000: (d.minAreaM2X10000 as number | null) ?? null,
          minWidthMm: (d.minWidthMm as number | null) ?? null,
          minHeightMm: (d.minHeightMm as number | null) ?? null,
          globalDiscountWithPriceTiers: d.globalDiscountWithPriceTiers ? 1 : 0,
          // Decisão A: importado novo nasce INATIVO p/ revisão.
          active: 0,
          simulated: 0,
          createdAt: agora(),
        });
        await this.gravarFaixasEVinculos(usuario, novo.id, d);
        criados += 1;
      } else if (item.produtoId) {
        const atual = await this.products.buscarPorId(item.produtoId);
        if (!atual) continue;
        const alteracoes: Record<string, unknown> = { simulated: 0 };
        const copiar = (campo: string, valor: unknown) => {
          if (valor !== undefined) alteracoes[campo] = valor;
        };
        copiar('name', d.name);
        copiar('category', d.category);
        copiar('description', d.description);
        copiar('basePriceCents', d.basePriceCents);
        if (d.sizes !== undefined) alteracoes.sizes = JSON.stringify(d.sizes);
        if (d.colorOptions !== undefined) alteracoes.colorOptions = JSON.stringify(d.colorOptions);
        copiar('productionDays', d.productionDays);
        if (variacoes) {
          const atuais = parseVariations(atual.variations);
          alteracoes.variations = JSON.stringify(
            variacoes.map((v) => ({
              ...v,
              photoKey: atuais.find((a) => a.id === v.id)?.photoKey ?? null,
            })),
          );
        }
        copiar('pricingMode', d.pricingMode);
        copiar('pricePerM2Cents', d.pricePerM2Cents);
        if (d.supportsCut !== undefined) alteracoes.supportsCut = d.supportsCut ? 1 : 0;
        copiar('cutExtraPerM2Cents', d.cutExtraPerM2Cents);
        copiar('artFeeCents', d.artFeeCents);
        if ('minAreaM2X10000' in d) alteracoes.minAreaM2X10000 = d.minAreaM2X10000 || null;
        if ('minWidthMm' in d) alteracoes.minWidthMm = d.minWidthMm || null;
        if ('minHeightMm' in d) alteracoes.minHeightMm = d.minHeightMm || null;
        if (d.globalDiscountWithPriceTiers !== undefined) {
          alteracoes.globalDiscountWithPriceTiers = d.globalDiscountWithPriceTiers ? 1 : 0;
        }
        // Ativo/inativo do existente NÃO muda pela importação.
        await this.products.atualizar(item.produtoId, alteracoes);
        await this.gravarFaixasEVinculos(usuario, item.produtoId, d);
        atualizados += 1;
      }
    }
    await this.registrar(usuario, 'importacao', 'produtos', dto.format, {
      linhas: itens.length,
      criados,
      atualizados,
      recusados: 0,
      arquivo: dto.fileName,
    });
    return { total: itens.length, criados, atualizados, recusados: 0 };
  }

  private async gravarFaixasEVinculos(
    usuario: TokenPayload,
    productId: number,
    d: Record<string, unknown>,
  ) {
    const instante = agora();
    if (Array.isArray(d.priceTiers) && this.products.substituirFaixas) {
      await this.products.substituirFaixas(
        productId,
        (d.priceTiers as Record<string, unknown>[]).map((f) => ({
          variationId: String(f.variationId ?? ''),
          minQuantity: Number(f.minQuantity),
          discountPercentX100: Number(f.discountPercentX100),
          active: f.active === false ? 0 : 1,
          startsOn: (f.startsOn as string | null) ?? null,
          endsOn: (f.endsOn as string | null) ?? null,
          createdById: usuario.sub,
          createdByName: usuario.name,
          createdAt: instante,
          updatedAt: instante,
        })),
      );
    }
    if (Array.isArray(d.finishes)) {
      await this.finishes.substituirVinculosProduto(
        productId,
        (d.finishes as Record<string, unknown>[]).map((v, indice) => ({
          finishId: Number(v.finishId),
          variationId: String(v.variationId ?? ''),
          priceOverrideCents: (v.priceOverrideCents as number | null) ?? null,
          required: v.required ? 1 : 0,
          selectionMode: v.selectionMode === 'unica' ? 'unica' : 'multipla',
          groupKey: String(v.groupKey ?? ''),
          active: v.active === false ? 0 : 1,
          sortOrder: Number(v.sortOrder ?? indice),
          createdAt: instante,
          updatedAt: instante,
        })),
      );
    }
  }
}
