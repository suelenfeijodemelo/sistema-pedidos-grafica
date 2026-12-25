import { forbidden, notFound, ValidationError } from '../http/errors';
import { temPermissao } from '../domain/permissions';
import type { FinishesRepository, AcabamentoRegistro } from '../repositories/finishes.repository';
import type { Storage } from '../repositories/storage';
import type { TokenPayload } from '../security/auth';
import {
  finishDto,
  type AtualizarAcabamentoDto,
  type CriarAcabamentoDto,
  type FinishDto,
} from '../dto/finishes.dto';

const agora = () => new Date().toISOString();

type QuantidadesAcabamento = {
  quantityEnabled: boolean;
  minQuantityPerUnit: number | null;
  maxQuantityPerUnit: number | null;
  defaultQuantityPerUnit: number | null;
};

/**
 * Acabamentos do painel (Rodada 8B): só a administradora cadastra,
 * edita, desativa e envia foto — cliente, visitante e equipe não-admin
 * são recusados no servidor. Excluir é desativação segura: o cadastro
 * e os retratos em pedidos antigos continuam existindo.
 */
export class FinishesService {
  constructor(
    private finishes: FinishesRepository,
    private storage: Storage,
  ) {}

  private exigirAdmin(usuario: TokenPayload, acao: string) {
    if (!temPermissao(usuario, 'produtos.acabamentos'))
      throw forbidden(`Só a administradora ${acao} acabamentos.`);
  }

  /**
   * Quantidade por peça coerente: com quantidade ligada, mínimo e
   * padrão nascem em 1 se a administradora não informar, máximo vazio
   * = sem teto; padrão precisa caber entre mínimo e máximo. Com
   * quantidade desligada, os valores cadastrados são preservados
   * (religar depois não perde o que ela configurou), só conferidos.
   */
  private validarQuantidades(
    entrada: Partial<QuantidadesAcabamento>,
    atual?: AcabamentoRegistro,
  ): QuantidadesAcabamento {
    const quantityEnabled =
      entrada.quantityEnabled ?? (atual ? atual.quantityEnabled === 1 : false);
    let minQuantityPerUnit =
      entrada.minQuantityPerUnit !== undefined
        ? entrada.minQuantityPerUnit
        : (atual?.minQuantityPerUnit ?? null);
    const maxQuantityPerUnit =
      entrada.maxQuantityPerUnit !== undefined
        ? entrada.maxQuantityPerUnit
        : (atual?.maxQuantityPerUnit ?? null);
    let defaultQuantityPerUnit =
      entrada.defaultQuantityPerUnit !== undefined
        ? entrada.defaultQuantityPerUnit
        : (atual?.defaultQuantityPerUnit ?? null);
    if (quantityEnabled) {
      minQuantityPerUnit = minQuantityPerUnit ?? 1;
      defaultQuantityPerUnit = defaultQuantityPerUnit ?? minQuantityPerUnit;
    }
    const invalida = (mensagem: string) =>
      new ValidationError(mensagem, undefined, 'ACABAMENTO_QUANTIDADE_INVALIDA');
    if (
      minQuantityPerUnit !== null &&
      maxQuantityPerUnit !== null &&
      maxQuantityPerUnit < minQuantityPerUnit
    ) {
      throw invalida(
        'A quantidade máxima do acabamento por peça (campo maxQuantityPerUnit) precisa ser igual ou maior que a quantidade mínima (campo minQuantityPerUnit).',
      );
    }
    if (
      defaultQuantityPerUnit !== null &&
      minQuantityPerUnit !== null &&
      defaultQuantityPerUnit < minQuantityPerUnit
    ) {
      throw invalida(
        'A quantidade padrão do acabamento por peça (campo defaultQuantityPerUnit) precisa ser igual ou maior que a quantidade mínima (campo minQuantityPerUnit).',
      );
    }
    if (
      defaultQuantityPerUnit !== null &&
      maxQuantityPerUnit !== null &&
      defaultQuantityPerUnit > maxQuantityPerUnit
    ) {
      throw invalida(
        'A quantidade padrão do acabamento por peça (campo defaultQuantityPerUnit) precisa ser igual ou menor que a quantidade máxima (campo maxQuantityPerUnit).',
      );
    }
    return { quantityEnabled, minQuantityPerUnit, maxQuantityPerUnit, defaultQuantityPerUnit };
  }

  /** Lista completa do painel (ativos e inativos), só administradora. */
  async listar(usuario: TokenPayload): Promise<FinishDto[]> {
    this.exigirAdmin(usuario, 'vê o cadastro de');
    return (await this.finishes.listarTodos()).map(finishDto);
  }

  async criar(usuario: TokenPayload, dto: CriarAcabamentoDto): Promise<FinishDto> {
    this.exigirAdmin(usuario, 'cadastra');
    const quantidades = this.validarQuantidades(dto);
    const instante = agora();
    const novo = await this.finishes.criar({
      name: dto.name,
      description: dto.description ?? '',
      photoKey: null,
      photoUrl: dto.photoUrl?.trim() ? dto.photoUrl.trim() : null,
      active: dto.active === false ? 0 : 1,
      sortOrder: dto.sortOrder ?? 0,
      pricingMode: dto.pricingMode ?? 'linha',
      // Obrigatório no DTO (decisão 7A): nenhum preço inventado aqui.
      priceCents: dto.priceCents,
      additionalDays: dto.additionalDays ?? 0,
      quantityEnabled: quantidades.quantityEnabled ? 1 : 0,
      minQuantityPerUnit: quantidades.minQuantityPerUnit,
      maxQuantityPerUnit: quantidades.maxQuantityPerUnit,
      defaultQuantityPerUnit: quantidades.defaultQuantityPerUnit,
      createdById: usuario.sub,
      createdByName: usuario.name,
      createdAt: instante,
      updatedAt: instante,
    });
    return finishDto(novo);
  }

  async atualizar(
    usuario: TokenPayload,
    id: number,
    dto: AtualizarAcabamentoDto,
  ): Promise<FinishDto> {
    this.exigirAdmin(usuario, 'edita');
    const atual = await this.finishes.buscarPorId(id);
    if (!atual) throw notFound('Acabamento');
    const quantidades = this.validarQuantidades(dto, atual);
    const alteracoes: Record<string, unknown> = {
      quantityEnabled: quantidades.quantityEnabled ? 1 : 0,
      minQuantityPerUnit: quantidades.minQuantityPerUnit,
      maxQuantityPerUnit: quantidades.maxQuantityPerUnit,
      defaultQuantityPerUnit: quantidades.defaultQuantityPerUnit,
      updatedAt: agora(),
    };
    if (dto.name) alteracoes.name = dto.name;
    if (typeof dto.description === 'string') alteracoes.description = dto.description;
    if (dto.photoUrl !== undefined) {
      // URL externa nova substitui a foto enviada; nulo/vazio limpa as
      // duas. O objeto antigo no R2 fica órfão, igual à foto do produto.
      alteracoes.photoUrl = dto.photoUrl?.trim() ? dto.photoUrl.trim() : null;
      alteracoes.photoKey = null;
    }
    if (typeof dto.active === 'boolean') alteracoes.active = dto.active ? 1 : 0;
    if (typeof dto.sortOrder === 'number') alteracoes.sortOrder = dto.sortOrder;
    if (dto.pricingMode) alteracoes.pricingMode = dto.pricingMode;
    if (typeof dto.priceCents === 'number') alteracoes.priceCents = dto.priceCents;
    if (typeof dto.additionalDays === 'number') alteracoes.additionalDays = dto.additionalDays;
    const atualizado = await this.finishes.atualizar(id, alteracoes);
    if (!atualizado) throw notFound('Acabamento');
    return finishDto(atualizado);
  }

  /**
   * Excluir = desativar com segurança: some das opções do cliente e
   * do pedido novo, mas o cadastro, os vínculos e os retratos em
   * pedidos antigos continuam. Já inativo continua inativo (idempotente).
   */
  async excluir(usuario: TokenPayload, id: number): Promise<FinishDto> {
    this.exigirAdmin(usuario, 'exclui');
    const atual = await this.finishes.buscarPorId(id);
    if (!atual) throw notFound('Acabamento');
    const atualizado = await this.finishes.atualizar(id, { active: 0, updatedAt: agora() });
    return finishDto(atualizado ?? { ...atual, active: 0 });
  }

  /** Foto do acabamento (multipart, campo arquivo), no R2 de sempre. */
  async enviarFoto(usuario: TokenPayload, id: number, arquivo: File): Promise<FinishDto> {
    this.exigirAdmin(usuario, 'altera foto de');
    if (!(await this.finishes.buscarPorId(id))) throw notFound('Acabamento');
    const chave = `acabamentos/${id}/photo-${Date.now()}-${arquivo.name}`;
    await this.storage.put(chave, arquivo.stream(), arquivo.type || 'application/octet-stream');
    const atualizado = await this.finishes.atualizar(id, {
      photoKey: chave,
      photoUrl: null,
      updatedAt: agora(),
    });
    if (!atualizado) throw notFound('Acabamento');
    return finishDto(atualizado);
  }

  /** Foto pública p/ o catálogo (igual à foto do produto). */
  async baixarFoto(id: number) {
    const acabamento = await this.finishes.buscarPorId(id);
    if (!acabamento?.photoKey) throw notFound('Foto');
    const objeto = await this.storage.get(acabamento.photoKey);
    if (!objeto) throw notFound('Foto');
    return objeto;
  }
}
