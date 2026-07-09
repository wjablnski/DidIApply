# 2026-07-09 — Phase 6: Ghost analytics — actionable Insights

- **Type:** Feature (within an existing spec — no spec pivot)
- **Spec:** [04 — Dashboard UI/UX §5](../specs/04-dashboard-ui-ux.md) (extended)
- **Phase:** 6 — Analytics & polish
- **Branch:** `feat/ghost-analytics-insights`
- **Breaking changes:** None.

---

## What changed

Deepened the Analytics tab with an **Insights** card that surfaces the ghost signals most worth
acting on, rather than just distributions:

- **`atRiskPursued`** — `high_risk` postings the user has actually **applied to / is interviewing
  for** (`applied`/`interviewing` statuses). Shown in a warning tone when > 0 — "you're chasing N
  likely-ghost postings."
- **`expired`** — postings carrying the new deterministic **`expired_posting`** signal (from the
  JSON-LD `validThrough` date landed in the deterministic-extraction change).
- **`salaryDisclosed`** — how many postings disclosed pay (`N / total`), now that extraction captures
  salary reliably.

### Added — `src/features/analytics/stats.ts`
Pure, unit-tested aggregations: `atRiskPursuedCount`, `reasonCodeCount`, `salaryDisclosedCount`, and a
`ghostInsights` bundle, plus the `ACTIVE_PURSUIT_STATUSES` constant.

### Added — UI + i18n
An Insights `card` at the top of the Analytics grid (`analytics-panel.tsx`), and five new keys in the
shared **pl/en** catalogs (parity-checked).

## Why these choices

- **Actionable over decorative.** The existing panel showed *distributions*; these three counts answer
  "what should I do?" — chase fewer ghosts, notice expired ads, prefer salary-transparent postings.
- **Currency-safe.** Salary is reported as **coverage** (how many disclosed), not an averaged
  figure — averaging across PLN/EUR/USD would be misleading.
- **Logic stays pure.** Every count is a tested function in `stats.ts`; the `.tsx` panel is
  presentation only (excluded from the gate per Spec 05).

## Verification

- `npm run typecheck` (app + extension) ✅ · `npm run test:coverage` ✅ (new stats + a non-empty panel
  render test) · `npm run build` ✅ · `npx eslint .` ✅.

## Follow-ups

- Remaining Phase 6 polish: dark/light QA pass, extraction hardening (more adapters), a11y sweep.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
