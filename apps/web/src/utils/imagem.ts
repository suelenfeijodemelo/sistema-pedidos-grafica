/**
 * Otimização da imagem escolhida do aparelho (galeria/arquivos), feita
 * no próprio celular/PC antes de enviar: redimensiona no canvas e
 * comprime (WebP, ou JPEG onde WebP não existe) até caber no teto que o
 * servidor aceita guardando no banco enquanto o R2 não é ativado
 * (180 KiB — ver domain/imagem-aparencia.ts no backend; aqui miramos
 * 170 KiB para sobrar margem).
 */
export const TETO_IMAGEM_APARENCIA_BYTES = 170 * 1024;

export class ErroImagemAparelho extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroImagemAparelho';
  }
}

const tamanhoDaDataUrl = (dataUrl: string) =>
  Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);

async function carregarImagem(arquivo: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(arquivo);
  try {
    const imagem = new Image();
    await new Promise<void>((resolve, reject) => {
      imagem.onload = () => resolve();
      imagem.onerror = () =>
        reject(
          new ErroImagemAparelho(
            'Não foi possível abrir essa imagem neste aparelho (formatos como HEIC às vezes não abrem). Escolha uma foto JPG/PNG ou use uma URL pública.',
          ),
        );
      imagem.src = url;
    });
    return imagem;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Comprime a imagem do aparelho e devolve a data URL pronta p/ enviar.
 * `maiorLado` limita largura/altura (logo 512px, banner 1600px).
 * Se nem comprimindo couber no teto, lança ErroImagemAparelho com a
 * explicação (a tela mostra em pop-up e mantém a opção por URL).
 */
export async function comprimirImagemDoAparelho(arquivo: File, maiorLado: number): Promise<string> {
  if (!arquivo.type.startsWith('image/')) {
    throw new ErroImagemAparelho('Escolha um arquivo de imagem (foto da galeria ou do aparelho).');
  }
  if (arquivo.size > 25 * 1024 * 1024) {
    throw new ErroImagemAparelho(
      'Essa imagem é muito grande (mais de 25 MB). Escolha uma foto menor ou use uma URL pública.',
    );
  }
  const imagem = await carregarImagem(arquivo);
  const canvas = document.createElement('canvas');
  const contexto = canvas.getContext('2d');
  if (!contexto) {
    throw new ErroImagemAparelho(
      'Este navegador não conseguiu otimizar a imagem. Tente outro navegador ou use uma URL pública.',
    );
  }

  let escala = Math.min(1, maiorLado / Math.max(imagem.naturalWidth, imagem.naturalHeight, 1));
  // Tenta qualidades decrescentes e, se ainda não couber, encolhe a
  // imagem aos poucos — foto de celular costuma caber já na 1ª tentativa.
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    canvas.width = Math.max(1, Math.round(imagem.naturalWidth * escala));
    canvas.height = Math.max(1, Math.round(imagem.naturalHeight * escala));
    contexto.clearRect(0, 0, canvas.width, canvas.height);
    contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    for (const qualidade of [0.82, 0.72, 0.62, 0.5]) {
      // WebP mantém transparência (logo) e comprime bem; navegadores sem
      // WebP devolvem PNG — aí tentamos JPEG sobre fundo branco.
      let dataUrl = canvas.toDataURL('image/webp', qualidade);
      if (!dataUrl.startsWith('data:image/webp')) {
        contexto.save();
        contexto.globalCompositeOperation = 'destination-over';
        contexto.fillStyle = '#ffffff';
        contexto.fillRect(0, 0, canvas.width, canvas.height);
        contexto.restore();
        dataUrl = canvas.toDataURL('image/jpeg', qualidade);
      }
      if (tamanhoDaDataUrl(dataUrl) <= TETO_IMAGEM_APARENCIA_BYTES) return dataUrl;
    }
    escala *= 0.8;
  }
  throw new ErroImagemAparelho(
    'Mesmo otimizando, essa imagem ficou maior que o limite seguro (170 KB). Escolha uma imagem menor/mais simples ou use uma URL pública — nada foi alterado.',
  );
}
