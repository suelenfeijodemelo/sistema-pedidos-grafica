/** Armazenamento de arquivos (R2 em produção; fácil de trocar em testes). */
import { AppError } from '../http/errors';
export interface Storage {
  put(chave: string, conteudo: ReadableStream | ArrayBuffer, contentType: string): Promise<void>;
  get(chave: string): Promise<{ body: ReadableStream; contentType: string } | null>;
  delete(chave: string): Promise<void>;
}

export class R2Storage implements Storage {
  constructor(private bucket?: R2Bucket) {}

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
  async delete(chave: string) {
    await this.exigirBucket().delete(chave);
  }
}
