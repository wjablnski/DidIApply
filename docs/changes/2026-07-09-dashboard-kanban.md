# 2026-07-09 — Phase 4: Dashboard (Kanban board, detail dialog, analytics)

- **Type:** Feature / UI (spec-driven)
- **Spec:** [04 — Dashboard UI/UX](../specs/04-dashboard-ui-ux.md)
- **Phase:** 4 — Dashboard
- **Branch:** `feat/dashboard-kanban`
- **Breaking changes:** None. Testing config: `*.tsx` view files are now explicitly excluded from
  the coverage gate (formalizes Spec 05 §4 — the gate measures logic, not the view layer).

---

## What changed

Built the web dashboard (Spec 04): a **Kanban board** of tracked jobs with **drag-and-drop** between
status columns, a **job detail dialog** for editing, per-card actions, ghost badges, and an
**Analytics** tab. State lives in a **Zustand** store decoupled from the view; writes go through
**Server Actions**; all copy is internationalized (Spec 06).

### Added — logic (pure, unit-tested)
- `src/features/jobs/lib/board.ts` — `formatMoney` (added) alongside the existing grouping/counts.
- `src/features/jobs/lib/row.ts` — `jobFromRow`/`jobsFromRows`: coerce `numeric`-as-string DB rows and
  Zod-validate DB egress.
- `src/features/analytics/stats.ts` — `pipelineFunnel`, `ghostDistribution`, `averageGhostScore`,
  `topGhostReasons`.
- `src/features/jobs/store/board-store.ts` — vanilla Zustand store: optimistic `setStatus`,
  `applyUpdate`, `removeJob`, `addJob`.

### Added — Server Actions (excluded from the gate)
- `src/features/jobs/actions.ts` — `updateJobStatus`, `updateJob`, `deleteJob` (Zod-validated, RLS-scoped).

### Added — UI (shadcn/ui, view layer)
- `src/features/jobs/components/` — `dashboard-shell` (store + optimistic orchestration + tabs),
  `board`, `board-column`, `job-card`, `ghost-badge`, `job-detail-dialog`, `board-context`.
- `src/features/analytics/components/analytics-panel.tsx`.
- `src/components/ui/textarea.tsx` (added via the shadcn CLI).

### Added — dev tooling
- `src/app/preview/` — a **dev-only** `/preview` route (404s in production) that renders the board
  with `MOCK_JOBS` spanning every scenario (all statuses/bands, salary + enum variants, 0..many ghost
  reasons). `DashboardShell` gained a `preview` flag that mutates optimistically and skips the Server
  Actions, so drag-and-drop, the dialog, and analytics can be felt with no backend.

### Changed
- `src/app/globals.css` — restore `cursor: pointer` on enabled buttons (Tailwind v4 preflight drops it).
- `src/app/(dashboard)/dashboard/page.tsx` — fetches RLS-scoped jobs (Server Component), renders the
  shell; reads `?job=` for the deep-linked dialog.
- `src/app/(dashboard)/job/[id]/page.tsx` — deep link → `/dashboard?job=<id>`.
- `src/types/job.ts` — export `GHOST_BANDS` tuple (consistency with the other enum tuples).
- `src/i18n/messages/{pl,en}.json` — new `board`, `job`, `analytics` namespaces + `dashboard.tabs`
  (replacing the Phase-2 placeholder copy).
- `vitest.config.ts` — exclude `src/**/*.tsx` from coverage (view layer; Spec 05 §4).

### Tests
- Unit: `board`, `row`, `stats`, `board-store` (logic layer at **100%**).
- Component (Testing Library): empty-state smoke tests for `Board` and `AnalyticsPanel` (verify
  i18n + store wiring without Base UI portals, which need browser APIs jsdom lacks).

---

## Why these choices

- **Store decoupled from the view (Spec 04 §3.4).** A vanilla Zustand store holds the jobs and the
  optimistic mutators; the shell orchestrates *optimistic mutate → Server Action → rollback + toast*.
  The store is pure and unit-tested; components only read selectors and call callbacks.
- **Native HTML5 drag-and-drop** (no new dependency); the per-card dropdown "Move to" is the
  keyboard-accessible alternative (Spec 04 §8). All the moved-state logic sits in the tested store.
- **Reads in the Server Component, writes via Server Actions** (Spec 04 §7). DB rows are coerced +
  Zod-validated at the boundary (`jobFromRow`) because Postgres `numeric` arrives as a string.
- **`.tsx` excluded from the coverage gate.** The view layer is presentational; per Spec 05 the gate
  measures logic (`*.ts`) so it stays meaningful. Component behavior worth locking down was extracted
  into tested `features/**` modules.

## Verification

- `npm run typecheck` ✅ · `npm run test:coverage` ✅ (**176 tests, 100%** on the gated logic set) ·
  `npm run build` ✅ (`/dashboard`, `/job/[id]` registered) · `npx eslint .` ✅.
- Runtime smoke: `/login` renders (Polish), `/dashboard` guards to `/login`, `/job/<id>` forwards to
  `/dashboard?job=<id>`.
- **Not CI-verified:** the authenticated board interactions (DnD, dialog save/delete) need a seeded
  session, which CI's dummy Supabase env can't provide — recommend a manual pass against a real
  project. Logic behind them is fully unit-tested.

## Follow-ups

- Manual QA of DnD + dialog against a live Supabase project; consider a seeded Playwright auth fixture.
- **Phase 5:** the Chrome extension (Spec 03) — popup/background/content + ghost overlay.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
