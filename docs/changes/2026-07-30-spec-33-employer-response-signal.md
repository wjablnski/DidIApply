# 2026-07-30 — Spec 33: the employer response signal (Tier 9 opens)

**Type:** specification + backlog (**no production code, no migration, no dependency**)
**Spec:** [33 — The Employer Response Signal](../specs/33-employer-response-signal.md) · 🟢 Approved
**Phase:** 35 · **Migration when built:** `0017_company_key_and_response_stats.sql`
**Blocked on:** nothing

---

## What was asked for, and what it became

The request was a **ranking of the companies that ghost the most** — aggressive, on purpose, because
being ghosted is what the product exists to be angry about. A spec was written for exactly that: a public
register of named employers ordered by unanswered-application rate.

Then the direction changed, and it changed the feature for the better:

> *"we don't have to display the data to user (so no ranking of ghosting firms), we can always use those
> numbers of ghosting per firm to calculate more accurately the ghosting score"*

That single sentence deletes the entire hard half. What was blocked on a publication decision — *do we
name companies to the public, to signed-in users only, or not at all?* — is now not a decision at all,
because nothing is published. What needed a right of reply, a correction procedure, a moderation posture
and a lawyer now needs none of those, because there is no published claim about an identified third party.
And the numbers end up **more** useful, not less: they arrive inside the score on the card the user is
already looking at, at the moment of the decision, instead of on a page nobody visits twice.

The aggression survives intact. It stops being a press release and becomes a better product.

## The gap it closes

Every one of the nine rules in [`rules.ts`](../../src/features/ghostbuster/rules.ts) is a property of
**the page** — how old it is, whether it expired, whether it names a salary, whether the description is
boilerplate, whether the domain matches. Those are proxies, and they were all we could compute from one
capture. The thing the score is actually trying to predict — *will this employer reply?* — has been
sitting in the database unread since Phase 17, because every status move is an append-only event: per
employer, how many applications went out and how many were ever answered.

That is not a proxy. It is the outcome, observed. So the score gains a tenth rule fed by it.

## The two facts that made this cheap

Both were verified in code before the spec was written, and both had been argued the *wrong* way in the
draft this one replaces:

1. **The score is computed in exactly one place.** `runHeuristics` is called once in the entire codebase
   ([`route.ts`](../../src/app/api/parse-job/route.ts) step 7), and the extension's in-page overlay
   renders `reply.payload.ghost` **from that server reply** — it computes nothing locally. So a
   server-side signal reaches the card, the detail dialog *and* the overlay for free, with **no new
   network surface** and no client/server split that could disagree.
2. **A history-derived ghost reason already shipped.** The route feeds `priorPosting` — read from the
   user's own board — into `runHeuristics`, with its own comment saying it runs first *because it feeds
   them*. Phase 21 already conceded that a ghost reason need not be reproducible from the posting alone.
   The only new thing here is that the history spans other users.

## The rule, and why there is no ranking to forget about

> **The aggregate is a score input, not a page.**

Enforced **structurally, not editorially**: the SQL function takes one company key and returns at most one
row, so there is no query in the system that returns employers ordered by anything. A future component
cannot render a leaderboard it has no way to fetch. "Don't publish a ranking" is not a policy anyone has
to remember.

## Decisions worth reading

- **A mass-rejecter scores zero.** A rejection is a response ([Spec 14](../specs/14-time-analytics.md)),
  so the signal measures **silence**, not outcomes. An employer with a brutal but fast process is not what
  this rule is for, and punishing them would mean having an opinion the product has no business having.
- **`GHOST_DAYS` is imported, not chosen.** It is `SILENCE_THRESHOLDS.applied.ghosted_likely` (30) from
  [`silence.ts`](../../src/features/jobs/lib/silence.ts). A second threshold would be a second definition
  of silence, and the two would contradict each other on the same screen.
- **The circularity guard is the genuinely new failure mode.** The badge changes behaviour — that is the
  point — so a user who sees *this employer rarely replies* is likelier to mark a card `→ ghosted`. If a
  manual move counted as evidence, the rule would **confirm itself**: badge → move → higher rate → louder
  badge. So `unanswered` is **time-derived only** (no response, 30 days elapsed), a fact about the calendar
  that nothing on our screen can accelerate. The lane a user chose is authoritative for *their* board and
  is not evidence about a third party.
- **Raise only, never lower.** A good reply record at one employer says nothing about whether *this*
  posting is real — a company that answers everyone can still run an evergreen harvesting ad — so lowering
  a score on other users' good experiences would suppress the page-derived signals that were actually
  looking at the ad. A false *clear* is the expensive error. Revisited later as its own decision, with
  data.
- **No data contributes exactly zero**, never a default penalty. Most captures are cold-start for a long
  time, and an unknown employer must score precisely as it does today.
- **The reason carries a band, never a count.** Three reasons, and only the first is taste: a count implies
  precision the sample lacks; it is an inference channel (a user who is one of the three at a small
  employer could subtract themselves and learn about the other two); and `ghost_reasons` is **persisted**,
  so a count would freeze an aggregate of other users' applications into a permanent column. Enforced the
  way [Phase 27a](../specs/25-traffic-analytics.md) enforced it — the reduction happens before anything
  reaches the payload, and the `GhostReason` type has no field a count could live in, so no component can
  render one.
- **Bounded at 20**, below `expired_posting` and `reposted_frequently`, and it can never reach
  `high_risk` alone. An employer's aggregate behaviour is a weaker statement about *this posting* than the
  posting expiring is.
- **The cross-user read is a `security definer` function, not the service-role client.** CLAUDE.md §8.5
  sanctions exactly two service-role uses and this must not become a third. The deciding reason is
  placement: a service-role read puts "return nothing below the k-threshold" in *application* code, where
  a future component, export or log line can forget it, over a client that can read every row in `jobs`.
  The gates live **in SQL**; the fourth use of an idiom the repo already has three of.
- **No stored aggregate and no materialized snapshot.** Live rows only, so a deleted account's
  contributions vanish through [Spec 19](../specs/19-data-rights.md)'s existing cascade. A stored tally
  would keep erased data alive inside a number — a GDPR defect *and* a silent falsification of Spec 19
  §2's inventory. The only frozen thing is the band on the card, which is why the no-counts rule is
  load-bearing rather than cosmetic: had the reason carried counts, erasure would have had to reach every
  scored row, and it could not.
- **Two gates and a cap:** ≥ 5 decided applications, **≥ 3 distinct users**, ≤ 3 decided applications
  counted per user. The distinct-user gate does two jobs — k-anonymity (at `n = 1` the aggregate is one
  person's private job search reshaped into a signal shown to strangers) and integrity (a signal one
  account can create is one any account can forge). The capturing user's own rows count, but their history
  alone can never trip the rule. `source: 'manual'` rows are excluded: a manual row is a claim with no
  artifact, and the cheap way to manufacture a rate — which matters more here than it would for a page,
  because the aggregate **functionally alters other users' scores**.
- **The one real cost is a column.** Grouping must happen in SQL and the canonical normalizer
  (`normalizeCompany`) is TypeScript, so `0017` adds `jobs.company_key`, written by **both writers** and
  every `company` edit path, with a one-off TypeScript **script** (not a migration) for existing rows;
  a null key is simply absent from the aggregate. Porting the normalizer to SQL is rejected by
  precedent — [Spec 23](../specs/23-board-at-scale.md) declined a `pg_trgm` index partly because it would
  need *"a second diacritic-folding implementation that must agree with `normalizeForSearch`"*. Two
  implementations of one rule is the defect; a column holding the output of the one implementation is not.
  And grouping uses `normalizeCompany`, **never `companyMatches`**: containment is not transitive, so the
  grouping would depend on iteration order.
- **It runs on scans, not just saves.** The overlay calls the ingress with `persist: false`, which is far
  more frequent than a save — so the lookup must be a cheap single-company, index-backed aggregate,
  memoized per request. It also inherits Phase 21's **advisory** contract exactly: it cannot throw, and a
  failure yields no employer reason rather than a failed capture. A statistics outage costs a flag, never a
  job.
- **Privacy is reduced, not eliminated.** Data one user gave us to track their own applications now
  influences **another user's** score. That is a new purpose under Art. 13 whether or not anything is
  published, and a purpose nobody was told about is the actual violation — so Spec 19 §2's inventory gains
  the aggregate (retention *"none — computed live"*) and the `privacy` catalog gains one sentence in
  **both** languages, in the same PR, flagged for the qualified review Phase 24 already made a launch
  precondition.

## Deliberately out of scope

No ranking, leaderboard, company page, directory or export of the aggregate — and by the shape of the read
there is no query that could produce one. No lowering of a score. No company profiles, reviews, comments or
logos (a moderation surface and a different product). No email or digest —
[Spec 15](../specs/15-follow-up-reminders.md) is still blocked and this does not sneak past it. No scraping
and no third-party employer data: every number comes from rows our own users created.

A per-user *"companies that ghosted **you**"* panel is a coherent later phase — the user's own RLS-scoped
board, no cross-user read at all — and is recorded as such rather than built here.

## Sequencing

Tier 9 has one item (9.1) and sits **behind Tier 8**, which is mid-flight: Phase 28 has shipped and the
build order **29 → 30 → 31 → 32 → 33** stands, with Phase 34 order-independent. Phase 35 follows. Nothing
in it is blocked and it depends on no unshipped phase — the ordering is discipline, not dependency, and the
same rule that produced Tier 8's specs applies: a spec written months early is stale by the time it is
read, so this one exists now because the request arrived now.

## Files

- **Added:** [`docs/specs/33-employer-response-signal.md`](../specs/33-employer-response-signal.md)
- **Added:** this entry
- **Edited:** [`docs/specs/README.md`](../specs/README.md) — reading-order entry 33, status row, tier note
- **Edited:** [`docs/backlog.md`](../backlog.md) — new **Tier 9** section + working-order entry
- **Edited:** [`CLAUDE.md`](../../CLAUDE.md) — §4 spec table, §5 architecture log, §6 roadmap (Phase 35)
