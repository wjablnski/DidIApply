import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (see docs/specs/05-testing-strategy.md).
 *
 * Runs against a production build. In CI the webServer starts with DUMMY public
 * Supabase env values so public pages render without a real backend or secrets.
 */
const PORT = 3000;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // In CI the build is produced by a prior job and restored, so just start it.
    // Locally, build first for convenience.
    command: process.env.CI ? 'npm run start' : 'npm run build && npm run start',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL:
        process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://dummy.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY:
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'dummy-anon-key',
      // Exposes /preview (mock board, no auth/backend) so the a11y suite can
      // audit the board, cards, dialog and analytics — the real dashboard needs
      // a session and is unreachable here. 404s in every other build.
      ENABLE_PREVIEW: '1',
    },
  },
});
