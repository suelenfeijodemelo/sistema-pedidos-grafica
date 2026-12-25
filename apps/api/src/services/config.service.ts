import { AppError, forbidden, notFound } from '../http/errors';
import { ehFuncionario, temPermissao } from '../domain/permissions';
import type { UsersRepository } from '../repositories/users.repository';
import { tipoPessoaPorDocumento } from '@cardgraf/regras/pagamento';
import type { ConfigRepository } from '../repositories/config.repository';
import type { OrdersRepository } from '../repositories/orders.repository';
import type { TokenPayload } from '../security/auth';
import type { NotificationsService } from './notifications.service';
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
const aparenciaPadrao = (): AparenciaDto => ({
  ...APARENCIA_PADRAO,
  vitrine: vitrinePadrao(),
  rodape: rodapePadrao(),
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
  ) {}

  /** Normaliza uma aparência salva/copiada; JSON inválido vira null. */
  private normalizarAparenciaSalva(salva: unknown): AparenciaDto | null {
    if (!salva || typeof salva !== 'object' || Array.isArray(salva)) return null;
    const parcial = salva as Partial<AparenciaDto>;
    return {
      ...aparenciaPadrao(),
      ...parcial,
      vitrine: normalizarVitrine(parcial.vitrine),
      // Rodapé antigo/ausente ganha padrão + campos legados
      // (endereço/horário/texto de entrega/cor) na leitura.
      rodape: normalizarRodape(parcial.rodape, parcial),
    };
  }

  async aparencia(): Promise<AparenciaDto> {
    const bruto = await this.config.lerConfig(CHAVE_APARENCIA);
    if (!bruto) return aparenciaPadrao();
    try {
      return this.normalizarAparenciaSalva(JSON.parse(bruto)) ?? aparenciaPadrao();
    } catch {
      return aparenciaPadrao();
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
      ? normalizarRodape(dto.rodape, base)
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

  async salvarAparencia(usuario: TokenPayload, dto: Partial<AparenciaDto>): Promise<AparenciaDto> {
    this.exigirAdminPersonalizar(
      usuario,
      'Só o administrador personaliza o dashboard e os banners.',
    );
    const atual = await this.aparencia();
    return this.gravarAparencia(this.montarAparencia(atual, dto));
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
    const imagens: CopiaRestauracaoAparencia['imagens'] = {};
    for (const destino of this.destinosEmUso(aparencia)) {
      if (!destinoImagemValido(destino)) continue;
      const registro = await this.lerRegistroImagem(destino);
      if (registro) imagens[destino] = registro;
    }
    return imagens;
  }

  /**
   * Restaura TODO o visual do Personalizar (tema, aviso, banner, logo,
   * vitrine e rodapé) para o padrão CardGraf. Antes de aplicar, guarda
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
    const copiada = aparenciaAtual
      ? this.montarAparencia(aparenciaPadrao(), aparenciaAtual)
      : salva;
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
      imagens: await this.capturarImagensDaCopia(copiada),
    };
    // Cópia primeiro: se algo falhar depois, o desfazer continua possível.
    await this.config.gravarConfig(CHAVE_COPIA_RESTAURACAO, JSON.stringify(copia));
    const padrao: AparenciaDto = {
      ...aparenciaPadrao(),
      notificacoesEmailAtivas: salva.notificacoesEmailAtivas,
      notificacoesWhatsappAtivas: salva.notificacoesWhatsappAtivas,
    };
    const appearance = await this.gravarAparencia(padrao);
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
    // Ponteiros primeiro: se a gravação da aparência falhar, a cópia
    // continua guardada e protegendo as imagens p/ tentar de novo.
    for (const [destino, registro] of Object.entries(copia.imagens)) {
      if (!destinoImagemValido(destino) || !registro) continue;
      await this.config.gravarConfig(chaveImagem(destino), JSON.stringify(registro));
    }
    const restaurada: AparenciaDto = {
      ...copia.aparencia,
      notificacoesEmailAtivas: atual.notificacoesEmailAtivas,
      notificacoesWhatsappAtivas: atual.notificacoesWhatsappAtivas,
    };
    const appearance = await this.gravarAparencia(restaurada);
    await this.config.gravarConfig(CHAVE_COPIA_RESTAURACAO, '');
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
        /\/api\/appearance\/images\/(logo|banner|vitrine-[a-z0-9-]{1,40})(?:\?|$)/.exec(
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
    // Rodada 6: imagem referenciada pela cópia de restauração está em
    // uso p/ o desfazer, mesmo fora da aparência atual. Cópia ilegível
    // para a faxina: nada é apagado sem saber o que ela protege.
    const { copia, corrompida } = await this.lerCopiaRestauracao();
    if (corrompida) return;
    if (copia) {
      for (const destino of this.destinosEmUso(copia.aparencia)) emUso.add(destino);
      for (const destino of Object.keys(copia.imagens)) emUso.add(destino);
    }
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
    const { copia, corrompida } = await this.lerCopiaRestauracao();
    if (corrompida) return true;
    if (!copia) return false;
    if (this.destinosEmUso(copia.aparencia).has(destino)) return true;
    if (copia.imagens[destino]) return true;
    return Boolean(
      r2Key && Object.values(copia.imagens).some((registro) => registro?.r2Key === r2Key),
    );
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
  ): Promise<{ appearance: AparenciaDto; imageUrl: string }> {
    if (!temPermissao(usuario, 'site.personalizar'))
      throw forbidden('Você não tem permissão para trocar a logomarca e as imagens da vitrine.');
    if (!destinoImagemValido(destino)) throw new AppError('IMAGEM_NAO_ENCONTRADA');
    const imagem = validarImagemAparencia(dataUrl);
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
  ): Promise<{ appearance: AparenciaDto; imageUrl: string }> {
    if (!temPermissao(usuario, 'site.personalizar'))
      throw forbidden('Você não tem permissão para trocar a logomarca e as imagens da vitrine.');
    if (!destinoImagemValido(destino)) throw new AppError('IMAGEM_NAO_ENCONTRADA');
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
