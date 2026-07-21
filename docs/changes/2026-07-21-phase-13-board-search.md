# 2026-07-21 — Phase 13: board search

**Spec:** [04 §3.5 — Board search](../specs/04-dashboard-ui-ux.md) (new section)
**No new dependencies, no migration.**

---

## What shipped

A search field above the board filters the columns to cards whose **title or company** contains the
query. Filtering is client-side and per keystroke — the job list is already in memory, so there is
nothing to debounce and nothing to persist.

- **Normalization built for a Polish-default product.** Matching is case-insensitive,
  whitespace-trimmed and diacritic-folded, so `lodz` finds `Łódź` and `spolka` finds `SPÓŁKA`. The
  fold handles `ł` explicitly: it is a stroked letter, not a base + combining mark, so Unicode NFD
  cannot decompose it — the classic gap in naïve diacritic stripping, and the first thing a Polish
  user would hit.
- **Columns stay, cards filter.** Every lane remains visible (it is still a drop target); its count
  badge shows the visible count. `BoardSummary` is deliberately unfiltered — it summarizes the
  pipeline, not the current view.
- **Motion:** the card list now sits in `AnimatePresence mode="popLayout"`, so filtered-out cards
  fade/scale away while the survivors slide up immediately — the same exit path a lifted card takes
  during a drag. Opacity + transform only (Spec 08 §5a), `data-motion`-tagged for reduced motion.
- **Empty-result fallback:** when nothing matches, the columns give way to a dashed panel that echoes
  the query and offers one-click clear. Distinct from the empty-board card, which keeps its copy.
- **Drag interplay:** dragging stays live while filtered, and a drop still appends after **all**
  cards in the column, hidden ones included — append is computed from the store (Spec 04 §3.4a), not
  the view, so filtering can never reorder what the user is not looking at.

## Where the logic lives

`src/features/jobs/lib/search.ts` — `normalizeForSearch`, `jobMatchesQuery`, `filterJobs` — pure and
fully unit-tested (both fold directions, the `ł` case, blank-query identity so downstream memoized
grouping skips work). The board component only holds the input state.

## Verified

- `npm run typecheck`, `npm run lint`, `npm run build` — clean.
- `npm run test:coverage` — 439 tests, 98.99% statements / 94.69% branches against the 85% gate.
- The a11y gate audits the input automatically via `/preview` (it has an `aria-label`, and the clear
  button is a labelled control).
