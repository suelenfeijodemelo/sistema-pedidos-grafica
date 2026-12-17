import { AppError } from '../http/errors';

/**
 * Imagem do banner/logomarca escolhida do aparelho (galeria/arquivos).
 *
 * A imagem OTIMIZADA no aparelho (canvas: redimensiona + comprime) é
 * gravada no R2 (binding FILES) e em `settings` fica só o ponteiro
 * (chave do objeto, tipo, tamanho, versão) — Passo 10, Rodada C,
 * manual §45. Sem R2 (binding ausente ou falha ao gravar), a reserva
 * honesta é o formato antigo: base64 na própria linha de `settings`,
 * que a leitura continua aceitando e migra para o R2 na primeira
 * leitura/salvamento depois que o R2 voltar. Para isso ser seguro e
 * não pesar no plano gratuito, valem limites rígidos:
 * - só JPEG, PNG ou WebP (SVG/HTML nunca: poderiam carregar script);
 * - no máximo 180 KiB por imagem já comprimida. Destinos: `logo`,
 *   `banner` e um `vitrine-<slug>` por imagem da vitrine (banners e
 *   categorias). No R2 isso é troco (cota de 10 GB-mês); o teto
 *   continua valendo porque protege a reserva em base64 e a tela;
 * - o tipo é conferido pelos bytes iniciais ("magic bytes"), não só
 *   pelo que o navegador declarou;
 * - só a administradora grava/remove; a leitura é pública (é a vitrine)
 *   com `nosniff` e cache longo, pois a URL leva versão (?v=hash).
 * As URLs públicas (/api/appearance/images/<destino>?v=<versão>) não
 * mudaram com a ida ao R2: quem serve continua sendo o Worker.
 */
export const TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES = 180 * 1024;
export const TIPOS_IMAGEM_APARENCIA = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type TipoImagemAparencia = (typeof TIPOS_IMAGEM_APARENCIA)[number];
/**
 * Onde a imagem mora: `logo`/`banner` apontam para campos da aparência;
 * `vitrine-<slug>` é uma imagem da vitrine (banner/categoria) cuja URL a
 * tela grava dentro da configuração da vitrine. O slug é estrito
 * (minúsculas, números e hífen, 1–40) porque vira parte da chave em
 * `settings` e da URL pública — nada de `../`, espaços ou maiúsculas.
 */
export type DestinoImagemAparencia = 'logo' | 'banner' | `vitrine-${string}`;

const DESTINO_IMAGEM_REGEX = /^(logo|banner|vitrine-[a-z0-9-]{1,40})$/;

/** Confere um destino vindo da rota antes de virar chave/URL. */
export function destinoImagemValido(valor: unknown): valor is DestinoImagemAparencia {
  return typeof valor === 'string' && DESTINO_IMAGEM_REGEX.test(valor);
}

const EXTENSAO_POR_TIPO: Record<TipoImagemAparencia, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Chave do objeto no R2: destino + versão (hash do conteúdo). Trocar a
 * imagem gera chave nova, então o objeto antigo só é apagado depois que
 * o ponteiro novo está gravado — nunca fica URL apontando p/ o vazio.
 */
export function chaveObjetoImagemAparencia(
  destino: DestinoImagemAparencia,
  versao: string,
  contentType: TipoImagemAparencia,
): string {
  return `aparencia/${destino}/${versao}.${EXTENSAO_POR_TIPO[contentType]}`;
}

export interface ImagemAparenciaValidada {
  contentType: TipoImagemAparencia;
  /** Base64 puro (sem o prefixo data:), como fica guardado no banco. */
  dataBase64: string;
  sizeBytes: number;
  /** Versão curta p/ quebrar o cache da URL pública quando troca a imagem. */
  versao: string;
}

const erroTipo = () =>
  new AppError(
    'IMAGEM_TIPO_INVALIDO',
    'Escolha uma imagem JPG, PNG ou WebP. Outros formatos (como SVG) não são aceitos aqui.',
  );
const erroInvalida = () =>
  new AppError(
    'IMAGEM_INVALIDA',
    'Não foi possível ler essa imagem. Escolha outra foto do aparelho ou use uma URL pública.',
  );

/** Detecta o tipo real pelos primeiros bytes do arquivo. */
export function detectarTipoImagem(bytes: Uint8Array): TipoImagemAparencia | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) return 'image/png';
  const texto = (inicio: number, fim: number) => String.fromCharCode(...bytes.slice(inicio, fim));
  if (bytes.length >= 12 && texto(0, 4) === 'RIFF' && texto(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Decodifica base64 estrito; devolve null se qualquer caractere fugir do padrão. */
export function decodificarBase64(dataBase64: string): Uint8Array | null {
  if (!dataBase64 || dataBase64.length % 4 !== 0) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(dataBase64)) return null;
  try {
    const binario = atob(dataBase64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/** Hash curto (FNV-1a) só para versionar a URL e o ETag — não é segurança. */
export function versaoDaImagem(dataBase64: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < dataBase64.length; i++) {
    hash ^= dataBase64.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Valida a data URL enviada pela tela (já comprimida no aparelho) e
 * devolve o que será guardado. Lança AppError com código estável.
 */
export function validarImagemAparencia(dataUrl: string): ImagemAparenciaValidada {
  const casamento = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!casamento) throw erroInvalida();
  const [, tipoDeclarado, dataBase64] = casamento;
  if (!(TIPOS_IMAGEM_APARENCIA as readonly string[]).includes(tipoDeclarado)) throw erroTipo();

  // Teto antes de decodificar: base64 cresce ~33% sobre os bytes.
  const tamanhoEstimado = Math.floor((dataBase64.length * 3) / 4);
  if (tamanhoEstimado > TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES + 3) {
    throw new AppError(
      'IMAGEM_MUITO_GRANDE',
      `A imagem ficou maior que ${Math.round(TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES / 1024)} KB mesmo otimizada. Escolha uma imagem menor ou use uma URL pública.`,
    );
  }
  const bytes = decodificarBase64(dataBase64);
  if (!bytes || bytes.length === 0) throw erroInvalida();
  if (bytes.length > TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES) {
    throw new AppError(
      'IMAGEM_MUITO_GRANDE',
      `A imagem ficou maior que ${Math.round(TAMANHO_MAXIMO_IMAGEM_APARENCIA_BYTES / 1024)} KB mesmo otimizada. Escolha uma imagem menor ou use uma URL pública.`,
    );
  }
  // O conteúdo manda: declarado PNG mas bytes de outra coisa = recusa.
  if (detectarTipoImagem(bytes) !== tipoDeclarado) throw erroTipo();
  return {
    contentType: tipoDeclarado as TipoImagemAparencia,
    dataBase64,
    sizeBytes: bytes.length,
    versao: versaoDaImagem(dataBase64),
  };
}
