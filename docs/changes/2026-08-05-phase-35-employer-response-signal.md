# Phase 35 — The Employer Response Signal

**Spec:** [33 — The Employer Response Signal](../specs/33-employer-response-signal.md)
**Migration:** `0017_company_key_and_response_stats.sql` · **Dependency:** none — **closes Tier 9**

## Why

DidIApply is a *Ghosting Detector*, and its score has never known a single fact about the employer.
All nine rules in [`rules.ts`](../../src/features/ghostbuster/rules.ts) are properties of the
**page** — age, expiry, salary disclosure, boilerplate, domain match — decent proxies for the thing
the score is trying to predict. Meanwhile the thing itself has sat in the database unread since Phase
17: every status move is an append-only event, so per employer we already know how many applications
went out and how many were ever answered.

The request behind this tier was a **ranking** of the employers who ghost most; the direction that
followed it — *use the numbers to score more accurately instead of displaying them* — deletes the
entire hard half of that request. A public register of named companies ordered by unanswered-rate is
a published claim about identified third parties, needing a right of reply and a lawyer, and would
have sat blocked on a publication decision exactly like [Spec 15](../specs/15-follow-up-reminders.md)'s
vendor row. Pointed at the ghost score instead of a page, the same numbers need none of that, and land
at the moment of the decision rather than on a page nobody revisits.

## What

**The governing rule, enforced structurally:** the aggregate is a score input, not a page. The SQL
function takes one company key and returns at most one row — there is no query in the system that
returns employers ordered by anything, so a future component has no way to build a leaderboard even
by mistake.

**Migration `0017_company_key_and_response_stats.sql`:**

- `jobs.company_key text`, nullable, written by both writers (`toJobInsert`, `toCreateInsert`) from
  the same `normalizeCompany` already used for merge matching in
  [`duplicates.ts`](../../src/features/jobs/lib/duplicates.ts) — never reimplemented in SQL (Spec
  23's precedent against a second diacritic-folding implementation that has to agree with the first).
  A partial index (`where company_key is not null`) supports the aggregate's lookup.
- `company_response_stats(p_company_key)` — the **first cross-user read in the product**, and
  deliberately a `security definer` function rather than the service-role client: the k-anonymity and
  integrity gates belong in SQL, where a future caller cannot forget them, not in application code a
  component could bypass. `search_path` pinned to `''`, `execute` granted to `authenticated` only.
  Gates live **inside the function**: ≥ 5 decided applications, ≥ 3 distinct contributing users, ≤ 3
  decided applications counted per user, manual (`source = 'extension'`… i.e. non-manual) rows only.
  Below any gate it returns **zero rows**, never a null-rate row — "no data" and "a clean record" are
  indistinguishable to the caller by design. It computes **live**, every call, over current `jobs` /
  `job_events` rows — no stored aggregate, no materialized snapshot, so a deleted account's
  contributions vanish through the existing Spec 19 cascade with nothing left to erase here. It counts
  archived jobs exactly like any other — the query carries no `archived_at` filter at all, honoring
  Phase 32's rule that archiving is a view, never a delete, and must not move any other metric.

**The rule itself** ([`employer-response.ts`](../../src/features/ghostbuster/employer-response.ts)):
a pure module maps `{ decided, unanswered, users }` to a `GhostReason | null`. It **raises only,
never lowers** — a company with a good reply record can still run an evergreen harvesting ad, so
rewarding a good record would suppress the page-derived signals actually looking at that. Below a
0.5 unanswered rate it says nothing; at 0.5–0.7 it emits `employer_rarely_replies` at weight 12; at
≥ 0.7 it escalates to weight 20/`high` severity — both below `expired_posting` and
`reposted_frequently`, and **cannot reach `high_risk` alone**. `GHOST_DAYS` (30) is **imported by
value**, mirroring `SILENCE_THRESHOLDS.applied.ghosted_likely` from
[`silence.ts`](../../src/features/jobs/lib/silence.ts) rather than chosen independently — a second
threshold would be a second definition of silence contradicting the card's own badge on the same
screen (mirrored as a literal in the SQL, which cannot import a TypeScript constant).

**Wired advisory, never load-bearing** (`route.ts`, between the duplicate scan and `runHeuristics`):
the RPC call is wrapped exactly like `detectDuplicate` — try/catch, swallows every error, returns
`null` rather than propagating. A failed or slow lookup costs the capture nothing; it just yields no
employer reason, following Phase 21's contract for advisory signals.

**Why no count ever leaves the aggregate:** the reason carries a **band** (`employer_rarely_replies`
at one of two weights), never a number. A count would (1) imply precision the sample doesn't have,
(2) be an inference channel — one of three users at a small employer could subtract themselves and
learn about the other two — and (3) freeze other users' data into the persisted `ghost_reasons`
column, quietly falsifying Spec 19's data inventory. Enforced in the type: the reduction from raw
stats to `GhostReason` happens before anything reaches the payload, and `GhostReason` has no field a
count could occupy.

**Feedback-loop guard:** the badge changes behavior by design, so a user who reads "this employer
rarely replies" is likelier to move a card to `→ ghosted`. If that move counted as evidence, the rule
would confirm itself — badge → move → higher rate → louder badge. `unanswered` is therefore
**time-derived only** (no response and 30 days elapsed), a fact about the calendar nothing on our
screen can accelerate; the lane a user chose stays authoritative for *their* board and is never
evidence about a third party.

**One-off backfill** ([`scripts/backfill-company-key.mjs`](../../scripts/backfill-company-key.mjs)):
populates `company_key` on rows written before this migration, following `db-push.mjs`'s precedent of
building its own Supabase client directly from env rather than the app's request-scoped service-role
client — a maintenance script run once by an operator, not a third runtime caller of that module.

**Privacy:** data one user gave us to track their own applications now influences another user's
score — a new purpose under Art. 13, whether or not anything is published. [Spec 19](../specs/19-data-rights.md)
§2's inventory gains the aggregate row (retention: **none — computed live**), and §4.4 gains a bullet
explaining why deletion needs no explicit reach here. Both catalogs' `privacy.useBody` gain one
sentence naming the aggregate, flagged for the qualified review Phase 24 already made a launch
precondition.

`employer_rarely_replies` is localized in both catalogs with full key parity, following the existing
`ghost.reasons.*` shape.

## Out of scope, on purpose

No ranking, leaderboard, company page, directory or export of the aggregate — and by construction
there is no query that could produce one. No lowering of a score on a good reply record. No company
profiles, reviews, comments or logos. No email or digest. No scraping or third-party employer data. A
per-user "companies that ghosted **you**" panel — over the user's own RLS-scoped board, no cross-user
read at all — is recorded as a coherent later phase rather than built here.

## Verified

typecheck ✅, `eslint .` ✅ (0 errors; 5 pre-existing unrelated warnings in
`route.test.ts`), `test:coverage` ✅ (98.92%), `build` ✅, `build:ext` ✅,
`npm run db:push -- --dry-run` ✅ (`0017_company_key_and_response_stats.sql`, no drift).

**Operator action outside the repo:** apply the migration (`npm run db:push`), then run
`npm run db:backfill-company-key` once against production to populate `company_key` on rows written
before this phase — new writes populate it automatically from this PR onward.
