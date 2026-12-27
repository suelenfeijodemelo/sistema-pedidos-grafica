import { AppError, forbidden, notFound } from '../http/errors';
import { ehFuncionario, temPermissao } from '../domain/permissions';
import type { UsersRepository } from '../repositories/users.repository';
import { tipoPessoaPorDocumento } from '@cardgraf/regras/pagamento';
import type {
  AparenciaVersaoRegistro,
  ConfigRepository,
} from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { TokenPayload } from '../security/auth';
import type { NotificationsService } from './notifications.service';
import type { ProvedorIdentidade } from './installation.service';
import {
  IDENTIDADE_NEUTRA,
  type IdentidadeInstalacao,
} from '@cardgraf/regras/identidade';
import {
  APARENCIA_PADRAO,
  type AparenciaDto,
  clienteDto,
  type ClienteInput,
  type PontoRetiradaDtoInput,
} from '../dto/config.dto';
import {
  chaveObjetoImagemAparencia,
  decodificarBase64,
  destinoImagemValido,
  validarImagemAparencia,
  type DestinoImagemAparencia,
  type TipoImagemAparencia,
} from '../domain/imagem-aparencia';
import type { Storage } from '../repositories/storage';
import { normalizarVitrine, vitrinePadrao } from '../domain/vitrine';
import { normalizarRodape, rodapePadrao } from '../domain/rodape';
import { erroClienteDuplicado, mesmoWhatsapp } from '../domain/duplicidade-cliente';
import {
  alteracoesPorAreaAparencia,
  areasAlteradasAparencia,
  type AlteracaoAreaAparencia,
} from '@cardgraf/regras/aparencia-editor';

const agora = () => new Date().toISOString();
const CHAVE_APARENCIA = 'aparencia_fase2';
// Cópia de segurança da restauração do Personalizar (Fase 1, Rodada 6):
// mora em `settings`, sem migration e sem exposição pública. Guarda a
// aparência anterior completa + o retrato dos registros das imagens
// referenciadas, para o desfazer voltar inclusive logo/banner/vitrine.
const CHAVE_COPIA_RESTAURACAO = 'aparencia_copia_restauracao';
// Imagens do aparelho: o arquivo mora no R2 (binding FILES) e em
// `settings` fica só o ponteiro, em chave própria fora do JSON da
// aparência (p/ GET /api/appearance continuar leve) — Passo 10,
// Rodada C, manual §45. Linha antiga com base64 continua sendo lida
// (reserva) e migra p/ o R2 na primeira leitura/salvamento; sem R2,
// imagem nova volta a gravar em base64 p/ o Personalizar não quebrar.
// Limites e segurança em domain/imagem-aparencia.ts.
const PREFIXO_CHAVE_IMAGEM = 'aparencia_imagem_';
const chaveImagem = (destino: DestinoImagemAparencia) => `${PREFIXO_CHAVE_IMAGEM}${destino}`;
// Órfã de vitrine só é coletada depois desta folga: o envio da imagem
// acontece antes do "Salvar personalização" que passa a referenciá-la,
// então imagem recém-enviada nunca é apagada por um salvamento no meio.
const FOLGA_ORFAO_MS = 60 * 60 * 1000;

/** Linha de `settings` da imagem: ponteiro p/ o R2 ou base64 antigo. */
interface RegistroImagemAparencia {
  contentType?: string;
  /** Token da URL de prévia quando a imagem ainda está no rascunho (4A). */
  previewToken?: string;
  /** Ponteiro novo (Rodada C): chave do objeto no R2. */
  r2Key?: string;
  /** Formato antigo/reserva: a imagem inteira em base64. */
  dataBase64?: string;
  sizeBytes?: number;
  versao?: string;
  updatedAt?: string;
}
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
const aparenciaPadrao = (identidade?: Partial<IdentidadeInstalacao>): AparenciaDto => ({
  ...APARENCIA_PADRAO,
  vitrine: vitrinePadrao(),
  rodape: rodapePadrao(identidade),
});

interface CopiaRestauracaoAparencia {
  criadoEm: string;
  aparencia: AparenciaDto;
  imagens: Partial<Record<DestinoImagemAparencia, RegistroImagemAparencia>>;
}

export interface StatusCopiaRestauracaoAparencia {
  backupDisponivel: boolean;
  backupCriadoEm: string | null;
}

export interface ResultadoRestauracaoAparencia extends StatusCopiaRestauracaoAparencia {
  appearance: AparenciaDto;
}

/** Mapa de imagens de um retrato; null = removida explicitamente. */
type MapaImagensAparencia = Partial<
  Record<DestinoImagemAparencia, RegistroImagemAparencia | null>
>;

export interface RascunhoAparenciaDto {
  appearance: AparenciaDto;
  authorId: number | null;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  alteracoes: AlteracaoAreaAparencia[];
}

export interface VersaoAparenciaDto {
  id: number;
  authorId: number | null;
  authorName: string;
  origin: string;
  createdAt: string;
  atual: boolean;
}

export interface EditorAparenciaDto {
  published: AparenciaDto;
  draft: RascunhoAparenciaDto | null;
  alteracoes: AlteracaoAreaAparencia[];
  versions: VersaoAparenciaDto[];
}

export interface ResultadoEditorAparencia {
  appearance: AparenciaDto;
  draft: RascunhoAparenciaDto | null;
  alteracoes: AlteracaoAreaAparencia[];
  versions: VersaoAparenciaDto[];
}

export interface ImagemAparenciaGuardada {
  contentType: string;
  bytes: Uint8Array;
  versao: string;
}

/** Resultado da migração base64 → R2 (contagem p/ conferência). */
export interface ResultadoMigracaoImagens {
  total: number;
  migradas: number;
  jaNoR2: number;
  /** Continuam em base64 (sem R2 ou falha): nada foi perdido. */
  pendentes: number;
}

/** Personalização (admin), pontos de retirada e clientes cadastrados. */
export class ConfigService {
  constructor(
    private config: ConfigRepository,
    private orders: OrdersRepository,
    private notifications?: NotificationsService,
    private users?: UsersRepository,
    // R2 (binding FILES). Ausente/indisponível = reserva em base64.
    private storage?: Storage,
    private instalacao?: ProvedorIdentidade,
  ) {}

  private identidadeAtual: IdentidadeInstalacao = IDENTIDADE_NEUTRA;

  private async carregarIdentidade(): Promise<IdentidadeInstalacao> {
    if (this.instalacao) this.identidadeAtual = await this.instalacao.identidade();
    return this.identidadeAtual;
  }

  /** Normaliza uma aparência salva/copiada; JSON inválido vira null. */
  private normalizarAparenciaSalva(salva: unknown): AparenciaDto | null {
    if (!salva || typeof salva !== 'object' || Array.isArray(salva)) return null;
    const parcial = salva as Partial<AparenciaDto>;
    return {
      ...aparenciaPadrao(this.identidadeAtual),
      ...parcial,
      vitrine: normalizarVitrine(parcial.vitrine),
      // Rodapé antigo/ausente ganha padrão + campos legados
      // (endereço/horário/texto de entrega/cor) na leitura.
      rodape: normalizarRodape(parcial.rodape, parcial, this.identidadeAtual),
    };
  }

  async aparencia(): Promise<AparenciaDto> {
    const identidade = await this.carregarIdentidade();
    const bruto = await this.config.lerConfig(CHAVE_APARENCIA);
    if (!bruto) return aparenciaPadrao(identidade);
    try {
      return this.normalizarAparenciaSalva(JSON.parse(bruto)) ?? aparenciaPadrao(identidade);
    } catch {
      return aparenciaPadrao(identidade);
    }
  }

  private exigirAdminPersonalizar(
    usuario: TokenPayload,
    mensagem: string,
    chave: 'site.personalizar' | 'site.restaurar_padrao' = 'site.personalizar',
  ): void {
    if (!temPermissao(usuario, chave)) throw forbidden(mensagem);
  }

  /**
   * Monta a aparência final a partir de uma base. No PUT parcial a base é
   * a salva; na cópia da tela a base é o padrão, porque o formulário vem
   * completo e não pode herdar pedaço antigo que a adm já tirou da tela.
   */
  private montarAparencia(base: AparenciaDto, dto: Partial<AparenciaDto>): AparenciaDto {
    const rodape = dto.rodape
      ? normalizarRodape(dto.rodape, base, this.identidadeAtual)
      : normalizarRodape(
          {
            ...base.rodape,
            ...(dto.rodapeEndereco !== undefined ? { endereco: dto.rodapeEndereco } : {}),
            ...(dto.rodapeHorario !== undefined ? { horario: dto.rodapeHorario } : {}),
            ...(dto.rodapeTextoEntrega !== undefined
              ? { textoEntrega: dto.rodapeTextoEntrega }
              : {}),
            ...(dto.corRodape !== undefined ? { corFundo: dto.corRodape } : {}),
          },
          base,
          this.identidadeAtual,
        );
    return {
      ...base,
      ...dto,
      vitrine: dto.vitrine ? normalizarVitrine(dto.vitrine) : base.vitrine,
      rodape,
      // Legado sincronizado: telas/leituras antigas continuam certas.
      corRodape: rodape.corFundo,
      rodapeEndereco: rodape.endereco,
      rodapeHorario: rodape.horario,
      rodapeTextoEntrega: rodape.textoEntrega,
    };
  }

  /** Grava a aparência e faz a faxina segura de imagens (sem derrubar o salvar). */
  private async gravarAparencia(nova: AparenciaDto): Promise<AparenciaDto> {
    await this.config.gravarConfig(CHAVE_APARENCIA, JSON.stringify(nova));
    // Rodada C: salvar a aparência é o momento seguro p/ migrar o que
    // ainda estiver em base64 e coletar órfã de vitrine fora de uso.
    // É faxina: se falhar, a aparência já salva continua valendo. A
    // coleta respeita a cópia de restauração (Rodada 6).
    await this.migrarImagensAparencia().catch(() => undefined);
    await this.coletarOrfaosVitrine(nova).catch(() => undefined);
    return nova;
  }

  // ---- Editor visual: rascunho, publicação e histórico (4A) ----
  // Publicado continua em settings.aparencia_fase2. Rascunho/versões
  // moram em appearance_versions e nunca são lidos por visitante ou
  // cliente. Avisos/recuperação/pontos são operação e salvam pelas
  // rotas próprias, fora do rascunho.

  private repositorioEditor() {
    if (
      !this.config.buscarRascunhoAparencia ||
      !this.config.salvarRascunhoAparencia ||
      !this.config.excluirRascunhoAparencia ||
      !this.config.inserirVersaoPublicadaAparencia ||
      !this.config.listarVersoesPublicadasAparencia ||
      !this.config.buscarVersaoPublicadaAparencia ||
      !this.config.excluirVersoesPublicadasAparencia
    ) {
      return null;
    }
    return this.config as Required<
      Pick<
        ConfigRepository,
        | 'buscarRascunhoAparencia'
        | 'salvarRascunhoAparencia'
        | 'excluirRascunhoAparencia'
        | 'inserirVersaoPublicadaAparencia'
        | 'listarVersoesPublicadasAparencia'
        | 'buscarVersaoPublicadaAparencia'
        | 'excluirVersoesPublicadasAparencia'
      >
    >;
  }

  private exigirRepositorioEditor() {
    const repo = this.repositorioEditor();
    if (!repo) throw new AppError('APARENCIA_SEM_RASCUNHO');
    return repo;
  }

  private interpretarMapaImagens(bruto: string): MapaImagensAparencia | null {
    try {
      const dados = JSON.parse(bruto) as unknown;
      if (!dados || typeof dados !== 'object' || Array.isArray(dados)) return null;
      const mapa: MapaImagensAparencia = {};
      for (const [destino, registro] of Object.entries(dados)) {
        if (!destinoImagemValido(destino)) return null;
        if (registro !== null && (typeof registro !== 'object' || Array.isArray(registro)))
          return null;
        mapa[destino] = registro as RegistroImagemAparencia | null;
      }
      return mapa;
    } catch {
      return null;
    }
  }

  private retratoDaLinha(linha: AparenciaVersaoRegistro): {
    aparencia: AparenciaDto;
    imagens: MapaImagensAparencia;
  } | null {
    try {
      const aparencia = this.normalizarAparenciaSalva(JSON.parse(linha.appearanceJson));
      const imagens = this.interpretarMapaImagens(linha.imageRecordsJson);
      if (!aparencia || !imagens) return null;
      return { aparencia, imagens };
    } catch {
      return null;
    }
  }

  /** URL de prévia do rascunho vira URL pública ao publicar/voltar. */
  private urlsPublicas(aparencia: AparenciaDto): AparenciaDto {
    const trocar = (url: string) =>
      url.replace(
        /^\/api\/appearance\/draft\/images\/(logo|banner|vitrine-[a-z0-9-]{1,40})\?v=([A-Za-z0-9]+)(?:&preview=[a-f0-9]{32})?$/,
        '/api/appearance/images/$1?v=$2',
      );
    return {
      ...aparencia,
      logoUrl: trocar(aparencia.logoUrl),
      bannerImagemUrl: trocar(aparencia.bannerImagemUrl),
      vitrine: {
        ...aparencia.vitrine,
        banners: aparencia.vitrine.banners.map((b) => ({ ...b, imagemUrl: trocar(b.imagemUrl) })),
        categorias: aparencia.vitrine.categorias.map((c) => ({
          ...c,
          imagemUrl: trocar(c.imagemUrl),
        })),
      },
    };
  }

  private semTokensPrevia(imagens: MapaImagensAparencia): MapaImagensAparencia {
    return Object.fromEntries(
      Object.entries(imagens).map(([destino, registro]) => [
        destino,
        registro ? { ...registro, previewToken: undefined } : null,
      ]),
    ) as MapaImagensAparencia;
  }

  /**
   * Retrato dos registros das imagens referenciadas: imagem do
   * rascunho vem do mapa do rascunho; imagem pública, do ponteiro
   * atual em settings. Sem registro, a URL continua como está.
   */
  private async capturarImagensRetrato(
    aparencia: AparenciaDto,
    existentes: MapaImagensAparencia = {},
  ): Promise<MapaImagensAparencia> {
    const imagens: MapaImagensAparencia = { ...existentes };
    for (const destino of this.destinosEmUso(aparencia)) {
      if (!destinoImagemValido(destino)) continue;
      const existente = imagens[destino];
      const urls = [
        aparencia.logoUrl,
        aparencia.bannerImagemUrl,
        ...aparencia.vitrine.banners.map((b) => b.imagemUrl),
        ...aparencia.vitrine.categorias.map((c) => c.imagemUrl),
      ].filter((url) => url.includes(`/images/${destino}?`) || url.endsWith(`/images/${destino}`));
      const versaoUrl = /[?&]v=([A-Za-z0-9]+)/.exec(urls[0] ?? '')?.[1];
      if (existente && (!versaoUrl || existente.versao === versaoUrl)) continue;
      if (existente === null && urls.some((url) => url.includes('/draft/images/'))) continue;
      const registro = await this.lerRegistroImagem(destino);
      if (registro) imagens[destino] = registro;
      else if (existente === undefined) delete imagens[destino];
    }
    return imagens;
  }

  /** Aplica ponteiros/tombstones de um retrato em settings. */
  private async aplicarImagensRetrato(imagens: MapaImagensAparencia): Promise<void> {
    for (const [destino, registro] of Object.entries(imagens)) {
      if (!destinoImagemValido(destino)) continue;
      await this.config.gravarConfig(
        chaveImagem(destino),
        registro ? JSON.stringify({ ...registro, previewToken: undefined }) : '',
      );
    }
  }

  private async podarVersoesPublicadas(): Promise<void> {
    const repo = this.repositorioEditor();
    if (!repo) return;
    const versoes = await repo.listarVersoesPublicadasAparencia(60);
    const excedentes = versoes.slice(20).map((v) => v.id);
    if (excedentes.length) await repo.excluirVersoesPublicadasAparencia(excedentes);
  }

  private async inserirVersaoPublicada(
    usuario: TokenPayload | null,
    aparencia: AparenciaDto,
    imagens: MapaImagensAparencia,
    origem: string,
  ): Promise<void> {
    const repo = this.repositorioEditor();
    if (!repo) return;
    const quando = agora();
    await repo.inserirVersaoPublicadaAparencia({
      kind: 'published',
      appearanceJson: JSON.stringify(this.urlsPublicas(aparencia)),
      imageRecordsJson: JSON.stringify(this.semTokensPrevia(imagens)),
      authorId: usuario?.sub ?? null,
      authorName: usuario?.name ?? '',
      origin: origem,
      createdAt: quando,
      updatedAt: quando,
    });
  }

  /**
   * Registra a transição do publicado no histórico: garante o retrato
   * anterior (para poder voltar já na primeira publicação) e grava o
   * novo. Mantém só as últimas 20 versões publicadas.
   */
  private async registrarTransicaoPublicada(
    usuario: TokenPayload,
    anterior: AparenciaDto,
    nova: AparenciaDto,
    imagensAnterior: MapaImagensAparencia,
    imagensNova: MapaImagensAparencia,
    origem: string,
  ): Promise<void> {
    const repo = this.repositorioEditor();
    if (!repo) return;
    const [ultima] = await repo.listarVersoesPublicadasAparencia(1);
    const retratoUltima = ultima ? this.retratoDaLinha(ultima) : null;
    const anteriorJaRegistrado =
      retratoUltima &&
      areasAlteradasAparencia(
        retratoUltima.aparencia as unknown as Record<string, unknown>,
        anterior as unknown as Record<string, unknown>,
      ).length === 0;
    if (!anteriorJaRegistrado) {
      await this.inserirVersaoPublicada(null, anterior, imagensAnterior, `anterior_${origem}`);
    }
    await this.inserirVersaoPublicada(usuario, nova, imagensNova, origem);
    await this.podarVersoesPublicadas();
  }

  private dtoRascunho(
    linha: AparenciaVersaoRegistro,
    publicada: AparenciaDto,
  ): RascunhoAparenciaDto | null {
    const retrato = this.retratoDaLinha(linha);
    if (!retrato) return null;
    return {
      appearance: retrato.aparencia,
      authorId: linha.authorId,
      authorName: linha.authorName,
      createdAt: linha.createdAt,
      updatedAt: linha.updatedAt,
      alteracoes: alteracoesPorAreaAparencia(
        publicada as unknown as Record<string, unknown>,
        retrato.aparencia as unknown as Record<string, unknown>,
      ),
    };
  }

  private async listarVersoesDto(publicada: AparenciaDto): Promise<VersaoAparenciaDto[]> {
    const repo = this.repositorioEditor();
    if (!repo) return [];
    const versoes = await repo.listarVersoesPublicadasAparencia(20);
    return versoes.map((linha) => {
      const retrato = this.retratoDaLinha(linha);
      return {
        id: linha.id,
        authorId: linha.authorId,
        authorName: linha.authorName,
        origin: linha.origin,
        createdAt: linha.createdAt,
        atual: Boolean(
          retrato &&
            areasAlteradasAparencia(
              retrato.aparencia as unknown as Record<string, unknown>,
              publicada as unknown as Record<string, unknown>,
            ).length === 0,
        ),
      };
    });
  }

  /** Estado do editor: publicado, rascunho, alterações e histórico. */
  async editorAparencia(usuario: TokenPayload): Promise<EditorAparenciaDto> {
    this.exigirAdminPersonalizar(usuario, 'Só quem personaliza o site abre o editor visual.');
    const publicada = await this.aparencia();
    const repo = this.repositorioEditor();
    const linha = repo ? await repo.buscarRascunhoAparencia() : undefined;
    const draft = linha ? this.dtoRascunho(linha, publicada) : null;
    return {
      published: publicada,
      draft,
      alteracoes: draft
        ? draft.alteracoes
        : alteracoesPorAreaAparencia(
            publicada as unknown as Record<string, unknown>,
            publicada as unknown as Record<string, unknown>,
          ),
      versions: await this.listarVersoesDto(publicada),
    };
  }

  /**
   * Salva o rascunho (aparência completa da tela). Não toca o
   * publicado nem os interruptores de avisos: eles são operação e
   * continuam valendo os já salvos.
   */
  async salvarRascunhoAparencia(
    usuario: TokenPayload,
    dto: AparenciaDto,
  ): Promise<ResultadoEditorAparencia> {
    this.exigirAdminPersonalizar(usuario, 'Só quem personaliza o site edita o rascunho.');
    const repo = this.exigirRepositorioEditor();
    const publicada = await this.aparencia();
    const existente = await repo.buscarRascunhoAparencia();
    const retratoExistente = existente ? this.retratoDaLinha(existente) : null;
    const rascunho: AparenciaDto = {
      ...this.montarAparencia(aparenciaPadrao(this.identidadeAtual), dto),
      corTopo: dto.corMenu,
      notificacoesEmailAtivas: publicada.notificacoesEmailAtivas,
      notificacoesWhatsappAtivas: publicada.notificacoesWhatsappAtivas,
    };
    // URL de prévia só vale se o registro dela estiver no rascunho:
    // endereço colado à mão não vira imagem publicada sem arquivo.
    const imagensExistentes = retratoExistente?.imagens ?? {};
    const urls = [
      rascunho.logoUrl,
      rascunho.bannerImagemUrl,
      ...rascunho.vitrine.banners.map((b) => b.imagemUrl),
      ...rascunho.vitrine.categorias.map((c) => c.imagemUrl),
    ];
    for (const url of urls) {
      const previa =
        /^\/api\/appearance\/draft\/images\/(logo|banner|vitrine-[a-z0-9-]{1,40})\?v=([A-Za-z0-9]+)&preview=([a-f0-9]{32})$/.exec(
          url,
        );
      if (!previa) continue;
      const registro = imagensExistentes[previa[1] as DestinoImagemAparencia];
      if (!registro || registro.versao !== previa[2] || registro.previewToken !== previa[3]) {
        throw new AppError(
          'VALIDACAO',
          'Uma imagem do rascunho não foi encontrada. Envie a imagem de novo antes de salvar o rascunho.',
        );
      }
    }
    const imagens = await this.capturarImagensRetrato(rascunho, imagensExistentes);
    const quando = agora();
    const linha = await repo.salvarRascunhoAparencia({
      kind: 'draft',
      appearanceJson: JSON.stringify(rascunho),
      imageRecordsJson: JSON.stringify(imagens),
      authorId: usuario.sub,
      authorName: usuario.name,
      origin: 'rascunho',
      createdAt: existente?.createdAt ?? quando,
      updatedAt: quando,
    });
    const draft = this.dtoRascunho(linha, publicada);
    return {
      appearance: publicada,
      draft,
      alteracoes: draft?.alteracoes ?? [],
      versions: await this.listarVersoesDto(publicada),
    };
  }

  /** Publica o rascunho guardado e registra a versão no histórico. */
  async publicarRascunhoAparencia(usuario: TokenPayload): Promise<ResultadoEditorAparencia> {
    this.exigirAdminPersonalizar(usuario, 'Só quem personaliza o site publica o rascunho.');
    const repo = this.exigirRepositorioEditor();
    const linha = await repo.buscarRascunhoAparencia();
    const retrato = linha ? this.retratoDaLinha(linha) : null;
    if (!linha || !retrato) throw new AppError('APARENCIA_SEM_RASCUNHO');
    const anterior = await this.aparencia();
    const alteracoes = alteracoesPorAreaAparencia(
      anterior as unknown as Record<string, unknown>,
      retrato.aparencia as unknown as Record<string, unknown>,
    );
    const nova: AparenciaDto = {
      ...this.urlsPublicas(retrato.aparencia),
      notificacoesEmailAtivas: anterior.notificacoesEmailAtivas,
      notificacoesWhatsappAtivas: anterior.notificacoesWhatsappAtivas,
    };
    const imagensAnterior = await this.capturarImagensRetrato(anterior);
    const imagensNova = await this.capturarImagensRetrato(nova, retrato.imagens);
    if (alteracoes.some((item) => item.alterada)) {
      // Ponteiros primeiro: a aparência publicada nunca aponta para
      // imagem que ainda não está no lugar.
      await this.aplicarImagensRetrato(imagensNova);
      await this.gravarAparencia(nova);
      await this.registrarTransicaoPublicada(
        usuario,
        anterior,
        nova,
        imagensAnterior,
        imagensNova,
        'publicacao',
      );
    }
    await repo.excluirRascunhoAparencia();
    const publicada = await this.aparencia();
    return {
      appearance: publicada,
      draft: null,
      alteracoes,
      versions: await this.listarVersoesDto(publicada),
    };
  }

  /** Descarta o rascunho sem tocar o publicado. */
  async descartarRascunhoAparencia(usuario: TokenPayload): Promise<ResultadoEditorAparencia> {
    this.exigirAdminPersonalizar(usuario, 'Só quem personaliza o site descarta o rascunho.');
    const repo = this.exigirRepositorioEditor();
    const linha = await repo.buscarRascunhoAparencia();
    const retrato = linha ? this.retratoDaLinha(linha) : null;
    await repo.excluirRascunhoAparencia();
    if (retrato) await this.apagarObjetosSemProtecao(retrato.imagens);
    const publicada = await this.aparencia();
    return {
      appearance: publicada,
      draft: null,
      alteracoes: alteracoesPorAreaAparencia(
        publicada as unknown as Record<string, unknown>,
        publicada as unknown as Record<string, unknown>,
      ),
      versions: await this.listarVersoesDto(publicada),
    };
  }

  /** Histórico (últimas 20) para quem personaliza; voltar exige restaurar. */
  async versoesAparencia(usuario: TokenPayload): Promise<{ versions: VersaoAparenciaDto[] }> {
    this.exigirAdminPersonalizar(usuario, 'Só quem personaliza o site vê o histórico visual.');
    return { versions: await this.listarVersoesDto(await this.aparencia()) };
  }

  /** Volta o publicado para uma versão do histórico (nova versão registrada). */
  async voltarVersaoAparencia(
    usuario: TokenPayload,
    id: number,
  ): Promise<ResultadoEditorAparencia> {
    this.exigirAdminPersonalizar(
      usuario,
      'Só quem pode restaurar o padrão volta uma versão da personalização.',
      'site.restaurar_padrao',
    );
    const repo = this.exigirRepositorioEditor();
    const linha = await repo.buscarVersaoPublicadaAparencia(id);
    const retrato = linha ? this.retratoDaLinha(linha) : null;
    if (!linha || !retrato) throw new AppError('APARENCIA_VERSAO_NAO_ENCONTRADA');
    const anterior = await this.aparencia();
    const alteracoes = alteracoesPorAreaAparencia(
      anterior as unknown as Record<string, unknown>,
      retrato.aparencia as unknown as Record<string, unknown>,
    );
    const rascunhoAtual = await repo.buscarRascunhoAparencia();
    const retratoRascunho = rascunhoAtual ? this.retratoDaLinha(rascunhoAtual) : null;
    const nova: AparenciaDto = {
      ...this.urlsPublicas(retrato.aparencia),
      notificacoesEmailAtivas: anterior.notificacoesEmailAtivas,
      notificacoesWhatsappAtivas: anterior.notificacoesWhatsappAtivas,
    };
    if (alteracoes.some((item) => item.alterada)) {
      const imagensAnterior = await this.capturarImagensRetrato(anterior);
      const imagensNova = await this.capturarImagensRetrato(nova, retrato.imagens);
      await this.aplicarImagensRetrato(imagensNova);
      await this.gravarAparencia(nova);
      await this.registrarTransicaoPublicada(
        usuario,
        anterior,
        nova,
        imagensAnterior,
        imagensNova,
        'volta_versao',
      );
    }
    await repo.excluirRascunhoAparencia();
    if (retratoRascunho) await this.apagarObjetosSemProtecao(retratoRascunho.imagens);
    const publicada = await this.aparencia();
    return {
      appearance: publicada,
      draft: null,
      alteracoes,
      versions: await this.listarVersoesDto(publicada),
    };
  }

  async salvarAparencia(usuario: TokenPayload, dto: Partial<AparenciaDto>): Promise<AparenciaDto> {
    this.exigirAdminPersonalizar(
      usuario,
      'Só o administrador personaliza o dashboard e os banners.',
    );
    const atual = await this.aparencia();
    const nova = this.montarAparencia(atual, dto);
    // Só interruptores de avisos = operação: salva direto, sem mexer
    // no rascunho visual nem criar versão.
    const chaves = Object.keys(dto);
    const soAvisos =
      chaves.length > 0 &&
      chaves.every(
        (chave) => chave === 'notificacoesEmailAtivas' || chave === 'notificacoesWhatsappAtivas',
      );
    if (soAvisos) return this.gravarAparencia(nova);
    // Salvamento visual direto (compatibilidade): URL de prévia do
    // rascunho vira pública com o ponteiro restaurado, o rascunho é
    // descartado e a transição entra no histórico.
    const repo = this.repositorioEditor();
    const linhaRascunho = repo ? await repo.buscarRascunhoAparencia() : undefined;
    const retratoRascunho = linhaRascunho ? this.retratoDaLinha(linhaRascunho) : null;
    const publicada = this.urlsPublicas(nova);
    const imagensAnterior = await this.capturarImagensRetrato(atual);
    const imagensNova = await this.capturarImagensRetrato(
      publicada,
      retratoRascunho?.imagens ?? {},
    );
    await this.aplicarImagensRetrato(imagensNova);
    const gravada = await this.gravarAparencia(publicada);
    await this.registrarTransicaoPublicada(
      usuario,
      atual,
      gravada,
      imagensAnterior,
      imagensNova,
      'salvamento',
    );
    if (repo) await repo.excluirRascunhoAparencia();
    if (retratoRascunho) await this.apagarObjetosSemProtecao(retratoRascunho.imagens);
    return gravada;
  }

  /**
   * Lê a cópia de segurança da restauração. `corrompida` é separado de
   * "não existe": com cópia ilegível, a faxina de imagens para (nada é
   * apagado no escuro) e o desfazer devolve erro claro.
   */
  private async lerCopiaRestauracao(): Promise<{
    copia: CopiaRestauracaoAparencia | null;
    corrompida: boolean;
  }> {
    const bruto = await this.config.lerConfig(CHAVE_COPIA_RESTAURACAO);
    if (!bruto) return { copia: null, corrompida: false };
    try {
      const dados = JSON.parse(bruto) as Partial<CopiaRestauracaoAparencia>;
      const aparencia = this.normalizarAparenciaSalva(dados?.aparencia);
      if (
        !dados ||
        typeof dados !== 'object' ||
        typeof dados.criadoEm !== 'string' ||
        !aparencia ||
        !dados.imagens ||
        typeof dados.imagens !== 'object' ||
        Array.isArray(dados.imagens)
      ) {
        return { copia: null, corrompida: true };
      }
      const imagens: CopiaRestauracaoAparencia['imagens'] = {};
      for (const [destino, registro] of Object.entries(dados.imagens)) {
        if (!destinoImagemValido(destino)) return { copia: null, corrompida: true };
        if (!registro || typeof registro !== 'object' || Array.isArray(registro)) {
          return { copia: null, corrompida: true };
        }
        imagens[destino] = registro as RegistroImagemAparencia;
      }
      return {
        copia: { criadoEm: dados.criadoEm, aparencia, imagens },
        corrompida: false,
      };
    } catch {
      return { copia: null, corrompida: true };
    }
  }

  /** Status do desfazer p/ a tela mostrar o botão mesmo após recarregar. */
  async statusCopiaRestauracao(usuario: TokenPayload): Promise<StatusCopiaRestauracaoAparencia> {
    this.exigirAdminPersonalizar(
      usuario,
      'Só a administradora consulta a cópia de segurança da personalização.',
      'site.restaurar_padrao',
    );
    const { copia } = await this.lerCopiaRestauracao();
    return {
      backupDisponivel: Boolean(copia),
      backupCriadoEm: copia?.criadoEm ?? null,
    };
  }

  /** Retrato dos registros das imagens referenciadas pela aparência copiada. */
  private async capturarImagensDaCopia(
    aparencia: AparenciaDto,
  ): Promise<CopiaRestauracaoAparencia['imagens']> {
    const repo = this.repositorioEditor();
    const linhaRascunho = repo ? await repo.buscarRascunhoAparencia() : undefined;
    const retratoRascunho = linhaRascunho ? this.retratoDaLinha(linhaRascunho) : null;
    const mapa = await this.capturarImagensRetrato(aparencia, retratoRascunho?.imagens ?? {});
    return Object.fromEntries(
      Object.entries(mapa).filter(([, registro]) => registro !== null),
    ) as CopiaRestauracaoAparencia['imagens'];
  }

  /**
   * Destinos/objetos protegidos pelo publicado, cópia de restauração,
   * rascunho e histórico: faxina/troca/remoção nunca apaga imagem que
   * algum retrato ainda mostra. Retrato ilegível = proteger tudo.
   */
  private async protecaoImagensEditor(
    opcoes: { ignorarRascunho?: boolean } = {},
  ): Promise<{ destinos: Set<string>; r2Keys: Set<string>; corrompido: boolean }> {
    const destinos = new Set<string>();
    const r2Keys = new Set<string>();
    let corrompido = false;
    const protegerRetrato = (aparencia: AparenciaDto, imagens: MapaImagensAparencia) => {
      for (const destino of this.destinosEmUso(aparencia)) destinos.add(destino);
      for (const [destino, registro] of Object.entries(imagens)) {
        if (registro) {
          destinos.add(destino);
          if (registro.r2Key) r2Keys.add(registro.r2Key);
        }
      }
    };
    // Publicado não entra em `destinos`: quem chama a faxina já soma
    // a aparência atual; aqui protegem cópia/rascunho/histórico.
    const { copia, corrompida } = await this.lerCopiaRestauracao();
    if (corrompida) corrompido = true;
    if (copia) protegerRetrato(copia.aparencia, copia.imagens);
    const repo = this.repositorioEditor();
    if (repo) {
      if (!opcoes.ignorarRascunho) {
        const linha = await repo.buscarRascunhoAparencia();
        if (linha) {
          const retrato = this.retratoDaLinha(linha);
          if (!retrato) corrompido = true;
          else protegerRetrato(retrato.aparencia, retrato.imagens);
        }
      }
      for (const linha of await repo.listarVersoesPublicadasAparencia(20)) {
        const retrato = this.retratoDaLinha(linha);
        if (!retrato) corrompido = true;
        else protegerRetrato(retrato.aparencia, retrato.imagens);
      }
    }
    return { destinos, r2Keys, corrompido };
  }

  /** Apaga objetos de um retrato descartado que ninguém mais protege. */
  private async apagarObjetosSemProtecao(
    imagens: MapaImagensAparencia,
    opcoes: { ignorarRascunho?: boolean } = {},
  ): Promise<void> {
    const protecao = await this.protecaoImagensEditor(opcoes);
    if (protecao.corrompido) return;
    for (const registro of Object.values(imagens)) {
      if (registro?.r2Key && !protecao.r2Keys.has(registro.r2Key)) {
        await this.apagarObjeto(registro.r2Key);
      }
    }
  }

  /**
   * Restaura TODO o visual do Personalizar (tema, aviso, banner, logo,
   * vitrine e rodapé) para o padrão da instalação, sem apagar identidade/contatos. Antes de aplicar, guarda
   * a cópia de segurança: a aparência enviada pela tela (inclusive
   * edição ainda não salva) ou, sem envio, a aparência já salva.
   * Interruptores de avisos, pontos de retirada e o resto do sistema
   * não são tocados. Nova restauração substitui a cópia anterior.
   */
  async restaurarPadraoAparencia(
    usuario: TokenPayload,
    aparenciaAtual?: AparenciaDto,
  ): Promise<ResultadoRestauracaoAparencia> {
    this.exigirAdminPersonalizar(
      usuario,
      'Só a administradora restaura o padrão da personalização.',
      'site.restaurar_padrao',
    );
    const salva = await this.aparencia();
    const copiadaBruta = aparenciaAtual
      ? this.montarAparencia(aparenciaPadrao(this.identidadeAtual), aparenciaAtual)
      : salva;
    // Cópia com URL pública: imagem que estava só no rascunho continua
    // voltando no desfazer pelo registro guardado, sem depender do
    // rascunho (que é descartado ao restaurar o publicado).
    const copiada = this.urlsPublicas(copiadaBruta);
    const copia: CopiaRestauracaoAparencia = {
      criadoEm: agora(),
      aparencia: {
        ...copiada,
        corTopo: copiada.corMenu,
        // Avisos são operação, não visual: a cópia não restaura nem
        // desliga/liga canal por cima da escolha salva atual.
        notificacoesEmailAtivas: salva.notificacoesEmailAtivas,
        notificacoesWhatsappAtivas: salva.notificacoesWhatsappAtivas,
      },
      imagens: this.semTokensPrevia(
        await this.capturarImagensDaCopia(copiadaBruta),
      ) as CopiaRestauracaoAparencia['imagens'],
    };
    // Cópia primeiro: se algo falhar depois, o desfazer continua possível.
    await this.config.gravarConfig(CHAVE_COPIA_RESTAURACAO, JSON.stringify(copia));
    const padrao: AparenciaDto = {
      ...aparenciaPadrao(this.identidadeAtual),
      notificacoesEmailAtivas: salva.notificacoesEmailAtivas,
      notificacoesWhatsappAtivas: salva.notificacoesWhatsappAtivas,
    };
    const repo = this.repositorioEditor();
    const linhaRascunho = repo ? await repo.buscarRascunhoAparencia() : undefined;
    const retratoRascunho = linhaRascunho ? this.retratoDaLinha(linhaRascunho) : null;
    const imagensAnterior = await this.capturarImagensRetrato(salva);
    const appearance = await this.gravarAparencia(padrao);
    await this.registrarTransicaoPublicada(
      usuario,
      salva,
      appearance,
      imagensAnterior,
      {},
      'restauracao',
    );
    if (repo) await repo.excluirRascunhoAparencia();
    if (retratoRascunho) await this.apagarObjetosSemProtecao(retratoRascunho.imagens);
    return {
      appearance,
      backupDisponivel: true,
      backupCriadoEm: copia.criadoEm,
    };
  }

  /**
   * Desfaz a restauração: volta exatamente à cópia guardada (inclusive
   * ponteiros das imagens enviadas do aparelho) e limpa a cópia. Os
   * interruptores de avisos atuais são preservados, como na restauração.
   */
  async desfazerRestauracaoAparencia(
    usuario: TokenPayload,
  ): Promise<ResultadoRestauracaoAparencia> {
    this.exigirAdminPersonalizar(
      usuario,
      'Só a administradora desfaz a restauração da personalização.',
      'site.restaurar_padrao',
    );
    const { copia } = await this.lerCopiaRestauracao();
    if (!copia) throw new AppError('APARENCIA_SEM_COPIA_RESTAURACAO');
    const atual = await this.aparencia();
    const repo = this.repositorioEditor();
    const linhaRascunho = repo ? await repo.buscarRascunhoAparencia() : undefined;
    const retratoRascunho = linhaRascunho ? this.retratoDaLinha(linhaRascunho) : null;
    const imagensCopia = await this.capturarImagensRetrato(copia.aparencia, {
      ...copia.imagens,
      ...(retratoRascunho?.imagens ?? {}),
    });
    // Ponteiros primeiro: se a gravação da aparência falhar, a cópia
    // continua guardada e protegendo as imagens p/ tentar de novo.
    await this.aplicarImagensRetrato(imagensCopia);
    const restaurada: AparenciaDto = {
      ...this.urlsPublicas(copia.aparencia),
      notificacoesEmailAtivas: atual.notificacoesEmailAtivas,
      notificacoesWhatsappAtivas: atual.notificacoesWhatsappAtivas,
    };
    const imagensAnterior = await this.capturarImagensRetrato(atual);
    const appearance = await this.gravarAparencia(restaurada);
    await this.registrarTransicaoPublicada(
      usuario,
      atual,
      appearance,
      imagensAnterior,
      imagensCopia,
      'desfazer_restauracao',
    );
    await this.config.gravarConfig(CHAVE_COPIA_RESTAURACAO, '');
    if (repo) await repo.excluirRascunhoAparencia();
    if (retratoRascunho) await this.apagarObjetosSemProtecao(retratoRascunho.imagens);
    return { appearance, backupDisponivel: false, backupCriadoEm: null };
  }

  /** Lê e interpreta a linha da imagem em `settings` (null = sem imagem). */
  private async lerRegistroImagem(
    destino: DestinoImagemAparencia,
  ): Promise<RegistroImagemAparencia | null> {
    const bruto = await this.config.lerConfig(chaveImagem(destino));
    if (!bruto) return null;
    try {
      const registro = JSON.parse(bruto) as RegistroImagemAparencia;
      return registro && typeof registro === 'object' ? registro : null;
    } catch {
      return null;
    }
  }

  /**
   * Grava os bytes no R2 e CONFERE o objeto (head) antes de devolver a
   * chave. Sem R2 ou com qualquer falha, devolve null e quem chama usa
   * a reserva em base64 — a ordem é sempre arquivo primeiro, ponteiro
   * depois, p/ nunca existir ponteiro apontando p/ o vazio.
   */
  private async gravarNoR2(
    destino: DestinoImagemAparencia,
    contentType: TipoImagemAparencia,
    versao: string,
    bytes: Uint8Array,
  ): Promise<string | null> {
    if (!this.storage?.disponivel) return null;
    const r2Key = chaveObjetoImagemAparencia(destino, versao, contentType);
    try {
      await this.storage.put(
        r2Key,
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
        contentType,
      );
      return (await this.storage.existe(r2Key)) ? r2Key : null;
    } catch {
      return null;
    }
  }

  /** Apaga objeto antigo do R2 sem derrubar a ação principal. */
  private async apagarObjeto(r2Key: string | undefined): Promise<void> {
    if (!r2Key || !this.storage?.disponivel) return;
    await this.storage.delete(r2Key).catch(() => undefined);
  }

  /**
   * Migra UMA imagem antiga (base64) p/ o R2: grava o arquivo, confere
   * o objeto e só então troca a linha de `settings` pelo ponteiro —
   * o base64 só sai depois da conferência. Idempotente: ponteiro já
   * migrado não faz nada. Devolve true se a imagem está no R2.
   */
  private async migrarImagem(
    destino: DestinoImagemAparencia,
    registro: RegistroImagemAparencia,
  ): Promise<boolean> {
    if (registro.r2Key) return true;
    if (!registro.contentType || !registro.dataBase64 || !registro.versao) return false;
    const bytes = decodificarBase64(registro.dataBase64);
    if (!bytes || bytes.length === 0) return false;
    const r2Key = await this.gravarNoR2(
      destino,
      registro.contentType as TipoImagemAparencia,
      registro.versao,
      bytes,
    );
    if (!r2Key) return false;
    await this.config.gravarConfig(
      chaveImagem(destino),
      JSON.stringify({
        contentType: registro.contentType,
        r2Key,
        sizeBytes: registro.sizeBytes ?? bytes.length,
        versao: registro.versao,
        updatedAt: registro.updatedAt ?? agora(),
      }),
    );
    return true;
  }

  /**
   * Migração única e idempotente de todas as imagens de aparência:
   * conta antes/depois p/ conferência e nunca perde imagem — a que
   * não migrar continua em base64 e sendo servida pela reserva.
   * Roda ao salvar a aparência; a leitura migra a imagem pedida.
   * Em produção, acontece sozinha no primeiro salvamento/leitura
   * depois do PUBLICAR (com o backup de antes, regra 17).
   */
  async migrarImagensAparencia(): Promise<ResultadoMigracaoImagens> {
    const resultado: ResultadoMigracaoImagens = {
      total: 0,
      migradas: 0,
      jaNoR2: 0,
      pendentes: 0,
    };
    if (typeof this.config.listarConfigs !== 'function') return resultado;
    const linhas = await this.config.listarConfigs(PREFIXO_CHAVE_IMAGEM);
    for (const linha of linhas) {
      const destino = linha.key.slice(PREFIXO_CHAVE_IMAGEM.length);
      if (!destinoImagemValido(destino) || !linha.value) continue;
      let registro: RegistroImagemAparencia;
      try {
        registro = JSON.parse(linha.value) as RegistroImagemAparencia;
      } catch {
        continue;
      }
      if (!registro.r2Key && !registro.dataBase64) continue;
      resultado.total += 1;
      if (registro.r2Key) resultado.jaNoR2 += 1;
      else if (await this.migrarImagem(destino, registro).catch(() => false))
        resultado.migradas += 1;
      else resultado.pendentes += 1;
    }
    return resultado;
  }

  /** Destinos referenciados pela aparência atual (em uso, nunca coletar). */
  private destinosEmUso(aparencia: AparenciaDto): Set<string> {
    const urls = [
      aparencia.logoUrl,
      aparencia.bannerImagemUrl,
      ...aparencia.vitrine.banners.map((b) => b.imagemUrl),
      ...aparencia.vitrine.categorias.map((c) => c.imagemUrl),
    ];
    const emUso = new Set<string>();
    for (const url of urls) {
      const destino =
        /\/api\/appearance\/(?:images|draft\/images)\/(logo|banner|vitrine-[a-z0-9-]{1,40})(?:\?|$)/.exec(
          url ?? '',
        )?.[1];
      if (destino) emUso.add(destino);
    }
    return emUso;
  }

  /**
   * Coleta de órfãs da vitrine (§45): imagem `vitrine-*` que a
   * aparência salva não referencia mais sai de `settings` e do R2.
   * Proteções: só vitrine (logo/banner nunca), só fora de uso e só
   * depois da folga de 1 h do envio (upload precede o salvamento que
   * referencia). Imagem em uso nunca é tocada.
   */
  private async coletarOrfaosVitrine(aparencia: AparenciaDto): Promise<void> {
    if (typeof this.config.listarConfigs !== 'function') return;
    const emUso = this.destinosEmUso(aparencia);
    // Rodada 6 + 4A: imagem referenciada pela cópia de restauração,
    // pelo rascunho ou por versão do histórico está em uso, mesmo fora
    // da aparência atual. Retrato ilegível para a faxina: nada é
    // apagado sem saber o que ele protege.
    const protecao = await this.protecaoImagensEditor();
    if (protecao.corrompido) return;
    for (const destino of protecao.destinos) emUso.add(destino);
    const linhas = await this.config.listarConfigs(PREFIXO_CHAVE_IMAGEM);
    for (const linha of linhas) {
      const destino = linha.key.slice(PREFIXO_CHAVE_IMAGEM.length);
      if (!destino.startsWith('vitrine-') || !destinoImagemValido(destino)) continue;
      if (emUso.has(destino) || !linha.value) continue;
      let registro: RegistroImagemAparencia;
      try {
        registro = JSON.parse(linha.value) as RegistroImagemAparencia;
      } catch {
        continue;
      }
      const enviadaEm = Date.parse(registro.updatedAt ?? '');
      if (!Number.isFinite(enviadaEm) || Date.now() - enviadaEm < FOLGA_ORFAO_MS) continue;
      await this.config.gravarConfig(chaveImagem(destino), '');
      await this.apagarObjeto(registro.r2Key);
    }
  }

  /**
   * A cópia de restauração protege o arquivo antigo: trocar/remover a
   * imagem atual não pode apagar o objeto que o desfazer vai mostrar.
   * Cópia ilegível também protege (falha segura, sem apagar no escuro).
   */
  private async imagemProtegidaPelaCopia(
    destino: DestinoImagemAparencia,
    r2Key: string | undefined,
  ): Promise<boolean> {
    const protecao = await this.protecaoImagensEditor();
    if (protecao.corrompido) return true;
    if (protecao.destinos.has(destino)) return true;
    return Boolean(r2Key && protecao.r2Keys.has(r2Key));
  }

  /**
   * Guarda a imagem escolhida do aparelho (já otimizada na tela) e devolve
   * a aparência atual + a URL pública versionada dela (`imageUrl`), que a
   * tela grava onde couber: logo/banner já saem apontados nos campos
   * logoUrl/bannerImagemUrl; `vitrine-*` não toca nesses campos (a URL
   * vai dentro da configuração da vitrine no próximo PUT de aparência).
   * Salva na hora (não espera o botão Salvar da personalização).
   * O arquivo vai p/ o R2 e `settings` guarda só o ponteiro; sem R2,
   * grava em base64 (reserva) p/ o Personalizar continuar funcionando.
   */
  async salvarImagemAparencia(
    usuario: TokenPayload,
    destino: DestinoImagemAparencia,
    dataUrl: string,
    opcoes: { rascunho?: boolean } = {},
  ): Promise<{ appearance: AparenciaDto; imageUrl: string }> {
    if (!temPermissao(usuario, 'site.personalizar'))
      throw forbidden('Você não tem permissão para trocar a logomarca e as imagens da vitrine.');
    if (!destinoImagemValido(destino)) throw new AppError('IMAGEM_NAO_ENCONTRADA');
    const imagem = validarImagemAparencia(dataUrl);
    if (opcoes.rascunho) return this.salvarImagemRascunho(usuario, destino, imagem);
    const anterior = await this.lerRegistroImagem(destino);
    const bytes = decodificarBase64(imagem.dataBase64) ?? new Uint8Array();
    const r2Key = await this.gravarNoR2(destino, imagem.contentType, imagem.versao, bytes);
    await this.config.gravarConfig(
      chaveImagem(destino),
      JSON.stringify(
        r2Key
          ? {
              contentType: imagem.contentType,
              r2Key,
              sizeBytes: imagem.sizeBytes,
              versao: imagem.versao,
              updatedAt: agora(),
            }
          : {
              contentType: imagem.contentType,
              dataBase64: imagem.dataBase64,
              sizeBytes: imagem.sizeBytes,
              versao: imagem.versao,
              updatedAt: agora(),
            },
      ),
    );
    // Objeto antigo só sai depois do ponteiro novo gravado — e nunca se
    // a cópia de restauração ainda aponta p/ ele (desfazer, Rodada 6).
    if (
      anterior?.r2Key &&
      anterior.r2Key !== r2Key &&
      !(await this.imagemProtegidaPelaCopia(destino, anterior.r2Key))
    ) {
      await this.apagarObjeto(anterior.r2Key);
    }
    const imageUrl = `/api/appearance/images/${destino}?v=${imagem.versao}`;
    const campo = campoImagem(destino);
    const appearance = campo
      ? await this.salvarAparencia(usuario, { [campo]: imageUrl })
      : await this.aparencia();
    return { appearance, imageUrl };
  }

  /**
   * Remove a imagem enviada (ponteiro/base64 e objeto no R2); URL
   * externa cadastrada à mão não é apagada. Devolve a aparência atual
   * + `imageUrl` vazia (mesmo formato do salvar).
   */
  async removerImagemAparencia(
    usuario: TokenPayload,
    destino: DestinoImagemAparencia,
    opcoes: { rascunho?: boolean } = {},
  ): Promise<{ appearance: AparenciaDto; imageUrl: string }> {
    if (!temPermissao(usuario, 'site.personalizar'))
      throw forbidden('Você não tem permissão para trocar a logomarca e as imagens da vitrine.');
    if (!destinoImagemValido(destino)) throw new AppError('IMAGEM_NAO_ENCONTRADA');
    if (opcoes.rascunho) return this.removerImagemRascunho(usuario, destino);
    const registro = await this.lerRegistroImagem(destino);
    await this.config.gravarConfig(chaveImagem(destino), '');
    // O ponteiro atual sai, mas o arquivo da cópia de restauração fica:
    // o desfazer regrava o ponteiro guardado e a imagem volta (Rodada 6).
    if (!(await this.imagemProtegidaPelaCopia(destino, registro?.r2Key))) {
      await this.apagarObjeto(registro?.r2Key);
    }
    const atual = await this.aparencia();
    const campo = campoImagem(destino);
    const appearance =
      campo && atual[campo].startsWith(`/api/appearance/images/${destino}`)
        ? await this.salvarAparencia(usuario, { [campo]: '' })
        : atual;
    return { appearance, imageUrl: '' };
  }

  /** Garante um rascunho (cria a partir do publicado se não houver). */
  private async garantirRascunho(usuario: TokenPayload): Promise<{
    linha: AparenciaVersaoRegistro;
    aparencia: AparenciaDto;
    imagens: MapaImagensAparencia;
  }> {
    const repo = this.exigirRepositorioEditor();
    const existente = await repo.buscarRascunhoAparencia();
    const retrato = existente ? this.retratoDaLinha(existente) : null;
    if (existente && retrato) return { linha: existente, ...retrato };
    const publicada = await this.aparencia();
    const imagens = await this.capturarImagensRetrato(publicada);
    const quando = agora();
    const linha = await repo.salvarRascunhoAparencia({
      kind: 'draft',
      appearanceJson: JSON.stringify(publicada),
      imageRecordsJson: JSON.stringify(imagens),
      authorId: usuario.sub,
      authorName: usuario.name,
      origin: 'rascunho',
      createdAt: quando,
      updatedAt: quando,
    });
    return { linha, aparencia: publicada, imagens };
  }

  private async gravarLinhaRascunho(
    usuario: TokenPayload,
    anterior: AparenciaVersaoRegistro,
    aparencia: AparenciaDto,
    imagens: MapaImagensAparencia,
  ): Promise<void> {
    const repo = this.exigirRepositorioEditor();
    await repo.salvarRascunhoAparencia({
      kind: 'draft',
      appearanceJson: JSON.stringify(aparencia),
      imageRecordsJson: JSON.stringify(imagens),
      authorId: usuario.sub,
      authorName: usuario.name,
      origin: 'rascunho',
      createdAt: anterior.createdAt,
      updatedAt: agora(),
    });
  }

  /**
   * Imagem enviada dentro do editor: fica SÓ no rascunho, com URL de
   * prévia com token aleatório. O ponteiro público em settings e a
   * aparência publicada não mudam até publicar.
   */
  private async salvarImagemRascunho(
    usuario: TokenPayload,
    destino: DestinoImagemAparencia,
    imagem: ReturnType<typeof validarImagemAparencia>,
  ): Promise<{ appearance: AparenciaDto; imageUrl: string }> {
    const rascunho = await this.garantirRascunho(usuario);
    const anterior = rascunho.imagens[destino] ?? null;
    const bytes = decodificarBase64(imagem.dataBase64) ?? new Uint8Array();
    const r2Key = await this.gravarNoR2(destino, imagem.contentType, imagem.versao, bytes);
    const tokenBytes = new Uint8Array(16);
    crypto.getRandomValues(tokenBytes);
    const previewToken = [...tokenBytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    const registro: RegistroImagemAparencia = {
      contentType: imagem.contentType,
      ...(r2Key ? { r2Key } : { dataBase64: imagem.dataBase64 }),
      sizeBytes: imagem.sizeBytes,
      versao: imagem.versao,
      updatedAt: agora(),
      previewToken,
    };
    const imageUrl = `/api/appearance/draft/images/${destino}?v=${imagem.versao}&preview=${previewToken}`;
    const campo = campoImagem(destino);
    const aparencia = campo ? { ...rascunho.aparencia, [campo]: imageUrl } : rascunho.aparencia;
    const imagens = { ...rascunho.imagens, [destino]: registro };
    await this.gravarLinhaRascunho(usuario, rascunho.linha, aparencia, imagens);
    if (anterior?.r2Key && anterior.r2Key !== r2Key) {
      await this.apagarObjetosSemProtecao(
        { [destino]: anterior } as MapaImagensAparencia,
        { ignorarRascunho: true },
      );
    }
    return { appearance: aparencia, imageUrl };
  }

  /** Remove a imagem só do rascunho (tombstone); publicado intacto. */
  private async removerImagemRascunho(
    usuario: TokenPayload,
    destino: DestinoImagemAparencia,
  ): Promise<{ appearance: AparenciaDto; imageUrl: string }> {
    const rascunho = await this.garantirRascunho(usuario);
    const anterior = rascunho.imagens[destino] ?? null;
    const campo = campoImagem(destino);
    const aparencia = campo ? { ...rascunho.aparencia, [campo]: '' } : rascunho.aparencia;
    const imagens = { ...rascunho.imagens, [destino]: null };
    await this.gravarLinhaRascunho(usuario, rascunho.linha, aparencia, imagens);
    if (anterior?.r2Key) {
      await this.apagarObjetosSemProtecao(
        { [destino]: anterior } as MapaImagensAparencia,
        { ignorarRascunho: true },
      );
    }
    return { appearance: aparencia, imageUrl: '' };
  }

  /**
   * Leitura da imagem do rascunho pela URL de prévia: só com o token
   * aleatório da URL (a tag <img> não manda Authorization). Sem token
   * certo, 404 — visitante/cliente não veem imagem não publicada.
   */
  async lerImagemRascunho(
    destino: DestinoImagemAparencia,
    preview: string | undefined,
    ifNoneMatch?: string,
  ): Promise<ImagemAparenciaGuardada | { naoModificada: true; versao: string } | null> {
    const repo = this.repositorioEditor();
    if (!repo || !preview) return null;
    const linha = await repo.buscarRascunhoAparencia();
    const retrato = linha ? this.retratoDaLinha(linha) : null;
    const registro = retrato?.imagens[destino];
    if (!registro?.contentType || !registro.previewToken) return null;
    if (registro.previewToken !== preview) return null;
    const versao = registro.versao ?? '';
    if (versao && ifNoneMatch === `"${versao}"`) return { naoModificada: true, versao };
    if (registro.r2Key) {
      if (!this.storage?.disponivel) return null;
      const objeto = await this.storage.get(registro.r2Key).catch(() => null);
      if (!objeto) return null;
      const bytes = new Uint8Array(await new Response(objeto.body).arrayBuffer());
      if (bytes.length === 0) return null;
      return { contentType: registro.contentType, bytes, versao };
    }
    if (!registro.dataBase64) return null;
    const bytes = decodificarBase64(registro.dataBase64);
    if (!bytes || bytes.length === 0) return null;
    return { contentType: registro.contentType, bytes, versao };
  }

  /**
   * Leitura pública da imagem da aparência (logo/banner/vitrine-*).
   * Ponteiro → bytes do R2; base64 antigo → serve da reserva e migra
   * p/ o R2 em seguida (sem derrubar a leitura se a migração falhar).
   * Com `ifNoneMatch` igual à versão, devolve `naoModificada` sem
   * baixar o arquivo do R2 (304 barato).
   */
  lerImagemAparencia(destino: DestinoImagemAparencia): Promise<ImagemAparenciaGuardada | null>;
  lerImagemAparencia(
    destino: DestinoImagemAparencia,
    ifNoneMatch?: string,
  ): Promise<ImagemAparenciaGuardada | { naoModificada: true; versao: string } | null>;
  async lerImagemAparencia(
    destino: DestinoImagemAparencia,
    ifNoneMatch?: string,
  ): Promise<ImagemAparenciaGuardada | { naoModificada: true; versao: string } | null> {
    const registro = await this.lerRegistroImagem(destino);
    if (!registro?.contentType) return null;
    const versao = registro.versao ?? '';
    if (versao && ifNoneMatch === `"${versao}"`) return { naoModificada: true, versao };
    if (registro.r2Key) {
      if (!this.storage?.disponivel) return null;
      const objeto = await this.storage.get(registro.r2Key).catch(() => null);
      if (!objeto) return null;
      const bytes = new Uint8Array(await new Response(objeto.body).arrayBuffer());
      if (bytes.length === 0) return null;
      return { contentType: registro.contentType, bytes, versao };
    }
    if (!registro.dataBase64) return null;
    const bytes = decodificarBase64(registro.dataBase64);
    if (!bytes || bytes.length === 0) return null;
    await this.migrarImagem(destino, registro).catch(() => false);
    return { contentType: registro.contentType, bytes, versao };
  }

  async listarPontosRetirada(somenteAtivos = true) {
    const lista = await this.config.listarPontosRetirada();
    return lista
      .filter((p) => !somenteAtivos || p.active === 1)
      .map((p) => ({ ...p, active: p.active === 1 }));
  }

  private exigirAdminPontos(usuario: TokenPayload) {
    if (!temPermissao(usuario, 'site.pontos_retirada'))
      throw forbidden('Você não tem permissão para cadastrar pontos de retirada.');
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
    if (!temPermissao(usuario, 'clientes.ver')) throw forbidden();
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
    const emailPorUsuario = new Map(usuarios.map((u) => [u.id, u.email ?? null]));
    return clientes.map((c) => {
      const dele = agregados.filter(
        (a) =>
          a.customerId === c.id ||
          (c.userId !== null && a.clientUserId === c.userId) ||
          (a.customerId === null && a.clientName === c.name && a.whatsapp === c.whatsapp),
      );
      return {
        ...clienteDto(c),
        // E-mail mora na conta de acesso (a ficha não tem e-mail próprio).
        email: c.userId !== null ? (emailPorUsuario.get(c.userId) ?? null) : null,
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

  /**
   * Duplicidade de ficha (Fase 1, Rodada 2): outra ficha ATIVA com o
   * mesmo WhatsApp normalizado barra a criação/edição e devolve a
   * referência do cadastro existente p/ a tela oferecer usá-lo.
   * Ficha arquivada é só histórico (manual §32) e não barra recadastro.
   * Conta pública com WhatsApp compartilhado não passa por aqui: o
   * cadastro público cria a ficha direto no repositório e não é
   * bloqueado só pelo número (decisão da Suelen).
   */
  private async garantirWhatsappSemDuplicidade(whatsapp: string, excetoId?: number) {
    if (!whatsapp.trim()) return;
    const existente = (await this.config.listarClientes()).find(
      (c) => c.id !== excetoId && !c.archivedAt && mesmoWhatsapp(c.whatsapp, whatsapp),
    );
    if (!existente) return;
    const conta =
      existente.userId !== null ? await this.users?.buscarPorId(existente.userId) : undefined;
    throw erroClienteDuplicado('whatsapp', {
      id: existente.id,
      customerId: existente.id,
      userId: existente.userId,
      name: existente.name,
      whatsapp: existente.whatsapp,
      email: conta?.email ?? null,
    });
  }

  async criarCliente(usuario: TokenPayload, dto: ClienteInput) {
    if (!temPermissao(usuario, 'clientes.criar')) throw forbidden();
    await this.garantirWhatsappSemDuplicidade(dto.whatsapp ?? '');
    const novo = await this.config.criarCliente({
      name: dto.name,
      whatsapp: dto.whatsapp ?? '',
      address: dto.address ?? '',
      document: dto.document ?? '',
      birthDate: dto.birthDate ?? null, // extras nascem nulos por padrão
      // Estado civil não é mais coletado (legado ignorado).
      maritalStatus: null,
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
    return clienteDto(novo);
  }

  async atualizarCliente(usuario: TokenPayload, id: number, dto: Partial<ClienteInput>) {
    if (!temPermissao(usuario, 'clientes.editar')) throw forbidden();
    const atual = await this.config.buscarCliente(id);
    if (!atual) throw notFound('Cliente');
    // Editar mantendo o próprio WhatsApp (mesmo em outro formato) é
    // livre; mudar para o WhatsApp de OUTRA ficha é duplicidade.
    if (typeof dto.whatsapp === 'string')
      await this.garantirWhatsappSemDuplicidade(dto.whatsapp, id);
    const documento = dto.document ?? atual.document;
    const atualizado = await this.config.atualizarCliente(id, {
      ...(dto.name ? { name: dto.name } : {}),
      ...(typeof dto.whatsapp === 'string' ? { whatsapp: dto.whatsapp } : {}),
      ...(typeof dto.address === 'string' ? { address: dto.address } : {}),
      ...(typeof dto.document === 'string' ? { document: dto.document } : {}),
      ...(dto.birthDate !== undefined ? { birthDate: dto.birthDate } : {}),
      // maritalStatus legado ignorado: histórico preservado.
      personType: tipoPessoaPorDocumento(documento),
      updatedAt: agora(),
    });
    return clienteDto(atualizado!);
  }

  /**
   * Reativa ficha arquivada (conta excluída): volta a aparecer na
   * seleção p/ novo pedido como cliente de balcão, sem conta. Só adm —
   * é desfazer uma exclusão.
   */
  async reativarCliente(usuario: TokenPayload, id: number) {
    if (!temPermissao(usuario, 'clientes.reativar')) throw forbidden('Você não tem permissão para reativar cliente excluído.');
    const atual = await this.config.buscarCliente(id);
    if (!atual) throw notFound('Cliente');
    const atualizado = await this.config.atualizarCliente(id, {
      archivedAt: null,
      updatedAt: agora(),
    });
    return { ...clienteDto(atualizado!), arquivado: false };
  }
}
