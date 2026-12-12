import { defineConfig } from 'vitest/config';

// One config file serves both Vite (dev server + production build)
// and Vitest (unit tests). Vitest reuses Vite's TypeScript pipeline,
// so tests run against exactly the same module setup as the game.
export default defineConfig({
  // Relative asset paths make the built game work from any folder or
  // sub-path, which keeps the later PWA / Tauri / Capacitor options open.
  base: './',
  build: {
    target: 'es2022',
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
