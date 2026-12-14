import { AppError, forbidden, notFound } from '../http/errors';
import { ehEquipe, ehFuncionario } from '../domain/permissions';
import type { UsersRepository } from '../repositories/users.repository';
import { tipoPessoaPorDocumento } from '../domain/pagamento';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { TokenPayload } from '../security/auth';
import type { NotificationsService } from './notifications.service';
import {
  APARENCIA_PADRAO,
  type AparenciaDto,
  type ClienteInput,
  type PontoRetiradaDtoInput,
} from '../dto/config.dto';
import {
  decodificarBase64,
  destinoImagemValido,
  validarImagemAparencia,
  type DestinoImagemAparencia,
} from '../domain/imagem-aparencia';
import { normalizarVitrine, vitrinePadrao } from '../domain/vitrine';
import { normalizarRodape, rodapePadrao } from '../domain/rodape';

const agora = () => new Date().toISOString();
const CHAVE_APARENCIA = 'aparencia_fase2';
// Imagens do aparelho ficam em chaves próprias de `settings` (fora do JSON
// da aparência, p/ GET /api/appearance continuar leve). Sem R2 por ora —
// limites e segurança em domain/imagem-aparencia.ts.
const chaveImagem = (destino: DestinoImagemAparencia) => `aparencia_imagem_${destino}`;
// Só logo/banner têm campo próprio na aparência; imagem `vitrine-*` é
// referenciada pela URL dentro da configuração da vitrine, então salvar/
// remover uma delas NÃO mexe em logoUrl/bannerImagemUrl.
const campoImagem = (destino: DestinoImagemAparencia) =>
  destino === 'logo'
    ? ('logoUrl' as const)
    : destino === 'banner'
      ? ('bannerImagemUrl' as const)
      : null;

/** Aparência padrão com cópia nova da vitrine (nunca mutar o padrão). */
const aparenciaPadrao = (): AparenciaDto => ({
  ...APARENCIA_PADRAO,
  vitrine: vitrinePadrao(),
  rodape: rodapePadrao(),
});

export interface ImagemAparenciaGuardada {
  contentType: string;
  bytes: Uint8Array;
  versao: string;
}

/** Personalização (admin), pontos de retirada e clientes cadastrados. */
export class ConfigService {
  constructor(
    private config: ConfigRepository,
    private orders: OrdersRepository,
    private notifications?: NotificationsService,
    private users?: UsersRepository,
  ) {}

  async aparencia(): Promise<AparenciaDto> {
    const bruto = await this.config.lerConfig(CHAVE_APARENCIA);
    if (!bruto) return aparenciaPadrao();
    try {
      const salva = JSON.parse(bruto) as Partial<AparenciaDto>;
      if (!salva || typeof salva !== 'object' || Array.isArray(salva)) return aparenciaPadrao();
      // Vitrine antiga/ausente/corrompida ganha padrões e tetos na
      // leitura; o resto do tema mescla com o padrão como sempre.
      return {
        ...aparenciaPadrao(),
        ...salva,
        vitrine: normalizarVitrine(salva.vitrine),
        // Rodapé antigo/ausente ganha padrão + campos legados
        // (endereço/horário/texto de entrega/cor) na leitura.
        rodape: normalizarRodape(salva.rodape, salva),
      };
    } catch {
      return aparenciaPadrao();
    }
  }

  async salvarAparencia(usuario: TokenPayload, dto: Partial<AparenciaDto>): Promise<AparenciaDto> {
    if (usuario.role !== 'admin')
      throw forbidden('Só o administrador personaliza o dashboard e os banners.');
    const atual = await this.aparencia();
    // PUT parcial: vitrine não enviada é preservada; enviada (já
    // validada completa pelo Zod) é normalizada p/ dedupe/tetos.
    // Rodapé completo enviado vence; campos legados enviados sozinhos
    // (tela antiga) entram no rodapé atual sem apagar o resto.
    const rodape = dto.rodape
      ? normalizarRodape(dto.rodape, atual)
      : normalizarRodape(
          {
            ...atual.rodape,
            ...(dto.rodapeEndereco !== undefined ? { endereco: dto.rodapeEndereco } : {}),
            ...(dto.rodapeHorario !== undefined ? { horario: dto.rodapeHorario } : {}),
            ...(dto.rodapeTextoEntrega !== undefined
              ? { textoEntrega: dto.rodapeTextoEntrega }
              : {}),
            ...(dto.corRodape !== undefined ? { corFundo: dto.corRodape } : {}),
          },
          atual,
        );
    const nova: AparenciaDto = {
      ...atual,
      ...dto,
      vitrine: dto.vitrine ? normalizarVitrine(dto.vitrine) : atual.vitrine,
      rodape,
      // Legado sincronizado: telas/leituras antigas continuam certas.
      corRodape: rodape.corFundo,
      rodapeEndereco: rodape.endereco,
      rodapeHorario: rodape.horario,
      rodapeTextoEntrega: rodape.textoEntrega,
    };
    await this.config.gravarConfig(CHAVE_APARENCIA, JSON.stringify(nova));
    return nova;
  }

  /**
   * Guarda a imagem escolhida do aparelho (já otimizada na tela) e devolve
   * a aparência atual + a URL pública versionada dela (`imageUrl`), que a
   * tela grava onde couber: logo/banner já saem apontados nos campos
   * logoUrl/bannerImagemUrl; `vitrine-*` não toca nesses campos (a URL
   * vai dentro da configuração da vitrine no próximo PUT de aparência).
   * Salva na hora (não espera o botão Salvar da personalização).
   */
  async salvarImagemAparencia(
    usuario: TokenPayload,
    destino: DestinoImagemAparencia,
    dataUrl: string,
  ): Promise<{ appearance: AparenciaDto; imageUrl: string }> {
    if (usuario.role !== 'admin')
      throw forbidden('Só o administrador troca a logomarca e as imagens da vitrine.');
    if (!destinoImagemValido(destino)) throw new AppError('IMAGEM_NAO_ENCONTRADA');
    const imagem = validarImagemAparencia(dataUrl);
    await this.config.gravarConfig(
      chaveImagem(destino),
      JSON.stringify({
        contentType: imagem.contentType,
        dataBase64: imagem.dataBase64,
        sizeBytes: imagem.sizeBytes,
        versao: imagem.versao,
        updatedAt: agora(),
      }),
    );
    const imageUrl = `/api/appearance/images/${destino}?v=${imagem.versao}`;
    const campo = campoImagem(destino);
    const appearance = campo
      ? await this.salvarAparencia(usuario, { [campo]: imageUrl })
      : await this.aparencia();
    return { appearance, imageUrl };
  }

  /**
   * Remove a imagem enviada; URL externa cadastrada à mão não é apagada.
   * Devolve a aparência atual + `imageUrl` vazia (mesmo formato do salvar).
   */
  async removerImagemAparencia(
    usuario: TokenPayload,
    destino: DestinoImagemAparencia,
  ): Promise<{ appearance: AparenciaDto; imageUrl: string }> {
    if (usuario.role !== 'admin')
      throw forbidden('Só o administrador troca a logomarca e as imagens da vitrine.');
    if (!destinoImagemValido(destino)) throw new AppError('IMAGEM_NAO_ENCONTRADA');
    await this.config.gravarConfig(chaveImagem(destino), '');
    const atual = await this.aparencia();
    const campo = campoImagem(destino);
    const appearance =
      campo && atual[campo].startsWith(`/api/appearance/images/${destino}`)
        ? await this.salvarAparencia(usuario, { [campo]: '' })
        : atual;
    return { appearance, imageUrl: '' };
  }

  /** Leitura pública da imagem da aparência (logo/banner/vitrine-*). */
  async lerImagemAparencia(
    destino: DestinoImagemAparencia,
  ): Promise<ImagemAparenciaGuardada | null> {
    const bruto = await this.config.lerConfig(chaveImagem(destino));
    if (!bruto) return null;
    try {
      const guardada = JSON.parse(bruto) as {
        contentType?: string;
        dataBase64?: string;
        versao?: string;
      };
      if (!guardada.contentType || !guardada.dataBase64) return null;
      const bytes = decodificarBase64(guardada.dataBase64);
      if (!bytes || bytes.length === 0) return null;
      return { contentType: guardada.contentType, bytes, versao: guardada.versao ?? '' };
    } catch {
      return null;
    }
  }

  async listarPontosRetirada(somenteAtivos = true) {
    const lista = await this.config.listarPontosRetirada();
    return lista
      .filter((p) => !somenteAtivos || p.active === 1)
      .map((p) => ({ ...p, active: p.active === 1 }));
  }

  private exigirAdminPontos(usuario: TokenPayload) {
    if (usuario.role !== 'admin')
      throw forbidden('Só o administrador cadastra pontos de retirada.');
  }

  async criarPontoRetirada(usuario: TokenPayload, dto: PontoRetiradaDtoInput) {
    this.exigirAdminPontos(usuario);
    const novo = await this.config.criarPontoRetirada({
      name: dto.name,
      address: dto.address ?? '',
      notes: dto.notes ?? '',
      active: dto.active === false ? 0 : 1,
      createdAt: agora(),
    });
    return { ...novo, active: novo.active === 1 };
  }

  async atualizarPontoRetirada(
    usuario: TokenPayload,
    id: number,
    dto: Partial<PontoRetiradaDtoInput>,
  ) {
    this.exigirAdminPontos(usuario);
    const atualizado = await this.config.atualizarPontoRetirada(id, {
      ...(dto.name ? { name: dto.name } : {}),
      ...(typeof dto.address === 'string' ? { address: dto.address } : {}),
      ...(typeof dto.notes === 'string' ? { notes: dto.notes } : {}),
      ...(typeof dto.active === 'boolean' ? { active: dto.active ? 1 : 0 } : {}),
    });
    if (!atualizado) throw notFound('Ponto de retirada');
    return { ...atualizado, active: atualizado.active === 1 };
  }

  async excluirPontoRetirada(usuario: TokenPayload, id: number) {
    this.exigirAdminPontos(usuario);
    if (!(await this.config.buscarPontoRetirada(id))) throw notFound('Ponto de retirada');
    await this.config.excluirPontoRetirada(id);
  }

  /**
   * Clientes + totais agregados NO BANCO (sem carregar todos os pedidos).
   * Funcionários separados de clientes: ficha de cliente ligada a uma
   * conta de funcionário (admin/atendente/designer) NÃO aparece aqui —
   * cliente é quem compra; funcionário fica só no painel de Perfis.
   */
  async clientes(usuario: TokenPayload, opcoes: { somenteSelecionaveis?: boolean } = {}) {
    if (!ehEquipe(usuario)) throw forbidden();
    const [todosClientes, agregados, usuarios] = await Promise.all([
      this.config.listarClientes(),
      this.orders.agregacaoPorCliente(),
      this.users?.listar() ?? Promise.resolve([]),
    ]);
    const idsFuncionarios = new Set(usuarios.filter((u) => ehFuncionario(u.role)).map((u) => u.id));
    // Ficha arquivada (conta excluída, manual §32) é só histórico: na
    // seleção p/ novo pedido ela NÃO aparece; na aba Clientes ela fica,
    // sinalizada com `arquivado`, p/ a adm reativar se foi engano.
    const clientes = todosClientes.filter(
      (c) =>
        (c.userId === null || !idsFuncionarios.has(c.userId)) &&
        (!opcoes.somenteSelecionaveis || !c.archivedAt),
    );
    return clientes.map((c) => {
      const dele = agregados.filter(
        (a) =>
          a.customerId === c.id ||
          (c.userId !== null && a.clientUserId === c.userId) ||
          (a.customerId === null && a.clientName === c.name && a.whatsapp === c.whatsapp),
      );
      return {
        ...c,
        arquivado: Boolean(c.archivedAt),
        // Ids para a tela abrir os pedidos do cliente ao clicar nele
        // (GET /api/orders?customerId=... ou ?clientUserId=...).
        customerId: c.id,
        clientUserId: c.userId,
        orders: dele.reduce((s, a) => s + a.orders, 0),
        totalCents: dele.reduce((s, a) => s + a.totalCents, 0),
        receivableCents: dele.reduce((s, a) => s + a.receivableCents, 0),
        lastOrderAt:
          dele
            .map((a) => a.lastOrderAt)
            .sort()
            .at(-1) ?? null,
      };
    });
  }

  async cliente(usuario: TokenPayload, id: number) {
    const lista = await this.clientes(usuario);
    const encontrado = lista.find((c) => c.id === id);
    if (!encontrado) throw notFound('Cliente');
    const pedidos = await this.orders.pedidosDoCliente(id, encontrado.userId, 100);
    return {
      ...encontrado,
      pedidos: pedidos.map((p) => ({
        id: p.id,
        code: p.code,
        status: p.status,
        totalCents: p.totalCents,
        createdAt: p.createdAt,
      })),
    };
  }

  async criarCliente(usuario: TokenPayload, dto: ClienteInput) {
    if (!ehEquipe(usuario)) throw forbidden();
    const novo = await this.config.criarCliente({
      name: dto.name,
      whatsapp: dto.whatsapp ?? '',
      address: dto.address ?? '',
      document: dto.document ?? '',
      birthDate: dto.birthDate ?? null, // extras nascem nulos por padrão
      maritalStatus: dto.maritalStatus ?? null,
      personType: tipoPessoaPorDocumento(dto.document ?? ''),
      createdAt: agora(),
      updatedAt: agora(),
    });
    await this.notifications?.notificarEquipe(usuario, {
      tipo: 'cliente_novo',
      titulo: 'Cliente novo cadastrado',
      mensagem: `${novo.name} foi cadastrado por ${usuario.name}.`,
      dedupe: `cliente_novo:${novo.id}`,
    });
    return novo;
  }

  async atualizarCliente(usuario: TokenPayload, id: number, dto: Partial<ClienteInput>) {
    if (!ehEquipe(usuario)) throw forbidden();
    const atual = await this.config.buscarCliente(id);
    if (!atual) throw notFound('Cliente');
    const documento = dto.document ?? atual.document;
    const atualizado = await this.config.atualizarCliente(id, {
      ...(dto.name ? { name: dto.name } : {}),
      ...(typeof dto.whatsapp === 'string' ? { whatsapp: dto.whatsapp } : {}),
      ...(typeof dto.address === 'string' ? { address: dto.address } : {}),
      ...(typeof dto.document === 'string' ? { document: dto.document } : {}),
      ...(dto.birthDate !== undefined ? { birthDate: dto.birthDate } : {}),
      ...(dto.maritalStatus !== undefined ? { maritalStatus: dto.maritalStatus } : {}),
      personType: tipoPessoaPorDocumento(documento),
      updatedAt: agora(),
    });
    return atualizado!;
  }

  /**
   * Reativa ficha arquivada (conta excluída): volta a aparecer na
   * seleção p/ novo pedido como cliente de balcão, sem conta. Só adm —
   * é desfazer uma exclusão.
   */
  async reativarCliente(usuario: TokenPayload, id: number) {
    if (usuario.role !== 'admin') throw forbidden('Só a administradora reativa cliente excluído.');
    const atual = await this.config.buscarCliente(id);
    if (!atual) throw notFound('Cliente');
    const atualizado = await this.config.atualizarCliente(id, {
      archivedAt: null,
      updatedAt: agora(),
    });
    return { ...atualizado!, arquivado: false };
  }
}
