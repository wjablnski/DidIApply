# Spec 24 — Engagement & Momentum Analytics

- **Status:** 🟢 Approved — implementation is Phase 26
- **Phase:** 26 (Tier 6, items 6.1–6.6 — the whole tier)
- **Backlog items:** [6.1–6.6](../backlog.md#tier-6--engagement--momentum-analytics-nice-to-have)
- **Depends on:** [Spec 13](13-application-timeline.md) (`job_events` — the only honest source of "an application"), [Spec 14](14-time-analytics.md) (`time-stats.ts`, whose classification this reuses rather than re-derives)
- **Related:** [Spec 01](01-database-schema.md) (`public.users`, which gains one column), [Spec 04](04-dashboard-ui-ux.md) (the board summary and the analytics tab these land in), [Spec 07](07-design-system.md) (the colour rule this must not break), [Spec 19](19-data-rights.md) (a new column is a new thing to export), [Spec 23](23-board-at-scale.md) (`BoardJob`, which is what these metrics may read)

---

## 1. Goal

Everything the product currently measures is about **someone else**. The ghost score describes the
posting. Phase 18's response rate, median time-to-reply and slices describe the market's behaviour
towards the user. Both are useful and neither answers the question a job seeker actually asks
themselves at 9pm on a Tuesday:

> *Have I done anything today? Am I keeping this up? Is any of it going anywhere?*

That is not vanity. A job search is unpaid, unmanaged work with no colleagues and no standup, and the
single most common way it fails is that it quietly stops. The product already holds every fact needed
to reflect effort back at the user — [Spec 13](13-application-timeline.md)'s append-only event log has
recorded every transition since Phase 17 — and shows **none** of it.

**The goal:** six figures that describe the *user's own* effort and its cumulative reach, all derived
from data already kept, with exactly one new stored value in the entire tier — a target the user
chooses.

| # | Figure | Where |
| --- | --- | --- |
| 6.1 | Applications **today** | board summary |
| 6.2 | Applications **per day** over a window, with responses overlaid | analytics |
| 6.3 | Activity **streak** + this week against a **target** | board summary (streak/progress) + `/settings` (the target) |
| 6.4 | Application → interview → offer **reach funnel** | analytics |
| 6.5 | Response-time **distribution** | analytics |
| 6.6 | Source effectiveness — the **volume behind** each rate | analytics |

---

## 2. The one decision this spec hangs off: **what "today" means**

Four of the six figures (6.1, 6.2, and both halves of 6.3) are counts of applications **bucketed into
days**. Nothing else in this spec is hard. The arithmetic of a streak is a loop; a bar chart is a
`div` with a width. The entire risk of the tier is in one question, and the backlog flagged it before
any code existed:

> Watch the **day boundary**: `requestNow()` is server UTC, and "today" is the user's local day.

A Polish user (UTC+1/+2) who applies to three jobs at 22:30 must see **3 today**, not **0 today** and
a broken streak — and at 01:00 they must not see yesterday's three counted again. UTC bucketing gets
this wrong for **every application made in the evening**, which is when a person with a day job does
their applying. It is not an edge case; it is the median case for the product's default locale.

There are three ways to know the viewer's zone, and the two obvious ones are both wrong here.

**Rejected — bucket on the client from `Intl.DateTimeFormat().resolvedOptions().timeZone`.** The
board summary and analytics panel are `'use client'` components that are also **server-rendered**. On
the server that call resolves to the host's zone (UTC on Vercel); on the client it resolves to the
user's. The two renders disagree, and the disagreement is a hydration mismatch — the same class of bug
Phase 12 hit with the dnd-kit id and Phase 14 avoided by injecting `now` instead of reading the clock
([`lib/now.ts`](../../src/lib/now.ts) documents both reasons at length). Reading an environment-derived
value during render has exactly the failure mode reading the clock during render does.

**Rejected — defer the figures until after mount (`useEffect` + state).** It removes the mismatch by
rendering nothing first, which means the board summary flickers, the numbers arrive late, and the
server render — the one the a11y gate audits — contains no figures at all.

**Chosen — a cookie, resolved on the server, exactly as the locale is.** [Spec 06](06-internationalization.md)
already solved this shape of problem: the user's environment is captured into a cookie, the *server*
reads it, and every render (server and client) agrees because they read the same value. So:

- [`src/lib/timezone.ts`](../../src/lib/timezone.ts) — the pure core: the cookie name, and
  `resolveTimeZone(value)`, the **only** place a raw zone string is turned into a usable one. It
  mirrors `resolveLocale` deliberately, down to the default-on-unknown behaviour.
- A `setTimeZone` Server Action writes the cookie (mirroring [`features/i18n/actions.ts`](../../src/features/i18n/actions.ts)).
- A tiny `<TimeZoneSync current={…} />` client component compares the browser's resolved zone with
  what the server used and calls the action **only when they differ** — so it is a no-op on every
  visit after the first, and on a visitor whose zone never changes it fires exactly once, ever.
- The default when the cookie is absent or unusable is **`'UTC'`**, and the first render of a brand-new
  visitor is therefore in UTC. This is stated rather than hidden: it self-corrects on the refresh the
  sync component triggers, and a wrong bucket for one render of one page is the honest price of never
  shipping a hydration mismatch.

### 2.1 `resolveTimeZone` is a security boundary, not a formatting helper

The resolved value is passed to `Intl.DateTimeFormat`, and `Intl.DateTimeFormat` **throws a
`RangeError` on an invalid `timeZone`**. The value arrives in a **cookie**, which is attacker-controlled
input. An unguarded pass-through therefore turns a hand-edited cookie into a 500 on the dashboard and
on `/settings` — a self-inflicted denial of service that costs one `try`/`catch` to prevent. So
`resolveTimeZone` is written like `resolveLocale`: it validates and **falls back**, never throws, and
the validation is three layers, cheapest first —

1. a length cap and an IANA-shaped character allowlist (`A–Z a–z 0–9 / _ + -`), so nothing exotic ever
   reaches the platform's parser;
2. `new Intl.DateTimeFormat('en-US', { timeZone: value })` inside a `try`/`catch`, which is the only
   authoritative answer to "does this runtime know this zone?";
3. anything that fails either → **`'UTC'`**.

It is pure, dependency-free and unit-tested, exactly like `lib/i18n.ts`.

### 2.2 Bucketing, once

One function turns an instant into a day, and everything in §3 is built on it:

```ts
dayKey(iso: string, timeZone: string): string   // → 'YYYY-MM-DD' in that zone
```

Implemented with `Intl.DateTimeFormat('en-CA', { timeZone, … })` — the `en-CA` locale formats dates as
`YYYY-MM-DD`, so the key is **lexicographically sortable and directly comparable**, and no manual
offset arithmetic (the classic source of DST bugs) is ever performed. A day key is a *string*, not a
number of milliseconds, precisely so that "the same day" is a string comparison rather than a range
check that has to know how long that particular day was. **23- and 25-hour days are a tested case**,
not an assumption.

---

## 3. What is computed (pure, injected, tested)

Two new modules beside [`time-stats.ts`](../../src/features/analytics/time-stats.ts), split on a real
conceptual line rather than by item number:

| Module | Answers | Items |
| --- | --- | --- |
| `features/analytics/momentum.ts` | *What have **I** done?* — effort over time | 6.1, 6.2, 6.3 |
| `features/analytics/outcomes.ts` | *What came **back**?* — cumulative reach and shape | 6.4, 6.5 |

Both are **pure**, take `now` and (where days matter) `timeZone` as parameters, and are covered by
colocated `*.test.ts` under the ≥85% gate. Neither imports Supabase, `next-intl` or React.

### 3.0 The rule inherited from Phase 18, restated because it is the whole basis

**An application is the transition into `applied` in the event log — never `jobs.created_at`.** A
saved-but-not-applied card is not an application. This is already enforced by
`classifyApplication` ("a job with no `applied` event is not an application"), so **every figure below
is computed from `applicationRecords(events, jobs)`** — the same `AppRecord[]` Phase 18 uses, not a
parallel derivation. Two definitions of "an application" that could disagree invisibly is precisely
the mistake [Spec 18 §2](18-duplicate-detection.md) refused to make with "duplicate".

Consequences that must hold:

- "3 today" means *applied* today. Saving five postings to read later moves nothing.
- A job deleted since is gone from both (its events cascade, and `applicationRecords` already drops
  events whose job is absent).
- Everything reads [`BoardJob`](../../src/types/job.ts), never `Job` — the board's fetch is projected
  ([Spec 23 §3.2](23-board-at-scale.md)) and `description` is simply not there. No Tier 6 figure wants
  it.

### 3.1 `applicationsToday` (6.1)

`countAppliedOn(records, dayKey)` and the `todayKey(now, timeZone)` it is called with. A count, and
the whole of 6.1. It is a separate exported function rather than an inline `.filter` so the
day-boundary behaviour has somewhere to be tested.

### 3.2 `dailySeries` (6.2) — **superseded by §3.7**

> **Superseded.** `dailySeries` was the fourteen-day bar chart's series and had exactly one caller.
> §3.7's `trendSeries` replaces it — same two rules below, generalised over a selectable range and a
> chosen granularity — so the function is **deleted** rather than kept alive by its own tests. The two
> rules survive it and are restated in §3.7; they are what §3.7 is tested against.

`dailySeries(records, now, timeZone, days)` → one row per day for the **last `days` days inclusive of
today**, in chronological order, each carrying:

- `key` — the `YYYY-MM-DD` day key (also the React key);
- `applications` — applications made that day;
- `responses` — **first** responses *received* that day.

Two rules:

- **Every day in the window is present, including zeros.** Omitting empty days is what turns a chart
  of effort into a chart that hides the dead stretches — which is the one thing this chart exists to
  show. A gap is data.
- **A response is dated by when it arrived, not by when the application was sent.** `AppRecord` carries
  `appliedAt` and `responseDays`; the response instant is `appliedAt + responseDays`, and it may fall
  outside the window while its application falls inside (or vice versa). Both series are bucketed
  independently on their own instants. Pairing them per-application would produce a "responses" bar on
  the day of the *application*, which is a different and much less useful chart drawn with the same
  ink.

`DEFAULT_WINDOW_DAYS = 14`. Two weeks is long enough to show a streak and a slump and short enough to
render as legible bars on a phone without horizontal scroll.

### 3.3 `streak` and `weeklyProgress` (6.3)

```ts
streak(records, now, timeZone): { current: number; longest: number }
```

**`current` is the run of consecutive days with ≥1 application, ending today *or* yesterday.** Ending
yesterday counts, and this is the one judgement call in the module worth arguing about. A streak that
resets at midnight tells a user who applied yesterday and has not opened the laptop yet this morning
that their eleven-day run is **over** — which is both false and the exact moment the feature would do
harm rather than good. The run is intact until a day passes with nothing in it; "today, so far, is
empty" is not a broken streak, it is an unfinished day. This is the same posture as
[Spec 10](10-ghosting-detection.md)'s silence timer, which *suggests* and never acts.

`longest` is the longest such run anywhere in the history, shown as context so a current run of 2
against a personal best of 14 reads as "getting going again", not as failure.

```ts
weeklyProgress(records, now, timeZone, target): { applications: number; target: number | null; ratio: number | null }
```

The week is **the last 7 day-keys ending today** — a rolling week, not a calendar one. A calendar week
resets the number to zero on a boundary the user did not choose and makes Monday morning look like a
collapse; the rolling week answers "have I done enough lately", which is the question. `target` is
`null` when the user has not set one, and then **nothing about a target is rendered at all** (§5.1).
`ratio` is uncapped in the data (`9/5 = 1.8` is a true fact about a good week) and clamped only when
drawing the bar.

### 3.4 `reachFunnel` (6.4)

The Kanban lanes and the Phase 18 `pipelineFunnel` both show where cards sit **now**. That systematically
understates what the search achieved: a job that was applied to, interviewed for, and then rejected
sits in `rejected` and contributes nothing to "interviewing" — so a user who had four interviews last
month and no offer sees a board saying they have interviewed **zero** times. The honest question is
cumulative: *of everything I applied to, how far did it get?*

```ts
reachFunnel(events, jobs): { applied: number; interviewed: number; offered: number;
                             toInterview: number | null; toOffer: number | null }
```

- `applied` — applications (the §3.0 definition), the denominator for both rates.
- `interviewed` — applications whose history contains **any** event reaching `interviewing`, whatever
  the card's current lane.
- `offered` — likewise for `offer`.
- `toInterview = interviewed / applied`, `toOffer = offered / applied`, each `null` below
  `MIN_SAMPLE.responseRate`, rendered as "—" with a reason. Phase 18's bar, reused, for Phase 18's
  reason: 1 interview out of 2 applications is not a 50% interview rate.

`offered` is **not** required to have passed through `interviewing` — some offers genuinely skip it,
and quietly excluding them would undercount the best outcome the product can report. The two rates are
therefore both against `applied`, and the funnel is a *reach* funnel, not a strict-path one. It is
labelled as such.

### 3.5 `responseTimeHistogram` (6.5)

Phase 18 reports the median and p75 days-to-first-response. Both are single numbers over a
distribution whose **shape** is the interesting part: "half of replies come in 2 days and the rest
never" and "replies arrive steadily around a fortnight" can produce a similar median and are
completely different worlds to plan around.

Fixed buckets, in days: **`0–1`, `2–3`, `4–7`, `8–14`, `15–30`, `31+`**. They are exported as a tested
constant so the boundaries have one definition, and they are deliberately **unequal** — reply latency
is long-tailed, so linear buckets would put everything in the first two and a long empty tail beside
it. Bucket edges are inclusive-lower/inclusive-upper on whole days with the fractional
`responseDays` floored, so a reply at 1.9 days is in `0–1` — the user's mental model is "next day",
not "1.9".

Below `MIN_SAMPLE.responseTime` samples the histogram is **not rendered** (§5.2): three bars of height
one is a picture of nothing that looks like a finding.

### 3.6 Source effectiveness (6.6) — **not a new metric**

This is the item where the correct amount of new code is nearly none, and saying so is the point.
`sliceBy(records, 'source')` already computes the volume behind each rate (`summary.applications`) and
already sorts by it; `MIN_SAMPLE.slice` already suppresses a rate off one data point. The gap is that
the panel **renders the rate and throws the denominator away**, so a source showing "—" and a source
showing "12%" look equally authoritative and equally weightless.

So 6.6 is: **show `n`.** The slice rows gain an application-count column, for *every* dimension, not
just `source` — the same misleading-perfect-score problem applies to `work_mode` and `seniority` and
there is no reason to fix it in one place. No new module, no new threshold, and the change-log says
plainly that the denominator was computed since Phase 18 and simply not shown.

### 3.7 `trendSeries` (6.2 amendment — ranges, trend, projection)

**Amendment, added after Phase 26 shipped**, on a user request: the fourteen-day bar chart of §3.2
answers *what did the last fortnight look like* and refuses every other question. Two weeks cannot show
whether a slow month is a slump or the shape of the whole search, and it cannot say where the current
pace is heading. This subsection adds a **selectable range**, a **fitted trend**, and a **short
projection**, in a second pure module [`trend.ts`](../../src/features/analytics/trend.ts).

`trendSeries` **replaces** `dailySeries` rather than sitting beside it. §3.2 had one caller — this
chart — and a superseded export kept alive only by its own tests is code the gate reports as covered
and the product never runs. Its two rules are not dropped: every bucket present including the zeros,
and a response dated by the day it **arrived**, both restated below and both pinned by tests here.

**Ranges.** `7d`, `30d`, `90d`, `365d`, `all`. `all` starts at the earliest application in the record
set (not at account creation — an empty run-up is noise), and falls back to the 30-day window when
there are no applications at all.

**Granularity follows the span, it is not a second control.** A year drawn as 365 daily points is a
noise band, and a week drawn as one weekly point is a single dot:

| span | bucket |
| --- | --- |
| ≤ 31 days | day |
| ≤ 180 days | week (7 day-keys, aligned to the range end so the last bucket is the current one) |
| otherwise | month (calendar month **in the viewer's zone**, §2.2) |

Weeks are aligned backwards from the range end rather than to a locale week-start: the rightmost
bucket must be *the one the user is living in*, and an ISO-Monday alignment makes the last bucket one
day wide every Tuesday.

**Every bucket in the range is present, including the zeros** — §3.2's rule, for the same reason, at
every granularity.

**The trend is ordinary least squares over the bucketed application counts**, and the honesty rules are
the substance:

- **The trailing bucket is excluded from the fit.** A week that is one day old always reads as a
  collapse, and a line fitted through it forecasts zero. It is still *drawn* — it is real data — it just
  does not get a vote on the slope. (A daily-granularity range has no partial bucket problem in the same
  sense, but today is still a day in progress, so the rule applies uniformly rather than by special
  case.)
- **No fit below `MIN_TREND_BUCKETS = 4` complete buckets.** Two points define a line through anything.
- **No fit, and no projection, below `MIN_SAMPLE.pace` applications in the range** — the same bar
  Phase 18 uses before it will quote a weekly pace, and for the identical reason.
- When a fit is withheld, the surface says **why**, in words, exactly as Phase 18's "—" does. It never
  renders a flat line and lets it read as *no change*.

**The projection is the fitted line extended by `PROJECTION_BUCKETS = 3` buckets, clamped at zero**
(a negative number of applications is not a forecast, it is an artefact of a straight line), rounded to
one decimal, and **it is never a point estimate presented as fact** — it is drawn dashed, in a muted
colour, labelled as a projection, and the copy calls it a continuation of the current pace rather than a
prediction of the future. The module exports a `projected` field per future bucket; history buckets
carry `null` for it, except the **last history bucket, which carries both** — without that shared point
the dashed line starts floating in space one bucket to the right.

**Responses are drawn but never fitted.** They are a second series on the same axis (§3.2's arrival-day
bucketing, unchanged); projecting the market's replies from six weeks of a job search would be inventing
a fact about other people's behaviour.

**Shape.** `trendSeries(records, now, timeZone, range)` returns

```ts
{ range, bucket: 'day' | 'week' | 'month',
  points: Array<{ key: string; label: string; applications: number | null;
                  responses: number | null; trend: number | null; projected: number | null;
                  future: boolean }>,
  fit: { slope: number; intercept: number } | null,
  withheld: 'buckets' | 'sample' | null,
  totals: { applications: number; responses: number } }
```

`applications`/`responses` are `null` on future points so the solid lines stop at today rather than
diving to the axis.

---

## 4. The one piece of new state: `users.weekly_application_target`

Migration **`0014_weekly_target.sql`**:

```sql
alter table public.users
  add column weekly_application_target smallint
    check (weekly_application_target between 1 and 100);
```

- **Nullable, defaulting to `null` = no target.** The product does not invent a goal for the user. A
  default of 5 would be the app telling a person how hard to look for work, and every figure derived
  from a number nobody chose is a figure that judges them against nothing.
- **On `public.users`, not a new table.** It is one scalar per account. `users` already has the RLS
  this needs — `users_self_select` and `users_self_update`, both `id = auth.uid()`, from
  [`0001_init.sql`](../../supabase/migrations/0001_init.sql) — so the Server Action writes through the
  **user's own** client and the database enforces ownership. No `user_id` is ever passed
  ([CLAUDE.md §8.5](../../CLAUDE.md)).
- **Bounded in the column, not only in Zod.** The `check` is the backstop; `WeeklyTarget` (a Zod schema)
  is the boundary. Both, because "1–100" is a fact about the data, not about one code path.
- **`null` clears it.** Setting a target must be undoable, so the action accepts `null` and the form
  offers "no target".

**It is exported.** [Spec 19 §2](19-data-rights.md) requires the export to be the complete record, and
`ExportProfile` currently lists `public.users` field by field. A new column that the export silently
omits is a GDPR regression introduced by a nice-to-have chart, so `weekly_application_target` joins
`ExportProfile` and its fixture in the same commit that adds it. This is the whole reason a data
inventory is part of Spec 19's definition of done.

---

## 5. Surfaces

### 5.1 Board summary (6.1, 6.3)

[`board-summary.tsx`](../../src/features/jobs/components/board-summary.tsx) gains two `Stat` tiles —
**applications today** and **day streak** — beside the existing counts, and, *only when a target is
set*, one progress row beneath: `this week 3/5` with a bar.

When no target is set the row is **absent**, not a zero-width bar or a "set a target" nag. A user who
has not asked to be measured is not measured; the control to set one lives in `/settings`, and a
single unobtrusive link there is the entire prompt.

`now` is already threaded into this component from the server ([`requestNow()`](../../src/lib/now.ts))
and `<AutoRefresh />` already re-fetches the board periodically, so "today" rolls over on its own
without any client clock.

### 5.2 Analytics tab (6.2, 6.4, 6.5, 6.6)

Three new cards in [`analytics-panel.tsx`](../../src/features/analytics/components/analytics-panel.tsx)
— **Activity** (the 14-day chart), **Reach** (the funnel), **Response shape** (the histogram) — plus
the `n` column on the existing slice rows.

Each card renders **only when it has something to say**: the activity chart needs at least one
application in the window, the funnel needs at least one application, the histogram needs
`MIN_SAMPLE.responseTime` responses. An empty card is worse than no card — it reads as a broken
feature rather than as a young account. This mirrors the existing `populatedSlices` filter.

**Amendment (§3.7).** The Activity card's fourteen hand-drawn bars are replaced by a **recharts**
composed chart over the selectable range, and three things about that are non-negotiable:

- **recharts renders nothing on the server.** The a11y gate reaches the board only through `/preview`'s
  SSR (Spec 22 §5.4), so the chart's *accessible* content cannot be the SVG. The card renders an
  `sr-only` data table — one row per bucket, applications, responses, the fitted trend, and the
  projection where there is one — and marks the chart itself `aria-hidden`. The table is the SSR-rendered, audited, screen-reader
  content; the SVG is decoration over the same numbers. This is also why the range picker's state may
  live in the client while every figure in it comes from the same pure module.
- **The range picker is a shadcn `Select`**, labelled, with the range names in both catalogs. It is not
  a row of unlabelled icon buttons.
- **Colour is unchanged**: applications `chart-1`, responses `chart-2`, and the fitted trend plus its
  **dashed** projection in the same `chart-1` at reduced opacity — a projection in a colour of its own
  reads as a third measurement rather than as this trend extended, and the dashes are what say "not
  observed yet". Tokens are read as `var(--chart-1)`, the **base** token: the `--color-*` aliases live
  in `@theme inline`, which Tailwind v4 inlines into utilities and never emits at runtime, so inside an
  SVG they resolve to nothing and paint black. Nothing in this card is green, amber or red (§5.4) — a falling trend line is a
  fact about a fortnight the user had, and colouring it as a hazard is exactly the scolding §5.4 exists
  to forbid.
- **Every bucket keeps a tick.** The X axis labels buckets `MM-DD` (days, weeks) or `YYYY-MM` (months),
  and thirty five-character labels do not fit across a card at a legible size — recharts responds by
  dropping ticks, which turns a month of days into an arbitrary handful of dates with nothing saying so.
  The **tick** is therefore shortened by `axisTick` to the part that varies (the day number, or the
  month number), keeping the wider form on the bucket where it turns over — the 1st of a month, and
  January — so the axis never loses which month or year it is in. The tooltip and the `sr-only` table
  keep the full key, so nothing is actually dropped; only the tick is abbreviated. It is a pure,
  colocated-tested function rather than an inline formatter, because "which label fits" is exactly the
  kind of arithmetic that rots silently inside a component.

### 5.3 Settings (6.3's target)

`/settings` gains a **Job search** panel above the data panels: a number input (1–100) plus a "no
target" affordance, saved through a Server Action, with the value read from `public.users` in the page.
It is the first non-data-rights panel on that page, which is fine — it is where a user's own
preferences belong, and the page's title already says "settings", not "your data".

**Amendment (2026-07-29):** "above the data panels" held for exactly one panel. `/settings` is now
**tabbed** and the weekly target lives in the **Job search** tab, which is where every later preference
goes; the export and the danger zone are tabs of their own. The rationale, the ordering rule and the
URL handling are in [Spec 19 §6.1](19-data-rights.md) — the load-bearing part being that account
deletion is no longer one scroll below this number input.

### 5.4 Colour — the rule this tier is most likely to break

**Nothing in this tier is green, amber or red.** That trio is ghost risk and nothing else
([Spec 07 §4](07-design-system.md)), and Phase 18 already established the specific corollary that
*nothing in the Insights block is coloured* because a low response rate is the market, not a defect in
the user. A streak of zero, an empty week and a flat activity chart are the exact figures a designer
reaches for red on, and doing so would tell a person having a bad fortnight that the app considers
them a failure state.

So: bars use `bg-chart-1` (cobalt) for applications and `bg-chart-2` (teal) for responses; the funnel
keeps the **pipeline** hues it already has a vocabulary for (`bg-pipeline-applied` /
`-interviewing` / `-offer`); the weekly-target bar is `bg-primary`; every figure is
`font-mono tabular-nums`; and no tile passes `warn`/`risk`. The two chart hues must be distinguishable
in both themes and are not carrying meaning alone — each series is labelled.

---

## 6. Testing

Under [Spec 05](05-testing-strategy.md)'s ≥85% gate, colocated. The cases that must be pinned, because
they are the ones that would ship wrong and look right:

**Timezone / day boundary**
- `resolveTimeZone` returns `'UTC'` for `undefined`, `''`, `'Not/AZone'`, an over-long string, and a
  string with characters outside the allowlist — and **never throws** for any of them.
- `resolveTimeZone` passes a valid zone (`'Europe/Warsaw'`) through unchanged.
- `dayKey` puts `2026-03-15T23:30:00Z` on **`2026-03-15`** in UTC and on **`2026-03-16`** in
  `Europe/Warsaw` — the evening-applier case that motivates the whole section. (Mid-March Warsaw is
  UTC**+1**, not +2: DST does not begin until the 29th, so the fixture has to be 23:30 to cross the
  boundary. Getting that wrong in a *test* is harmless; getting it wrong in the *implementation* by
  adding a fixed offset instead of formatting in the zone is the bug §2.2 exists to prevent.)
- `dayKey` is correct across a DST transition in both directions (the 23-hour and 25-hour days).

**Momentum**
- `applicationsToday` counts an application made at 23:00 local as today's, and one made at 00:30
  local as **not** yesterday's.
- `trendSeries` emits one row per bucket, chronological, zeros included, ending on today (§3.7).
- `trendSeries` buckets a response on its **arrival** day, including when the application that
  produced it is outside the range.
- `streak` counts a run ending **yesterday** as current (the §3.3 judgement), and a run that ended two
  days ago as `0`.
- `streak` counts two applications on the same day as one day.
- `longest` exceeds `current` correctly when the best run is in the past.
- `weeklyProgress` with `target === null` yields `ratio === null`; with a target it reports an
  uncapped ratio above 1.

**Outcomes**
- `reachFunnel` counts a job now in `rejected` that passed through `interviewing` as **interviewed** —
  the defect that motivates the item.
- `reachFunnel` counts an `offer` that never touched `interviewing` in `offered` and not in
  `interviewed`.
- A job with no `applied` event is in **no** funnel number.
- Rates are `null` below `MIN_SAMPLE.responseRate`.
- `responseTimeHistogram` floors fractional days (1.9 → `0–1`), places a boundary value in exactly one
  bucket, and puts a 200-day reply in `31+`.

**Boundaries**
- `WeeklyTarget` rejects `0`, `101`, `2.5` and `'five'`; accepts `1`, `100` and `null`.

The a11y gate reaches all of it through `/preview`, so the fixtures gain the events needed to populate
the new cards — and per [Spec 22 §5](22-closing-the-gate.md) the new panels live **inside
`DashboardShell`**, so `/preview` and `/dashboard` get them together with no manual mirroring.

---

## 7. Out of scope (deliberately)

- **No new stored aggregate, no cron, no materialised view.** Every figure is a pure function of the
  event log computed per render, exactly as Phase 18's are. At the sizes [Spec 23](23-board-at-scale.md)
  now handles, this is a loop over a few thousand rows in a component that already has them.
- **No notifications, nudges or reminders.** "You haven't applied in 3 days" is
  [Spec 15](15-follow-up-reminders.md)'s territory and is blocked on a vendor decision. This tier
  *shows*; it does not *push*.
- **No streak gamification** — no badges, no confetti, no "don't break the chain" pressure. The one
  celebration in the product fires on an **offer** (`OfferCelebration`), which is a real event in a
  person's life; celebrating a login streak in a job-search tool is the wrong incentive to attach a
  reward to.
- **No goal history** — one current target, not a log of targets. There is no question in this spec
  that needs last month's goal.
