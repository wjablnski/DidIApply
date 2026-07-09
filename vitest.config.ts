import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Test + coverage configuration. See docs/specs/05-testing-strategy.md.
 *
 * The 85% coverage gate is enforced over the BUSINESS-LOGIC layer (types, lib,
 * features). The view layer (`components/**`), thin SDK wrappers
 * (`lib/supabase/**`, `lib/openai.ts`), Server Actions (need a live Supabase),
 * middleware, and barrels are excluded from the denominator — they are covered
 * by integration/e2e in later phases, not unit tests.
 *
 * JSX/TSX is transpiled by Vitest's built-in esbuild (tsconfig `jsx: react-jsx`),
 * so no `@vitejs/plugin-react` is needed for tests.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/types/**/*.ts', 'src/lib/**/*.ts', 'src/features/**/*.ts'],
      exclude: [
        'src/**/*.{test,spec}.{ts,tsx}',
        'src/**/*.tsx', // view layer (components) — excluded per Spec 05; logic lives in *.ts
        'src/**/index.ts',
        'src/lib/supabase/**',
        'src/lib/openai.ts',
        'src/features/**/actions.ts',
      ],
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 85,
        statements: 85,
      },
    },
  },
});
