# Deferring recharts, and a budget on the dashboard's refresh

**Date:** 2026-07-29
**Type:** perf
**Scope:** `features/analytics/components/trend-chart*.tsx`, `features/jobs/components/auto-refresh.tsx`
**Migration:** none · **Dependency:** none

---

## 1. recharts leaves the initial bundle — without un-auditing the chart

recharts (plus its d3 dependencies) is by a wide margin the heaviest thing in the dashboard's
client bundle. It is used by **one card, on one of two tabs**, and it renders **nothing on the
server**. Every user paid for it on first load, including the ones who never open analytics.

The obvious fix — `next/dynamic(..., { ssr: false })` on `TrendChart` — would have been a quiet
regression. The `sr-only` table lived *inside* that component, and that table is not a
progressive-enhancement nicety: it is the **accessible content** of the card (the SVG is
`aria-hidden` decoration over the same numbers) and it is what the a11y gate audits, because the
gate reaches the board only through `/preview`'s server render (Spec 22 §5.4). Deferring the whole
card would have bought a smaller bundle by deleting the audited element from SSR.

So the component is **split along the line that already existed**:

- `trend-chart-canvas.tsx` — the recharts SVG, nothing else. Loaded through `next/dynamic` with
  `ssr: false`.
- `trend-chart.tsx` — the `sr-only` table, still server-rendered, plus the deferred canvas.

`ssr: false` is *correct* here rather than merely tolerated: recharts produced no server markup
to begin with, so nothing is lost from the server render that was ever there. The `loading`
placeholder reserves the chart's exact `h-56`, so the SVG arrives into a box the layout already
made rather than pushing the cards below it down.

Verified by running the a11y suite: `board + analytics (preview)` passes in both themes, i.e. the
table is still in the server render.

## 2. A floor under `router.refresh()`

`AutoRefresh` listened for `focus` **and** `visibilitychange` and called `router.refresh()` from
both, unthrottled. Alt-tabbing back to the board fires both, so a single switch ran the whole
dashboard read **twice, back to back** — four Supabase queries each time, two of them paged over
the full jobs table and the full event log. Someone moving between a job board and this app does
that dozens of times an hour.

Two changes, of unequal importance:

- **A 15 s floor**, checked by every trigger. The duplicate pair collapses to one refresh, and no
  burst of events can become a burst of queries. The timestamp is a `useRef` deliberately —
  transient state that must never cause a render of its own. A trigger that lands inside the
  window is **deferred, not dropped**: a plain `return` would mean a user who alt-tabs back five
  seconds after a poll tick reads a knowingly stale board until the next tick a minute later, which
  is the floor being paid for by the one person it was supposed to serve. A single trailing timer
  (one at a time, re-checked against `visibilityState` when it fires) runs the refresh the moment
  the floor is up, so any number of events inside the window still costs exactly one query.
- **The interval goes 30 s → 60 s.** It exists for a tab left open and watched, where a capture
  lands within a minute either way. Focus is the trigger that actually matters and it is
  untouched.

Staleness behaviour is unchanged where a user would notice it: come back to the tab, the board
refreshes.

## Verification

`npm run typecheck` ✅ · `eslint .` ✅ · `npm run test:coverage` ✅ (99.01%) · `npm run build` ✅ ·
`e2e/a11y.spec.ts` ✅ (13 passed)

Both files are `.tsx` — the view layer, excluded from the coverage gate as it always has been. No
logic moved into `features/**/*.ts`, so there is nothing new to colocate a test beside.
