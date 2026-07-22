# Phase 18 — Time-based analytics

**Date:** 2026-07-22
**Spec:** [Spec 14 — Time-based Analytics](../specs/14-time-analytics.md)
**Backlog item:** [2.1](../backlog.md) — closes the buildable half of Tier 2
**Migration:** none — every number here is derived from Phase 17's `job_events`

---

## What changed and why

The dashboard could say what the *postings* looked like (ghost score, band distribution, top
reasons) and where cards *currently sit* (the funnel). It could not answer the question a job seeker
actually asks after two months of applying:

> **Is anybody replying to me, how long do they take, and am I applying enough?**

Phase 18 answers it. The Insights card gains a **timing block** — response rate, pending,
median time to first response (with p75), and applications per week — plus a **slices** block that
breaks the response rate down by work mode, seniority and source.

## Everything is derived from the event log, nothing new is stored

[`src/features/analytics/time-stats.ts`](../../src/features/analytics/time-stats.ts) is pure and
takes `now` as a parameter, exactly like [`lib/silence.ts`](../../src/features/jobs/lib/silence.ts)
(Spec 10 §7): a metric that read `Date.now()` during render would differ between server and client
and desync hydration, and one that reached for I/O could not be tested against the fixtures
Spec 14 §8 enumerates.

It reads `job_events`, **not** `status_changed_at` — the reason Phase 17 was reordered ahead of this
one. `status_changed_at` holds only the *current* lane's entry time, so a time-to-first-response
computed from it is wrong for exactly the applications that went well.

The dashboard loads the user's events once alongside the jobs
([`dashboard/page.tsx`](../../src/app/(dashboard)/dashboard/page.tsx)) and publishes them through
`BoardContext` (`useJobEvents()`), so the panel needs no fetch of its own — the query is already
covered by `job_events_user_created_idx`, added in `0009` for this phase.

## The definitions, and why each one is drawn where it is

- **A response is the first move out of `applied`** into `interviewing`, `offer` or `rejected`. A
  rejection *is* a response — a fast "no" is information, and folding it in with silence would be
  the metric lying to make the user feel better.
- **`→ ghosted` is resolution without a response.** It counts in the denominator, never as a reply.
- **`→ saved` is a correction, not an event in the world.** The scan skips it and keeps going, so a
  mis-drag followed by a real reply still counts the reply — once.
- **Pending is not "no response".** Applied-and-still-waiting is excluded from the rate entirely and
  shown beside it. Counting it as a failure would make the rate fall every time the user applies.
- **A job with no event that ever reached `applied` is not an application** and is excluded — not
  counted as pending, not as zero days. That is the honest handling of the pre-Phase-17 rows that
  have no history at all.
- **Median, not mean** (plus p75 for the spread). Time-to-response is long-tailed; one reply after
  four months would drag a mean off every real application.
- **Pace's denominator is floored at one week.** Six applications on a three-day-old account is "6
  this week", not "14 per week" — the honest reading of a short span, not its annualisation.

## Small samples render "—", never a number

`MIN_SAMPLE` is one exported, tested table: 5 resolved applications for a rate, 3 samples for a
median, 3 for pace, 5 for a slice. Three applications and one reply is not a 33% response rate; it
is noise with a percent sign, and a user will read it as a fact about themselves.

Every `—` is paired with a hint saying *why*, so it reads as "not enough data yet" rather than as a
bug. When no slice has any data at all the whole section is dropped, because three columns of
dashes reads as breakage.

## Nothing in the timing block is coloured

Deliberate, and worth stating because it looks like an omission. The green/amber/red trio in this
product is **semantic for ghost risk** (Spec 07). A 12% response rate is the market, not a defect in
the user — styling it as danger would both overload the trio and turn the analytics tab into a place
nobody wants to open. Figures stay `font-mono tabular-nums` in `text-foreground`; only the
ghost-risk metrics above the divider still wear `warn`.

## Localisation

Slices key off the raw column value (`remote`, `mid`, `manual`), which is *also* the existing catalog
key — so `time-stats.ts` stays pure and untranslated and the panel localises at the edge through the
`job.workMode` / `job.seniority` / `job.source` namespaces. `job.source` was added for this (the
column landed in Phase 15 without user-facing labels). Polish plural forms are ICU, not string
concatenation.

## Verification

- `npm run typecheck` — clean (web + extension)
- `npm run test:coverage` — **646 tests**, 99.11% statements / 94.78% branches (gate 85%);
  `time-stats.ts` at 100% statements
- `npm run build` — 12/12 static pages, all 11 routes
- **e2e: 24/24 green**, including all ten axe checks; `/preview` now ships `MOCK_EVENTS` with a real
  application history, so the a11y gate audits a *populated* timing block and the timeline panel that
  Phase 17 left empty

## Still open

- **No index was added, on purpose.** The question came up while building this. Every query the app
  issues is already covered — they all lead with `user_id`, which makes the RLS predicate a seek —
  and Phase 13's board search never touches the database at all (it filters the loaded array in
  [`lib/search.ts`](../../src/features/jobs/lib/search.ts)). A trigram index on `title`/`company`
  today would index a column no predicate references: write amplification on every insert and every
  status move, for an index the planner would never open. The trigger condition, the shape
  (`pg_trgm` + `unaccent`, mirroring the manual `ł` fold), and one genuine finding —
  `idx_jobs_user_status` is a strict prefix of `jobs_user_status_position_idx` and is redundant —
  are recorded in [backlog 5.3](../backlog.md).
- **The metrics only see history from Phase 17 onward.** There was no backfill and there will not be
  one; a board older than the event log will report fewer applications than it holds until its cards
  move again.
- **Tier 2 is now closed except [2.3](../backlog.md) (follow-up reminders)**, which is blocked on an
  email-vendor decision rather than on code ([Spec 15 §3](../specs/15-follow-up-reminders.md)).
