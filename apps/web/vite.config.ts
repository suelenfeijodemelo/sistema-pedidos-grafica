import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Em desenvolvimento, o Vite roda na porta 5173 e repassa /api para o
// Worker local (wrangler dev, porta 8787). Em produção, o próprio Worker
// serve o frontend já compilado (ver [assets] no wrangler.toml).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
});
