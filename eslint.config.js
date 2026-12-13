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
    files: ['apps/api/src/**/*.ts'],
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
