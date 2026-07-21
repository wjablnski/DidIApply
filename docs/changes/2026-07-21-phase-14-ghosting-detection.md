# Phase 14 — Ghosting detection (the silence timer)

**Date:** 2026-07-21
**Spec:** [Spec 10 — Ghosting Detection](../specs/10-ghosting-detection.md)
**Backlog item:** [1.1](../backlog.md)
**Migrations:** `0006_status_changed_at.sql`, `0007_status_changed_at_trigger.sql` — **both applied**

---

## What changed and why

The product is called a **Ghosting Detector** and detected exactly one kind of ghost: a **fake
posting**. It said nothing about the kind every job seeker actually lives through — you applied, and
nobody ever replied. `ghosted` was a Kanban lane the user dragged cards into by hand, from memory.

The board now answers *"who has stopped talking to me?"* on its own.

## Two different ghosts, kept apart

The most important boundary in this phase. `ghost_score` asks whether a **posting** is fake; it is
computed once at capture from posting signals and stored with an auditable list of reasons. The
silence stage asks whether the **user's application** has gone unanswered.

They are shown next to each other on every card and share **nothing**. Folding a moving, user-specific
value into `ghost_score` would make the stored number disagree with its own stored reasons.

## Derived, never stored

The stage is a pure function of `(status, status_changed_at, now)`, computed at render.

A stored `silence_stage` column updated nightly was rejected: it is **wrong between runs** (a card
crosses 21 days at 03:00 and the UI lies until the job fires), it needs a **scheduler** — new
infrastructure, new failure mode — to maintain a value already implied by data we have, and it can
**disagree with its own timestamp**. A derived value cannot drift.

## `status_changed_at`, and why neither existing timestamp worked

The clock measures *how long the card has sat in its current lane*.

- **`applied_at`** is deliberately stamped once, on the first transition into `applied`, and never
  moves. Using it would report **weeks of silence the day after a successful interview**.
- **`updated_at`** moves on *any* edit, so fixing a typo in a title would silently reset the ghost
  clock.

So the two timestamps now have crisply separate jobs: `applied_at` = *when you applied* (historical,
feeds the analytics still to come), `status_changed_at` = *how long you have been waiting here*.

### The invariant lives in the database

A `BEFORE UPDATE` trigger bumps the column **only when `status` actually changes**. App-level bumping
was rejected on two concrete grounds:

1. `updateJobStatus` also fires for a **same-column reorder**. Bumping unconditionally there would mean
   a 40-day-silent application looked freshly submitted **because the user tidied their board**.
2. There is **more than one writer** — this action, the extension's insert, manual entry (Spec 11), and
   any hand-written SQL fix. An invariant that must hold for all of them belongs where all of them go.

The client store mirrors the same rule optimistically, and a **failed move restores the previous
timestamp** rather than stamping a new one, so a rollback leaves no trace on the clock.

## It never moves a card by itself

Reaching 30+ days does **not** change a job's status. An employer who replied by phone, a process
paused over the holidays, a recruiter on leave — none of it is visible from here, and a card that
relocated itself while the user was not looking is indistinguishable from data loss. The dialog offers
**"Move to Ghosted"** at `ghosted_likely`: the prompt, not the capability. The ⋮ menu could always do
the move.

## Thresholds are asymmetric

| Stage | `applied` | `interviewing` |
| --- | --- | --- |
| `quiet` | 14 d | 7 d |
| `stale` | 21 d | 14 d |
| `ghosted_likely` | 30 d | 21 d |

Before any response, two weeks of silence is ordinary — pipelines are slow and recruiters batch. After
an interview the employer has an active process and a candidate they have met, so a week of nothing is
already a signal. Nothing is shown below `quiet`: a marker on a three-day-old application would only
teach users to ignore the marker.

## The `now` problem

`now` is a **parameter**, never a clock read inside the logic — which is also what makes every
threshold boundary testable without mocking time.

The value comes from [`requestNow()`](../../src/lib/now.ts), a `React.cache()`d reading taken in the
**server render**. Two bugs that avoids: React's compiler rejects `Date.now()` during render as impure
(it did, in lint, on the first attempt), and reading the clock client-side would give a different value
than the server rendered with — a hydration mismatch, the same class of bug as the dnd-kit id clash in
Phase 12. `cache()` gives one instant per request, shared by every component in the pass.

## Surfaces

- **Job card** — compact day count in `tabular-nums`. **No tooltip**, for the reason Phase 11 removed
  the ghost tooltip: the card is a drag surface, so a hover panel fires mid-drag and covers the target
  columns.
- **Detail dialog** — the full sentence, what the stage means, and the "Move to Ghosted" action.
- **Board summary** and **Analytics Insights** — counts, so the signal survives a scrolled or filtered
  board.

Colour follows [Spec 07](../specs/07-design-system.md) rather than bending it: the semantic trio is
reserved for ghost risk, and silence **is** ghost risk, so `stale`/`ghosted_likely` wear `caution`/`risk`
by the rule. `quiet` stays neutral — information, not alarm.

## Polish plurals

Polish has three plural forms and the form recurs by the **last digit**: *1 dzień*, *2–4 dni*, *5+ dni*,
then *22 dni* but *25 dni*. Every day count goes through ICU `plural` with `one`/`few`/`many`, and
[`silence-plurals.test.ts`](../../src/i18n/messages/silence-plurals.test.ts) asserts the catalog
strings directly at each boundary — the risk here is the message, not the rendering.

## Files

| File | Change |
| --- | --- |
| `supabase/migrations/0006_status_changed_at.sql` | New column + idempotent backfill from `coalesce(applied_at, created_at)` + index |
| `supabase/migrations/0007_status_changed_at_trigger.sql` | `BEFORE UPDATE` trigger enforcing the invariant |
| `src/features/jobs/lib/silence.ts` (+ test) | All the judgement: thresholds, stages, day counting |
| `src/lib/now.ts` | Request-cached server clock reading |
| `src/features/jobs/components/silence-badge.tsx` (+ test) | Card marker |
| `src/features/jobs/components/silence-panel.tsx` | Dialog explanation + "Move to Ghosted" |
| `src/i18n/messages/{pl,en}.json` (+ plural test) | `job.silence.*` |
| `board-context` · `dashboard-shell` · `board-store` | `now` threading; optimistic clock mirroring + rollback |
| `board-summary` · `analytics-panel` · `job-card` · `job-detail-dialog` | Surfaces |
| `src/app/preview/mock-jobs.ts` | Relative-dated mocks covering `active` / `quiet` / `stale` / `ghosted_likely` |

## Verification

- `npm run typecheck`, `npm run lint`, `npm run build` — pass
- `npm run test:coverage` — **489 tests**, 98.8% statements (gate is 85%)
- Migrations applied to the linked project; `db:push --dry-run` reports the remote up to date
- **The a11y e2e gate was not run locally** — a dev server was occupying `:3000` and Playwright's
  `reuseExistingServer` would have audited stale code (the trap that produced four phantom contrast
  failures in Phase 11). CI runs it on a clean build. `/preview` was updated in step, so the new
  markers are inside the gate's reach.

## Still open

- No automated test drives the **trigger** itself — it is verified by construction and by the migration
  applying cleanly, not by an integration test. Server Actions and the DB stay outside the unit gate.
- The `quiet` → `stale` → `ghosted_likely` thresholds are **judgement, not data**. Once backlog 2.1
  lands real time-to-response numbers, they should be revisited against what employers actually do.
