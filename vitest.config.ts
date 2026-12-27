import { defineConfig } from 'vitest/config';

// Testes unitários das regras críticas do backend (domínio + services com
// mocks de repositório). Cobertura: npm run test:coverage
export default defineConfig({
  test: {
    include: ['apps/api/src/__tests__/**/*.test.ts', 'apps/central/src/__tests__/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: [
        'apps/api/src/domain/**',
        'apps/api/src/services/**',
        'apps/api/src/dto/**',
        'apps/api/src/http/**',
        'apps/central/src/**',
        'packages/regras/src/**',
      ],
    },
  },
});
