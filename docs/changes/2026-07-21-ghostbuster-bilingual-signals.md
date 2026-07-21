# 2026-07-21 — Ghostbuster: bilingual signals, age escalation, realistic applicant threshold

**Spec:** [02 — Parse-Job API §5.4](../specs/02-api-parse-job.md#54-ghostbuster-heuristics-now-fully-deterministic)
**Branch:** `fix/ghostbuster-signals`

## Problem

A LinkedIn posting **4 months old with 98 applicants** scored **8/100 ("safe")** — the only rule that
ever fired was `no_salary_disclosed` (weight 8). Reported by the user after applying via
auto-capture. Three independent holes lined up:

1. **The signal scanner was English-only.** `POSTED_RE`/`APPLICANTS_RE` in
   `extension/src/content/domScanner.ts` matched "3 days ago" / "Over 200 applicants" but not the
   Polish LinkedIn UI's "4 miesiące temu" / "98 kandydatów" — so `signals.postedDateText` and
   `signals.applicantCountText` never left the page on exactly the sites Polish users browse.
   LinkedIn also abbreviates Polish units ("2 tyg. temu", "23 godz. temu").
2. **The server-side date parser was English-only too.** Even a captured Polish phrase would have
   died in `parseDaysAgo()` (units map: hour/day/week/month only).
3. **Weights couldn't express the case.** `HIGH_APPLICANT_THRESHOLD` was 100 — but LinkedIn shows
   exact counts only *below* 100 and caps at "Ponad 100"/"100+" above, so 98 missed by two. And a
   4-month-old posting got the same flat 20 points as a 5-week-old one.

`repostHint` existed in the Zod schema and heuristics input but **no code ever produced it** — the
scanner had no repost detection at all.

## Changes

### `extension/src/content/domScanner.ts`

- `POSTED_RE` and `APPLICANTS_RE` are bilingual (full + abbreviated Polish units, "wczoraj",
  "dzisiaj", "przed chwilą", "Ponad 100 kandydatów", "osób aplikowało").
- **List-page disambiguation:** on list+detail SPAs the body text contains a date phrase for every
  list card, and the first match belonged to someone else's posting. The applicant count appears
  only in the opened job's top card, so `detectSignals()` now anchors on it and picks the date
  phrase nearest *before* it (fallback: first match).
- **`repostHint` finally produced:** "Reposted …" / "Ponownie opublikowano …" sets it, but only when
  the marker ends immediately (≤2 chars) before the chosen date phrase — a repost label on another
  list card cannot taint the open posting.

### `src/features/ghostbuster/heuristics.ts`

- `parseDaysAgo()` understands Polish (full + abbreviated units, number-less forms "miesiąc temu" /
  "tydzień temu" / "rok temu", "a week ago") and years (365 d).
- **Age escalation:** past `VERY_STALE_POSTING_DAYS` (90), `stale_posting` fires with weight **45 /
  high** (label "Posted over 90 days ago") instead of the flat 20 / medium.
- `HIGH_APPLICANT_THRESHOLD` 100 → **50**.

### Scoring impact (the reported case)

4 months + 98 applicants + no salary: **8 → 63** (`stale_posting` 45 + `high_applicant_count` 10 +
`no_salary_disclosed` 8) — `high_risk` instead of `clear`. With a repost marker: 88.

## Verification

`npm run typecheck` ✅ · `npm run test:coverage` ✅ (98.87% statements; new cases: Polish/abbreviated
date parsing, list-page date disambiguation, adjacency-gated repost hint, threshold boundaries,
escalation weight/severity) · `npm run build:ext` ✅ · `npx eslint extension/src src/features/ghostbuster` ✅.

## Follow-ups

- `reposted_frequently` "repeated title+company in the user's history" half is still unimplemented
  (needs a DB lookup in the route).
- Applicant counts with thousand separators ("1 000") parse as 1; irrelevant at the current cap but
  worth normalizing if other boards surface big exact counts.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
