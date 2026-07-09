import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import tailwindcss from '@tailwindcss/vite';
import { crx } from '@crxjs/vite-plugin';

import manifest from './manifest.config';

/**
 * Vite build for the Chrome MV3 extension (Spec 03). @crxjs bundles the manifest
 * entrypoints (popup / background SW / content script). The `@` alias points at
 * the Next app's `src/` so the extension reuses the shared `types/` contract and
 * shadcn/ui components (single source of truth).
 */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), tailwindcss(), crx({ manifest })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
