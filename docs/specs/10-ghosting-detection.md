# Spec 10 — Ghosting Detection (the silence timer)

**Status:** 🔵 Implemented (Phase 14 — migrations `0006` + `0007` applied)
**Phase:** 14
**Backlog item:** [1.1](../backlog.md#tier-1--the-products-own-promise-is-half-delivered)
**Related:** [Spec 02 §5](02-api-parse-job.md) (ghost score — a *different* thing, see §3), [Spec 04](04-dashboard-ui-ux.md) (board), [Spec 01](01-database-schema.md) (schema)

---

## 1. Goal

Tell the user **when an application has gone silent**, and how silent.

The product is a *Ghosting Detector*. Today it detects exactly one kind of ghost — a **fake posting**
— and says nothing about the kind every job seeker actually lives through: you applied, and nobody
ever replied. `ghosted` is a Kanban lane the user drags cards into by hand, from memory.

After this phase, the board answers "who has stopped talking to me?" without the user tracking dates
in their head.

### Out of scope

- **Automatically moving cards.** See §5 — this is a deliberate product decision, not an omission.
- **Notifying the user** (email/push). That is backlog 2.3 and needs a transport and a scheduler.
- **Time-based analytics** (response rate, time-to-reply). Backlog 2.1, built on the same timestamps.

---

## 2. What exists today

| Fact | Consequence |
| --- | --- |
| `applied_at` is stamped on the **first** transition into `applied`, idempotently (`.is('applied_at', null)`), and by the extension at capture | The "when did I apply" moment is recorded correctly and stably |
| `jobs_user_applied_at_idx` is a partial index built for "applied and awaiting a reply" | **No query uses it** |
| [`job-detail-dialog.tsx`](../src/features/jobs/components/job-detail-dialog.tsx) renders `applied_at` as a formatted date | The timestamp is *displayed*, never *reasoned about* |
| `ghost_score` / `ghost_reasons` describe the **posting** | Nothing describes the **application** |

So the raw material is present and honest. What is missing is elapsed-time reasoning on top of it.

---

## 3. Two different ghosts — keep them apart

This is the single most important boundary in this spec.

| | **Ghost score** (Spec 02) | **Silence stage** (this spec) |
| --- | --- | --- |
| Question | Is this posting fake / stale? | Has this employer stopped replying to *me*? |
| Subject | The job posting | The user's application |
| Computed | Once, at capture, server-side | Continuously, derived from timestamps |
| Stored | Yes — `ghost_score`, `ghost_reasons` | **No** — see §4 |
| Auditable | Yes, a fixed list of weighted reasons | N/A, it is a pure function of two dates |

**The silence stage must never feed `ghost_score`.** That score is an auditable sum of posting
signals captured at a point in time; folding a moving, user-specific value into it would make the
stored number disagree with its own stored reasons. They are shown near each other in the UI and
computed entirely independently.

---

## 4. Model: derived, never stored

**Decision: the silence stage is a pure function of `(status, status_changed_at, now)`, computed at
render. Nothing about it is persisted.**

Rejected alternative — a stored `silence_stage` column updated by a nightly cron:

- It is **wrong between runs**. A card crosses the 21-day line at 03:00 and the UI lies until the job
  fires.
- It needs a **scheduler**, which is a new piece of infrastructure and a new failure mode, to maintain
  a value that is already implied by data we have.
- It can **disagree with its own timestamp**, and then which one is the truth?

A derived value cannot drift, needs no infrastructure, and is trivially unit-testable. The cost is
recomputing a subtraction per card per render, which is free.

### 4.1 New column: `status_changed_at`

The clock measures **how long the card has sat in its current lane**. `applied_at` cannot answer that:
it is deliberately stamped once and never moved, so a card that went `applied → interviewing` would
report weeks of "silence" the day after a successful interview.

`updated_at` cannot answer it either — it moves on *any* edit, so fixing a typo in a title would
silently reset the ghost clock.

Hence one new column (migration `0006_status_changed_at.sql`):

```sql
alter table public.jobs
  add column if not exists status_changed_at timestamptz not null default now();

-- Backfill: the best evidence we have of when a row entered its current lane.
-- The DEFAULT would restart every clock at migration time and claim a year-old
-- application had just been submitted. The predicate makes this idempotent.
update public.jobs
   set status_changed_at = coalesce(applied_at, created_at)
 where status_changed_at > coalesce(applied_at, created_at);
```

The two columns now have crisply separate jobs, and neither can be substituted for the other:

- **`applied_at`** — *when you applied*. Stable, idempotent, historical. Feeds analytics (backlog 2.1).
- **`status_changed_at`** — *how long you have been in this lane*. Moves on every status change, and
  **only** on a status change. Feeds the silence clock.

### 4.1a The invariant lives in the database

A `BEFORE UPDATE` trigger (migration `0007_status_changed_at_trigger.sql`) bumps the column **only when
`status` actually changes**, in the same statement that changes it — so the two can never disagree.

App-level bumping was rejected for two concrete reasons:

- **`updateJobStatus` also fires for a same-column reorder.** Dragging a card to the bottom of the lane
  it is already in writes `status` unchanged. Bumping unconditionally there would reset the clock, so a
  40-day-old silent application would look freshly submitted **because the user tidied their board**.
  Doing it conditionally from app code costs an extra round trip and still only covers one writer.
- **There is more than one writer** — this action, the extension's insert through `/api/parse-job`,
  manual entry ([Spec 11](11-manual-job-entry.md)), and any hand-written SQL fix. An invariant that
  must hold for all of them belongs where all of them go through.

### 4.2 Which lanes have a clock

A clock only runs where the user is **waiting for someone else**:

| Status | Clock | Why |
| --- | --- | --- |
| `saved` | ✗ | Not applied — nobody owes a reply |
| `applied` | ✓ | Waiting for a first response |
| `interviewing` | ✓ | Waiting after contact was made |
| `offer` · `rejected` · `ghosted` | ✗ | Terminal — an answer arrived (or was accepted as absent) |

### 4.3 Elapsed days, not calendar days

Days are `floor((now − status_changed_at) / 86_400_000)` — whole elapsed 24-hour periods, computed on
UTC instants. Calendar-day arithmetic would report "1 day of silence" for an application submitted two
hours ago that happened to cross midnight, and would drag DST and the user's timezone into a number
that should not depend on either.

---

## 5. Never move a card by itself

> **Amended by [Spec 34 §3](34-period-and-auto-ghost.md) (Phase 36):** one exception. A job silent in
> `applied` for `GHOST_DAYS` (30) days is moved to `ghosted` by a daily database schedule, at the
> user's request. The move is labelled *automatic* in the timeline and is reversible. Every other lane,
> including `interviewing`, still only suggests.

**Decision: reaching any stage — including 30+ days — never changes a job's `status`. The app
suggests; the user decides.**

This is the board the user trusts to reflect reality. An employer who replies by phone, a process
paused for the holidays, a recruiter on leave — the app cannot see any of it, and a card that silently
relocated itself while the user was not looking is a bug they cannot distinguish from data loss.

What the app does instead: shows the silence plainly, and puts **"Move to Ghosted"** one click away in
the detail dialog once the stage is `ghosted_likely`. The ⋮ menu already offers every status move; this
adds the *prompt*, not the capability.

---

## 6. Stages and thresholds

```ts
type SilenceStage = 'active' | 'quiet' | 'stale' | 'ghosted_likely';
```

| Stage | `applied` | `interviewing` | Treatment |
| --- | --- | --- | --- |
| `active` | 0–13 d | 0–6 d | Nothing shown — normal waiting |
| `quiet` | 14–20 d | 7–13 d | Neutral day-count on the card |
| `stale` | 21–29 d | 14–20 d | `caution` token, suggest a follow-up |
| `ghosted_likely` | 30 d+ | 21 d+ | `risk` token, offer "Move to Ghosted" |

**Why `interviewing` is impatient.** Before any response, two weeks of silence is ordinary — pipelines
are slow and recruiters batch. After an interview the employer has an active process and a candidate
they have met; a week of nothing is already a signal. The asymmetry is the point.

Thresholds live in **one exported table** in the rules module, not scattered as literals, so tuning
them later is a one-line change with tests attached.

---

## 7. The `now` problem (hydration)

`now` is **passed in, never read inside the logic**. The pure functions take it as a parameter, and the
value originates in the **server render** and flows down as a prop.

Calling `Date.now()` during render would produce a different value on the server than on the client and
desynchronise hydration — the same class of bug as the dnd-kit id mismatch in Phase 12. Injecting it
also makes every threshold boundary testable without mocking the clock.

The board already re-fetches on an interval ([`auto-refresh.tsx`](../src/features/jobs/components/auto-refresh.tsx)),
so the server-provided `now` advances on its own. A day counter does not need second-level freshness.

---

## 8. Surfaces

1. **Job card** — a compact silence marker (icon + `font-mono tabular-nums` day count) shown only at
   `quiet` and above, so a healthy board stays quiet. It must not become a second drag-blocking hover
   target: **static text, no tooltip** (Phase 11 removed the ghost tooltip from cards for exactly this
   reason).
2. **Job detail dialog** — the full sentence ("No reply for 34 days since you applied"), the threshold
   that was crossed, and the **"Move to Ghosted"** action at `ghosted_likely`.
3. **Board summary** ([`board-summary.tsx`](../src/features/jobs/components/board-summary.tsx)) — a
   count of applications that have gone quiet, so the signal survives a collapsed/scrolled board.
4. **Analytics Insights** — "N applications ghosted in practice", alongside the existing at-risk and
   salary-coverage insights.

---

## 9. Colour

The semantic trio (`good` / `caution` / `risk`) is reserved for **ghost risk** by
[Spec 07](07-design-system.md). Silence *is* ghost risk — the most literal form of it — so `stale` and
`ghosted_likely` correctly wear `caution` and `risk`. This is a use of the rule, not an exception to it.

`quiet` stays neutral (`text-muted-foreground`): it is information, not alarm.

---

## 10. i18n

New `job.silence.*` keys in both catalogs, Polish and English.

**Polish plurals are the trap.** Polish has three plural forms — *1 dzień*, *2–4 dni*, *5+ dni* — and
the form recurs by the last digit (*22 dni*, but *25 dni*). Day counts must go through ICU
`plural` with `one` / `few` / `many` / `other` categories, never string concatenation. English needs
only `one` / `other`, which is exactly why hand-rolling it in English and "adding Polish later" would
produce something that reads as broken to the default audience.

---

## 11. Testing

Per [Spec 05](05-testing-strategy.md), all logic ships colocated and tested under the ≥85% gate.

- `silence.ts` is **pure** — `(status, status_changed_at, now)` in, stage/day-count out.
- **Boundary tests at every threshold**, on both sides: 13 d vs 14 d, 20 d vs 21 d, 29 d vs 30 d for
  `applied`, and 6/7, 13/14, 20/21 for `interviewing`. Off-by-one is the only real bug this module can
  have, so it is the thing the tests are actually for.
- Non-waiting statuses return "no clock" for every elapsed time, including absurd ones.
- A malformed or missing `status_changed_at` degrades to "no clock" — never a throw, never `NaN` days.
- Component tests assert that an `active` card renders **no** marker (a silence indicator on a
  three-day-old application would train users to ignore it).

---

## 12. Definition of done

- [ ] Migration `0006_status_changed_at.sql` written **and applied** to the linked project
- [ ] Trigger `0007_status_changed_at_trigger.sql` bumps the column only on a real status change
- [ ] `silence.ts` + full boundary tests; thresholds in one exported table
- [ ] Card marker, dialog explanation + "Move to Ghosted", board-summary count, analytics insight
- [ ] `job.silence.*` in `pl.json` and `en.json`, ICU plurals verified in Polish
- [ ] `/preview` updated in step ([Spec 05 §6](05-testing-strategy.md)) so the a11y gate covers the new UI
- [ ] `npm run typecheck`, `npm run test:coverage`, `npm run build` green
