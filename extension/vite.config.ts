import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react-swc';
import tailwindcss from '@tailwindcss/vite';
import { crx } from '@crxjs/vite-plugin';

import buildManifest from './manifest.config';
import { resolveApiBase } from './src/shared/api-base';

/** Repo root — where `.env.local` lives, next to the Next app's own env. */
const envDir = fileURLToPath(new URL('..', import.meta.url));

/**
 * Vite build for the Chrome MV3 extension (Spec 03). @crxjs bundles the manifest
 * entrypoints (popup / background SW / content script). The `@` alias points at
 * the Next app's `src/` so the extension reuses the shared `types/` contract and
 * shadcn/ui components (single source of truth).
 *
 * `envDir` is the repo root on purpose: the extension has no env file of its
 * own, and `VITE_API_BASE` belongs beside the Next app's `NEXT_PUBLIC_*` in the
 * one `.env.local`. It is resolved ONCE here and used twice — inlined into the
 * bundle by Vite, and written into the manifest's `host_permissions` — so the
 * two can never disagree (a mismatch is a build Chrome blocks silently).
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, 'VITE_');
  const apiBase = resolveApiBase(env.VITE_API_BASE);

  return {
    root: import.meta.dirname,
    envDir,
    plugins: [react(), tailwindcss(), crx({ manifest: buildManifest(apiBase) })],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('../src', import.meta.url)),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  };
});
