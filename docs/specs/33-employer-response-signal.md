# Spec 33 — The Employer Response Signal

**Status:** 🟢 Approved · **Tier:** 9 (opens it) · **Phase:** 35
**Migration:** `0017_company_key_and_response_stats.sql`
**Depends on:** [02](02-api-parse-job.md) (the score), [13](13-application-timeline.md) (the event log),
[14](14-time-analytics.md) (classification), [10](10-ghosting-detection.md) (what silence means),
[18](18-duplicate-detection.md) (`normalizeCompany`, and the advisory-lookup pattern)

---

## 1. Why

The product is called a *Ghosting Detector* and its score has never known a single thing about the
employer.

Every one of the nine rules in [`rules.ts`](../../src/features/ghostbuster/rules.ts) is a property of
**the page**: how old it is, whether it expired, whether it names a salary, whether the description is
boilerplate, whether the domain matches. Those are decent proxies and they are all we could compute from
one capture. Meanwhile the thing a job seeker most wants to know — *will this company actually reply?* —
is sitting in our database, unread: since Phase 17 every status move has been an append-only event, so we
know, per employer, how many applications went out and how many were ever answered.

That is not a proxy. It is the outcome the score is trying to predict, observed directly.

So the score gains a tenth rule, fed by what our users' applications actually did.

## 2. The rule

> **The aggregate is a score input, not a page.** There is no ranking, no leaderboard, no company
> directory — and the reason there is none is structural, not editorial.

The lookup takes **one company and returns one company's numbers**. There is no query in the system that
returns a list of employers ordered by anything, so "don't publish a ranking" is not a policy someone has
to remember: it is a shape the data access does not have. A future component cannot render a leaderboard
it has no way to fetch.

This is the whole difference between a defensible feature and a lawsuit. A ranked public list of named
companies under a ghosting headline is a published claim about identified third parties, built from
single-source unverified data, and it would need a right of reply, a correction procedure, a moderation
posture and a lawyer. The same numbers, consumed privately as one bounded input to a risk score the user
already sees on their own card, need none of that — and are *more* useful, because they arrive at the
moment of the decision instead of on a page nobody visits twice.

The aggression stays. It just stops being a press release and becomes a better product.

## 3. What the signal is

One new ghost rule code, `employer_rarely_replies`, added to `GHOST_RULE_CODES` and `GHOST_RULES`.

```
unansweredRate(company) = unanswered / decided
```

| Term | Definition | Why |
| --- | --- | --- |
| **application** | a job with an event reaching `applied` | [Spec 14 §8](14-time-analytics.md) — a `saved` job was never an application |
| **response** | first departure from `applied` into `interviewing`, `offer` or `rejected` | a rejection **is** a response ([Spec 14 §3](14-time-analytics.md)) |
| **unanswered** | no response **and** elapsed ≥ `GHOST_DAYS` | see §3.2 — deliberately *not* the user's manual `→ ghosted` move |
| **decided** | responded + unanswered | the denominator |
| **excluded** | pending and elapsed < `GHOST_DAYS` | neither numerator nor denominator, or applying more moves the number ([Spec 14 §3](14-time-analytics.md)) |

**A company that mass-rejects in three days scores nothing here.** That follows from *a rejection is a
response*, and it is the property that keeps the signal honest: it measures **silence**, not outcomes. An
employer with a brutal but fast process is not what this rule is for, and a rule that punished them would
be measuring something the product has no business having an opinion about.

### 3.1 `GHOST_DAYS` is not a new number

It is `SILENCE_THRESHOLDS.applied.ghosted_likely` (30) from
[`silence.ts`](../../src/features/jobs/lib/silence.ts), imported. The card already tells the user
"probably ghosted" at 30 days; a second threshold here would be a second definition of silence, and the
two would contradict each other on the same screen. Note the pleasing consequence: `stale_posting` also
fires at 30 days, so the score's oldest rule and its newest use the same clock.

### 3.2 The feedback loop, and why the manual `→ ghosted` move is excluded

This is the one genuinely new failure mode, and it is not obvious.

The score changes behaviour — that is its purpose. A user who sees *this employer rarely replies* is more
likely to mark a card `→ ghosted` rather than keep waiting. If a manual `→ ghosted` move counted as
evidence, the rule would **confirm itself**: our badge causes the move, the move raises the rate, the rate
raises the badge. Within a few cycles the signal is measuring our own influence.

So `unanswered` is **time-derived only** — no response and 30 days elapsed, a fact about the calendar that
nothing on our screen can accelerate. A user who marks a card ghosted at 40 days already qualifies on
time; one who marks it at day 6 asserts something we do not count. The lane a user chose is authoritative
for *their* board and is not evidence about a third party.

### 3.3 It raises the score, never lowers it

A responsive employer is genuine information and it is tempting to reward. Not in v1: the score's job is
to warn, and [Spec 02](02-api-parse-job.md)'s posture is that a false *clear* is the expensive error. A
good reply record at one employer says nothing about whether **this posting** is real — a company that
answers everyone can still run an evergreen data-harvesting ad — so lowering a score on other users' good
experiences would suppress the page-derived signals that were actually looking at the ad. Revisit once the
signal has been observed in the wild, as its own decision, with data.

### 3.4 Bounded, and one reason among ten

| Rate | Weight | Severity |
| --- | --- | --- |
| < `ELEVATED` (0.5) | — no reason emitted at all | |
| ≥ 0.5 | 12 | `medium` |
| ≥ `HIGH` (0.7) | 20 | `high` |

Escalation by weight override is the established pattern (`stale_posting` already escalates to 45/high
past 90 days via `reasonFromCode`'s overrides). 20 is deliberately below `expired_posting` and
`reposted_frequently`: an employer's aggregate behaviour is a weaker statement about *this posting* than
the posting expiring is, and it must never be able to carry a listing into `high_risk` on its own.

**No data means no reason, contributing exactly zero** — never a default penalty. Most captures will be
cold-start for a long time, and an unknown employer must score precisely as it does today.

### 3.5 The reason carries no numbers

The localized copy reads *most applicants report no reply from this employer* — a band, not `7 of 9`.
Three reasons, and only the first is about taste:

1. A count invites a precision the sample does not support.
2. It is an inference channel. With the k-gate at three distinct users, a user who is one of the three at
   a small employer could subtract themselves from a printed count and learn about the other two.
3. Counts would be **persisted** — `ghost_reasons` is stored on the row — freezing an aggregate of other
   users' applications into a permanent column. A band is a statement about the world at capture time; a
   count is a copy of somebody's data.

So the pure module reduces rate → band → `GhostReason` **before** anything reaches the payload, and the
`GhostReason` type has no field a count could live in. That is [Phase 27a](25-traffic-analytics.md)'s rule
enforced the same way: what reaches no output field cannot be rendered by any component, now or later.

## 4. Where it plugs in

One place, because there is only one place. `runHeuristics` is called exactly once in the entire codebase
([`route.ts`](../../src/app/api/parse-job/route.ts) step 7), and its result feeds both the saved row and
the extension's in-page overlay — which renders `reply.payload.ghost` from the server's response, not a
locally computed score. So the signal reaches the card, the detail dialog and the overlay for free, with
no new client surface and no possibility of the two disagreeing.

It also needs no new architectural idea, because **the route already does this**. Step 6 queries the
user's own board and feeds `priorPosting` into `runHeuristics`, with the comment: *"Runs BEFORE the
heuristics because it feeds them: the user's own board is a better repost detector than a marker the page
chose to publish."* A history-derived ghost reason shipped in Phase 21. The only new thing here is that
the history spans other users.

**It inherits Phase 21's advisory contract exactly:** the lookup cannot throw, a failure yields **no
employer reason** rather than a failed capture, and the capture is never blocked. A statistics outage
costs a flag, never a job.

### 4.1 It runs on scans, not just saves

The ingress is called with `persist: false` for the passive overlay scan, which is far more frequent than
a save. So the lookup is on a hot path and has to be cheap: a **single-company, index-backed aggregate**,
which is the same shape §2 chose for a different reason. It is one indexed aggregate over two small
tables, memoized per request. If it ever needs more than that, the fix is a cache recomputed from live
rows and declared in [Spec 19 §2](19-data-rights.md) — never a stored tally (§6).

## 5. Company identity, and the column it costs

`jobs.company` is free text: hand-typed ([Spec 11](11-manual-job-entry.md)) or lifted by eight adapters
with eight opinions about legal suffixes. `Netguru`, `netguru` and `Netguru Sp. z o.o.` are one employer,
and grouping on the raw string splits them into three groups that each independently fail the k-gate — so
the signal would go quiet precisely on the boards that produce the most captures. Under-grouping is safe
but useless.

**The canonical grouper is `normalizeCompany` from
[`duplicates.ts`](../../src/features/jobs/lib/duplicates.ts)** — imported, not reimplemented. And
pointedly **not `companyMatches`**, which accepts *containment* (`"Netguru"` matches `"Netguru Poland"`).
That is right for comparing one subject against one candidate and wrong here, because containment is
**not transitive** and therefore not an equivalence relation: `A` would group with `B` and `B` with `C`
while `A` and `C` are unrelated, making the grouping depend on iteration order. A partition needs exact
equality of the normalized key.

That creates the spec's one real cost. The aggregate is computed in SQL and the normalizer is TypeScript,
so the key has to exist in the database:

- Migration `0017` adds **`jobs.company_key text`** plus an index supporting the aggregate.
- **Both writers set it** from `normalizeCompany` — the parse ingress and `createJob` — and so does every
  path that edits `company`. This is Phase 21's rule again: one definition, called by both writers, never
  two that disagree invisibly.
- Existing rows are filled by a **one-off TypeScript script**, not by the migration, because the migration
  cannot call the normalizer. It derives a key from text already present — no data is invented, so this is
  not the backfill [Spec 13](13-application-timeline.md) refused.
- A row with a `null` key is simply absent from the aggregate. That is the correct failure mode and it
  keeps the script from being a release blocker.

**The rejected alternative is rejected by precedent.** Porting the normalizer to an `immutable` SQL
function and pinning the two together with an agreement test is the tidier-looking option, and
[Spec 23](23-board-at-scale.md) already declined exactly this shape when it refused a `pg_trgm` index
partly because it would require *"a second diacritic-folding implementation that must agree with
`normalizeForSearch` on Polish"*. Two implementations of one rule is the defect; a column holding the
output of the one implementation is not.

## 6. The cross-user read

This is the **first read in the product that spans users**. Every read today is scoped to `auth.uid()` by
RLS, so how it stops being scoped is the most load-bearing decision here.

**Not the service-role client.**
[CLAUDE.md §8.5](../../CLAUDE.md#85-security-invariants-never-violate--the-security-auditor-enforces-these)
sanctions exactly two service-role uses and this must not become a third. The deciding reason is
placement, not policy: a service-role read puts "return nothing below the k-threshold" in *application
code*, where a future component, export or log line can forget it, over a client that can read every row
in `jobs`.

**A `security definer` function, with the gates inside it.** Migration `0017` adds
`public.company_response_stats(p_company_key text)`:

- `security definer`, `search_path` pinned to `''` (migration `0015`'s rule, and this body reads user
  tables, so the pin is load-bearing), `grant execute` to `authenticated` only — never `anon`.
- Takes **one key** and returns **at most one row**. No list, no ordering, no offset (§2).
- Applies §7's gates in SQL and returns nothing when they fail — not a null-rate row, not a
  "withheld" marker. A caller cannot distinguish *below threshold* from *unknown employer*, which is
  exactly right: both mean *no signal*.
- Returns `decided`, `unanswered`, `users` and nothing else. No user id, no job id, no title, no URL.
- Zod-validated at the boundary like every other ingress.

It is the fourth use of an idiom the repo already has three of (`rate_limit_hit`, `record_parse_failure`,
`has_role`): an RLS-locked read reached through one audited door.

**No stored aggregate, no materialized snapshot.** The function reads live rows, so a deleted account's
contributions vanish with [Spec 19](19-data-rights.md)'s existing cascade and the next lookup recomputes
without them. A stored tally would keep an erased user's data alive inside a number — a GDPR defect *and*
a silent falsification of Spec 19 §2's inventory.

The one thing that *is* frozen is the reason on the card, and §3.5 is what makes that acceptable: a stored
band is a statement about the world at capture time, containing no other user's data. Had the reason
carried counts, erasure would have had to reach every scored row, and it could not.

## 7. Withholding

Two gates, different in kind, plus a cap. All three are applied inside the function.

| Gate | Value | What it prevents |
| --- | --- | --- |
| decided applications | ≥ 5 | a rate computed from noise |
| **distinct users** | ≥ 3 | one account's experience silently altering everyone else's scores |
| per-user contribution | ≤ 3 decided applications | one account manufacturing a rate |

The distinct-user gate is the important one, and it does two jobs. It is the **k-anonymity** control — at
a small employer with one applicant, an aggregate over `n = 1` is one user's private job search reshaped
into a signal shown to strangers — and it is the integrity control, because a signal that any single
account can create is a signal any single account can forge. The capturing user's own rows **do** count
(it is their experience, and Phase 21's repost rule already reads their own history), but their history
alone can never trip the rule.

The per-user cap keeps real evidence real: someone who genuinely applied eight times to one employer and
heard nothing still contributes three.

**`source: 'manual'` rows are excluded from the aggregate.** A manual row is a claim with no artifact —
no posting, no URL, no capture — and it is the cheap way to manufacture a rate, which matters more now
than it would have for a page, because the aggregate has a *functional* effect on other users' scores.
Manual jobs are never scored anyway ([Spec 11](11-manual-job-entry.md)), so nothing is lost on the
consuming side.

Raising any of these three is a one-line change to a tested constant, exactly like `MIN_SAMPLE`.

## 8. The privacy line

Publication is gone, which removes the defamation surface and the right-of-reply obligation — but not
this. Data one user gave us to track their own applications now influences **another user's** score, and
that is a new purpose under Art. 13 regardless of the fact that nothing is published. A purpose nobody was
told about is the actual violation, and it is the easiest thing in this spec to forget:

- [Spec 19 §2](19-data-rights.md)'s inventory gains the aggregate as a **use**, with retention *"none —
  computed live"* and the note that it is reduced to a band before storage.
- The `privacy` catalog gains one sentence in **both** languages: application outcomes contribute to
  anonymised, aggregate statistics about employers' response behaviour, used to improve risk scoring.
- Flagged for the qualified review Phase 24 already made a launch precondition. This spec is engineering
  designed to be defensible, which is not the same thing as legal advice, and it does not pretend to be.

## 9. Definition of done

- [ ] `employer_rarely_replies` in `GHOST_RULE_CODES` + `GHOST_RULES`, localized in **both** catalogs
      with full key parity.
- [ ] Migration `0017_company_key_and_response_stats.sql` — `company_key` + index +
      `company_response_stats(p_company_key)`, `security definer`, `search_path` pinned to `''`,
      `execute` to `authenticated` only, gates **in the function**.
- [ ] Both writers and every `company` edit path set `company_key` from `normalizeCompany`; a one-off
      backfill script (not a migration).
- [ ] A pure, `now`-injected module with colocated tests turning the aggregate into a `GhostReason`,
      importing `GHOST_DAYS` from `silence.ts`.
- [ ] The lookup is advisory: it cannot throw, and a failure yields no employer reason and never fails a
      capture (Phase 21's contract, asserted).
- [ ] Assertions:
  - [ ] a company that rejected every application within 3 days emits **no reason** (rate 0);
  - [ ] a pending application 5 days old is in **neither** numerator nor denominator; at 40 days it is
        unanswered;
  - [ ] a manual `→ ghosted` move at day 6 is **not** counted as unanswered (§3.2);
  - [ ] rate 0.49 emits nothing; 0.5 emits weight 12; 0.7 emits weight 20;
  - [ ] the employer reason **alone** cannot reach `high_risk`;
  - [ ] no data ⇒ no reason and an unchanged score, byte-identical to today's output;
  - [ ] the emitted reason contains **no counts** and nothing derived from a user id (§3.5);
  - [ ] 10 decided applications from **one** user ⇒ no signal (distinct users < 3);
  - [ ] a user with 8 decided applications at one company contributes **3**;
  - [ ] `source: 'manual'` rows do not enter the aggregate;
  - [ ] `Netguru sp. z o.o.` / `NETGURU` / `netguru` share one `company_key`; `Netguru` / `Netcompany`
        do not;
  - [ ] archiving a job ([Spec 30](30-dates-and-archive.md)) changes **no** figure in the aggregate — the
        same assertion Phase 32 makes about every other metric;
  - [ ] no service-role client appears anywhere in the path (asserted, not reviewed).
- [ ] Spec 19 §2 inventory row + both catalogs' `privacy` sentence, in the **same PR**.

## 10. Out of scope

- **No ranking, leaderboard, company page, directory or export of the aggregate** — and by §2 there is no
  query that could produce one. A per-user "companies that ghosted *you*" panel is a coherent later phase
  over the user's own RLS-scoped board with no cross-user read at all; it is **deliberately not built
  here** and needs no migration when it is.
- **No lowering of a score** on a good reply record (§3.3), pending observation of the signal.
- **No company profiles, reviews, comments or logos.** Anything that lets users write *about* an employer
  is a moderation surface and a different product — one whose behaviour toward non-browser clients
  [Spec 16 §6.3](16-site-adapters.md) already records at length.
- **No email or digest** — [Spec 15](15-follow-up-reminders.md) is still blocked on a vendor decision and
  this does not sneak past it.
- **No scraping and no third-party employer data.** Every number comes from rows our own users created.
