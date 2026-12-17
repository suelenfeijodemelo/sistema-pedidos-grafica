/** Armazenamento de arquivos (R2 em produção; fácil de trocar em testes). */
import { AppError } from '../http/errors';
export interface Storage {
  /** false = sem binding FILES: quem chama decide a reserva honesta. */
  readonly disponivel: boolean;
  put(chave: string, conteudo: ReadableStream | ArrayBuffer, contentType: string): Promise<void>;
  get(chave: string): Promise<{ body: ReadableStream; contentType: string } | null>;
  /** Confere se o objeto existe sem baixar o conteúdo (head do R2). */
  existe(chave: string): Promise<boolean>;
  delete(chave: string): Promise<void>;
}

export class R2Storage implements Storage {
  constructor(private bucket?: R2Bucket) {}

  get disponivel(): boolean {
    return Boolean(this.bucket);
  }

  private exigirBucket(): R2Bucket {
    if (!this.bucket) throw new AppError('ARMAZENAMENTO_INDISPONIVEL');
    return this.bucket;
  }
  async put(chave: string, conteudo: ReadableStream | ArrayBuffer, contentType: string) {
    await this.exigirBucket().put(chave, conteudo, { httpMetadata: { contentType } });
  }
  async get(chave: string) {
    const objeto = await this.exigirBucket().get(chave);
    if (!objeto) return null;
    return {
      body: objeto.body,
      contentType: objeto.httpMetadata?.contentType ?? 'application/octet-stream',
    };
  }
  async existe(chave: string) {
    const bucket = this.exigirBucket();
    // R2 de verdade tem head (não baixa o arquivo); os adaptadores
    // locais/testes só têm put/get/delete, então cai para o get.
    if (typeof bucket.head === 'function') return (await bucket.head(chave)) !== null;
    return (await bucket.get(chave)) !== null;
  }
  async delete(chave: string) {
    await this.exigirBucket().delete(chave);
  }
}
