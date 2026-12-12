# Fix: all open Dependabot alerts closed (2026-12-12)

**Scope:** dependencies, two accessibility fixes the newer axe-core found, README status. No
migration, no new dependency, no spec change.

## What was open

GitHub's security tab held **138 open Dependabot alerts** (2 critical, about 30 high), all in
`package-lock.json`. Code scanning and secret scanning are not enabled on the repository, so there
were no other alerts. The ones that mattered for production were in `next` itself: two unauthenticated
RCEs (`use cache` with typed arrays, and image optimization with SVG), a Server Actions DoS, and
several cache-poisoning and disclosure issues, all fixed by 16.4.5. The rest were transitive and
build-time only (`undici`, `hono` and `@modelcontextprotocol/sdk` via `shadcn`, `cross-spawn`,
`brace-expansion`, `systeminformation`, `vite`, `vitest`, `zod`, `sharp` and others).

## What changed

- `next` and `eslint-config-next` 16.2.10 → **16.4.6** (still pinned exact), `vite` → ^8.4.2,
  `vitest` and `@vitest/coverage-v8` → ^4.1.12, `zod` → ^4.6.7.
- **The lockfile was regenerated from scratch.** Every npm 10 install against the old lock failed
  inside arborist (`Cannot read properties of null (reading 'edgesOut')`, while resolving `jsdom`'s
  optional `@napi-rs/canvas` peer), so it was rebuilt with npm 11 and checked with
  `npx npm@10.9.2 ci --dry-run` (exit 0), which is what CI runs. Every transitive package moved to
  the newest version its range allows.
- **One override:** `node-html-parser` → ^9.0.20. `@crxjs/vite-plugin` pulls 7.x, which carries
  `css-select` 5 → `css-what` 6 (three advisories); npm's own suggestion was a semver-major
  *downgrade* of crxjs. `build:ext` was verified with the override.
- `npm audit`: **0 vulnerabilities**.

## What the upgrade found

axe-core went 4.12 → 4.14 with `@axe-core/playwright`, and the new version enforces WCAG 2.5.3
(Label in Name) on two surfaces that already failed it:

- **Period calendar days.** react-day-picker's default English name is "Sunday, November 29th,
  2026", so the visible "29" is not a word of the name: every day button failed. A pure, tested
  `calendarDayLabel` in [`period.ts`](../../src/features/jobs/lib/period.ts) builds the name with
  `Intl` (bare day number in both locales), and *Today* / *selected* now come from the catalogs
  (`dashboard.period.dayToday` / `daySelected`) instead of react-day-picker's English-only words.
- **Popup language toggle.** `aria-label="Language"` hid the visible "PL" / "EN". The purpose is now
  a `sr-only` prefix from the existing `common.locale.label`, so the name is "Change language: EN".

One more, found on the way: in the dark theme the **hovered selected day** used `bg-primary/85`,
which mixes with the popover and drops the number to 3.4:1. It now stays full `bg-primary`.

## Verified

typecheck ✅, lint ✅ (0 errors), coverage ✅ (98.95%, 1414 tests), build ✅, `build:ext` ✅,
e2e ✅ (43 passed, both projects, both themes). CI already runs `npx playwright install` so the
newer browser build is fetched there; locally, run `npx playwright install chromium
chromium-headless-shell` once.
