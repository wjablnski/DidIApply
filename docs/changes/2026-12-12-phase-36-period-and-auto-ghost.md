# 2026-12-12 — Phase 36: the period view and automatic ghosting

**Spec:** [34 — The Period View and Automatic Ghosting](../specs/34-period-and-auto-ghost.md) ·
**Amends:** [Spec 10 §5](../specs/10-ghosting-detection.md) · **Migration:** `0018_auto_ghost.sql` ·
**Tier:** 10

## What changed

### Period view (Spec 34 §2)

- The board, its summary and the analytics tab default to **this month's applications**, keyed on
  `applied_at` and bucketed in the viewer's zone (`DIA_TZ`, via `dayKey`).
- A period bar above the tabs offers *This month*, *All*, and two independent *From* / *To* pickers
  (shadcn Calendar in a Popover, any day). Picking one bound keeps the other unless they conflict, and
  then the other follows the pick. Plus a "Showing N of M jobs" line. New shadcn primitives: `calendar`, `popover` (deps `react-day-picker`, `date-fns`). The shadcn
  CLI (4.24.1) generated `import { cn } from "cn"` in both and added a bogus `cn` package; the imports
  were pointed at `@/lib/utils` (what `components.json` asks for) and the package removed.
- Jobs never applied to (`applied_at` null) are **always visible**.
- Momentum (applied today, streak, 14-day chart, weekly target, reach, response shape) is **not**
  filtered: it is anchored to today.
- Drops, positions and the first-run empty screen keep reading the full store.
- URL: `?period=all` or `?from=YYYY-MM-DD&to=YYYY-MM-DD`; the default month has no parameters. Values are
  narrowed by `resolvePeriod`, which never throws. Synced with `history.replaceState`, like the tab.
- `/preview` pins the period to *all* so the a11y gate audits every fixture on any date.

New: [`period.ts`](../../src/features/jobs/lib/period.ts) (+ tests),
[`period-filter.tsx`](../../src/features/jobs/components/period-filter.tsx) (+ tests), `usePeriod()` /
`usePeriodJobs()` in `board-context.tsx`.

### Automatic ghosting (Spec 34 §3)

- `auto_ghost_stale_applications()` moves every job silent in `applied` for 30 days to `ghosted`.
  `security definer`, `search_path = ''`, EXECUTE revoked from `public`, `anon`, `authenticated`.
- Scheduled daily at 03:15 UTC with `pg_cron` (the migration enables the extension).
- `job_events.automatic` marks the move; `record_job_event` reads a transaction-local `dia.auto_ghost`
  flag that only the writer sets. The timeline shows *"Automatically, after 30 days without a reply"*.
- [`auto-ghost.test.ts`](../../src/features/jobs/lib/auto-ghost.test.ts) fails if the SQL interval
  drifts from `SILENCE_THRESHOLDS.applied.ghosted_likely` / `GHOST_DAYS`.
- Metrics and the Spec 33 employer signal are unaffected (`unanswered` is time-derived only).

## Default language: English

At the user's request in the same PR, the default locale is now **English** (`defaultLocale = 'en'` in
`src/lib/i18n.ts`; the popup's initial state and the content-script toast follow). A visitor with no
`NEXT_LOCALE` cookie sees English; anyone who already chose Polish keeps it. Spec 06's table is updated;
e2e specs that asserted Polish-by-default now assert English, and the switcher test goes English →
Polish.

Also fixed: `e2e/board-scale.spec.ts` had failed on `main` since Phase 32, because a column badge
excludes archived cards and `/preview` has one archived fixture. It now adds the column's
"Show N archived" count.

## Found on the way in

Phase 35 recorded migration `0017` as applied, but production never had it: `jobs.company_key` did not
exist, so **every extension save failed** with `internal_error` ("Could not save the job"), visible as
101 `parse_failures` rows in one week. It was pushed on 2026-12-12 and saves work again. The registry and
backlog entries for Phase 35 now say so.

## Verification

- typecheck ✅ · eslint ✅ (0 errors, 5 pre-existing warnings) · `test:coverage` ✅ 98.87 % (1 405 tests)
  · build ✅
- `npm run db:push -- --dry-run` lists only `0018`.

## Operator actions outside the repo

1. `npm run db:push` to apply `0018` (enables `pg_cron`, creates the schedule).
2. Optional check: `select jobname, schedule from cron.job;` lists `auto-ghost-stale-applications`.
