# Spec 14 — Time-based Analytics

**Status:** 🟢 Approved — implementation may begin
**Phase:** 18
**Backlog item:** [2.1](../backlog.md#tier-2--turn-a-database-into-an-insight)
**Depends on:** [Spec 13](13-application-timeline.md) — see §2
**Related:** [Spec 04 §5](04-dashboard-ui-ux.md) (analytics panel), [Spec 10](10-ghosting-detection.md)

---

## 1. Goal

Answer the questions a job seeker actually has, which are all about **elapsed time**:

- *Am I getting replies?* — response rate
- *How long until someone answers?* — median time to first response
- *Am I keeping up the pace?* — applications per week
- *Is anything I do working better?* — response rate sliced by work mode, seniority, or source

[`stats.ts`](../../src/features/analytics/stats.ts) is entirely point-in-time: it counts, it never
measures duration. Not one metric reads `applied_at`, so the partial index built for exactly this
([`0002`](../../supabase/migrations/0002_applied_at.sql)) still has no query.

---

## 2. Why this waits for the timeline

`status_changed_at` holds only the **current** lane's entry time. For a job that went
`applied → interviewing → offer` it is the moment it reached *offer*, so "time to first response"
computed from it is **wrong** for exactly the applications that went well.

Wrong and plausible is worse than missing. [Spec 13](13-application-timeline.md)'s append-only event
log is the honest source, and every metric here reads it.

---

## 3. What counts as a "response"

The central modelling decision, and the one most likely to be got wrong quietly.

The app never sees an email. What it sees is **the user moving a card**, which is a proxy: the user
moves it *because* something happened.

| First move out of `applied` | Counts as a response? |
| --- | --- |
| → `interviewing` | **Yes** — somebody replied |
| → `offer` | **Yes** |
| → `rejected` | **Yes** — a rejection is a response |
| → `ghosted` | **No** — that is the *absence* of one |
| → `saved` | **No** — a correction, not an event in the world |

So: **response = the first event moving a job out of `applied` into anything except `ghosted` or
`saved`.** Time-to-response is that event's timestamp minus `applied_at`.

Jobs still sitting in `applied` are **not** counted as "no response" — they are **pending**, and
conflating the two is what makes a response rate look catastrophic in week one. The denominator is
*applications that have been resolved*, and the pending count is shown alongside so the figure cannot
be read out of context.

---

## 4. Median, not mean

Time-to-response is a **long-tailed** distribution: most replies land inside two weeks, and one
employer answering after four months would drag a mean somewhere no real application has ever been.
The median describes the typical wait, which is the question being asked.

The p75 is shown next to it, because "half the time it is faster than this" is only useful with a
sense of the spread.

---

## 5. Honest denominators, and refusing to answer

Every rate carries its denominator, and **a metric with too little data renders as "—", not as a
number**. Three applications and one reply is not a 33% response rate; it is noise with a percent sign
that a user will nonetheless read as a fact about themselves.

Minimum sample sizes live in one exported table alongside the metrics, tested, so raising the bar
later is a one-line change.

---

## 6. Slices

Response rate and median wait, broken down by `work_mode`, `seniority` and `source`. This is where the
product earns its keep: *"remote roles reply half as often"* is actionable in a way that a total never
is.

Each slice is subject to §5 — a slice with two applications shows "—".

---

## 7. Where it renders

Extends the existing **Insights** card rather than adding a competing one; the analytics tab already
owns this job. Figures in `font-mono tabular-nums` (Spec 07), and the semantic trio stays reserved for
ghost risk — a low response rate is **not** styled as danger, because it is usually the market, not
the user.

---

## 8. Testing

Pure functions over an event list, `now` injected as always. Cases that must be covered because they
are where this goes wrong:

- An empty board, and a board where **every** application is still pending.
- A job that moved `applied → interviewing → offer`: the response is the **interviewing** event, not
  the offer.
- A job that went `applied → ghosted`: counted as resolved-without-response.
- A job that went `applied → saved` and back: **not** a response, and not double-counted when it later
  gets a real one.
- A job with events but **no `applied_at`** (added manually straight to `interviewing`): excluded from
  time-to-response rather than treated as zero days.
- Median with even and odd counts, and a single sample.
- Every metric below its minimum sample renders "—".

---

## 9. Definition of done

- [ ] Metrics computed from the Spec 13 event log, pure and fully tested
- [ ] Response rate with its denominator, pending shown separately, never conflated
- [ ] Median + p75 time-to-response; mean deliberately not shown
- [ ] Slices by work mode / seniority / source, each honouring the minimum-sample rule
- [ ] Insights card extended; `analytics.*` catalogs in both locales
- [ ] `/preview` updated in step; typecheck, coverage, build, a11y gate green
