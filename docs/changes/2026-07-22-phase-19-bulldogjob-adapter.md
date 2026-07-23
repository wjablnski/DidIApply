# 2026-07-22 — Phase 19 · Bulldogjob adapter (board 3 of 6)

**Spec:** [16 — More Site Adapters](../specs/16-site-adapters.md) · **Backlog:** 3.1 · **Scope:** one board, per Spec 16's one-PR-per-board rule.

---

## What shipped

`bulldogjob.pl` **and** `bulldogjob.com` — one board on two domains — are now captured.

- [`adapters/bulldogjob.ts`](../../extension/src/content/extractors/adapters/bulldogjob.ts) — the adapter.
- A registry entry mapping **both** hosts to it, and two scoped manifest patterns (`/companies/jobs/*`).
- A trimmed fixture plus 13 colocated tests; the adapter is at 100% statements, functions and lines.
- A second trigger inside `preferRenderedRange` in
  [`extract.ts`](../../extension/src/content/extractors/extract.ts) — see finding 1.

`host_permissions` is unchanged (`http://localhost:3000/*`), as Spec 16 §5 requires.

Spec 16 called this board "smaller but well-structured". That held for its *data* and not at all for
its *DOM*, which is finding 2.

---

## Finding 1 — the board's own JSON-LD commits the blend §6.1 forbids

On the fixture posting Bulldogjob renders two contract blocks:

| Block | Rendered on the page |
| --- | --- |
| B2B (first) | 135 – 165 PLN **/ hour** |
| Employment contract | 13 000 – 22 000 PLN **/ month** |

and publishes, in its own `JobPosting`, a `baseSalary` of **13 000 – 26 400 PLN / month**. That is the
minimum of the second block and the maximum of the first, converted at 160 h — 165 × 160 = 26 400. A
real range, right currency, right period, and it **appears on the posting nowhere**. Spec 16 §6.1
forbids exactly this mixture; here the board commits it and hands us the result.

No adapter can fix it. `mergeDrafts` gives Tier 1 priority field by field, so a correct rendered range
is discarded as a non-gap before anyone sees it — the same structural problem as board 1's collapsed
`340000 / Year`, with a different surface.

Board 1 answered its case with `preferRenderedRange`, the first documented exception to Tier-1
primacy. Rather than add a third, this became a **second trigger inside that same function**, whose
rule is now stated once:

> The salary we save has to be a range the posting actually shows.

The rendered range wins when the adapter read a genuine range **and** Tier 1 is either:

1. **collapsed** — `salary_min === salary_max` (NoFluffJobs), or
2. **blended** — it agrees with the rendered range on exactly one endpoint and departs on the other
   (Bulldogjob). Agreeing at one end and not the other is the fingerprint of mixing two blocks.

Everything else is deliberately untouched. Two ranges that agree fully need no help. Two that share
*neither* endpoint are a flat disagreement, not a blend — nothing has been proved about which source
is right, so Tier 1 keeps the field. And the rule still cannot fire when the adapter itself read a
single figure. The documented exception count stays at **two** (this and §6.4).

### The refinement that made it possible: "first block" means "first *representable* block"

§6.1 tells an adapter to take the block the page presents first, whole. Here that block is hourly —
and §6.1's own period rule says an hourly figure must be dropped, since `ExtractedJobDraft` has no
period field. Read strictly, the adapter would then omit the salary altogether, `preferRenderedRange`
would have nothing to replace anything with, and **the board's blended figure would stand**. The
honesty rule would have produced the dishonest number.

So a block on a period the draft cannot express is not a choice being passed over — **it is not a
candidate**. The adapter takes the first block it can represent, whole, contract type included. Where
this matters exactly one candidate remains, so nothing is chosen between and nothing is mixed. Both
Spec 16 §6.1 and the `representableSalary` doc comment record it.

---

## Finding 2 — well-structured data, an unanchorable DOM

Bulldogjob ships no `data-test` vocabulary (theprotocol.it's saving grace) and no stable class names:
every class is either a Tailwind utility or build-hashed styled-jsx (`jsx-1252925167`), exactly what
Spec 16 forbids anchoring on. Two DOM anchors survive the "would this still be true after a restyle?"
test:

| Field | Anchor |
| --- | --- |
| title | `h1` |
| company | the first `a[href*="/companies/profiles/"]` **that has text** (the logo link comes first and is empty) |

Everything else comes from `#__NEXT_DATA__` under the [§3.2](../specs/16-site-adapters.md) guard —
`props.pageProps.data.job`, used **only** when its `id` appears in the page URL, which on this board
it does verbatim (`/companies/jobs/247292-senior-backend-engineer-…`). Next.js does not refresh that
payload on a client-side route change, so without the identity check, browsing from one offer to the
next saves the first one's salary under the second one's title. From it: the salary blocks
(`b2bSalary`, `employmentSalary`, `otherSalary`, each with `money`, `currency`, `timeframe`,
`hidden`), `experienceLevel`, `workModes`, the three description sections, `publishedAt` and `endsAt`.

The description is the payload's `details` + `requirements` + `offer` HTML, parsed in a **detached**
document (`doc.implementation.createHTMLDocument('')`) so nothing touches the live page and no assets
are fetched. Tier 1's description on this board is complete on 7 of 7 sampled postings, so
`preferRenderedDescription` (§6.4) correctly stays quiet here — a test pins that.

**Signals (§4): this board publishes none.** No relative posted-date phrase, no applicant count, no
repost marker in the rendered body of the postings sampled. Recorded in the adapter header as a
verified fact rather than left as a gap, because "we looked and there is nothing" and "nobody wired it
up" are different states.

### Two honesty rules, inherited and applied

- **One value or nothing.** `workModes` is an array. `["full-remote", "on-site"]` is the employer
  saying either will do; `work_mode` holds one value, so the field is omitted rather than narrowed.
- **Only the board's own vocabulary.** `experienceLevel` maps `intern|junior|medium|senior|lead` to
  our enum. Anything else is a gap, not a guess.

---

## Finding 3 — one board, two domains, and a URL grammar the manifest cannot express

`.pl` serves Polish, `.com` serves English, the paths are identical, they cross-link by `hreflang`,
and the board's own JSON-LD `@id` always names `.com`. Covering one domain leaves half its postings —
and every link the board itself publishes — uncovered. Both get a pattern; the registry maps both
hosts to the **same** module, never a copy.

The narrowest `matches` pattern that claims every posting is `/companies/jobs/*`, which necessarily
also claims the board's filtered listings at `/companies/jobs/s/city,Katowice`. A match pattern has
one wildcard form; that grammar cannot be written there. So the **adapter** enforces it — one regex
(`/companies/jobs/\d+-`) against the URL, before it touches the DOM, returning `{}` otherwise.

On today's markup a listing would be rejected downstream anyway (its `h1` is "Oferty pracy IT" and
`toDraft` needs a company), but that is an accident of the current design, not a guarantee. The URL
check is the part that survives a redesign. [Spec 16 §5](../specs/16-site-adapters.md) carries both
points.

---

## Selector stability

`h1`, the company-profile link shape and the payload path, verified against live markup **2026-07-22**
across seven postings on both domains; the date lives in the adapter header, per Spec 16. The payload
path is the board's own SSR contract rather than a hand-written field list — but it is a *private*
contract, so [backlog 4.2](../backlog.md) (adapter rot detection) matters more here than on a board
whose anchors are QA hooks.

---

## Verification

`npm run typecheck` · `npm run lint` · `npm run test:coverage` (717 tests; 99.26% statements /
94.83% branches, gate 85%) · `npm run build:ext`, with the built `manifest.json` inspected to confirm
the two new match patterns and an unchanged `host_permissions`.

Beyond the adapter's 13 tests, `extract.test.ts` gains the end-to-end proof that matters: run over the
real fixture, the pipeline saves **13 000 – 22 000**, not the board's 13 000 – 26 400 — while Tier 1
still wins title, company, description and both dates. Three unit cases pin the new trigger's edges
(shared-minimum, shared-maximum, full agreement, full disagreement).

Selector work was done against seven real postings saved on 2026-07-22 — Polish and English domains,
salary shown and hidden, one and two contract blocks — plus a filtered listing, which correctly
extracts nothing. Those pages are not committed.

**Not verified by an automated test:** that the anchors and the payload path match the *live* site.
True of every adapter in the repo, and what [backlog 4.2](../backlog.md) exists for.

---

## Next

Boards 4–6 — RocketJobs, Indeed, Glassdoor — one PR each, in Spec 16 §6's order. RocketJobs shares an
operator and a shell with justjoin.it, which §6 says to **verify rather than assume**: if the markup
has diverged, a separate module, never a shared one with per-host branches. Phase 19 closes when the
last board lands or, for Glassdoor, when §6.3's timebox says to remove the match pattern instead.
