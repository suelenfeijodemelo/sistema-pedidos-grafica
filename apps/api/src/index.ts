/**
 * index.ts — ponto de entrada do Worker (Cloudflare).
 * A aplicação em si fica em app.ts; aqui só exportamos para a Cloudflare.
 */
import app from './app';
export default app;
