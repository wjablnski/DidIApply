# Phase 26 — Momentum analytics (Tier 6, items 6.1–6.6)

**Date:** 2026-07-28
**Spec:** [24 — Momentum & Engagement Analytics](../specs/24-momentum-analytics.md)
**Tier:** 6 — engagement & momentum analytics — **closes the last in-repo tier**
**Migration:** [`0014_weekly_target.sql`](../../supabase/migrations/0014_weekly_target.sql) (applied)

---

## 1. Why

Everything the product measures is about **someone else**. The ghost score describes the posting.
Phase 18's response rate, median time-to-reply and slices describe the market's behaviour toward the
user. Both are honest and neither answers the question a job seeker actually asks themselves on a
Tuesday evening: *am I keeping this up?*

That gap is Tier 6, and it is cheap by construction — every figure here is derivable from the Phase 17
event log, which is why the tier carried exactly one piece of new stored state (a target) and one small
migration.

## 2. The governing decision — what "today" means

Every metric in this phase buckets by **calendar day**, and a calendar day is not a fact about the
data. It is a fact about the **viewer**. An application sent at 23:00 in Warsaw is *today's*; on a UTC
host it is tomorrow's, and the counter the user is watching reads `0` at the moment they most want it
to read `1`.

Three ways to get the viewer's zone, and two of them are wrong here:

- **Read `Intl.DateTimeFormat().resolvedOptions().timeZone` during render** — it resolves to the host's
  zone on the server and the user's in the browser. That is a hydration mismatch by construction, the
  same class of bug as Phase 12's dnd-kit id.
- **Defer to an effect** — correct, and it means the server render is empty. The board's a11y gate
  reaches the board only through `/preview`'s server render, and a figure that does not exist at SSR is
  a figure nothing audits. It also flickers.
- **Resolve it on the server from a cookie** — which is precisely the architecture `NEXT_LOCALE`
  already uses in this repo, so it introduces no new idea.

So: [`src/lib/timezone.ts`](../../src/lib/timezone.ts) owns a `DIA_TZ` cookie, the page reads it, and
`<TimeZoneSync />` writes it once per mount **only when the browser disagrees** with what the server
used — a user already in the stored zone pays nothing, and an `attempted` ref means a zone the platform
normalises differently can never become a refresh loop.

`resolveTimeZone` is treated as a **security boundary**, not a convenience: the value arrives in an
attacker-controlled cookie, and `Intl.DateTimeFormat` throws `RangeError` on an unknown zone. An
unguarded read is a self-inflicted 500 on the dashboard, triggerable by anyone who can set a cookie in
their own browser and then send someone a link. It is a length cap, a charset allowlist, a `try`/`catch`
construction probe, a UTC fallback, and **it never throws**.

`dayKey` formats **in the zone** via `Intl.DateTimeFormat('en-CA')` rather than adding an offset. The
difference is the entire DST correctness story: an offset is a property of an *instant*, not of a zone,
and a fixed one is wrong twice a year. `shiftDayKey` walks the **key** in UTC for the same reason —
stepping a *timestamp* by 86 400 000 ms lands on the same local day twice across a spring-forward.

## 3. What shipped

Two pure modules beside `time-stats.ts`, both `now`-injected and both fully tested.

**[`momentum.ts`](../../src/features/analytics/momentum.ts)** — items 6.1–6.3:

- `todayKey` / `countAppliedOn` — **6.1**, the applications-today counter.
- `dailySeries` — **6.2**, fourteen days, **oldest first, every day present including the zeros**. A
  series that omits empty days is a chart that quietly redraws a dead stretch as a busy one. Responses
  are bucketed by the day the reply **arrived**, computed from the application's instant plus its
  `responseDays`, independently of when it was sent — the two series answer different questions and
  must not be forced onto the same day. **Superseded within the phase by `trendSeries` (§7) and
  deleted**: it had exactly one caller, and an export kept alive only by its own tests is code the
  coverage gate reports and the product never runs.
- `streak` — **6.3**, consecutive days with at least one application. The run may be anchored at
  **today or yesterday**: a day is not over until it is over, and a streak that breaks at 00:01 because
  you have not applied yet this morning is a lie told by a clock.
- `weeklyProgress` — **6.3**, a **rolling** seven day-keys, not a calendar week (a Monday reset would
  wipe a Sunday burst). `ratio` is `null` with no target and is deliberately **uncapped** — the data
  stays truthful and only the drawn bar is clamped, so beating a target of five by double reads
  `10 / 5` rather than as a full bar and no more.

**[`outcomes.ts`](../../src/features/analytics/outcomes.ts)** — items 6.4–6.5:

- `reachFunnel` — **6.4**, and the reason it exists at all is that `pipelineFunnel` cannot answer this.
  That one counts **current lanes**, so a user with four interviews behind them and four rejections in
  front of them is told they have interviewed **zero** times. Reach is **cumulative and read from the
  event log**: every application that *ever* entered `interviewing` counts, an offer need not have
  passed through `interviewing` at all, and a stage re-entered twice counts once. Denominator honesty
  is Phase 18's: events belonging to jobs that were never applications are ignored, and both rates are
  withheld below `MIN_SAMPLE`.
- `responseTimeHistogram` — **6.5**, six buckets (`0-1`, `2-3`, `4-7`, `8-14`, `15-30`, `31+`). The
  median and p75 Phase 18 already reports cannot distinguish a steady two-week norm from a bimodal
  *fast-or-never* market, and those are different worlds to job-hunt in. Days are floored, so `1.9`
  lands in `0-1`, and a negative skew clamps to day zero rather than falling out of every bucket.

**6.6 is not a new metric at all.** `sliceBy` has always computed the volume behind each slice — it is
what the groups are *sorted* by — and the panel threw it away, so `100%` off one application looked
exactly like `12%` off forty. The slice row now carries `n=…`. One number stopped being hidden.

### Surfaces

- **Board summary** — the today counter and the streak sit beside the existing pipeline tiles, and a
  weekly progress bar renders **only when a target exists**. With none set there is no greyed-out row
  inviting the user to set a goal: a dashboard that nags is a dashboard people stop opening.
- **Analytics** — three cards ([`momentum-cards.tsx`](../../src/features/analytics/components/momentum-cards.tsx)),
  each rendering only when it has something to say. No applications at all ⇒ no cards, because three
  empty ones say only that the feature exists. The histogram additionally waits for `MIN_SAMPLE`, since
  a "distribution" over two replies is not one.
- **Settings** — the target field, where **empty is a supported value**, not an error.

### Migration `0014`

One nullable, bounded `smallint` on `public.users`. It goes there rather than on a new table because
`users_self_select` / `users_self_update` from `0001_init.sql` are already exactly the policies this
needs — RLS scoped to `auth.uid()`, no `user_id` passed by us anywhere. `NULL` is a real choice, not a
missing value, and the bound lives in the column **and** in Zod: the `check` constraint is what makes
it true, `WeeklyTarget` is what makes the Server Action reject it politely first.

The column also joins `ExportProfile`. A preference stored on the profile row is the user's own data,
so an Art. 15 copy that dropped it would be quietly incomplete — the kind of GDPR regression that ships
because nobody thought of the export while adding a column, which is why the test asserts it explicitly.

## 4. Colour

**Nothing in this phase is green, amber or red.** That trio is ghost risk and only ghost risk
(Spec 07 §4), and the temptation here is stronger than anywhere else in the product: a red streak
counter at zero, an amber week at 40% of target. A fortnight with three applications in it is a fact
about a week the user had — sometimes a week with an illness or an interview in it — not a hazard, and
colouring it as one is the product scolding someone for their own job search. Applications wear
`chart-1`, replies `chart-2`, the funnel wears the pipeline hues it already means, and the progress bar
is `bg-primary`.

## 5. Out of scope

No notifications, no reminders (Spec 15 is still blocked on the vendor decision), no goal history, no
"you're on a roll!" copy, and no server-side aggregation — every figure here is computed client-side
over the store and event log the board already has.

## 6. Verification

`typecheck` ✅ · `eslint .` ✅ · `test:coverage` ✅ (99.0%) · `build` ✅ · `0014` applied ✅.

**Nothing to do outside the repo.**

## 7. Amendment — ranges, trend and projection (Spec 24 §3.7)

Requested by the user against this branch, before the phase merged: the fourteen-day bar chart answers
*what did the last fortnight look like* and refuses every other question. It cannot say whether a slow
month is a slump or the shape of the whole search, and it cannot say where the current pace points. So
the bar chart is replaced by a **recharts line chart** with a **selectable range**, a **fitted trend**
and a **short projection** — and `dailySeries` is deleted rather than left beside its replacement.

All the arithmetic lives in a second pure, `now`-injected module,
[`trend.ts`](../../src/features/analytics/trend.ts). Ranges are `7d` / `30d` / `90d` / `365d` / `all`,
where `all` starts at the **earliest application** (not at account creation — an empty run-up is noise)
and falls back to the 30-day window when there are none. **Granularity follows the span rather than
being a second control**: ≤ 31 days is drawn daily, ≤ 180 weekly, beyond that by calendar month. Weeks
are aligned **backwards from the range end**, not to a locale week start, because the rightmost bucket
has to be the week the user is living in — an ISO Monday would make it one day wide every Tuesday. All
of it is day-key arithmetic (`shiftDayKey`, `shiftMonthKey`), never instant arithmetic, for the same
DST reason as §2.

Four rules keep the forecast honest, all enforced in the module rather than in the component:

1. **The trailing bucket never votes on the slope.** A week that is one day old always reads as a
   collapse, and a line fitted through it forecasts zero. It is still drawn — it is real data — it just
   does not get a vote.
2. **No line at all** below `MIN_TREND_BUCKETS` (4) complete buckets or below `MIN_SAMPLE.pace`
   applications, which is the bar Phase 18 already clears before it will quote a weekly pace. Below it
   `withheld` says *which* bar was missed, so the card states a reason instead of drawing a flat line
   the user would read as "no change".
3. **Responses are drawn, never fitted.** Projecting other people's replies out of one job search would
   be inventing a fact about them.
4. **The projection is clamped at zero.** A negative number of applications is not a forecast, it is an
   artefact of extending a straight line — and it is three buckets long, dashed and muted, because it
   is a continuation of the current pace, not a prediction.

The last history point carries the projected value too, so the dashed line **joins** the solid one
instead of floating a bucket to its right.

**recharts renders nothing on the server**, and the a11y gate reaches the board only through
`/preview`'s server render (Spec 22 §5.4). So the accessible content of this card is deliberately *not*
the SVG: [`trend-chart.tsx`](../../src/features/analytics/components/trend-chart.tsx) marks the chart
`aria-hidden` and puts an `sr-only` **table** of exactly the same numbers beneath it — server-rendered,
audited, and readable. The range picker is a labelled shadcn `Select` with its option names in both
catalogs.

Colour is still nothing green, amber or red: applications `chart-1`, responses `chart-2`. A falling line
is a fact about a fortnight the user had.

### 7.1 Follow-up — the chart was unreadable, and the trend was computed but never drawn

Reported by the user against the same branch, and both defects are worth writing down because one of
them is a trap the next chart in this repo would fall into identically.

**Every label painted black, in both themes.** The component read its colours as `var(--color-chart-1)`,
`var(--color-muted-foreground)` and so on — the names the Tailwind utilities use. Those aliases are
declared in [`globals.css`](../../src/app/globals.css) inside **`@theme inline`**, and that is precisely
the Tailwind v4 directive that does *not* emit them as runtime custom properties: it inlines their
values into the generated utilities instead. From a `class` they work; read from an inline `style` or an
SVG presentation attribute — which is the only way a recharts axis tick can be coloured — they resolve
to nothing, and an SVG with an unresolvable fill paints **black**. The fix is to read the **base**
tokens (`--chart-1`, `--muted-foreground`, `--border`, `--popover`), which *are* emitted on `:root` and
`.dark` and therefore follow the theme. Still tokens, never hex — the rule did not bend, the indirection
did. **The rule for any future chart: inside an SVG, use `var(--token)`, not `var(--color-token)`.**

**No trend line.** `trend.ts` computed a fitted value for every history bucket and the component
rendered `applications`, `responses` and `projected` only — so the whole point of the amendment was
invisible even on `/preview`, whose fixtures clear `MIN_SAMPLE.pace` comfortably. The fit is now drawn
as its own `<Line>`, `type="linear"` **on purpose**: it is an OLS fit, and drawing a regression as a
smooth curve would claim a shape the fit does not have (the two measured series stay `monotone`, since
those are real observations being connected, not a model). The projection was restyled to the **same
hue at the same reduced opacity** so it reads as this trend continued rather than as a third
measurement — the dashes are what say "not observed yet" — and the legend follows suit. The `sr-only`
table gained the matching `Trend` column, so the audited content and the SVG still carry exactly the
same numbers.

Verified again after the follow-up: `typecheck` ✅ · `eslint .` ✅ · `test:coverage` ✅ (99.0%) ·
`build` ✅.

### 7.2 Follow-up — the X axis was dropping most of its days

Also reported against this branch: a 30-day range labelled only a handful of its days. That was
recharts behaving correctly — a `MM-DD` label is five characters, thirty of them do not fit across the
card at 11px, and the axis thins ticks rather than overlap them. The failure is that it does so
**silently**: the user reads the remaining labels as the buckets, not as a sample of them.

`axisTick` (pure, in `trend.ts`, colocated tests) shortens the *tick* to the part that varies — the day
number, or the month number on a monthly axis — and keeps the wider form on the bucket where it turns
over, so the 1st of a month still reads `08-01` and January still reads `2026-01`. Two characters wide,
`minTickGap` drops to 6, and every bucket gets a label at ordinary card widths; a genuinely narrow
viewport still thins them, which is the right answer there. Nothing is lost, because the tooltip and
the `sr-only` table were already carrying the full key — only the tick is abbreviated.

It lives in the feature module rather than as an inline `tickFormatter` for the usual reason: "which
label fits" is arithmetic, and arithmetic inside a component is what rots without a test noticing.

Verified: `typecheck` ✅ · `eslint .` ✅ · `test:coverage` ✅ (99.0%) · `build` ✅.
