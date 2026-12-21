import { forbidden, notFound, ValidationError } from '../http/errors';
import { CATALOGO_SIMULADO, type ProductVariation } from '../domain/catalogo';
import { podeGerenciarProdutos } from '../domain/permissions';
import { RECORTE_EXTRA_PADRAO_CENTAVOS } from '@cardgraf/regras/pricing';
import { VALOR_PADRAO_CRIACAO_ARTE_CENTAVOS } from '@cardgraf/regras/pagamento';
import type { ProductsRepository } from '../repositories/products.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import {
  parseVariations,
  produtoDto,
  produtoPublicoDto,
  type AtualizarProdutoDto,
  type CriarProdutoDto,
  type ProdutoDto,
  type ProdutoPublicoDto,
} from '../dto/products.dto';

const agora = () => new Date().toISOString();

/** Produtos/tabela de preços, foto e gabarito (no cadastro do produto). */
export class ProductsService {
  constructor(
    private products: ProductsRepository,
    private storage: Storage,
  ) {}

  private exigirAdmin(usuario: TokenPayload, acao: string) {
    if (!podeGerenciarProdutos(usuario)) throw forbidden(`Só o administrador ${acao} produtos.`);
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

  async listar(): Promise<ProdutoDto[]> {
    await this.semearCatalogoSeVazio();
    // Todos, ativos e indisponíveis: a tela marca o inativo e a adm
    // consegue reativar; comprar inativo segue barrado no pedido.
    const lista = await this.products.listarTodos();
    return lista.map(produtoDto);
  }

  /** Vitrine do visitante (sem login): DTO público, sem gabarito/internos. */
  async listarPublico(): Promise<ProdutoPublicoDto[]> {
    await this.semearCatalogoSeVazio();
    const lista = await this.products.listarTodos();
    return lista.map(produtoPublicoDto);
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
      simulated: 0,
      createdAt: agora(),
    });
    return produtoDto(novo);
  }

  async atualizar(
    usuario: TokenPayload,
    id: number,
    dto: AtualizarProdutoDto,
  ): Promise<ProdutoDto> {
    this.exigirAdmin(usuario, 'edita');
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
    return produtoDto(atualizado);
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
    return produtoDto(atualizado!);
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
    return produtoDto(atualizado!);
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
