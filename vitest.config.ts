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
    // `.tsx` is matched under `extension/` too (Spec 26 §6): the popup's account
    // row is a component assertion, and coverage still excludes every `.tsx`, so
    // this widens what is *tested*, never what is counted.
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'extension/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: [
        'src/types/**/*.ts',
        'src/lib/**/*.ts',
        'src/features/**/*.ts',
        'extension/src/**/*.ts', // extension logic is gated too (Spec 03 DoD)
      ],
      exclude: [
        '**/*.{test,spec}.{ts,tsx}',
        '**/*.tsx', // view layer (components/popup) — excluded per Spec 05; logic lives in *.ts
        '**/index.ts', // barrels (chrome glue)
        'src/lib/supabase/**',
        'src/lib/now.ts', // one React.cache()d Date.now(); testing it would test React

        'src/features/**/*actions.ts', // Server Actions need a live session; their judgement lives in pure siblings
        'src/features/security/store.ts', // Supabase RPC glue; the rules are tested in rate-limit.ts
        'src/features/observability/record-failure.ts', // Supabase RPC glue; the pure logic is tested in lib/record.ts
        'extension/src/background/service-worker.ts', // MV3 SW entry orchestrator (chrome glue)
        'extension/src/content/content-script.ts', // content entry orchestrator (chrome glue)
        'extension/src/shared/messaging.ts', // chrome.runtime/tabs glue
        'extension/src/shared/settings-store.ts', // chrome.storage glue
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
