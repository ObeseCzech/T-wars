// @ts-check
import { defineConfig } from 'eslint/config';
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default defineConfig(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  eslint.configs.recommended,
  // Type-aware rules: ESLint asks the TypeScript compiler about types,
  // so it can catch things like un-awaited promises.
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    // The config file itself is plain JS; skip type-aware rules for it.
    files: ['eslint.config.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Numbers in template strings are fine for a game (coordinates, fps).
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // Architecture guard: pure game logic must never touch the browser.
    // If someone imports rendering/input code or uses `window`/`document`
    // inside src/game, lint fails. This keeps the logic testable in Node
    // and portable to a server, a worker, or a native shell later.
    files: ['src/game/**/*.ts'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['**/render/**', '**/input/**', '**/engine/**', '../main*'] },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'requestAnimationFrame'],
    },
  },
  // Must be last: turns off ESLint rules that would fight Prettier.
  prettier,
);
