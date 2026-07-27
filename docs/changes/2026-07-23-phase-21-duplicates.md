# Phase 21 — Duplicate & repost detection

**Date:** 2026-07-23
**Spec:** [18 — Duplicate & Repost Detection](../specs/18-duplicate-detection.md) (all sections;
§3.3, §6 and §8 amended by this implementation)
**Also touches:** [02](../specs/02-api-parse-job.md) (the ingress), [11](../specs/11-manual-job-entry.md)
(`createJob`), [13](../specs/13-application-timeline.md) (what a merge would destroy),
[10 §3](../specs/10-ghosting-detection.md) (the rule this one copies)
**Migration:** `0010_duplicates.sql` — written, dry-run, **applied**
**Scope:** web + DB. **No extension change, no new permission, no new error code.**

---

## What shipped

- **`0010_duplicates.sql`** — three columns on `jobs`: `duplicate_of` (`on delete set null`),
  `duplicate_status` (new enum `suspected` · `dismissed` · `merged`), `alternate_urls`
  (`text[] not null default '{}'`).
- **[`lib/duplicates.ts`](../../src/features/jobs/lib/duplicates.ts)** — the whole comparison, pure:
  normalization, the hard company gate, Sørensen–Dice over character bigrams,
  `TITLE_SIMILARITY_THRESHOLD = 0.82`, `REPOST_MIN_AGE_DAYS = 30`, `findDuplicate`,
  `isRepostFromHistory`. **75 tests.**
- **[`lib/duplicate-lookup.ts`](../../src/features/jobs/lib/duplicate-lookup.ts)** — the shape of
  "scan before writing", shared by both writers so the column list and the failure behaviour are
  defined once. **8 tests.**
- **[`lib/duplicate-resolve.ts`](../../src/features/jobs/lib/duplicate-resolve.ts)** — the verdict
  judgement: what each of the three answers patches, what a merge plans, whether a merge is even
  offered. **35 tests.**
- **Both writers** call the same definition — [`/api/parse-job`](../../src/app/api/parse-job/route.ts)
  step 6 and [`createJob`](../../src/features/jobs/actions.ts).
- **`priorPosting`** threaded into [`runHeuristics`](../../src/features/ghostbuster/heuristics.ts),
  still pure, still `now`-injected.
- **UI:** a neutral card marker, a detail-dialog panel with the three verdicts, an
  `alternate_urls` line under the posting link, and a manual-entry dialog that confirms the save and
  then names the earlier card. All copy in both catalogs.
- Suite: **949 tests**, statements **99.25%**, branches 95.35% — the three new modules at or near
  100%.

---

## The rule the whole phase hangs off, and what enforcing it actually cost

§2: **a fuzzy match never blocks a save.** It reads like a UX preference and it is not — auto-capture
fires unattended, mid-navigation, from a page the user is leaving. A fuzzy reject there means *the
user applied for a job, a bigram comparison decided it looked like one they already had, and it is
not on their board.* There is no error message in that failure mode because there is nobody watching.

Three things follow, and each of them shows up somewhere the spec did not predict:

**No new `API_ERROR_CODES` entry.** `duplicate_job` keeps meaning exactly one thing — this URL is
already saved — because [Spec 17 §4](../specs/17-capture-retry-queue.md)'s retry treats it as
*success*, which is only sound while it is exact. A fuzzy suspicion that reused that code would make
the retry queue silently drop real captures.

**The scan cannot throw.** `detectDuplicate` swallows a failed candidate query and returns `null`, so
a matcher outage produces an *unflagged row* rather than a lost capture. This is the only `catch` in
the phase and it is the point of the module: an advisory check that can take down the write path is
worse than no check.

**The manual-entry dialog had to change shape.** §6 said the check "runs before the write and the
form says so inline, with the same three choices". Read literally that is a confirmation step — which
is a fuzzy match blocking a save, which is §2. So the job is written, the toast confirms it, and the
dialog *body is replaced* by a panel naming the earlier card. Replaced rather than annotated,
because leaving a filled-in form in front of someone who was just told "this looks like a duplicate"
invites them to submit it again. And the three choices are **not** offered there: choosing between
merge and keep-both needs the other card's history in front of you, which a creation dialog does not
have. One resolution surface, on the card, where the evidence is. ([§6 amendment](../specs/18-duplicate-detection.md).)

---

## Matching: a hard gate in front of a soft one

The company gate is **equality or word-boundary containment after a legal-suffix strip** — never
fuzzy. A fuzzy company match pairs *Netguru* with *Netcompany*, and the company is the one field every
board gets right. The title is then Dice over **character** bigrams, because Polish inflects:
*Programista Java* / *Programisty Java* and *Starszy Programista* / *Starszym Programistą* both fail
token equality outright and both degrade gracefully under bigrams.

The threshold is not a round number chosen for feel. `Senior React Developer` / `React Developer`
scores **0.800** — two points under 0.82 — and that pair is the binding constraint, asserted in its
own test. Folding seniority away would have merged two real applications at one employer, frequently
posted the same week, into one card; keeping it means the threshold cannot go above 0.80 without a
deliberate decision. Location and stack qualifiers are kept for the same reason: they *are* the job.

`TITLE_SIMILARITY_THRESHOLD` is exported and pinned by a test that fails if it moves, because 0.82 is
a starting point calibrated on synthetic pairs. Phase 19 just multiplied the number of boards feeding
this thing; the number has to be re-checked against real captures, in one place.

---

## `alternate_urls` is in the candidate query, and the reason is a bug that would have shipped

§3.3 listed the columns the *matcher* needs. It is not the list the *repost rule* needs. §5 fires on
`sameUrl === false`, and after a merge the winner's own `url` is no longer the only URL that names
it — the absorbed ones live in `alternate_urls`. Leave the column out and re-capturing a listing the
user merged away last month reads as a **different URL** at a **31-day-old** card: precisely the shape
scored as `reposted_frequently`. The user would be told that a job they personally merged is a ghost
signal, by the very act of having tidied it up. The columns are now spelled once, in
`DUPLICATE_CANDIDATE_COLUMNS`. ([§3.3 amendment](../specs/18-duplicate-detection.md).)

---

## The repost rule, and the false positive Phase 19 would otherwise have manufactured

`reposted_frequently` (weight 25, `high`) previously fired only on `signals.repostHint` — the page
admitting it. The user's own board is the better witness: *you saved this exact role from this exact
company six weeks ago, and here it is under a new URL.*

Both conditions on the new path carry weight. `sameUrl` excludes a re-capture of a posting already
held. The **30-day floor** is what keeps the innocent case innocent: one job posted to four boards on
one day is a normal recruitment campaign, and without the floor Phase 19's entire achievement —
covering more boards — would convert directly into fabricated ghost signals. Either source fires the
reason; it is never counted twice.

---

## Merge keeps the earlier card, and is withheld the moment it stops being free

The older row holds the [Phase 17](../specs/13-application-timeline.md) timeline and `job_events.job_id`
is `on delete cascade`, so keeping the *newer* card would delete the application's history and with it
the [Spec 14](../specs/14-time-analytics.md) metrics computed from it. Merge therefore appends the
loser's URL to the winner's `alternate_urls`, marks the winner `merged`, and deletes the loser — and
is offered **only while every event on the loser is its own `created`**. Once the user has moved it to
`applied`, both cards carry real history and the honest answers are keep-both or dismiss.

The button is **absent, not disabled**, in that case, and the panel's explainer text changes to say
why — §4 asks the UI to explain rather than hide, and a disabled control the user cannot diagnose
explains nothing.

Two details worth writing down because they are invisible when they work:

- **Write order.** The winner is patched *first*, the loser deleted second. A failed second write
  leaves two cards where the older one already remembers the URL — untidy, recoverable. The reverse
  order loses the URL permanently.
- **`keep_both` and `not_duplicate` are genuinely different verdicts.** Both clear the suspicion;
  only `not_duplicate` cuts `duplicate_of`. Keeping the link on `keep_both` preserves a fact the user
  agreed with ("yes, related, still two applications"); cutting it on `not_duplicate` is what stops
  anything re-linking two jobs the user has already told us apart. The difference is one explicitly
  present-and-null field, and a test asserts the *presence*, not just the value.

A second click on a slow connection is an idempotent no-op, and a `duplicate_of` pointing at a card
that has since been deleted degrades to clearing the dangling link rather than erroring.

---

## Colour: none

The marker, the panel and the note are **neutral**. Green/amber/red is ghost risk
([Spec 07](../specs/07-design-system.md)) and a duplicate is bookkeeping, not a risk band. The one
place duplicates legitimately touch the semantic trio is §5 — through the ghost score itself, which
is the correct channel and the only one.

The `alternate_urls` line is an **ICU plural**, which §6 singled out for a reason: Polish has
one/few/many, so "N other places" with a fixed noun would be wrong for most values of N.

---

## What is not done

§8's last bullet — *a fuzzy match still returns 201; an exact URL collision still returns
`duplicate_job`* — **is not asserted anywhere.** `/api/parse-job` has no test file and route handlers
sit outside the coverage denominator entirely ([Spec 05](../specs/05-testing-strategy.md)), so there
is nowhere in this repo those two assertions currently live. Everything the route *delegates* to is
covered — matcher, lookup contract, flag columns, repost rule — and the `23505 → duplicate_job`
mapping predates this phase and was not touched. So the gap is "the wiring between them is
unasserted", not "the behaviour is unknown". Closing it properly wants an integration test issuing a
real request against a seeded user. It is left ticked-open in §9 rather than quietly ticked shut.

Also deliberately out of scope, per §7: no cross-user detection, no automatic merging ever, no dedupe
inside the extension (it cannot see the board, and giving it a read of the user's jobs would widen
its surface for nothing), and **no back-scan of existing rows** — the check runs on write, and a
one-off sweep of an existing board is a follow-up that must reuse this module rather than
reimplement the comparison.
