/** Bindings/variáveis que a Cloudflare injeta no Worker. */
export interface Bindings {
  DB: D1Database;
  // Opcional até o R2 ser ativado no painel da Cloudflare; sem o binding,
  // anexos respondem ARMAZENAMENTO_INDISPONIVEL em vez de quebrar o sistema.
  FILES?: R2Bucket;
  ASSETS: Fetcher;
  JWT_SECRET: string;
  APP_NAME?: string;
}
