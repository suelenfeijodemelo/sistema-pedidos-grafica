import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Lint do projeto inteiro (backend + frontend).
export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/.wrangler/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  {
    // Regras puras compartilhadas: rodam no navegador e no Worker,
    // sem usar global de nenhum dos dois lados.
    files: ['packages/regras/src/**/*.ts'],
    languageOptions: { globals: globals.es2022 },
  },
  {
    files: ['apps/api/src/**/*.ts', 'apps/central/src/**/*.ts'],
    languageOptions: { globals: globals.worker },
  },
  {
    rules: {
      // Variáveis começando com _ são descartes intencionais (ex.: tirar campo interno do DTO).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
