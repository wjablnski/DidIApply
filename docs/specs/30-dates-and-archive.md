# Spec 30 — Dates the User Sets, and Getting Things Off the Board

- **Status:** 🟢 Approved — implementation is Phase 32
- **Phase:** 32 (Tier 8, items 8.7–8.8)
- **Backlog items:** [8.7, 8.8](../backlog.md#tier-8--the-things-no-spec-was-ever-written-for)
- **Depends on:** [Spec 13](13-application-timeline.md) (the event log this must **not** be written into), [Spec 24](24-momentum-analytics.md) (`DIA_TZ`, `dayKey`, `now`-injection — reused wholesale)
- **Related:** [Spec 10](10-ghosting-detection.md) (`status_changed_at` — the clock archiving must not reset), [Spec 14](14-time-analytics.md) + [Spec 24](24-momentum-analytics.md) (the metrics archived jobs must still be counted in), [Spec 19](19-data-rights.md) (a new column is the user's data and joins the export), [Spec 15](15-follow-up-reminders.md) (**this is not that**)

---

## 1. Goal

Every date in the product is a date something *happened*. There is nowhere to put a date something
*will* happen, and nowhere for a job to go when it is over.

> **No user-settable dates.** `jobs` carries `created_at`, `posted_at`, `status_changed_at`,
> `valid_through` — all observed or derived. A user with an interview on Thursday has no field for it;
> the product that organises their job search cannot hold the one date in it that has a deadline.

> **Nothing ever leaves the board.** The only way to remove a card is `deleteJob`, which is
> irreversible and cascades the Phase 17 timeline (Phase 27b added a confirmation dialog for exactly
> that reason). So a Rejected column accumulates every rejection forever: after six months the board's
> two widest columns are the two the user has no further use for, and there is no third option between
> *look at it forever* and *destroy it*.

| Item | Deliverable |
| --- | --- |
| 8.7 | One nullable `next_action_at` on `jobs`, surfaced on the card and in the detail dialog, with a lane-derived label |
| 8.8 | `archived_at` — archiving hides a job from the board **without** removing it from the metrics |

Migration **`0016`** adds both columns.

---

## 2. The one decision this spec hangs off: **a date the user sets is not an event that happened, and archiving is not deleting**

Both halves are one rule seen twice: **do not let a bookkeeping act contaminate the record.**

**For dates:** the obvious home for "interview on Thursday" is `job_events`, and it is wrong.
[Spec 13](13-application-timeline.md) made that table **append-only history** — it is what Phase 18's
response rate, Phase 26's reach funnel and the response-time histogram are computed from. A scheduled
interview is a future *intention*: writing it as an event would make the funnel report an interview
that has not happened, the response rate count a reply nobody sent, and a cancelled interview would
require deleting from an append-only log. Phase 17 refused to backfill history for this exact reason;
inventing it in the future direction is the same mistake with the sign flipped.

**For archiving:** the reason archive is not delete is that **the metrics must still see archived
jobs**. A user who archives forty rejections and watches their response rate change has been handed a
dashboard that lies in proportion to how tidy they are. Archiving is a **view** — a board filter and
nothing more.

---

## 3. Next action (8.7)

### 3.1 One column, not three

`next_action_at timestamptz null` on `jobs`. Rejected: three typed columns
(`interview_at` / `follow_up_at` / `deadline_at`), because the **lane already implies the kind**. A job
in `interviewing` with a date has an interview; a job in `applied` with a date has a follow-up; a job in
`saved` with a date has an application deadline. Three columns would let a card carry two contradictory
dates and would need a rule for which one the card shows — a rule that is exactly "the one the lane
implies", i.e. the thing the single column encodes for free.

The label is therefore **derived from `status`**, in a pure, colocated-tested function. It is a
presentation decision with real cases (what does a date on a `rejected` job mean? — nothing; the field
is not offered there), and a tested function is where a decision like that stays visible.

### 3.2 Time handling is Spec 24's, unchanged

- Day comparisons use `DIA_TZ` + `dayKey` from [`timezone.ts`](../../src/lib/timezone.ts). "Tomorrow"
  is a fact about the viewer; a UTC host would tell a Warsaw user their Thursday interview is on
  Friday.
- `now` is **injected** into every pure function; no `new Date()` or `Date.now()` **during render**
  (§8.3 — the lint rule is the only thing that catches it, `tsc` and `build` do not).
- The input is a date, not a datetime, in the first cut: a day is the resolution the product can act on
  honestly, and a time zone applied to a wall-clock time the user typed is a second class of bug.

### 3.3 Surfaces

- **The card** shows the date only when it is set — *today*, *tomorrow*, *in 3 days*, *3 days ago* —
  relative, because relative is the reading the user does. `font-mono tabular-nums` for the figure
  (§8.6).
- **The detail dialog** owns setting and clearing it. Clearing must be a first-class action: a date
  that can be set and not unset is a card that nags forever.
- **Overdue is not red.** §8.6 reserves green/amber/red strictly for ghost risk, and `destructive` is
  for destructive controls. A date in the past earns **weight** — emphasis and a "3 days ago" reading —
  the same treatment Phase 23's operator dashboard gave a failure spike.
- **The board does not reorder by it.** `position` is append-only (Phase 12) and a date-driven sort
  would move cards under the user without a drag. A date is information on a card, not an ordering.

### 3.4 What this is not

It is **not** [Spec 15](15-follow-up-reminders.md). No email, no digest, no cron, no consent, no
vendor — Spec 15 stays blocked on the email-provider decision and this phase must not quietly ship a
third of it. This is a date on a row, rendered when the user opens the app. If Spec 15 later ships,
`next_action_at` is the obvious input to it, and that is a reason to name the column well, not a reason
to build the notifier now.

### 3.5 The column joins the export

`ExportProfile`/the jobs export gain the field. Phase 26 learned this as an asserted test: a preference
or a date stored on the user's row **is the user's data**, and an Art. 15 copy that silently drops a new
column is the GDPR regression that ships because nobody thought about the export while adding a column.
A test asserts it.

---

## 4. Archive (8.8)

### 4.1 The column and the rule

`archived_at timestamptz null`. Set on archive, `null` on restore. Both are Server Actions on the
user's own session client; RLS is the scope, no `user_id` is ever passed (§8.5).

**The rule, and the test that pins it: analytics include archived jobs.** Every figure in Spec 14, Spec
18 and Spec 24 is computed over the store, and the store still holds archived rows. A test asserts that
archiving a job changes **no** metric — that is the whole difference between archive and delete, and it
is one careless `.filter()` away from being untrue.

### 4.2 Archiving must not touch `status_changed_at`

[Spec 10](10-ghosting-detection.md)'s silence timer derives its stage from `status_changed_at`, and a DB
trigger (`touch_status_changed_at`) protects that column's meaning. An archive `update` must not be
written in a way that touches it — otherwise putting an old application away **resets its silence
clock**, and a restore would show a nine-month-old application as freshly moved. A test pins it.

Related: the **silence panel and the "at-risk pursued" insight exclude archived jobs.** Those surfaces
exist to prompt action; a job the user has deliberately put away is not one they want to be prompted
about. This is the one place where archived rows are filtered, and it is filtered from a *prompt*, never
from a *count*.

### 4.3 The board

- Archived jobs are hidden from every column.
- **The count is visible**, per column or per board — *"3 archived"* with a one-click reveal. Hidden
  rows with no indication that they exist is how a user concludes the app lost their data.
- Revealing renders them visibly de-emphasised and **not draggable**: a card that is out of the pipeline
  should not be movable within it. The ⋮ menu offers **restore**, and restore is the action that makes
  it draggable again.
- Archive lives in the ⋮ menu, above delete, and — unlike delete — **needs no confirmation dialog**,
  because it is reversible. Phase 27b's dialog exists for irreversibility; asking twice for a reversible
  act trains the user to click through the one that matters.
- Bulk archive of a whole column is **out of scope** (§5), but the empty-column and count states must
  not assume a column is either all-archived or none.

### 4.4 The fetch stays complete

Spec 23's board read stays as it is: one paged, ordered, `description`-less query fetching **all** the
user's jobs, archived included, because analytics is computed client-side over the store and excluding
them would break §4.1 at the source. The trigger for revisiting that is stated plainly and is the same
one Spec 23 already wrote down: *the moment aggregation moves to the server*, at which point archived
rows become a `where` clause and this section becomes wrong. Until then, the archive filter is a view
over a complete store.

---

## 5. Testing

- **The label function** — every `JobStatus` maps to a label or to "no date offered"; exhaustive over
  the exported enum array, so a new status fails a unit test (Spec 22 §5.4's construction).
- **Relative-date formatting** — `now`-injected: today, tomorrow, in N days, N days ago, and the
  DST-adjacent case Spec 24 pinned (stepping a *key*, never a timestamp by 86 400 000 ms).
- **Archiving changes no metric** — the §4.1 assertion, over response rate, funnel, reach and streak.
- **Archiving does not touch `status_changed_at`** — §4.2.
- **The silence panel excludes archived** — and the counts do not.
- **Export includes both new columns** — §3.5.
- **Migration** — `0016` applies via `npm run db:push -- --dry-run` first; both columns nullable, so
  every existing row is valid without a backfill.
- **`/preview`** — a fixture with `next_action_at` set (one overdue, one upcoming) and one archived job,
  so the a11y gate audits the badge and the archived-count row. Spec 22 §5.4's fixture guard means a new
  required column would fail a unit test until covered; nullable columns will not, so these fixtures are
  added deliberately.

---

## 6. Out of scope (deliberately)

- **Reminders, email, digests, cron** — [Spec 15](15-follow-up-reminders.md), still blocked (§3.4).
- **Calendar export (`.ics`) or calendar integration.** A vendor-and-OAuth-shaped decision for a
  one-date-per-job feature.
- **Multiple or recurring dates per job**, and a task list. `next_action_at` is *the next* action.
- **A time of day** (§3.2).
- **Auto-archiving** on `rejected`, or after N days. The product does not move cards by itself (Spec
  10's rule) and archiving is the user's judgment about their own job search.
- **Bulk archive** and an archive-only view/page. The count-plus-reveal is the smallest thing that makes
  archived rows discoverable; a dedicated view is a second board to keep audited.

---

## 7. Definition of done

- [ ] Migration `0016` adds nullable `next_action_at` and `archived_at`; dry-run first, then applied.
- [ ] Zod: both columns on `JobFields`; `next_action_at` writable by the user, `archived_at` never set
      from a client payload — only by its own Server Actions.
- [ ] A pure, tested label function derived from `status`; the field is not offered where it means
      nothing.
- [ ] Card badge + detail-dialog set/clear; relative reading; **not** coloured; no reordering.
- [ ] Archive / restore Server Actions, RLS-scoped, `status_changed_at` untouched (tested).
- [ ] Archived rows hidden from columns, **counted visibly**, revealable, not draggable, restorable.
- [ ] Silence prompts exclude archived; **no metric** changes when a job is archived (tested).
- [ ] Both columns in the data export (tested).
- [ ] Copy in both catalogs with parity; Polish reads as the default.
- [ ] `/preview` fixtures cover an overdue date, an upcoming date and an archived job; a11y gate green.
- [ ] Gate green: typecheck · lint · `test:coverage` ≥85% · build.
