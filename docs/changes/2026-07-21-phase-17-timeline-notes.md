# Phase 17 — Application timeline & notes

**Date:** 2026-07-21
**Spec:** [Spec 13 — Application Timeline & Notes](../specs/13-application-timeline.md)
**Backlog item:** [2.2](../backlog.md) — first of Tier 2
**Migration:** `0009_timeline_and_notes.sql` — **applied**

---

## What changed and why

Two gaps of the same shape:

- **Nothing was recorded.** A recruiter calls, an interview is set for Thursday, a rejection arrives
  with a reason — none of it had anywhere to go. `description` was doing double duty as notes, which
  conflates *what the posting said* with *what happened to me*.
- **Status changes were thrown away.** Every move already *is* an event. The app wrote the new status,
  overwrote `status_changed_at`, and forgot the previous one had existed.

## Why this went first, ahead of the analytics it was queued behind

The backlog listed time-based analytics (2.1) before this. Re-reading it before starting Tier 2 — as
the file instructs — showed that ordering could not work.

`status_changed_at` records only the **current** lane's entry time. For a job that went
`applied → interviewing → offer` it holds the moment it reached *offer*, so "time to first response"
computed from it would be **wrong for exactly the applications that went well**. Plausible and wrong
is worse than absent, so the event log lands first and [Spec 14](../specs/14-time-analytics.md) is
written against it.

## Two tables, not one

Rejected: a single table with an optional note body. A **note** is edited and deleted by its author; an
**event** is an immutable fact about what happened. Merging them forces a choice between mutable
history and uneditable notes, and both are wrong.

`job_events` has **no insert, update or delete policy** — it is select-only to every client. An
editable log is not a log.

## History is written by a trigger

The same decision as [migration 0007](../../supabase/migrations/0007_status_changed_at_trigger.sql),
for the same reason and now with precedent: there is more than one writer — the dashboard's Server
Actions, the extension's insert through `/api/parse-job`, manual entry, and any hand-written SQL fix.
An invariant that must hold for all of them belongs where all of them go through.

The trigger is `security definer` precisely because clients have no insert policy: it is the only
writer **by construction**, not by convention.

It also emits an `applied` event when a job is *created* already in `applied` — that path never
produces an `UPDATE`, so without it the application moment would be missing from the history Spec 14
measures against.

## No backfill, on purpose

Rows that already exist get **no history**. The timeline starts today, and the UI says so. Inventing
plausible past events would poison exactly the metrics the next phase is about, and a fabricated
median is worse than an honest "—".

## Details worth keeping

- **Newest first.** The timeline lives in a dialog someone opened to find out *what just happened*;
  making them scroll past the application to reach the latest call would be backwards.
- **The sort is total.** `created` and `applied` for a job captured straight into `applied` are written
  by one trigger in one statement, so they genuinely share a timestamp. Ties break on `id`, otherwise
  the list flickers between renders.
- **Events render from their type, never from stored text.** History outlives the copy describing it —
  this is the mistake the ghost reasons made, storing English labels that stayed English in the Polish
  UI until Phase 11 had to retrofit codes.
- **The UI offers no affordance the database will refuse:** notes get edit/delete controls, events do
  not.
- **Loaded when the dialog opens**, not with the board — fetching every card's history to show one
  would be a query per job for data nobody is looking at.
- **Relative dates use the server-provided `now`** (Spec 10 §7), so they cannot desync hydration.
- The load is **cancelled on unmount**: closing the dialog or picking another job before the fetch
  resolves would otherwise render one job's history under another's title.

## Verification

- `npm run typecheck`, `npm run lint`, `npm run build` — pass
- `npm run test:coverage` — **592 tests**, 99.01% statements (gate 85%)
- **e2e: 24/24 green**, including the detail dialog through the axe gate
- Migration applied; `db:push --dry-run` reports the remote up to date

## Still open

- **`/preview` shows an empty timeline.** It has no session, so `loadTimeline` returns "not
  authenticated" and the panel renders its composer with no entries. The a11y gate therefore audits the
  note composer but **not** a populated timeline. Populating it needs mock events threaded through the
  preview shell — worth doing when Spec 14 lands and needs the same fixtures.
- **The trigger has no automated test.** Verified by construction and a clean migration, like `0007`;
  database triggers remain outside the unit gate.
