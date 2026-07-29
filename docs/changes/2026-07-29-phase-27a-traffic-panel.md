# Phase 27a — the Traffic panel: reading a counter that has been writing since Phase 10

**Date:** 2026-07-29
**Type:** feat (observability) · **Spec:** [25 — Traffic Analytics & Attack Visibility](../specs/25-traffic-analytics.md) §5
**Scope:** `src/features/observability/lib/traffic.ts` (+ tests), `traffic-panel.tsx`, `/admin/observability`
**Migration:** none · **Dependency:** none · **Vendor:** none

---

## Why this half, and only this half

Spec 25 is one spec covering **three questions that look like one and are not** (§2): what people
*see* (a browser question, and therefore a vendor question), what endpoints get *called* (a server
question), and whether we are being *attacked* (an edge question no in-page script can answer).

Only the first is blocked. §4.5's vendor row is the user's decision — exactly as
[Spec 15](../specs/15-follow-up-reminders.md)'s email provider is — and the spec is complete without
it. §5 is blocked on nothing at all: **the counting already exists.** Since Phase 10, every call to
`/api/parse-job`, every sign-in, sign-up, password reset and account deletion has incremented a row in
`rate_limit_hits`, and in the two months since, **nothing has ever read that table**. So this phase is
a *read*, not a pipeline: no beacon, no third party, no table, no migration.

Splitting the phase is the point. Waiting for a vendor decision to surface data the app already holds
would be waiting for an unrelated answer.

## What shipped

### 1. `traffic.ts` — pure, `now`-injected, and structurally incapable of naming a caller

`summarizeTraffic(rows, { now, windowHours = 24, limits = POLICY_LIMITS })` produces, per bucket
(`parse_job_ip`, `auth_email`, …):

- **requests** — the sum of `hits`, i.e. every call, allowed or rejected;
- **distinct callers** — the size of the subject set. This is the number that makes a total mean
  anything: 5 000 requests from one caller and one request each from 5 000 callers are identical in a
  total and are not remotely the same event;
- **over the limit** — `max(0, hits - limit)` summed across windows, plus the count of windows where
  the limit was exceeded at all. The closest thing the application has to "someone is hammering us",
  and honest about being a *symptom* (§6);
- **hourly** — 24 numbers, oldest first, **gap-free**. Phase 26's rule, for the same reason: a series
  that omits quiet hours redraws a dead night as a busy one, which is the exact misreading a traffic
  chart exists to prevent.

`POLICY_LIMITS` is **derived** from `POLICIES` rather than restated, so a limit changed in
`policies.ts` cannot leave this panel reporting rejections against a number the limiter stopped using.
A bucket with no live policy reports `limit: null` and **no** rejections — an invented denominator
would be worse than a gap.

### 2. The rule the module exists to enforce (§5.1)

`rate_limit_hits.subject` holds `ip:<addr>` **in plaintext** — only emails are hashed — and
[Spec 19](../specs/19-data-rights.md) §2 excuses this table from erasure on the *explicit grounds that
it is a self-pruning counter nobody reads*. Reading it is fine exactly as long as it stays a counter.

**So the panel aggregates and never lists.** That is enforced in the type, not in a review comment: a
subject exists in this module for the length of one `Set.add` and appears in **no output field**, so
there is nothing a component could render it from — no caller table, no "noisiest source" ranking, no
sort-by-volume with the culprit named. A test serialises a summary built from
`ip:198.51.100.7` / `email:deadbeef` and asserts neither string, nor even the `ip:` prefix, survives.

The moment an operator page displays IP addresses, this stops being a counter and becomes a
surveillance surface with a retention policy, and Spec 19's data inventory silently becomes wrong.
Blocking a *named* address stays the edge's job, where it is already visible for an operational
reason.

### 3. The window is 24 hours, and that is a fact rather than a preference

`rate_limit_hit()` sweeps windows older than a day (0004's opportunistic delete). A wider view would
show a stretch that empties itself as it ages — a lull that never happened. The panel therefore shows
*today*, and **says so**, rather than implying a history it does not keep. Extending retention is
declined again here for the reason §5 gives: it would turn a self-pruning counter into a stored log of
IP addresses, which is a different privacy decision entirely.

### 4. The read is paged, and therefore ordered

`rate_limit_hits` is by far the busiest table in this schema — one row per caller *per window*, and
the parse-ingress window is 60 seconds. A single busy minute across many IPs already outruns
PostgREST's silent 1 000-row ceiling, and Phase 25 established what that looks like: not an error, a
valid, complete-looking array that is simply missing the rest. Here a truncated read would not look
broken at all — **it would look like a quiet day**, which is the one wrong answer a traffic panel must
never give. So it goes through `fetchAllPages` with a total order (`window_start`, `bucket`,
`subject`), because an unordered paged read can return one row twice while missing another.

### 5. The panel

A `Traffic` card under the existing failures dashboard, behind the **unchanged** Spec 20 §6 operator
gate (`/admin` in `PROTECTED_PREFIXES`, then `has_role('operator')` on the user-scoped client,
`notFound()` — 404, not 403 — for everyone else).

Sparklines are a flex row of divs, not a chart library: it is 24 numbers on an operator page, and
recharts is already the heaviest thing in the client bundle (it was deferred off the dashboard's
initial load for that reason). An empty hour renders as a 1px rule and a busy one as the full height — a
counted hour is never invisible, and the two must not look alike. Each sparkline is a single
`role="img"` with a text label naming the busiest hour, so the shape is available to a screen reader
without 24 announcements.

**Neutral in colour.** Green/amber/red is ghost risk (Spec 07), and a busy hour is an operational
fact, not a hazard — bars are the cobalt accent, figures are `font-mono tabular-nums`. The page is
English-only by design, so no catalog keys were added.

### 6. The one thing the panel says that is about what it *cannot* see

Per §6, the card ends by stating plainly that it shows **what reached the application** — a flood
absorbed at the edge executes nothing and counts nothing here, and cannot — and that attack visibility
belongs to the edge firewall ([Spec 09 §8](../specs/09-abuse-protection.md), backlog 4.3). No URL is
invented for a dashboard that has not been configured yet; when 4.3 lands, its link belongs here.

## Note on a standing invariant

CLAUDE.md §8.5 sanctions exactly two service-role uses: account erasure and "the observability read".
This adds a **second table to that read** — `rate_limit_hits`, on the same operator page, past the
same gate, still read-only, still never a write. The invariant is restated in §8.5 to name both tables
rather than left to be inferred, because "the observability read" quietly growing is precisely how an
invariant stops being one.

## Verification

`npm run typecheck` ✅ · `eslint .` ✅ · `npm run test:coverage` ✅ (98.99%) · `npm run build` ✅ ·
**no migration**

`traffic.ts` is `features/**/*.ts` and therefore under the gate: 12 colocated tests pin the hour
keying, the derived limits, requests-vs-distinct-callers, rejection arithmetic (including a window
*exactly at* the limit, which is allowed), an unknown bucket, the gap-free axis and its ordering,
window edges at both ends, unparseable timestamps and negative counts degrading rather than throwing,
the empty summary still being drawable, a shorter window, deterministic tie-breaking — and that no
subject reaches the output.

## Still open in Spec 25

§4 entirely: the vendor row (§4.5), the path scrubber, the beacon, the three events, the `/privacy`
processor entry and the CSP origin. None of it starts until the vendor is chosen.
