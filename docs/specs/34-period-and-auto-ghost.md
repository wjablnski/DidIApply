# Spec 34 — The Period View and Automatic Ghosting

**Status:** 🟢 Approved · **Tier:** 10 · **Phase:** 36
**Migration:** `0018_auto_ghost.sql`
**Depends on:** [10](10-ghosting-detection.md) (silence, amended here), [13](13-application-timeline.md)
(the event log), [24](24-momentum-analytics.md) (the viewer's calendar), [30](30-dates-and-archive.md)
(archive is a view), [33](33-employer-response-signal.md) (`GHOST_DAYS`)

---

## 1. Why

Two requests from the user, both about a board that has been in use for months.

1. **"Show me what I applied to this month."** The board and analytics show every job ever saved.
   After half a year the question "what did I do in December?" has no screen. The default view becomes
   the current month (its 1st to its last day), with any from–to range of days or everything one click
   away.
2. **"After 30 days of silence, move it to Ghosting."** The silence timer has always *suggested*
   `ghosted_likely` and never moved a card ([Spec 10 §5](10-ghosting-detection.md)). The user wants the
   opposite on one lane: an application with no status change for 30 days moves to `ghosted` by itself.

## 2. The period view

### 2.1 What "in the period" means

- **The key is `applied_at`**: the moment of applying, not the moment of capture. A job captured in
  November and applied to in December is a December application.
- **A job never applied to (`applied_at` null) is always visible.** A saved posting is a to-do, not
  history; hiding last month's saved jobs would hide exactly the ones the user still has to act on.
- **Days are the viewer's days**, bucketed with `dayKey` in the `DIA_TZ` zone (Spec 24 §2). 23:30Z on
  30 November is a 1 December application in Warsaw.
- Bounds are inclusive and day-granular (`YYYY-MM-DD`). "This month" is the 1st to the last day of the
  viewer's current month.

### 2.2 Controls and URL

- A **period bar** above the board/analytics tabs: "This month", "All", and two **independent date
  pickers**, *From* and *To*, each a shadcn **Calendar** (`react-day-picker`, single mode, localized
  pl/en, month/year dropdowns) in its own **Popover**. Any day can be picked.
- **Picking one bound never changes the other, except on a conflict**, and then the other bound moves
  to the day just picked, so the user's pick is never overridden: a start after the end pulls the end
  to it (`withStart`), an end before the start pulls the start to it (`withEnd`). A start in 2009 stays
  2009 when the end is then set in 2026.
- In "All" mode the pickers show the whole history (earliest application to today). One control
  drives both tabs, so the two never disagree about which dates they show.
- In the dark theme a hovered day gets a cobalt tint, and the selected day keeps its dark number on
  cobalt (the shadcn default turned it light and unreadable). This is composed through the calendar's
  `DayButton` slot, so the primitive stays pristine.
- Bounds picked in the wrong order are put in order, never rejected.
- A line under the bar states **"Showing N of M jobs"**. Saved jobs are always visible, so a board that
  looks full can still be hiding most of its applications; the count makes that visible.
- The period lives in the URL (`?period=all`, `?from=2026-09-15&to=2026-11-02`) and is synced with
  `history.replaceState`, exactly like the tab (no soft navigation, no history entry). The default (the
  current month) has **no parameters**, so the canonical URL stays bare.
- The URL is **untrusted input**. `resolvePeriod` narrows missing, malformed, repeated or hostile values
  to the default and **never throws**, the same posture as `resolveBoardTab` and `resolveTimeZone`.
- The default is derived from the server's `now` and the resolved zone, never from the clock during
  render, so server and client agree on "this month".

### 2.3 What the period narrows, and what it does not

| Surface | Follows the period? | Why |
| --- | --- | --- |
| Board columns, counts, archived counts | yes | the point of the feature |
| Board summary: total, applied, interviewing, offer, at-risk, gone quiet | yes | they describe the board in view |
| Analytics: insights, funnel, ghost distribution, time metrics, slices | yes | the user asked for both tabs |
| Events behind time metrics | yes, narrowed to jobs in the period | a reply only counts for an application the period contains |
| Momentum: applied today, streak, 14-day chart, weekly target, reach, response shape | **no** | anchored to *today*; a month filter would make "applied today" read 0 on the 1st |
| Drops, positions, every mutation | **no** | they act on the full store, as search already does (Spec 04 §3.5) |
| First-run empty screen | **no** | checks the full store, so an account whose jobs are all outside the period never sees Spec 26's first-run screen |

Thin periods need no special handling: `MIN_SAMPLE` already makes a metric render "—" with its reason.

### 2.4 `/preview`

`/preview` pins the period to **all**, so the a11y gate audits every fixture on every run regardless of
today's date. The bar itself still renders and is audited.

## 3. Automatic ghosting

### 3.1 The rule

**A job that has been in `applied` for `GHOST_DAYS` (30) days with no status change moves to `ghosted`,
once a day.** Only `applied`. `interviewing` keeps Spec 10's suggest-only behaviour: after an interview
silence means something different, and the user decides.

The threshold is **not chosen here**. It is `SILENCE_THRESHOLDS.applied.ghosted_likely` in
[`silence.ts`](../../src/features/jobs/lib/silence.ts), which `GHOST_DAYS` (Spec 33) already mirrors.
SQL cannot import it, so [`auto-ghost.test.ts`](../../src/features/jobs/lib/auto-ghost.test.ts) reads
the migration and fails if the interval drifts.

### 3.2 Mechanism: a database schedule, not a page load

`public.auto_ghost_stale_applications()` runs daily at 03:15 UTC via `pg_cron`. A page-load trigger
was rejected because the move (and its timestamp in the history) would happen only when the user next
visited, so the timeline would claim a card went quiet on the day the user opened the app.

- `security definer`, `search_path = ''`, EXECUTE **revoked** from `public`, `anon`, `authenticated`:
  it writes every user's rows, so no client can call it. Only the scheduler (running as `postgres`)
  does. This is a database-internal writer, not a service-role use (CLAUDE.md §8.5 is unchanged).
- It is a plain `update … set status = 'ghosted'`, so the existing triggers do the rest:
  `touch_status_changed_at` restarts the clock, `record_job_event` writes the history row. A user who
  moves the card back to `applied` gets another 30 days.
- `position` is untouched: the card sorts into the column by its existing effective position.
- **Archived jobs are moved too.** Archiving is a view, not a state (Spec 30 §4), and every metric
  already counts archived jobs.

### 3.3 Saying it was automatic

A move the user did not make must not look like one they did. `job_events.automatic` (default `false`)
is set by `record_job_event` when the transaction carries `dia.auto_ghost = 'on'`, a transaction-local
setting only the writer sets. The timeline shows *"Automatically, after 30 days without a reply"* under
such a move.

### 3.4 What it does not change

- **Metrics.** `→ ghosted` already means "resolved without a response" (Spec 14).
- **The employer signal.** Spec 33's `unanswered` is time-derived only, precisely so a ghosted move
  cannot feed it. An automatic move is the same 30-day fact, so there is no feedback loop.
- **The silence badge.** `ghosted_likely` for `applied` can still show for at most a day before the
  schedule runs.

## 4. Spec 10 amendment

[Spec 10 §5](10-ghosting-detection.md) "Never move a card by itself" now reads: *never, except
`applied → ghosted` at `GHOST_DAYS`, by the daily schedule (Spec 34 §3)*. Its argument (the app cannot
see a phone call) still holds for every other lane; for `applied` the user has decided that 30 days of
silence is the answer they want acted on, and the move is reversible and labelled.

## 5. Definition of done

- [x] `period.ts` pure and tested: real calendar days only (`2026-02-31` rejected), month lengths, viewer-zone boundaries, saved always visible, hostile URL
      values, reversed range, `all`, URL round-trip, history span.
- [x] Board, summary and analytics follow the period; momentum and mutations do not.
- [x] Copy in both catalogs (`dashboard.period.*`, `job.timeline.automatic`).
- [x] Migration `0018`: `job_events.automatic`, the writer, the schedule; drift test for the interval.
- [ ] `0018` applied to production and `cron.job` lists the schedule (operator step, after merge review).
