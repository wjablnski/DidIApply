# 2026-07-09 — Phase 5: Chrome Extension (MV3)

- **Type:** Feature / New build target (spec-driven)
- **Spec:** [03 — Extension Architecture](../specs/03-extension-architecture.md)
- **Phase:** 5 — Extension
- **Branch:** `feat/extension-mv3`
- **Breaking changes:** None to the app. Adds a second build target under `extension/`.

---

## What changed

Implemented the **Manifest V3 Chrome extension** (Spec 03): a shadcn/ui **popup**, a **background
service worker** (the only network caller + message router), a **decomposed content script**, and a
**Shadow-DOM ghost overlay**. All cross-context traffic uses a **typed discriminated-union** message
protocol; the extension holds **no secrets** and only ever POSTs to `/api/parse-job`.

### Toolchain (new)
- `extension/` built with **Vite 8 + @crxjs/vite-plugin + @vitejs/plugin-react-swc + @tailwindcss/vite**.
- `npm run build:ext` → loadable `extension/dist`. `npm run typecheck` now also runs
  `tsc -p extension/tsconfig.json` (so CI's `static` job covers the extension). Root `tsconfig`
  excludes `extension/`; the extension has its own.

### Added — shared (`extension/src/shared/`)
- `messages.ts` — `OutboundMessage`/`InboundMessage` unions + `is*Message` guards (tested).
- `settings.ts` — `ExtensionSettings`, defaults, `mergeSettings` (tested). `settings-store.ts` +
  `messaging.ts` — thin chrome.storage / chrome.runtime glue (excluded from the gate).

### Added — background (`extension/src/background/`)
- `router.ts` — pure `routeMessage(msg, deps)`: every request → exactly one reply; all side effects
  injected (tested). `api.ts` — `callParseJob(fetch, base, req)` with `credentials: 'include'`
  (tested with a fake fetch). `service-worker.ts` — SW entry wiring real deps (glue).

### Added — content (`extension/src/content/`)
- `domScanner.ts` (title/text/signals), `overlayState.ts` (node registry), `styles.ts` (inject
  predicate + Shadow CSS + aria label), `badgeInjector.ts` (Shadow-DOM host) — all unit-tested
  (jsdom). `content-script.ts` — orchestrator (glue).

### Added — popup + API
- `extension/src/popup/` — shadcn/ui (Card/Switch/Button/Badge), reuses the app's components + design
  tokens via the `@` alias; `use-intl` with the **shared catalogs** (new `popup` namespace, pl+en),
  OS-based dark/light.
- `src/app/api/auth-state/route.ts` — session probe `{ signedIn, email }` for the popup.

---

## Why these choices

- **Pure logic, injected side effects.** The router, API caller, scanner, overlay state, and styles
  are pure/dependency-injected, so the extension's real behavior is unit-tested (**99% coverage** on
  the gated set) without a browser. Chrome glue (`service-worker.ts`, `content-script.ts`,
  `messaging.ts`, `settings-store.ts`) and the popup `.tsx` are excluded, mirroring Spec 05's
  view-layer policy.
- **Unique entry basenames.** The background and content entrypoints are `service-worker.ts` and
  `content-script.ts` — **not** both `index.ts`. @crxjs 2.7.1 collides on a shared entry basename and
  mis-wires `service-worker-loader.js` to the *content* chunk (the SW then runs content code and the
  popup gets no responder). Distinct basenames are the fix.
- **SWC React plugin, not Babel.** `@vitejs/plugin-react` pulled Babel 8, conflicting with Next's
  Babel 7 — `@vitejs/plugin-react-swc` avoids the conflict entirely.
- **Single source of truth reused.** The extension imports `ParseJobRequest`/`Response` from
  `src/types/`, and the popup reuses the app's shadcn components + i18n catalogs via the `@` alias —
  no forked types or copy.
- **Security by construction (Spec 03 §8).** No keys anywhere; scoped `host_permissions`; a CSP that
  forbids remote code; content sends only stripped, capped text; the SW is the sole network caller.

## Verification

- `npm run typecheck` (app + extension) ✅ · `npm run test:coverage` ✅ (**225 tests, 99%** on the
  gated set) · `npm run build` (Next) ✅ · `npm run build:ext` ✅ (loadable `dist`) · `npx eslint .` ✅.
- **Not CI-verified:** live behavior in Chrome (load-unpacked) — no browser in CI. The message
  routing, DOM scanning, overlay lifecycle, and API handling behind it are all unit-tested.

## Follow-ups

- Add extension icons (`action.default_icon` / `icons`) and per-env `VITE_API_BASE` for staging/prod.
- Manual load-unpacked QA: save flow, passive overlay on a high-risk posting, toggle-off removes all nodes.
- **Phase 6:** analytics polish + hardening.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
