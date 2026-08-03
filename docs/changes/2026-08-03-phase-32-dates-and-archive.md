# Phase 32 — Dates the user sets, and getting things off the board

**Spec:** [30 — Dates the User Sets, and Getting Things Off the Board](../specs/30-dates-and-archive.md)
**Migration:** `0016_next_action_and_archive.sql` (applied)

## Why

Every date in the product was a date something *happened* — `applied_at`, `status_changed_at`, the
Phase 17 event log — so a user with an interview on Thursday had nowhere to put the one date in their
job search that has a deadline instead of a history. And nothing ever left the board except through an
irreversible `deleteJob`, so after a few months of job-hunting the widest columns are the two a user has
no further use for: `rejected` and `ghosted`.

## The governing decision (Spec 30 §2)

**A date the user sets is not an event that happened, and archiving is not deleting.** One rule, applied
twice.

`job_events` is append-only *history* — it's what Phase 18's response rate, Phase 26's reach funnel and
response-time histogram are computed from. Writing a scheduled interview there would make those metrics
report an interview that hasn't happened yet (Phase 17 already refused to backfill history for the
mirror-image reason). So `next_action_at` is **one nullable `timestamptz` column, not three typed ones**
(`interview_at` / `follow_up_at` / `deadline_at`): the lane (`status`) already implies what kind of date
this is, so a second axis would let a card carry two contradictory dates and need its own rule for which
one wins — exactly the rule "derive it from `status`" already gives for free. [`next-action.ts`](../../src/features/jobs/lib/next-action.ts)
is the pure module: `nextActionKind(status)` maps `saved → deadline`, `applied → follow_up`,
`interviewing → interview`, `offer → decision`, and `null` for every other lane — there is no honest
reading of a date on a `rejected` or `ghosted` job, so the field isn't offered there at all, enforced by
a test that iterates `JOB_STATUSES` (the same "fails on addition" construction Spec 22 §5.4 and Spec 26
established for `/preview`'s fixtures) rather than a `Record` a lookup could silently satisfy with `undefined`.
`daysUntilNextAction` reuses Spec 24's `dayKey` and diffs two day-keys as UTC pseudo-instants of a
calendar date, never real instants — the same trick that keeps a spring-forward day from quietly
becoming a 23-hour "1 day" that rounds to zero. **Overdue earns weight, never a colour** — the
green/amber/red trio is reserved strictly for ghost risk (Spec 07 / CLAUDE.md §8.6), and a date being
late is a fact about the calendar, not a hazard.

For archive, the reason it isn't delete is that **the metrics must still see archived jobs** — a user
who archives forty rejections and watches their response rate move has a dashboard that lies in
proportion to how tidy they are. `groupJobsByStatus` and `countByStatus` in [`board.ts`](../../src/features/jobs/lib/board.ts)
stay **deliberately not archive-aware** — `analytics/stats.ts`'s `pipelineFunnel` calls the same
functions over the same job list, and Spec 30 §4.1 requires archiving to change no metric. Hiding
archived jobs from the visible columns is the board's job, done by filtering the list *before* it
reaches those functions; a colocated test in `board.test.ts` pins that `archivedCountByStatus` counts
what `groupJobsByStatus` still includes. A second test pins that archiving does **not** touch
`status_changed_at` — the update payload in `archiveJob` is `{ archived_at }` only, never `status`,
because Spec 10's silence-timer trigger fires on any `status` write and would reset the clock on a job
the user is simply putting away, not reopening.

## What shipped

- **`next_action_at`** — settable from the job detail dialog wherever `offersNextAction(status)` is
  true; rendered on the card and in the dialog with a relative label ("in 3 days" / "3 days ago" /
  "today") derived in the viewer's timezone (Spec 24's `DIA_TZ`/cookie architecture). `JobUpdate` gained
  the field (the user's own next step is theirs to set regardless of `source` — it isn't extracted from
  the posting, so the "protect published data" reasoning that gates other fields on extracted jobs
  doesn't apply here); `ManualJobUpdate`/`JobCreate`'s `authoredFields` gained it too.
- **`archived_at`** — deliberately **absent** from `JobUpdate`, `ManualJobUpdate` and `JobCreate`: only
  the new `archiveJob`/`restoreJob` Server Actions ([`actions.ts`](../../src/features/jobs/actions.ts))
  may write it, so a card edit can never smuggle a value into it. Both are thin auth-scoped Supabase
  wrappers with no business logic of their own (the same shape as `createJob`/`deleteJob`), so — matching
  this codebase's existing convention (`duplicate-actions.ts`, `timeline-actions.ts` are equally
  untested directly) — they carry no colocated test; the logic they front (`isArchived`,
  `archivedCountByStatus`) is tested in `board.ts`'s own suite.
- **Board UI**: each column filters archived jobs out by default and shows a one-click **reveal** count
  (`archivedCountByStatus`); revealed archived cards render but are **not draggable**, and restore lives
  in the card's ⋮ menu. No confirmation on archive — it's reversible, and asking twice for a reversible
  act trains the user to click through the one that matters (the same reasoning the account-deletion
  panel uses in the opposite direction).
- **Silence panel + "at-risk pursued" insight** exclude archived jobs (Spec 30 §4.2) — these are
  *prompts*, not counts, and a job the user has deliberately archived is not one they want prompted
  about. The board summary's "Total jobs" stat and every analytics figure stay archive-**inclusive**
  (Spec 30 §4.1) — confirmed by a test that archiving a long-silent job drops it from "Gone quiet" while
  "Total jobs" still reads 1.
- **Export**: `next_action_at` and `archived_at` joined `JOBS_CSV_COLUMNS` and the JSON document — a
  user's own scheduled date and archive state are their data, and an Art. 15/20 copy that dropped them
  would be quietly incomplete, the same GDPR regression Phase 26 flagged for `weekly_application_target`.
- **`/preview` fixtures**: an upcoming `next_action_at`, an overdue one, and an archived job, plus three
  new enforcing tests in `mock-jobs.test.ts` (upcoming, overdue, archived-present) matching the file's
  own "fail on addition" design; `inflateJobs`'s synthetic copies null both fields so a large `?rows=N`
  board doesn't fabricate a flood of archived or dated filler cards.
- **i18n**: new copy in both `en.json` and `pl.json` — next-action labels/relative phrasing, the archive
  action, the reveal-count affordance, restore.

## Deliberately not built

No email, no cron, no vendor — this is explicitly **not** [Spec 15](../specs/15-follow-up-reminders.md),
which is still blocked on the email-provider decision. No reminder notifications; the date is a fact
the board and dialog render, nothing pushes it at the user.

## Verified

typecheck ✅, `eslint .` ✅, `test:coverage` ✅ (1307 tests, 98.95% statements / 95.03% branches),
`build` ✅, migration `0016` applied (confirmed via `supabase migration list`).

**Nothing to do outside the repo.**
