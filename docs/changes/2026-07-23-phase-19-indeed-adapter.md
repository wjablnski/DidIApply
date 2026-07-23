# Phase 19 — Indeed adapter (board 5 of 6)

**Date:** 2026-07-23
**Spec:** [16 — More Site Adapters](../specs/16-site-adapters.md) (§4, §5, §6 row 5, §6.1, §6.2) and
[02 — Parse-Job API](../specs/02-api-parse-job.md) §5.1
**Scope:** extension only — one new adapter, two board-independent Tier-1 fixes, one **narrowed**
manifest pattern, one apply-control entry. No DB change, no API change, **no new permission** (a
permission was removed).

---

## What shipped

- [`extension/src/content/extractors/adapters/indeed.ts`](../../extension/src/content/extractors/adapters/indeed.ts)
  — registered for `indeed.com` and every country subdomain, and re-checking the `/viewjob` + `jk`
  URL grammar itself because the registry dispatches on hostname alone.
- The match pattern `https://*.indeed.com/*` **narrowed** to `https://*.indeed.com/viewjob*`.
- Two **Tier-1 fixes** in [`jsonLd.ts`](../../extension/src/content/extractors/jsonLd.ts), neither
  Indeed-specific: a salary on a stated non-monthly period is dropped, and a multi-valued
  `employmentType` naming two contract types the enum can tell apart yields none.
- An apply-control entry, because Indeed's apply button says "Aplikacja w witrynie firmy" — a noun
  phrase matching nothing in the apply vocabulary, which would have left auto-capture dead on this
  board.
- A trimmed fixture from a live posting, 17 adapter tests + 4 pipeline tests + 4 Tier-1 tests + a
  registry test + an apply-control test. Suite: **758 tests**, coverage **99.26%** (adapter: 100%
  statements/lines, 95.45% branches).

---

## The sample is three postings, and that is the first finding

Indeed runs bot detection that interrupts a sampling run. Nothing here works around it — the same
principle §6.3 states for Glassdoor applies to every board, and it applied here first. So the anchors
were verified across **three postings plus a listing page**, not the eight or nine the earlier boards
in this phase got.

Three is thin, and the consequence is visible in the adapter rather than hidden by it. Every anchor
kept is one that held on all three (`h1[data-testid="jobsearch-JobInfoHeader-title"]`,
`[data-testid="inlineHeader-companyName"]`, `#jobDescriptionText`, `#salaryInfoAndJobType`,
`#applyButtonLinkContainer`). Every field that varied across the three was left to Tier 1 rather than
generalised from one observation — the header's location line, for instance, appeared on two of three
postings and held a plain city both times, so the adapter reads it (`workModeFromText` is null-biased,
so a city costs a gap at worst) and the header says plainly that **no remote or hybrid phrasing was
observed there**. The cap is stated in the adapter header, in Spec 16 §6's row, and here, because a
reader who assumes a full sample will trust these selectors more than the evidence supports.

---

## Narrowing a match pattern is the news

Indeed has had `https://*.indeed.com/*` since Phase 5 — a whole-origin claim written when there was
no adapter to justify it. The adapter landing is what made it possible to say which route we have
actually verified, and the answer is one: `/viewjob`.

That drops a real capture surface, deliberately. Indeed serves the same posting twice: at
`/viewjob?jk=<id>`, and inside a **side pane** on the search page at `/jobs?vjk=<id>`, which swaps
postings client-side with no document load. The pane could not be sampled, and it is the worst
possible case for a blind pattern:

- Indeed's JSON-LD block carries **no `url`**, so §3.1's `describesOtherPosting` check — the one that
  catches a stale block by comparing its URL to the page's — has nothing to compare.
- That leaves the rendered-title veto as the *only* guard against capturing a posting the user
  navigated away from. It needs an adapter whose title anchor is verified **in the pane**, and ours
  is not.

So the pane is out of the manifest and the adapter returns `{}` for `vjk` URLs. Losing a capture
surface is the cheaper of the two failures; silently saving the wrong job is the expensive one. It is
one line to restore once the pane can be sampled, and the manifest comment says exactly that — a
deferral with an address, not a decision someone has to rediscover.

Generalised into [Spec 16 §5](../specs/16-site-adapters.md): **a pattern can be narrowed, and where a
board's own structure cannot catch a stale capture, an unverified surface is not claimed.** The
section's old closing line — "Indeed and Glassdoor already have match patterns, so for them this step
is a no-op" — is marked superseded.

---

## Tier 1 is good here, and gets exactly two things wrong

Unlike theprotocol.it (no `JobPosting` block at all) or Bulldogjob (a blended salary), Indeed
publishes a genuinely good block: title, company, description, `datePosted`, a monthly `baseSalary`,
`TELECOMMUTE`. Tier 1 owns the draft and the adapter is a gap-filler — which is exactly the case
Spec 16 §3 insists still needs an adapter, for the rendered-title veto.

What it gets wrong, it gets wrong **because it is an aggregator**: it syndicates postings whose source
quoted a salary on some other period, and postings that offer a choice of contract. Both fixes belong
in Tier 1, not in the adapter, and both take the same shape.

**A salary on a stated non-monthly period is dropped, currency and all.** `MonetaryAmount` may carry a
`unitText` (`HOUR`, `Year`, `WEEK`); `ExtractedJobDraft` has no period column, so an hourly rate in
`salary_min` renders a number the posting never showed. The currency goes with it — a `PLN` code
lifted off a yearly block would otherwise outrank the currency an adapter actually read off the page.
An **unstated** period is still taken as monthly, which is what every sampled Polish board meant by
it. (NoFluffJobs' `340000 / Year` and `150 / Hour` blocks are the same defect; §6.1's
`preferRenderedRange` was fixing the symptom from the other end.)

**A multi-valued `employmentType` naming several distinct types yields none.** Indeed publishes
`["FULL_TIME","CONTRACTOR"]` for a posting whose page offers three arrangements. `contract_type` holds
one value; taking the first that maps records a choice the employer did not make. A type repeated is
one type, and an entry that maps to nothing is ignored — the guard fires only on **two or more
distinct mapped values**.

### Why neither is a third exception to Tier-1 primacy

The two documented exceptions (§6.1 `preferRenderedRange`, §6.4 `preferRenderedDescription`) let a
rendered value **overrule** a JSON-LD value that exists. These do the opposite: **Tier 1 declines to
state a number it cannot represent**, so the field becomes an ordinary gap and the normal
`mergeDrafts` fills it from the adapter. Nothing is overruled, no orchestrator rule is added, and the
exception count stays at two. Spec 16 §6.1 now says to prefer this shape whenever a fix can be
expressed as *"Tier 1 has nothing valid to say here"*.

---

## `validThrough` is generated at render time

The finding the aggregator model does not predict. Each of the three sampled postings carried a
`validThrough` that **tracked the page's own load time to the second**, with a constant +1 h offset —
three loads, three different values, the same offset. It is not a date an employer set; it is
`now + 1h` written into a field the schema wants filled.

Two consequences, both real: the Ghostbuster's expiry heuristic learns nothing from it (a posting
fetched today always looks valid), and a *re*-capture of the same job would show a **fresher** expiry
than the first.

This is **recorded, not mechanised**. Detecting a synthesized timestamp needs two observations of one
posting minutes apart — something the capture pipeline does not have and should not acquire. The
scoring already leans on `datePosted` (real on this board) and on the derived silence timer
(Spec 10), neither of which this touches. Written down in [§6.2](../specs/16-site-adapters.md) so the
next author gets the fact instead of the surprise.

---

## Signals: none, a third time — and this time the board has them

[§4](../specs/16-site-adapters.md) asks every board's PR for its signal anchors *or* an explicit
"none". Bulldogjob and RocketJobs said none because they publish none. Indeed says none for a
different reason: its embedded page payload carries `"age":"30+ dni temu"` and `"applicants":null`,
and **neither reaches the DOM** — a `TreeWalker` over every text node of all three postings finds no
posted-date phrase, no applicant count, no repost marker.

Mining the payload was considered and rejected twice over. §3.2 permits an embedded SSR blob only for
facts the DOM does not render *and* under an identity check tying the blob to the posting in the URL —
but the age string is **coarser** than the ISO `datePosted` Indeed already publishes, so it would
replace a good fact with a worse one. And signals exist to feed the heuristics on boards with no
structured date at all; spending effort on one here is spending it exactly where §4 says not to.

---

## Two smaller things

**The salary widget holds two facts under one id.** `#salaryInfoAndJobType` promises both, and each
sampled posting rendered one span in it. A posting that states both puts them in a span each — so
every child is classified on its **own** text. Reading the container's text as a whole would hand the
salary parser a string ending in "Pełny etat". Where the widget has no element children at all, its
own text is the fallback, so a bare line is not silently unread.

**Auto-capture would have been dead on this board.** Indeed labels its off-site apply control
"Aplikacja w witrynie firmy", which matches none of `APPLY_TEXT`, and widening the vocabulary to
"aplikacja" would fire on posting prose. So `applyControl.ts` gains an Indeed entry anchored on
`#applyButtonLinkContainer` — listing both `button` and `a[href]`, because the board renders a
`<button>` that carries an `href`.

---

## Verification

- `npm run typecheck` · `npm run lint` · `npm run test:coverage` (**758 passed**, 99.26% statements)
  · `npm run build:ext` — all green.
- Anchors verified against 3 live postings + 1 listing page on 2026-07-23 (see the cap above).
- Fixture: `pl.indeed.com/viewjob?jk=69d16671e2106a56` (Rise360, "Programista Presta Shop"), trimmed;
  emotion class hashes and the apply icon stripped, ids / `data-testid`s / nesting / text left as the
  board serves them.

## Follow-ups

- **Board 6 — Glassdoor**, last and timeboxed ([§6.3](../specs/16-site-adapters.md)): if its
  obfuscated markup yields nothing stable, the match pattern is **removed** rather than an adapter
  shipped that silently degrades.
- The `/jobs?vjk=` side pane, if it can ever be sampled (§5 amendment).
