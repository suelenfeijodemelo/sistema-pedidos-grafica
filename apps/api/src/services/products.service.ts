import { forbidden, notFound, ValidationError } from '../http/errors';
import { CATALOGO_SIMULADO, type ProductVariation } from '../domain/catalogo';
import { podeGerenciarProdutos } from '../domain/permissions';
import {
  RECORTE_EXTRA_PADRAO_CENTAVOS,
  faixaPrecoVigente,
} from '@cardgraf/regras/pricing';
import { VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS } from '@cardgraf/regras/pagamento';
import type {
  FaixaPrecoRegistro,
  ProductsRepository,
} from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import {
  parseVariations,
  produtoDto,
  produtoPublicoDto,
  type AtualizarProdutoDto,
  type CriarProdutoDto,
  type FaixaPrecoDtoEntrada,
  type ProdutoDto,
  type ProdutoPublicoDto,
} from '../dto/products.dto';

const agora = () => new Date().toISOString();

type FaixaNormalizada = {
  variationId: string;
  minQuantity: number;
  discountPercentX100: number;
  active: boolean;
  startsOn: string | null;
  endsOn: string | null;
};

const dataValida = (data: string) => {
  const [ano, mes, dia] = data.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
};
const vigenciasSobrepoem = (a: FaixaNormalizada, b: FaixaNormalizada) =>
  (!a.startsOn || !b.endsOn || a.startsOn <= b.endsOn) &&
  (!b.startsOn || !a.endsOn || b.startsOn <= a.endsOn);
const chaveFaixa = (f: FaixaNormalizada) =>
  [f.variationId, f.minQuantity, f.discountPercentX100, f.active ? 1 : 0, f.startsOn ?? '', f.endsOn ?? ''].join('|');

/** Produtos/tabela de preços, foto e gabarito (no cadastro do produto). */
export class ProductsService {
  constructor(
    private products: ProductsRepository,
    private storage: Storage,
  ) {}

  private exigirAdmin(usuario: TokenPayload, acao: string) {
    if (!podeGerenciarProdutos(usuario)) throw forbidden(`Só o administrador ${acao} produtos.`);
  }

  private async faixasDe(productIds: number[]): Promise<FaixaPrecoRegistro[]> {
    return this.products.faixasDosProdutos
      ? this.products.faixasDosProdutos(productIds)
      : [];
  }

  /**
   * Valida as faixas no servidor (Rodada 8A): variação precisa existir,
   * vigência precisa ser data real e na ordem, mesma quantidade no
   * mesmo escopo não pode ter vigências sobrepostas. Percentual menor
   * numa quantidade maior não é proibido, mas exige confirmação
   * explícita quando a lista muda — pode ser erro de digitação.
   */
  private validarFaixas(
    entradas: FaixaPrecoDtoEntrada[] | undefined,
    variacoes: { id: string }[],
    confirmarAviso: boolean | undefined,
    existentes: FaixaPrecoRegistro[] = [],
  ): FaixaNormalizada[] | undefined {
    if (!entradas) return undefined;
    const idsVariacoes = new Set(variacoes.map((v) => v.id));
    const faixas = entradas.map((f) => ({
      variationId: f.variationId?.trim() ?? '',
      minQuantity: f.minQuantity,
      discountPercentX100: f.discountPercentX100,
      active: f.active ?? true,
      startsOn: f.startsOn ?? null,
      endsOn: f.endsOn ?? null,
    }));
    const invalida = (mensagem: string) =>
      new ValidationError(mensagem, undefined, 'FAIXA_PRECO_INVALIDA');
    for (const faixa of faixas) {
      if (faixa.variationId && !idsVariacoes.has(faixa.variationId)) {
        throw invalida(
          'A variação escolhida numa faixa de preço não existe neste produto. Confira o campo Variação da faixa.',
        );
      }
      for (const [campo, data] of [
        ['Início da vigência', faixa.startsOn],
        ['Fim da vigência', faixa.endsOn],
      ] as const) {
        if (data && !dataValida(data)) {
          throw invalida(`O campo ${campo} da faixa tem uma data inválida.`);
        }
      }
      if (faixa.startsOn && faixa.endsOn && faixa.startsOn > faixa.endsOn) {
        throw invalida(
          'O fim da vigência da faixa precisa ser igual ou depois do início. Confira os campos de vigência.',
        );
      }
    }
    for (let i = 0; i < faixas.length; i++) {
      for (let j = i + 1; j < faixas.length; j++) {
        const a = faixas[i];
        const b = faixas[j];
        if (
          a.variationId === b.variationId &&
          a.minQuantity === b.minQuantity &&
          vigenciasSobrepoem(a, b)
        ) {
          throw invalida(
            `Já existe uma faixa a partir de ${a.minQuantity} un. no mesmo produto/variação com vigência sobreposta. Ajuste a quantidade ou as datas.`,
          );
        }
      }
    }
    const atuais = existentes
      .map((f) => ({
        variationId: f.variationId,
        minQuantity: f.minQuantity,
        discountPercentX100: f.discountPercentX100,
        active: f.active === 1,
        startsOn: f.startsOn,
        endsOn: f.endsOn,
      }))
      .map(chaveFaixa)
      .sort()
      .join(';');
    const novas = faixas.map(chaveFaixa).sort().join(';');
    if (!confirmarAviso && atuais !== novas) {
      const porEscopo = new Map<string, FaixaNormalizada[]>();
      for (const faixa of faixas.filter((f) => f.active)) {
        porEscopo.set(faixa.variationId, [...(porEscopo.get(faixa.variationId) ?? []), faixa]);
      }
      for (const lista of porEscopo.values()) {
        const ordenadas = [...lista].sort((a, b) => a.minQuantity - b.minQuantity);
        for (let i = 1; i < ordenadas.length; i++) {
          if (
            ordenadas[i].minQuantity > ordenadas[i - 1].minQuantity &&
            ordenadas[i].discountPercentX100 < ordenadas[i - 1].discountPercentX100 &&
            vigenciasSobrepoem(ordenadas[i], ordenadas[i - 1])
          ) {
            throw new ValidationError(
              `A faixa a partir de ${ordenadas[i].minQuantity} un. está com desconto menor que a faixa anterior. Confira o percentual e confirme se é intencional.`,
              undefined,
              'FAIXA_PRECO_CONFIRMAR_AVISO',
            );
          }
        }
      }
    }
    return faixas;
  }

  private async gravarFaixas(
    usuario: TokenPayload,
    productId: number,
    faixas: FaixaNormalizada[] | undefined,
  ): Promise<FaixaPrecoRegistro[]> {
    if (!faixas) return this.faixasDe([productId]);
    if (!this.products.substituirFaixas) return [];
    const instante = agora();
    return this.products.substituirFaixas(
      productId,
      faixas.map((f) => ({
        variationId: f.variationId,
        minQuantity: f.minQuantity,
        discountPercentX100: f.discountPercentX100,
        active: f.active ? 1 : 0,
        startsOn: f.startsOn,
        endsOn: f.endsOn,
        createdById: usuario.sub,
        createdByName: usuario.name,
        createdAt: instante,
        updatedAt: instante,
      })),
    );
  }

  // Cache por isolate do Worker: depois de confirmar que o catálogo
  // existe, não consulta o banco a cada pedido/listagem (100 usuários!).
  private static catalogoConfirmado = false;
  private static semeando: Promise<void> | null = null;

  /** Cria a tabela simulada na primeira vez (idempotente). */
  async semearCatalogoSeVazio(): Promise<void> {
    if (ProductsService.catalogoConfirmado) return;
    if (ProductsService.semeando) return ProductsService.semeando;
    ProductsService.semeando = this.semearCatalogo().finally(() => {
      ProductsService.semeando = null;
    });
    return ProductsService.semeando;
  }

  private async semearCatalogo(): Promise<void> {
    if (await this.products.existeAlgum()) {
      ProductsService.catalogoConfirmado = true;
      return;
    }
    for (const item of CATALOGO_SIMULADO) {
      await this.products.criar({
        name: item.name,
        category: item.category,
        description: item.description,
        basePriceCents: item.basePriceCents,
        sizes: JSON.stringify(item.sizes),
        colorOptions: JSON.stringify(item.colorOptions),
        productionDays: item.productionDays ?? 7,
        variations: '[]',
        pricingMode: item.pricingMode ?? 'unidade',
        pricePerM2Cents: item.pricePerM2Cents ?? 0,
        supportsCut: item.supportsCut ? 1 : 0,
        cutExtraPerM2Cents: item.cutExtraPerM2Cents ?? RECORTE_EXTRA_PADRAO_CENTAVOS,
        artFeeCents: VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS,
        simulated: 0,
        createdAt: agora(),
      });
    }
    ProductsService.catalogoConfirmado = true;
  }

  /** Mescla variações editadas preservando a foto já enviada de cada uma. */
  private mesclarVariacoes(
    atuais: ProductVariation[],
    novas: {
      id: string;
      label: string;
      description?: string;
      productionDays?: number | null;
      factor?: number;
    }[],
  ): ProductVariation[] {
    return novas.map((v) => ({
      id: v.id,
      label: v.label,
      description: v.description ?? '',
      productionDays: v.productionDays ?? null,
      factor: v.factor ?? 1,
      photoKey: atuais.find((a) => a.id === v.id)?.photoKey ?? null,
    }));
  }

  async listar(usuario?: TokenPayload): Promise<ProdutoDto[]> {
    await this.semearCatalogoSeVazio();
    // Todos, ativos e indisponíveis: a tela marca o inativo e a adm
    // consegue reativar; comprar inativo segue barrado no pedido.
    const lista = await this.products.listarTodos();
    const faixas = await this.faixasDe(lista.map((p) => p.id));
    // Só a administradora vê faixa inativa/futura p/ editar. Cliente e
    // equipe veem as vigentes, que são as que valem no preço.
    const visiveis =
      usuario?.role === 'admin'
        ? faixas
        : faixas.filter((f) =>
            faixaPrecoVigente({
              minQuantity: f.minQuantity,
              discountPercentX100: f.discountPercentX100,
              active: f.active === 1,
              startsOn: f.startsOn,
              endsOn: f.endsOn,
            }),
          );
    return lista.map((p) => produtoDto(p, visiveis));
  }

  /** Vitrine do visitante (sem login): DTO público, sem gabarito/internos. */
  async listarPublico(): Promise<ProdutoPublicoDto[]> {
    await this.semearCatalogoSeVazio();
    const lista = await this.products.listarTodos();
    const faixas = (await this.faixasDe(lista.map((p) => p.id))).filter((f) =>
      faixaPrecoVigente({
        minQuantity: f.minQuantity,
        discountPercentX100: f.discountPercentX100,
        active: f.active === 1,
        startsOn: f.startsOn,
        endsOn: f.endsOn,
      }),
    );
    return lista.map((p) => produtoPublicoDto(p, faixas));
  }

  async criar(usuario: TokenPayload, dto: CriarProdutoDto): Promise<ProdutoDto> {
    this.exigirAdmin(usuario, 'cadastra');
    if (dto.pricingMode === 'm2' && !(dto.pricePerM2Cents && dto.pricePerM2Cents > 0)) {
      throw new ValidationError(
        'Informe o preço por m² do produto (ex.: banner R$ 60,00/m²).',
        undefined,
        'PRECO_M2_NAO_CONFIGURADO',
      );
    }
    const faixas = this.validarFaixas(dto.priceTiers, dto.variations ?? [], dto.confirmPriceTierWarning);
    const novo = await this.products.criar({
      name: dto.name,
      category: dto.category || 'Geral',
      description: dto.description ?? '',
      basePriceCents: dto.basePriceCents,
      sizes: JSON.stringify(dto.sizes ?? []),
      colorOptions: JSON.stringify(dto.colorOptions ?? [{ colors: 1, factor: 1 }]),
      productionDays: dto.productionDays ?? 7,
      variations: JSON.stringify(this.mesclarVariacoes([], dto.variations ?? [])),
      pricingMode: dto.pricingMode ?? 'unidade',
      pricePerM2Cents: dto.pricePerM2Cents ?? 0,
      supportsCut: dto.supportsCut ? 1 : 0,
      cutExtraPerM2Cents: dto.cutExtraPerM2Cents ?? RECORTE_EXTRA_PADRAO_CENTAVOS,
      // Arte do produto: padrão R$ 40,00; a adm pode trocar/zerar (grátis).
      artFeeCents: dto.artFeeCents ?? VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS,
      minAreaM2X10000: dto.minAreaM2X10000 || null,
      minWidthMm: dto.minWidthMm || null,
      minHeightMm: dto.minHeightMm || null,
      globalDiscountWithPriceTiers: dto.globalDiscountWithPriceTiers ? 1 : 0,
      simulated: 0,
      createdAt: agora(),
    });
    const gravadas = await this.gravarFaixas(usuario, novo.id, faixas);
    return produtoDto(novo, gravadas);
  }

  async atualizar(
    usuario: TokenPayload,
    id: number,
    dto: AtualizarProdutoDto,
  ): Promise<ProdutoDto> {
    this.exigirAdmin(usuario, 'edita');
    const produtoAtual = await this.products.buscarPorId(id);
    if (!produtoAtual) throw notFound('Produto');
    const faixasExistentes = await this.faixasDe([id]);
    const variacoesFinais = dto.variations ?? parseVariations(produtoAtual.variations);
    const faixas = this.validarFaixas(
      dto.priceTiers,
      variacoesFinais,
      dto.confirmPriceTierWarning,
      faixasExistentes,
    );
    if (!dto.priceTiers && dto.variations) {
      const ids = new Set(variacoesFinais.map((v) => v.id));
      const orfa = faixasExistentes.find((f) => f.variationId && !ids.has(f.variationId));
      if (orfa) {
        throw new ValidationError(
          'Existe faixa de preço ligada a uma variação que seria removida. Remova ou ajuste a faixa antes de excluir a variação.',
          undefined,
          'FAIXA_PRECO_INVALIDA',
        );
      }
    }
    const alteracoes: Record<string, unknown> = { simulated: 0 };
    if (dto.name) alteracoes.name = dto.name;
    if (dto.category) alteracoes.category = dto.category;
    if (typeof dto.description === 'string') alteracoes.description = dto.description;
    if (typeof dto.basePriceCents === 'number') alteracoes.basePriceCents = dto.basePriceCents;
    if (dto.sizes) alteracoes.sizes = JSON.stringify(dto.sizes);
    if (dto.colorOptions) alteracoes.colorOptions = JSON.stringify(dto.colorOptions);
    if (typeof dto.productionDays === 'number') alteracoes.productionDays = dto.productionDays;
    if (dto.variations) {
      const atual = await this.products.buscarPorId(id);
      if (!atual) throw notFound('Produto');
      alteracoes.variations = JSON.stringify(
        this.mesclarVariacoes(parseVariations(atual.variations), dto.variations),
      );
    }
    if (dto.pricingMode) alteracoes.pricingMode = dto.pricingMode;
    if (typeof dto.pricePerM2Cents === 'number') alteracoes.pricePerM2Cents = dto.pricePerM2Cents;
    if (typeof dto.supportsCut === 'boolean') alteracoes.supportsCut = dto.supportsCut ? 1 : 0;
    if (typeof dto.cutExtraPerM2Cents === 'number')
      alteracoes.cutExtraPerM2Cents = dto.cutExtraPerM2Cents;
    if (typeof dto.artFeeCents === 'number') alteracoes.artFeeCents = dto.artFeeCents;
    if (dto.minAreaM2X10000 !== undefined)
      alteracoes.minAreaM2X10000 = dto.minAreaM2X10000 || null;
    if (dto.minWidthMm !== undefined) alteracoes.minWidthMm = dto.minWidthMm || null;
    if (dto.minHeightMm !== undefined) alteracoes.minHeightMm = dto.minHeightMm || null;
    if (typeof dto.globalDiscountWithPriceTiers === 'boolean')
      alteracoes.globalDiscountWithPriceTiers = dto.globalDiscountWithPriceTiers ? 1 : 0;
    if (dto.pricingMode || typeof dto.pricePerM2Cents === 'number') {
      // Produto por m² sem preço do m² geraria pedido de graça: barra aqui.
      const atual = await this.products.buscarPorId(id);
      if (!atual) throw notFound('Produto');
      const modoFinal = dto.pricingMode ?? atual.pricingMode;
      const precoFinal = dto.pricePerM2Cents ?? atual.pricePerM2Cents;
      if (modoFinal === 'm2' && !(precoFinal > 0)) {
        throw new ValidationError(
          'Informe o preço por m² do produto (ex.: banner R$ 60,00/m²).',
          undefined,
          'PRECO_M2_NAO_CONFIGURADO',
        );
      }
    }
    if (typeof dto.active === 'boolean') alteracoes.active = dto.active ? 1 : 0;
    const atualizado = await this.products.atualizar(id, alteracoes);
    if (!atualizado) throw notFound('Produto');
    const gravadas = await this.gravarFaixas(usuario, id, faixas);
    return produtoDto(atualizado, gravadas);
  }

  async excluir(usuario: TokenPayload, id: number): Promise<void> {
    this.exigirAdmin(usuario, 'exclui');
    const produto = await this.products.buscarPorId(id);
    if (!produto) throw notFound('Produto');
    if (produto.photoKey) await this.storage.delete(produto.photoKey);
    if (produto.templateKey) await this.storage.delete(produto.templateKey);
    await this.products.excluir(id);
  }

  async enviarFotoOuGabarito(
    usuario: TokenPayload,
    id: number,
    tipo: 'photo' | 'template',
    arquivo: File,
  ): Promise<ProdutoDto> {
    this.exigirAdmin(usuario, 'altera foto/gabarito de');
    if (tipo === 'template' && !/\.(cdr|pdf)$/i.test(arquivo.name)) {
      throw new ValidationError(undefined, undefined, 'GABARITO_FORMATO_INVALIDO');
    }
    if (!(await this.products.buscarPorId(id))) throw notFound('Produto');
    const chave = `produtos/${id}/${tipo}-${Date.now()}-${arquivo.name}`;
    await this.storage.put(chave, arquivo.stream(), arquivo.type || 'application/octet-stream');
    const atualizado = await this.products.atualizar(
      id,
      tipo === 'photo' ? { photoKey: chave } : { templateKey: chave, templateName: arquivo.name },
    );
    return produtoDto(atualizado!, await this.faixasDe([id]));
  }

  /** Foto própria de uma variação (cor/tamanho/modelo). */
  async enviarFotoVariacao(usuario: TokenPayload, id: number, variationId: string, arquivo: File) {
    this.exigirAdmin(usuario, 'altera foto de variação de');
    const produto = await this.products.buscarPorId(id);
    if (!produto) throw notFound('Produto');
    const variacoes = parseVariations(produto.variations);
    if (!variacoes.some((v) => v.id === variationId)) throw notFound('Produto');
    const chave = `produtos/${id}/variacao-${variationId}-${Date.now()}-${arquivo.name}`;
    await this.storage.put(chave, arquivo.stream(), arquivo.type || 'application/octet-stream');
    const atualizado = await this.products.atualizar(id, {
      variations: JSON.stringify(
        variacoes.map((v) => (v.id === variationId ? { ...v, photoKey: chave } : v)),
      ),
    });
    return produtoDto(atualizado!, await this.faixasDe([id]));
  }

  async baixarFotoVariacao(id: number, variationId: string) {
    const produto = await this.products.buscarPorId(id);
    const variacao = produto
      ? parseVariations(produto.variations).find((v) => v.id === variationId)
      : undefined;
    if (!variacao?.photoKey) throw notFound('Foto');
    const objeto = await this.storage.get(variacao.photoKey);
    if (!objeto) throw notFound('Foto');
    return objeto;
  }

  async baixarFoto(id: number) {
    const produto = await this.products.buscarPorId(id);
    if (!produto?.photoKey) throw notFound('Foto');
    const objeto = await this.storage.get(produto.photoKey);
    if (!objeto) throw notFound('Foto');
    return objeto;
  }

  async baixarGabarito(usuario: TokenPayload, id: number) {
    if (usuario.role === 'cliente') throw forbidden();
    const produto = await this.products.buscarPorId(id);
    if (!produto?.templateKey) throw notFound('Gabarito');
    const objeto = await this.storage.get(produto.templateKey);
    if (!objeto) throw notFound('Arquivo');
    return { ...objeto, fileName: produto.templateName ?? 'gabarito' };
  }
}
