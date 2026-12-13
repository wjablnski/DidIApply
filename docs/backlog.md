# Improvement Backlog

> **What this is.** The prioritized queue of work beyond Phase 13. Tiers are ordered by how much the
> gap *hurts*, not by how interesting it is to build. We work top-down: finish a tier, then move to
> the next one.
>
> **Relationship to the roadmap.** [`CLAUDE.md` §6](../CLAUDE.md#6-roadmap-phases) records phases that
> have shipped. This file records what has **not** — it is the input to the roadmap, and an item moves
> from here to there when its phase is done.
>
> **Relationship to specs.** Per [SDD](../CLAUDE.md#3-architectural-principles), no production code
> exists before its spec. But a spec written months before its phase is fiction — it will be stale by
> the time anyone reads it. So: **the tier we are starting gets full specs; later tiers stay as backlog
> entries** and are specced when their phase begins. Tiers 1–3 are specced ([10](specs/10-ghosting-detection.md)–[12](specs/12-account-recovery.md),
> [13](specs/13-application-timeline.md)–[15](specs/15-follow-up-reminders.md), [16](specs/16-site-adapters.md)–[18](specs/18-duplicate-detection.md));
> Tiers 4–5 are not, by design.

**Status legend:** ⬜ not started · 🟡 in progress · ✅ done

---

## Tier 1 — the product's own promise is half-delivered

These are not enhancements. Each one is a hole a first-time user falls into.

| # | Item | Spec | Status |
| --- | --- | --- | --- |
| 1.1 | **Ghosting detection (silence timer)** | [Spec 10](specs/10-ghosting-detection.md) | ✅ |
| 1.2 | **Manual job entry** (add + edit without the extension) | [Spec 11](specs/11-manual-job-entry.md) | ✅ |
| 1.3 | **Account recovery** (password reset) | [Spec 12](specs/12-account-recovery.md) | ✅ |

**1.1 — Why it leads.** The product is called a *Ghosting Detector*, and it detects exactly one kind of
ghost: a **fake posting**. It has nothing to say about the far more common experience — you applied,
and nobody ever replied. `ghosted` is a Kanban lane the user drags cards into **by hand**. The
timestamps are already kept honestly (`applied_at` is stamped on the first transition into `applied`
and shown in the detail dialog), but **nothing computes elapsed time from them** — so the partial index
[`0002_applied_at.sql`](../supabase/migrations/0002_applied_at.sql) built for "applied and awaiting a
reply" has no query. The data is there; the reasoning on top of it is not.

**1.2 — Why it leads.** The only `INSERT` in the codebase is in
[`/api/parse-job`](../src/app/api/parse-job/route.ts). A referral, an email application, or any site
without an adapter is **untrackable**. The dashboard is dead weight until the user installs a Chrome
extension — which is also the whole onboarding funnel resting on one unpublished artifact.

**1.3 — Why it leads.** There is no `reset`, `forgot`, OAuth, or magic-link path anywhere in
[`src/features/auth/`](../src/features/auth/). A user who forgets their password is locked out
permanently, and there is no support path to let them back in.

---

## Tier 2 — turn a database into an insight

**Order corrected after Tier 1 shipped**, as the working note at the bottom of this file instructs.
2.1 was listed first and cannot be built first: `status_changed_at` (Phase 14) records only the
*current* lane's entry time, so "time to first response" computed from it is **wrong** for any job
that moved on past its first reply — plausible and wrong, which is worse than absent. The event log in
2.2 is the honest source, so it goes first and the analytics are specced against it.

| # | Item | Spec | Status |
| --- | --- | --- | --- |
| 2.2 | **Application timeline + notes** (event log; `description` stops doubling as notes) | [Spec 13](specs/13-application-timeline.md) | ✅ Phase 17 |
| 2.1 | **Time-based analytics** (response rate, median time-to-reply, pace, slices) | [Spec 14](specs/14-time-analytics.md) | ✅ Phase 18 |
| 2.3 | **Follow-up reminders** | [Spec 15](specs/15-follow-up-reminders.md) | 🟡 **Blocked — needs a decision** |

**2.3 is blocked on you, not on code.** It is the only item in this backlog that cannot be built from
the repo: it needs an email vendor, an API key, a sending domain with DNS records, and a scheduler.
[Spec 15 §3](specs/15-follow-up-reminders.md) lays out the options with a recommendation (Resend +
Vercel Cron) and states exactly what is needed. Everything after that decision is specced and ready.

## Tier 3 — capture reach and reliability

**Specced 2026-07-22, ✅ closed 2026-07-23** (Phases 19–21). The three items were ordered by
dependency, not by size: adapters widen capture, the retry queue makes capture survive the network,
and duplicate detection cleans up what the first two multiply. That ordering held — 3.3's 30-day
repost floor exists *because* 3.1 shipped, and 3.2's "`duplicate_job` counts as success" is what kept
3.3 from having to invent a second meaning for that code.

**Tier 4's code half is now complete** — Specs 19/20/21 shipped as Phases 24/23/22; only the two
non-spec items (4.3 Edge WAF, 4.4 Chrome Web Store) remain. Full status is in the
[Tier 4 table below](#tier-4--things-a-real-saas-cannot-skip).

| # | Item | Spec | Status |
| --- | --- | --- | --- |
| 3.1 | **More site adapters** | [Spec 16](specs/16-site-adapters.md) | ✅ Phase 19 (one PR per board) — NoFluffJobs ✅, theprotocol.it ✅, Bulldogjob ✅, RocketJobs ✅, Indeed ✅; Glassdoor ❌ dropped (§6.3) |
| 3.2 | **Failed-capture retry queue** | [Spec 17](specs/17-capture-retry-queue.md) | ✅ Phase 20 ([change log](changes/2026-07-23-phase-20-retry-queue.md)) |
| 3.3 | **Duplicate / repost detection** | [Spec 18](specs/18-duplicate-detection.md) | ✅ Phase 21 ([change log](changes/2026-07-23-phase-21-duplicates.md)) — **Tier 3 closed** |

**3.1 — the gap.** Three adapters existed: justjoin.it, pracuj.pl, LinkedIn — **NoFluffJobs**
([change log](changes/2026-07-22-phase-19-nofluffjobs-adapter.md)), **theprotocol.it**
([change log](changes/2026-07-22-phase-19-theprotocol-adapter.md)) and **Bulldogjob**
([change log](changes/2026-07-22-phase-19-bulldogjob-adapter.md)) all landed 2026-07-22, and
**RocketJobs** ([change log](changes/2026-07-23-phase-19-rocketjobs-adapter.md)) and **Indeed**
([change log](changes/2026-07-23-phase-19-indeed-adapter.md)) on 2026-07-23. **Glassdoor closed the
phase by being dropped** ([change log](changes/2026-07-23-phase-19-glassdoor-dropped.md)): it had a
match pattern in the manifest and **no adapter behind it**, and no markup could be obtained to build
one — every route answers a non-browser client with a 403 security wall and `robots.txt` disallows the
posting paths, neither of which was circumvented. So the pattern was removed, exactly as
[Spec 16 §6.3](specs/16-site-adapters.md) pre-authorised. Coverage: **3 boards → 8**. JSON-LD covers some boards
for free, but [Spec 16 §3.1](specs/16-site-adapters.md) records why every board still needs a minimal
DOM adapter: `renderedTitle` is the veto that rejects a stale JSON-LD block after an SPA navigation,
and without it the second job opened on a client-routed board is captured as the first. theprotocol.it
then showed the other end of that spectrum — a board with **no `JobPosting` block at all**, where the
adapter is the whole draft (§3 amendment) and the stale-data risk moves to the framework's own SSR
payload (§3.2). Indeed showed the third: a board whose JSON-LD is good but carries **no `url`**, so
the rendered title is the *only* stale-block guard — which is why its unsampled side-pane route was
dropped from the manifest rather than claimed (§5 amendment).

**3.2 — closed.** [`api.ts`](../extension/src/background/api.ts) returned `network_error` and the
capture was **gone**. The auto-capture save fires *during a navigation*, possibly offline or with an
expired session: the moment capture matters most is the moment it is least reliable, and the failure
was silent. Shipped 2026-07-23 as a `chrome.storage.local` queue drained on the next service-worker
wake ([change log](changes/2026-07-23-phase-20-retry-queue.md)) — retryable outcomes only, `401`
*held* rather than attempted, and `duplicate_job` treated as **success**, which is what makes a replay
of a save that already landed harmless. One box left, and it is a human one: the offline round-trip
against a reloaded unpacked build.

**3.3 — closed, and with it Tier 3.** `uniq_jobs_user_url` caught the same URL twice and nothing
else. The same role captured from LinkedIn *and* pracuj.pl was two cards — and 3.1 made that worse in
direct proportion to how well it worked. Shipped 2026-07-23
([change log](changes/2026-07-23-phase-21-duplicates.md)) as a hard company gate in front of a Dice
bigram title match at write time, where **a fuzzy match never blocks the save** — it is recorded on
the row and the user decides. Repost detection now reads the user's **own** history (different URL,
same role, ≥30 days) instead of trusting the page to admit it, with the 30-day floor there precisely
so 3.1's extra board coverage does not manufacture ghost signals out of one campaign posted four
places in one day. One box left open on purpose: §8's two route-level assertions have nowhere to live
until `/api/parse-job` gets an integration test.

---

## Tier 4 — things a real SaaS cannot skip

**Specced 2026-07-27 (the code half).** [Spec 19](specs/19-data-rights.md), [Spec 20](specs/20-observability.md)
and [Spec 21](specs/21-extension-versioning.md) cover 4.1/4.2/4.5 → Phases **24 / 23 / 22**. Two items
get **no spec by design**: 4.3 is platform config already in [Spec 09 §8](specs/09-abuse-protection.md),
and 4.4 is an external store review whose only in-repo part is a small Spec 08 CTA amendment. **Build
order is 22 → 23 → 21… no:** dependency order is **Phase 22 (Spec 21, versioning) → Phase 23 (Spec 20,
observability, consumes the version) → Phase 24 (Spec 19, data rights, independent)**. See the
[change log](changes/2026-07-27-tier-4-specs.md). **Phase 22 shipped 2026-07-27**
([change log](changes/2026-07-27-phase-22-extension-versioning.md)); **Phase 23 shipped 2026-07-27**
([change log](changes/2026-07-27-phase-23-observability.md)); **Phase 24 shipped 2026-07-28**
([change log](changes/2026-07-27-phase-24-data-rights.md)) — **the code half of Tier 4 is now
complete**; only the two non-spec items (4.3 Edge WAF, 4.4 Chrome Web Store) remain.

| # | Item | Spec / Phase | Notes |
| --- | --- | --- | --- |
| 4.5 | **Extension versioning & release discipline** | [Spec 21](specs/21-extension-versioning.md) / Phase 22 ✅ | Shipped 2026-07-27 ([change log](changes/2026-07-27-phase-22-extension-versioning.md)). `EXTENSION_VERSION` now lives in [`version.ts`](../extension/src/shared/version.ts), independent of `package.json`; `manifest.config.ts` reads it, the popup surfaces it, and it rides the parse ingress as an **optional, back-compatible** field (older builds send nothing → recorded `null`; recorded, never trusted). First published version pinned at **`1.0.0`** — the one number that cannot be renumbered. It travels with the queued payload by construction (Phase 20), so a cross-build drain attributes to the extracting build. |
| 4.2 | **Observability** | [Spec 20](specs/20-observability.md) / Phase 23 ✅ | Shipped 2026-07-27 ([change log](changes/2026-07-27-phase-23-observability.md)). In-repo `parse_failures` table (migration `0011`, RLS-locked, `security definer` writer) + operator-only `/admin/observability` dashboard over Sentry — records **host, not URL; no `user_id`**; best-effort so it never changes the response. The limiter's fail-open now records `rate_limit_store_unavailable` alongside its `console.warn`. Gate is **404 for non-operators** via **RBAC** — migration `0012_user_roles.sql` (`app_role` enum + RLS-locked `user_roles` + `has_role` `security definer` fn), replacing the initial `ADMIN_EMAILS` allowlist after a mid-phase course-correction (authz should be data, not a mutable email in deploy-time config); fails closed. **Operator action:** grant the role with a SQL `insert into public.user_roles`, no redeploy. |
| 4.1 | **GDPR: export, deletion, privacy policy** | [Spec 19](specs/19-data-rights.md) / Phase 24 ✅ | Shipped 2026-07-28 ([change log](changes/2026-07-27-phase-24-data-rights.md)). Export = JSON document + CSV of jobs, assembled from four RLS-scoped selects (the pure `export.ts` under the gate; escaping + BOM tested). Deletion = the **one** sanctioned service-role write (`auth.admin.deleteUser`), id **always** from `auth.getUser()` never the body, typed-email confirm, rate-limited, cascade does the children. New authenticated `/settings` page (in `PROTECTED_PREFIXES`) + public `/privacy` (pl/en `privacy` namespace, controller/contact/host **placeholders** flagged, legal-review banner). Footer `/privacy` link on landing + app. **No migration** — the cascade was already wired. |
| 4.3 | **Edge WAF configuration** | **not a spec** — [Spec 09 §8](specs/09-abuse-protection.md) | Already specified; still not applied. **Not a code task** — Vercel/Cloudflare configuration in the hosting platform. Delivered as a platform apply-checklist, not a PR against this repo. |
| 4.4 | **Chrome Web Store listing + landing page "Add to Chrome" CTA** | **not a spec** — external + Spec 08 amendment | The extension is the entire capture funnel and is not distributed. Needs store assets, a privacy disclosure (Spec 19's `/privacy`), and a review cycle — lead time, so start it before it blocks. **The landing page CTA is the last step of this item, not separate work**: today [Spec 08 §2 row 2](specs/08-landing-page.md) sends the hero's primary CTA to `/login`, and "① install the extension" in how-it-works is prose with no link — there is no `chrome.google.com/webstore/...` URL anywhere in the repo to point a button at. Wiring an "Add to Chrome" button before the listing exists means linking to a placeholder, the same trust cost Spec 16 refuses to pay with a stale adapter. **Order:** submit for review → get the listing URL → then land the CTA (hero secondary action, alongside step ① in how-it-works) as a small Spec 08 amendment, not a new spec. **Depends on 4.5 shipping first** (the first published version). |

---

## Tier 5 — engineering debt (known and tracked) — ✅ **closed**

**Specced and shipped 2026-07-28 as Phase 25**, all four items in one PR
([change log](changes/2026-07-28-phase-25-tier-5.md)). Two specs carry it, split along the one line
the items fall on: [Spec 22 — Closing the Quality Gate](specs/22-closing-the-gate.md) for the three
*"this works and is proven by nothing"* items (5.1, 5.2, 5.4) and
[Spec 23 — The Board at Scale](specs/23-board-at-scale.md) for the one *"this does not scale"* item
(5.3). Migration `0013_board_indexes.sql` (applied).

| # | Item | Notes |
| --- | --- | --- |
| 5.1 | **Keyboard-drag e2e** ✅ | [`e2e/board-keyboard-dnd.spec.ts`](../e2e/board-keyboard-dnd.spec.ts) drives the real grip handle (lift → steer → drop) and asserts the badges follow, the drop appends, `Escape` cancels, and the ⋮ menu produces the **same** board. The three risks [Spec 22 §3.1](specs/22-closing-the-gate.md) predicted were all healthy; the one it did not predict made the feature useless — dnd-kit's default coordinate getter moves **25 px** per arrow press, so crossing one column took ~4 presses through no visible state. [`keyboard-drag.ts`](../src/features/jobs/lib/keyboard-drag.ts) makes one press step one column, clamping at the ends rather than wrapping (§3.4). **Pointer dragging stays untested on purpose** — it is the path a human exercises daily, and synthesising it through real collision detection is the classic flaky e2e. |
| 5.2 | **Extension e2e + popup a11y** ✅ | A second Playwright project (`extension`) loads the **built** `extension/dist` via `chromium.launchPersistentContext` with `channel: 'chromium'` — an extension is a launch flag, so there is no `browser` path and it cannot share the web project's fixtures. **No `chrome.*` stubbing** (§4.4). Four assertions: the worker registers and `version === EXTENSION_VERSION`; the popup renders signed-out with no CSP refusal; the popup passes axe in **both themes** at 400×600 sharing `e2e/axe.ts`; and an Apply click is captured → `401` → **queued, badged, explained**, closing [Spec 17 §10](specs/17-capture-retry-queue.md)'s last box. The save is expected to fail and no test may make it succeed. It found a real defect: a *queued* capture was reported to the page as failed and re-armed `captured = false` (§4.5). |
| 5.3 | **Board scale** (incl. the search index) ✅ | Filed as *slow*; reading it turned up something **wrong**: PostgREST caps a plain `select()` at 1 000 rows silently, so the board lost cards, undercounted the funnel and computed the response rate over a subset. Now a **paged, complete-but-light** fetch — `description` (the largest column, rendered by nothing on the board) is dropped from the query and fetched on demand by the detail dialog. "Not loaded" is a **type**, not a `null`: `BoardJob` *omits* the key, so a component that has not fetched it cannot construct a `Job` and cannot write a `null` over a real posting. Columns virtualize above 50 cards ([`window.ts`](../src/features/jobs/lib/window.ts), pure + tested — every way this goes wrong is arithmetic). Migration `0013` drops the redundant `idx_jobs_user_status`. **No `pg_trgm` index:** its stated trigger — "the moment the dashboard stops doing one `select('*')`" — meant *the moment search moves to the server*, and it has not; search stays client-side over the complete store ([Spec 23 §2](specs/23-board-at-scale.md)), so a GIN index would serve no query, and the migration says so at length. |
| 5.4 | **`/preview` upkeep** ✅ | [`mock-jobs.test.ts`](../src/app/preview/mock-jobs.test.ts) is **exhaustive by construction** — it iterates the exported enum arrays rather than listing values, so adding a `JobStatus`, `ContractType`, `DuplicateStatus`, ghost band, silence stage or required `Job` column fails a unit test until a fixture covers it; every row is `Job.parse`d. The remaining human obligation is one line, now written down as such: `/preview` and `/dashboard` share `DashboardShell`, so a panel inside it lands in both for free — a board surface added **outside** that shell still has to be mirrored by hand. |

---

## Tier 6 — engagement & momentum analytics — ✅ **closed**

**Specced and shipped 2026-07-28 as Phase 26**, all six items in one PR
([Spec 24](specs/24-momentum-analytics.md), [change log](changes/2026-07-28-phase-26-momentum-analytics.md)).
Migration `0014_weekly_target.sql` (applied) — one nullable bounded `smallint` on `public.users` for
6.3's target, the tier's only new stored state, exactly as this file predicted. Both rules below were
held: every count is over `applied` events, and **nothing in the tier is green, amber or red**.
The day-boundary warning in rule 1 turned out to be the phase's governing decision — see
[Spec 24 §2](specs/24-momentum-analytics.md).

**Requested 2026-07-27.** Not a hole anyone falls into — these make an already-working product
*motivating*. Everything the analytics show today is about the market (Phase 18's response rate) or the
posting (the ghost score); nothing reflects the user's **own effort** back at them — *am I keeping the
search up?* That is the gap this tier fills, and it is cheap: all of it is derivable from data already
kept, no migration, except where noted. Unspecced by design (the tier-start rule at the top of this
file) — each becomes a `docs/specs/` entry when its phase begins.

**Two rules a builder here must not break.**

1. **Count the right event.** "An application" is the transition into `applied` in the Phase 17
   `job_events` log — **not** `jobs.created_at`. A saved-but-not-applied card is not an application;
   this is the rule [`time-stats.ts`](../src/features/analytics/time-stats.ts) already enforces ("a job
   with no `applied` event is not an application"). Every count below is over `applied` events, so a
   "today" figure means *applied today*, not *saved today*. Watch the **day boundary**: `requestNow()`
   is server UTC, and "today" is the user's local day — bucket by the viewer's timezone (client-side, or
   a stored offset), or a late-evening application lands on tomorrow's bar.
2. **No ghost colour.** Green/amber/red is ghost risk only (Spec 07, and the explicit Phase 18 rule that
   *nothing* in the Insights block is coloured — a quiet week is not a failure state). Charts use the
   `bg-chart-*` palette (cobalt-led), figures are `font-mono tabular-nums`.

| # | Item | Data | Notes |
| --- | --- | --- | --- |
| 6.1 | **Applications-today counter** (dashboard) ✅ | existing | Shipped in the board summary (`countAppliedOn`), bucketed by the **viewer's** day, not the server's — [`timezone.ts`](../src/lib/timezone.ts) resolves a `DIA_TZ` cookie on the server (the `NEXT_LOCALE` architecture) so the figure exists at SSR and the a11y gate can see it; the resolver treats the cookie as attacker-controlled and never throws. A small KPI — *N applications today* — near the board summary. The user's core ask: at-a-glance proof the day is (or isn't) moving. Same `applied`-event source as 6.2. |
| 6.2 | **Applications-per-day chart** (analytics) ✅ | existing | `dailySeries` — 14 days, oldest first, **every day present including the zeros** (a series that omits empty days redraws a dead stretch as a busy one). The optional overlay was taken: responses ride a second `bg-chart-2` series bucketed by the day the reply **arrived**, not the day the application was sent. A bar/area timeline of applies over the last N days — reveals streaks and dead stretches a single "per week" number hides. Optionally overlay *responses received* on the same axis (a second `bg-chart-*` series) so effort and reply arrive side by side. |
| 6.3 | **Activity streak + weekly pace-to-target** ✅ | existing + a user-set target (migration `0014`) | `streak` anchors at **today or yesterday** — a day is not over until it is over, and a streak that breaks at 00:01 is a lie told by a clock. `weeklyProgress` is a **rolling** seven days (a Monday reset would wipe a Sunday burst) and its `ratio` is uncapped, so 10 against a target of 5 reads as 10/5; only the drawn bar clamps. The target is nullable and **absent means no row renders** — a dashboard that nags is one people stop opening. Consecutive days with ≥1 apply, and this week's count against a goal the user sets (e.g. 5/week). Phase 18 already computes applications/week; this gives it a target to sit against. The only item needing new stored state (the target) — a settings row, not a migration-heavy feature. |
| 6.4 | **Application → interview → offer funnel** ✅ | existing | `reachFunnel` reads the **event log**, not the lanes — which is the whole point: by current lane, a user with four interviews behind them and four rejections in front of them has interviewed **zero** times. A stage re-entered twice counts once; an offer need not have passed through `interviewing`. Counts (and conversion %) across the pipeline: of everything applied, how many reached `interviewing`, then `offer`. Distinct from the Kanban lanes (which show *current* position) — this is cumulative reach, the honest "is any of this working" view. Denominator honesty as in Phase 18: exclude jobs with no `applied` event. |
| 6.5 | **Response-time distribution** ✅ | existing | `responseTimeHistogram` — six buckets (`0-1` … `31+`), gap-free and open-ended (pinned by a test that walks every whole day 0–60), days **floored** so `1.9` is a day-one reply, a negative skew clamped to day zero rather than dropped, and the card withheld entirely below `MIN_SAMPLE`. Phase 18 gives median + p75 days-to-first-reply; a small histogram shows the *shape* — a bimodal "fast or never" is a different world than a steady two-week norm, and the median hides it. |
| 6.6 | **Source effectiveness** (volume × response rate) ✅ | existing | **Not a new metric** — `sliceBy` has always computed the volume behind each slice (it is what the groups are sorted by) and the panel discarded it, so `100%` off one application looked exactly like `12%` off forty. The row now carries `n=…`. One number stopped being hidden. Phase 18 already slices response rate by source, but a 1-of-1 source reads as 100%. Pair the rate with the volume behind it so "LinkedIn: 40 applied, 12% reply" beats a misleading perfect score off one data point (respect `MIN_SAMPLE`). |

**Where it lives.** 6.1 is the dashboard shell (near the existing board/ghost summary); 6.2 and 6.4–6.6
extend the analytics **Insights** card built in Phase 18; 6.3 spans both (streak on the board, target in
settings). All of 6.1–6.2 and 6.4–6.6 are pure functions over the event log — colocate them beside
`time-stats.ts` under the 85% gate, exactly as Phase 18 did.

---

## Tier 7 — traffic analytics & attack visibility

The first tier opened after every earlier in-repo tier closed. One spec,
[25 — Traffic Analytics & Attack Visibility](specs/25-traffic-analytics.md), covering three questions
that look like one and are not:

- **7.1 — What people see.** Page views and a closed set of three named events on the **public**
  surface, through a **cookieless** vendor (§4.4's table; the choice itself is §4.5, and it is the
  user's). The load-bearing rule is that **the URL is scrubbed before it is sent** — `?job=<uuid>` is a
  row in someone's board and `/reset-password/confirm?…` is a live credential, and neither may reach a
  third party. Constraint that cannot bend: Phase 24 published "no trackers, no cookie banner", so a
  vendor that needs consent does not add analytics, it adds a banner, a consent store and a false
  sentence in `/privacy`.
- ~~**7.2 — What endpoints get called.**~~ ✅ **shipped 2026-07-29 as Phase 27a**
  ([change log](changes/2026-07-29-phase-27a-traffic-panel.md)). Already counted, never read: Spec 09's
  limiter writes a row per caller per window for the parse ingress and the whole auth surface. Now a
  **Traffic panel** on the existing operator page — volume, distinct subjects, rejections, last 24 hours
  (the table self-prunes past that) — that **aggregates and never lists a subject**, because `subject`
  holds plaintext IPs and the moment they are rendered this stops being a counter and becomes a
  surveillance surface. No migration, no vendor, no new table.
- **7.3 — Are we being DDoSed.** **Not code, and not answerable in-app**: a flood never executes
  JavaScript, and if it reaches the application the application is already down. This is Tier 4.3's Edge
  WAF ([Spec 09 §8](specs/09-abuse-protection.md)); 7.2 shows the symptom and links to the control.

**7.2 is done; 7.1 is what is left, and it is still blocked on one decision** — the vendor row (§4.5).
Recommended: Vercel Web Analytics if the app is deployed on Vercel (it adds no company the hosting has
not already added), Umami Cloud EU otherwise. 7.3 is 4.3, and stays external.

---

## Tier 8 — the things no spec was ever written for

Tiers 1–7 were each aimed at a **capability** the product was missing, and each got a spec because
somebody noticed the capability was missing. This tier is what that process cannot find: the surfaces
nobody specced because nobody was looking at them — the screen a brand-new user sees, the screen a
crashed page shows, the icon in the toolbar, the board on a phone. None of it is a feature request.
Most of it is a gap between what the product does and what it looks like it does.

Two of the ten items are **not** cosmetic and are the reason the tier is not last: **8.3** (the mark)
is a hard blocker in front of Tier 4.4 — the Chrome Web Store requires a 128×128 icon and the manifest
declares none at all, so the store submission cannot be prepared, let alone reviewed — and **8.9**
(sign-in methods) has provider registration and, for Meta, an app review with external lead time.

Seven specs, [26](specs/26-dead-ends.md)–[32](specs/32-ingress-under-test.md).

- **8.1 — The empty board is a dead end.** ✅ **Shipped as Phase 28**
  ([change log](changes/2026-07-30-phase-28-dead-ends.md)) — the action row moved *above* the branch and
  is rendered by both states, so the add-job trigger cannot be lost to a layout decision again; the
  empty panel explains what the board is for and carries a prominent trigger, and `/preview?rows=0`
  puts the state in front of the axe gate for the first time. `board.tsx` early-returned a bare `Card` when
  `jobs.length === 0`, and `<AddJobDialog />` lives in the *other* branch. So the one screen every user
  sees first — before the extension, before a single capture — states that the board is empty and
  offers **no way to change that**. The dashboard is inert until a Chrome extension is installed, which
  is the exact problem Phase 15 built manual entry to solve; the entry point just never reached the
  empty state. → [Spec 26](specs/26-dead-ends.md), Phase 28.
- **8.2 — The extension popup has no way out.** ✅ **Shipped as Phase 28**
  ([change log](changes/2026-07-30-phase-28-dead-ends.md)) — the popup names the account and offers
  **"Manage account"** → `${API_BASE}/settings`, and the real sign-out landed on that page's Account tab.
  A remote sign-out ingress was rejected because it would make [Spec 17
  §7](specs/17-capture-retry-queue.md) stale. Signed in as the wrong account on a shared machine,
  the popup offers nothing: there is no sign-out control anywhere in `extension/src/`. And the fix is
  not the obvious one — the extension **holds no session**, it rides the web app's cookie
  (`credentials: 'include'`), so it has nothing local to clear and must point at the surface that owns
  the cookie. → [Spec 26](specs/26-dead-ends.md), Phase 28.
- **8.3 — The product has no mark.** `src/app/favicon.ico` is Next's default; `public/` holds Next's
  four stock SVGs; `extension/manifest.config.ts` declares **no `icons` and no `action.default_icon`**,
  so Chrome renders a grey puzzle piece in the toolbar of a product whose whole job is to be clicked
  there. There is no `opengraph-image`, so every shared link is a bare grey card, and no `sitemap.ts`
  or `robots.ts`, so the public surface is uncrawled while `/preview` and `/dashboard` are not
  disallowed. **Blocks 4.4.** → [Spec 27](specs/27-the-mark.md), Phase 29.
- **8.4 — There is no error, not-found or loading boundary.** No `error.tsx`, `global-error.tsx`,
  `not-found.tsx` or `loading.tsx` exists anywhere under `src/app/`. A thrown Server Component,
  a Supabase outage or `/job/<someone-else's-uuid>` hands the user Next's default page — **in English,
  in a Polish-default product**, with no way back to the board. → [Spec 28](specs/28-the-frame.md),
  Phase 30.
- **8.5 — There are no security response headers.** `next.config.ts` is the generated stub with an
  empty object in it: no CSP, no `Referrer-Policy`, no `X-Content-Type-Options`, no
  `Permissions-Policy`, no frame-ancestors. The app is careful about *its own* trust boundaries (Zod,
  RLS, the limiter) and tells the browser nothing about what the page may do. **Ordering note:** this
  must land **before** 7.1's vendor script, or the analytics phase's first symptom is a silently
  blocked beacon. → [Spec 28](specs/28-the-frame.md), Phase 30.
- **8.6 — The board is unusable on a phone.** Six columns at `min-w-44` is ~1 056 px of minimum
  content: on a 375 px viewport that is **two lanes visible out of six**, inside a horizontal scroller,
  with touch drag competing against that same scroll. A job seeker checks their applications on a
  phone. → [Spec 29](specs/29-board-on-a-phone.md), Phase 31.
- **8.7 — Nothing on a card can be scheduled.** ✅ **Shipped as Phase 32**
  ([change log](changes/2026-08-03-phase-32-dates-and-archive.md)) — one nullable `next_action_at`,
  whose kind is derived from `status` (the lane already implies whether it's a deadline, a follow-up, an
  interview or a decision), rendered on the card and in the dialog with a relative label in the viewer's
  timezone. Overdue earns weight, never a colour — that trio is ghost risk alone. → [Spec
  30](specs/30-dates-and-archive.md), Phase 32.
- **8.8 — There is no archive, so the board only grows.** ✅ **Shipped as Phase 32**
  ([change log](changes/2026-08-03-phase-32-dates-and-archive.md)) — archiving is a view, not a delete:
  `archived_at` is settable only through the new `archiveJob`/`restoreJob` Server Actions (absent from
  every client-writable schema), the board hides archived cards behind a per-column one-click reveal,
  and every metric — response rate, funnel, "Total jobs" — stays archive-**inclusive**, pinned by tests.
  The silence panel and "at-risk pursued" insight exclude archived jobs (prompts, not counts). No
  confirmation on archive; it's reversible. → [Spec 30](specs/30-dates-and-archive.md), Phase 32.
- **8.9 — There is one way to sign in.** ✅ **Shipped as Phase 33**
  ([change log](changes/2026-08-04-phase-33-sign-in-methods.md)) — Google and GitHub landed beside
  email/password; identity linking only fires on a **verified** provider email (Supabase dashboard
  config, outside the repo). `/auth/callback`'s existing `next` allowlist is reused as-is, and the
  extension needed **no work at all** — it authenticates with the web cookie, so both providers reach
  it for free. **Facebook shipped absent, not disabled**, on the Glassdoor precedent (Spec 16 §6.3):
  timeboxed and deferred rather than blocking the phase on Meta App Review. →
  [Spec 31](specs/31-sign-in-methods.md), Phase 33.
- **8.10 — The ingress's assembly is untested.** `/api/parse-job` runs the densest sequence in the
  repo — IP limit *before* auth, user limit, Zod, two-tier extraction merge, ghost score, duplicate
  scan, insert, failure recorder, six response codes — and `e2e/parse-job.spec.ts` asserts exactly two
  of them (`400 invalid_request`, `401 unauthenticated`), neither of which reaches the authenticated
  pipeline. Every *module* is covered; the *wiring between them* is not, which is why [Spec 18
  §8](specs/18-duplicate-detection.md) is ticked **open** rather than shut. → [Spec
  32](specs/32-ingress-under-test.md), Phase 34 (order-independent).

**Nothing in this tier is blocked on a decision.** Both that were are answered: the mark is generated
in-repo as candidates for the user to choose from (Phase 29a), and the provider list is settled. Two
items have work **outside** the repo — 8.9's provider registration (Supabase dashboard, as with
[Spec 12](specs/12-account-recovery.md)) and Meta's app review for Facebook, deferred rather than
built — and both are sequenced so that the in-repo half ships without waiting on them.

---

## Tier 9 — the employer response signal

Every tier so far was found by *looking* — at what the last tier implied (1–7), or at what a sweep of the
repo showed nobody had specced (8). This one arrived as a request, and it is the first tier that did:
**a ranking of the companies that ghost the most.**

It became something better on the way in. A public register of named employers ordered by
unanswered-application rate is a published claim about identified third parties built from single-source
unverified data — it needs a right of reply, a correction procedure, a moderation posture and a lawyer,
and it would have been blocked on a publication decision. Pointed at the **ghost score** instead of at a
page, the same numbers need none of that and do more good, because they arrive inside the badge on the
card at the moment of the decision rather than on a page nobody visits twice.

One spec, [33](specs/33-employer-response-signal.md). One item.

- ~~**9.1 — The ghost score knows nothing about the employer.**~~ ✅ All nine rules in
  [`rules.ts`](../src/features/ghostbuster/rules.ts) are properties of **the page** — age, expiry,
  salary disclosure, boilerplate, domain match. They are proxies for the thing the score is trying to
  predict, and the thing itself has been in the database unread since Phase 17: every status move is an
  append-only event, so per employer we know how many applications went out and how many were ever
  answered. A tenth rule, `employer_rarely_replies`, is fed by that aggregate — bounded, raise-only,
  emitting **nothing** for an unknown employer, and carrying a band rather than a count. The aggregate is
  a **score input, not a page**, enforced structurally: the SQL function takes one company and returns one
  row, so no query in the system can produce a ranking. → [Spec 33](specs/33-employer-response-signal.md),
  Phase 35, migration `0017` (applied to production only on 2026-12-12; see Tier 10).

**Nothing in this tier is blocked.** Its three real costs are written down in the spec rather than
discovered later: a `company_key` column (because grouping happens in SQL and the canonical normalizer is
TypeScript — a second SQL normalizer is refused on [Spec 23](specs/23-board-at-scale.md)'s precedent), a
fourth `security definer` RPC (**never** the service-role client — CLAUDE.md §8.5 sanctions exactly two
uses), and one Art. 13 sentence in both catalogs, because data from user A now influences user B's score
whether or not anything is published.

---

## Tier 10 — the board after months of use

Two requests from the user, both about a board that has been in use long enough to fill up. One spec,
[34](specs/34-period-and-auto-ghost.md), one phase.

- ~~**10.1 — There is no "this month" view.**~~ ✅ The board and analytics show every job ever saved. The
  default view is now the viewer's current month by `applied_at`, with any from–to date range or "all";
  jobs never applied to stay visible. Momentum stays anchored to today. → Spec 34 §2, Phase 36.
- ~~**10.2 — Silence never resolves itself.**~~ ✅ A job silent in `applied` for 30 days now moves to
  `ghosted` by a daily `pg_cron` job, labelled *automatic* in the timeline. Spec 10's "never move a card"
  is amended for this one lane, at the user's request; `interviewing` still only suggests.
  → Spec 34 §3, Phase 36, migration `0018`.

**Found on the way in:** Phase 35 recorded `0017` as applied, but production never received it, so
**every save failed with `internal_error`** (`column jobs.company_key does not exist`) from that deploy
until 2026-12-12, when it was pushed. The lesson for every migration phase: confirm with
`npm run db:push -- --dry-run` *after* the push that nothing is pending, rather than recording "applied"
from the local run.

---

## Tier 11 — the reply lives in the mailbox

One request from the user: *let the app read recruitment email*. One spec,
[35](specs/35-inbound-email.md), one phase.

- ⬜ **11.1 — The board never hears back.** The fact that moves an application (the company replied)
  arrives in the user's inbox, and Phase 36's automatic ghosting then overtakes an unread rejection.
  A per-user **forwarding address** (Cloudflare Email Routing → Worker → HMAC-signed ingress)
  classifies forwarded mail with deterministic pl/en rules and attaches a **suggestion** to the
  matching card. It never moves one. No body stored, no OAuth/IMAP, no LLM.
  → Spec 35, Phase 37, migration `0019`. **Blocked outside the repo** on a domain with DNS on
  Cloudflare (Spec 35 §12).

---

## Working order

1. ~~**Tier 1** — three phases (14, 15, 16), one PR each, in the listed order.~~ ✅
2. ~~Re-read this file before starting Tier 2 — shipping Tier 1 will change what Tier 2 should be.~~ ✅
   (it did: 2.2 was reordered ahead of 2.1.)
3. **Tier 2** is closed as far as code can close it — 2.2 and 2.1 shipped as Phases 17 and 18; **2.3
   is blocked on a decision, not on work**, so it does not hold the queue.
4. **Tier 3** — Phases 19 → 20 → 21 in that order. Phase 19 is **one PR per board**, so it is the
   easiest work here to pick up and put down.
5. ~~Re-read this file before starting Tier 4 — as above, shipping Tier 3 will change what it should
   be. [Spec 16 §7](specs/16-site-adapters.md) already flags one such change: every adapter added
   raises the value of **4.2 observability**, because adapters rot invisibly and nothing reads
   `completeness`.~~ ✅ (it did — observability was built first, Phase 23, for exactly that reason.)
6. ~~**Tier 4's code half** — Phases 22 → 23 → 24 in **dependency** order (versioning feeds
   observability; data rights is independent). Each its own PR.~~ ✅ (22 + 23 + 24 shipped 2026-07-27
   / 07-28.)
7. **4.3** and **4.4** have external lead time (platform config, store review) and are **not code**.
   Start them whenever there is idle time; they do not need to wait their turn. 4.4 now has its
   `/privacy` URL (Phase 24) and its first published version (Phase 22) — both blockers cleared.
8. ~~**Tier 5** (engineering debt) and **Tier 6** (engagement analytics) are what remain in-repo.~~
   **Tier 5 closed 2026-07-28** — all four items in one PR as Phase 25 (Specs 22 + 23,
   [change log](changes/2026-07-28-phase-25-tier-5.md)).
9. ~~**Tier 6** (engagement analytics) is the only in-repo tier left, alongside the two non-code Tier 4
   items. Re-read this file before starting it — as always, shipping changes what the next tier
   should be, and Tier 5 changed two things already: the board's fetch is now **projected and paged**
   (so a Tier 6 metric must read `BoardJob`, or fetch what it needs itself), and the dashboard no
   longer does one `select('*')` — which is the trigger the search-index work was waiting on, should
   search ever move to the server.~~ **Tier 6 closed 2026-07-28** — all six items in one PR as Phase
   26 ([Spec 24](specs/24-momentum-analytics.md),
   [change log](changes/2026-07-28-phase-26-momentum-analytics.md)). The Tier 5 warning held: the
   momentum modules read `BoardJob` and the event log, and none of them needs `description`.
10. **Tier 7 is half shipped:** 7.2 landed as Phase 27a (2026-07-29) because it needed no vendor and
   no migration — it was a read of data the limiter had been writing since Phase 10. **7.1 does not
   start until §4.5's vendor row is picked**, which is the user's call, exactly as Spec 15's email
   provider is.
11. ~~**Every other in-repo tier is closed.** What remains on this file is **4.3** and **4.4** — both
   external, neither a spec. Anything new starts a Tier 7 [sic], and the tier-start rule at the top of
   this file applies to it: re-read this file, then spec it before building it.~~ It did apply, and
   **Tier 8** is the result — specced 2026-07-29 in one docs PR (Specs 26–32), the Tier 3 and Tier 4
   precedent.
12. **Tier 8 in order: 28 → 29 → 30 → 31 → 32 → 33**, one PR each, with **34** (the ingress test)
   order-independent — it touches no product surface, so it can land in any gap. The order is not
   arbitrary and is not by size:
   - **28 first** because it is the smallest thing standing between a new user and using the product
     at all, and it needs nothing from the other six. ✅ **Shipped 2026-07-30**
     ([change log](changes/2026-07-30-phase-28-dead-ends.md)). It left one thing behind for **29**: the
     empty panel describes the extension in prose and links to **nothing**, because 4.4 owns the store
     URL — that paragraph is where the listing link goes the day there is one.
   - **29 next** because it is the only item with a **downstream external dependency**: 4.4 cannot be
     submitted without a 128×128 icon, and store review has lead time nobody controls. Its 29a stage
     (candidate marks → the user picks) is a decision seam; do not build 29b before it is answered.
   - **30 before 7.1**, not because Tier 8 outranks Tier 7 but because a CSP added *after* a vendor
     beacon presents as a mystery outage, and added *before* it is one allowlist entry in a diff.
   - **31 before 32** because reflowing the board is cheaper while the card has fewer things on it,
     and Spec 30 adds a date badge to that card.
   - **33 last of the six** because its Supabase-dashboard half is outside the repo and Meta's review
     is outside everyone's control; Google + GitHub can ship without waiting for Facebook, and Spec 31
     says so explicitly.
13. **Re-read this file before starting Tier 8**, per the rule at the top. Two things Tier 7 already
   changed for it: the operator page now has a Traffic panel (so Spec 27's `robots.ts`/`sitemap.ts`
   have one more surface that must stay unenumerable, not one fewer), and 7.1 remains pending, which
   is the ordering constraint on 8.5 above.
14. ~~**Tier 9 (Phase 35) sits behind Tier 8**, and the ordering is discipline rather than dependency —
   9.1 needs nothing from Phases 29–34 and could technically land in any gap, like 34. It waits because
   Tier 8 is mid-flight and finishing a tier beats starting one. Two things to check when it starts, per
   the tier-start rule: Phase 32 adds an **`archived`** view over the board, and 9.1's aggregate must
   ignore it (an archived application is still an application — the same assertion Spec 30 makes about
   every other metric), and Phase 32's `0016` means 9.1's migration is `0017`, not `0016`.~~ ✅ Shipped
   2026-08-05: `company_response_stats` carries no `archived_at` filter, so an archived job counts like
   any other, and the migration landed as `0017_company_key_and_response_stats.sql` as predicted.
