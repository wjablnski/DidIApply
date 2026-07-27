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

**Tier 4 is next, and is unspecced by design** (see the rule at the top of this file).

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
([change log](changes/2026-07-27-phase-23-observability.md)); Phase 24 (data rights) is next.

| # | Item | Spec / Phase | Notes |
| --- | --- | --- | --- |
| 4.5 | **Extension versioning & release discipline** | [Spec 21](specs/21-extension-versioning.md) / Phase 22 ✅ | Shipped 2026-07-27 ([change log](changes/2026-07-27-phase-22-extension-versioning.md)). `EXTENSION_VERSION` now lives in [`version.ts`](../extension/src/shared/version.ts), independent of `package.json`; `manifest.config.ts` reads it, the popup surfaces it, and it rides the parse ingress as an **optional, back-compatible** field (older builds send nothing → recorded `null`; recorded, never trusted). First published version pinned at **`1.0.0`** — the one number that cannot be renumbered. It travels with the queued payload by construction (Phase 20), so a cross-build drain attributes to the extracting build. |
| 4.2 | **Observability** | [Spec 20](specs/20-observability.md) / Phase 23 ✅ | Shipped 2026-07-27 ([change log](changes/2026-07-27-phase-23-observability.md)). In-repo `parse_failures` table (migration `0011`, RLS-locked, `security definer` writer) + operator-only `/admin/observability` dashboard over Sentry — records **host, not URL; no `user_id`**; best-effort so it never changes the response. The limiter's fail-open now records `rate_limit_store_unavailable` alongside its `console.warn`. Gate is **404 for non-operators** via **RBAC** — migration `0012_user_roles.sql` (`app_role` enum + RLS-locked `user_roles` + `has_role` `security definer` fn), replacing the initial `ADMIN_EMAILS` allowlist after a mid-phase course-correction (authz should be data, not a mutable email in deploy-time config); fails closed. **Operator action:** grant the role with a SQL `insert into public.user_roles`, no redeploy. |
| 4.1 | **GDPR: export, deletion, privacy policy** | [Spec 19](specs/19-data-rights.md) / Phase 24 ⬜ | Polish-default product, EU users, personal data, **no door for erasure**. `on delete cascade` is already wired in [`0001_init.sql`](../supabase/migrations/0001_init.sql), so deletion is a **privilege** problem (Admin API, id bound to the session), not plumbing. Export is a JSON document + CSV of jobs. Privacy policy is a flagged template; its `/privacy` page is the URL 4.4 must point at. No migration. |
| 4.3 | **Edge WAF configuration** | **not a spec** — [Spec 09 §8](specs/09-abuse-protection.md) | Already specified; still not applied. **Not a code task** — Vercel/Cloudflare configuration in the hosting platform. Delivered as a platform apply-checklist, not a PR against this repo. |
| 4.4 | **Chrome Web Store listing + landing page "Add to Chrome" CTA** | **not a spec** — external + Spec 08 amendment | The extension is the entire capture funnel and is not distributed. Needs store assets, a privacy disclosure (Spec 19's `/privacy`), and a review cycle — lead time, so start it before it blocks. **The landing page CTA is the last step of this item, not separate work**: today [Spec 08 §2 row 2](specs/08-landing-page.md) sends the hero's primary CTA to `/login`, and "① install the extension" in how-it-works is prose with no link — there is no `chrome.google.com/webstore/...` URL anywhere in the repo to point a button at. Wiring an "Add to Chrome" button before the listing exists means linking to a placeholder, the same trust cost Spec 16 refuses to pay with a stale adapter. **Order:** submit for review → get the listing URL → then land the CTA (hero secondary action, alongside step ① in how-it-works) as a small Spec 08 amendment, not a new spec. **Depends on 4.5 shipping first** (the first published version). |

---

## Tier 5 — engineering debt (known and tracked)

| # | Item | Notes |
| --- | --- | --- |
| 5.1 | **Keyboard-drag e2e** | [Spec 04 §8](specs/04-dashboard-ui-ux.md) records this gap as "untested", not "absent" — the accessible drag path works and nothing proves it stays working. |
| 5.2 | **Extension e2e + popup a11y** | The extension has no end-to-end coverage at all, and the popup is outside the axe gate that covers every web surface. |
| 5.3 | **Board scale** (incl. the search index) | The board loads every job and filters client-side. Correct at 100 cards, wrong at 2000. Server-side filtering or virtualization — **not urgent**, and premature until someone has 2000 cards. **The text index belongs here, not earlier:** every query the app issues today is already covered (all of them lead with `user_id`, which makes the RLS predicate a seek), and Phase 13 search never reaches the database at all — it filters the loaded array in [`lib/search.ts`](../src/features/jobs/lib/search.ts). A GIN index on `title`/`company` now would index a column no predicate references: pure write amplification on every insert and every status move, and the planner would never open it. **Trigger:** the moment the dashboard stops doing one `select('*')` for the whole board. Then it is `pg_trgm` + `unaccent` over `title`/`company`, with `unaccent` mirroring the folding in `search.ts` (including the manual `ł` case NFD cannot decompose). Also drop `idx_jobs_user_status` whenever `jobs` is next touched — it is a strict prefix of `jobs_user_status_position_idx` and serves nothing that index does not. |
| 5.4 | **`/preview` upkeep** | Kept alive for the a11y gate ([Spec 05 §6](specs/05-testing-strategy.md)) with a manual keep-in-sync obligation, which is exactly the kind of obligation that gets forgotten. |

---

## Working order

1. ~~**Tier 1** — three phases (14, 15, 16), one PR each, in the listed order.~~ ✅
2. ~~Re-read this file before starting Tier 2 — shipping Tier 1 will change what Tier 2 should be.~~ ✅
   (it did: 2.2 was reordered ahead of 2.1.)
3. **Tier 2** is closed as far as code can close it — 2.2 and 2.1 shipped as Phases 17 and 18; **2.3
   is blocked on a decision, not on work**, so it does not hold the queue.
4. **Tier 3** — Phases 19 → 20 → 21 in that order. Phase 19 is **one PR per board**, so it is the
   easiest work here to pick up and put down.
5. Re-read this file before starting Tier 4 — as above, shipping Tier 3 will change what it should be.
   [Spec 16 §7](specs/16-site-adapters.md) already flags one such change: every adapter added raises
   the value of **4.2 observability**, because adapters rot invisibly and nothing reads `completeness`.
6. **4.3** and **4.4** have external lead time (platform config, store review). Start them whenever
   there is idle time; they do not need to wait their turn.
