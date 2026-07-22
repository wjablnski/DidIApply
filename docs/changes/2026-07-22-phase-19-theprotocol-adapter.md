# 2026-07-22 — Phase 19 · theprotocol.it adapter (board 2 of 6)

**Spec:** [16 — More Site Adapters](../specs/16-site-adapters.md) · **Backlog:** 3.1 · **Scope:** one board, per Spec 16's one-PR-per-board rule.

---

## What shipped

`theprotocol.it` — Pracuj Group's IT board — is now captured.

- [`adapters/theprotocol.ts`](../../extension/src/content/extractors/adapters/theprotocol.ts) — the adapter.
- A registry entry and one **scoped** manifest match pattern (`/szczegoly/praca/*`).
- A trimmed fixture plus colocated tests; the adapter is at 100% statements, branches, functions and lines.

`host_permissions` is unchanged (`http://localhost:3000/*`), as Spec 16 §5 requires. **No change to
`extract.ts`** — unlike board 1, this board needed no new orchestrator rule.

Spec 16 expected this one to be "likely thin — reuse pracuj helpers". It was not, and the two reasons
are both general.

---

## Finding 1 — a board with no `JobPosting` JSON-LD at all

Spec 16 was written assuming Tier 1 always contributes *something* and the adapter patches the rest.
theprotocol.it disproves it: the only `application/ld+json` on a posting is a `BreadcrumbList`. Tier 1
returns nothing, so **the adapter is the entire draft** — `title` and `company` included, not as a
stale-block guard but because without them `toDraft` rejects the capture outright.

Nothing in the orchestrator had to change: `extract()` already falls back to
`result(adapterDraft, 'adapter')` when Tier 1 yields nothing, and the mandatory-field rejection is
`toDraft`'s. What *did* need saying is the consequence — **§3.1's rendered-title veto has nothing to
veto here.** There is no JSON-LD node to be left behind by a client-side navigation, so the stale-data
question moves to whatever else the board caches. Which is finding 2.

[Spec 16 §3](../specs/16-site-adapters.md) carries the amendment.

## Finding 2 — the SSR payload is a better source, and it goes stale the same way

The board renders its dates as prose ("od: 22 lipca 2026") but ships `#__NEXT_DATA__`, whose
`props.pageProps.offer.publicationDetails` states them as ISO instants:

```json
{ "dateOfInitialPublicationUtc": "2026-07-22T14:06:48.163Z", "archivizationDateUtc": "2026-08-21T21:59:59Z" }
```

That is the difference between the Ghostbuster's age heuristic parsing a phrase and knowing, and it
makes this **the first adapter in the repo to supply `postedAt` from Tier 2**.

It is also not safe to read unguarded. `__NEXT_DATA__` is the SSR state of the page that was *first
loaded*, and Next.js does not refresh it on a client-side route change — open a second offer from the
board's own rail and the payload still describes the first. That is the §3.1 stale-block hazard in a
different container, so it gets the same answer, sharpened: **the payload is used only when its
`offer.id` appears in the page URL**, which on this board contains the id verbatim
(`…,oferta,01000000-7356-139f-6ce2-08dee7fa7a60`). An exact identity check, not a heuristic — and the
reason this adapter uses its `url` argument.

The payload is deliberately *not* mined for anything else. The DOM is the source of truth for every
field it renders; two half-maintained paths over one field is how a capture ends up a mix of two
postings. New [Spec 16 §3.2](../specs/16-site-adapters.md).

---

## Triage (Spec 16 §3)

Every field comes from the rendered DOM behind the board's stable `data-test` QA vocabulary:

| Field | Anchor |
| --- | --- |
| title | `text-offerTitle` |
| company | `text-employer-applySection`, falling back to `text-offerEmployer` (which prefixes "Firma: " / "Company: ") |
| salary + contract | the first `section-contract` — see §6.1 below |
| seniority | `content-positionLevels` |
| work mode | `content-workModes` |
| description | every UPPER_SNAKE section wrapper (§6.4) |
| postedAt, validThrough | `#__NEXT_DATA__`, guarded — finding 2 |

Nothing is anchored on a class: they are build-hashed CSS-module output (`class="s155pz0p"`), exactly
what Spec 16 forbids.

**Signals (§4):** the board publishes **no applicant count**. Its posted and expiry dates come from
the payload above, so `domScanner` needs no board-specific anchor here either.

### Two contract blocks — the §6.1 case, this time observed

3 of 6 sampled postings render two contract blocks under one salary widget (`umowa o pracę` + `umowa
zlecenie`; `B2B contract` + `contract of employment`), and the board marks it itself with
`data-is-single="false"`. Board 1 could only pin this rule with a labelled synthetic case; here the
fixture is a real posting that has it.

It also sharpened the rule: **anchor on the block, not on the widget.** The first implementation read
`offer-salary-item`, the wrapper — and a `querySelector` scoped to a wrapper falls through to the
*second* contract's name the moment the first block omits a field. That is the blend §6.1 forbids,
arrived at by accident rather than by choice.

### Two honesty rules, both of which omit a field rather than narrow it

- **Only monthly salaries.** The board prints the period next to the figures ("/ mies.", "/ mth.").
  `ExtractedJobDraft` has no period field, so an hourly rate written into `salary_min` renders a number
  the posting never showed — the NoFluffJobs `340000 / Year` defect, self-inflicted. A non-monthly
  figure is dropped; the contract type, still legible, is kept.
- **One value or nothing.** "hybrydowa • stacjonarna", "remote • hybrid • full office" is the employer
  saying any of them will do (observed on 2 of 6 postings). `work_mode` and `seniority` hold one value
  each, and picking one asserts a claim the posting did not make, so the field is omitted.

### The trap: the board's own AI summary

theprotocol.it renders "Podsumowanie wygenerowane przez AI" above every posting. It must never be
captured — this pipeline is deterministic by design (Spec 02) and the detail dialog presents extracted
fields as the *employer's* words (Spec 11). It sits outside the section wrappers, so it is excluded by
construction rather than by a filter; both the adapter header and a test say so, because "excluded by
accident of layout" is one board redesign away from "included".

---

### Follow-up — the adapter was right and the board was still uncovered

Reported against this branch: a posting the user opened showed nothing at all — no badge, no capture,
nothing in the popup. The adapter was not at fault, and neither were its selectors. The URL was
`theprotocol.it/praca/<slug>,oferta,<id>`, and the match pattern read `/szczegoly/praca/*`, so the
content script was never injected.

The board serves the same posting under **two** path shapes. `/szczegoly/praca/<slug>` is what its own
listings link to — which is every URL that selector work produces, because selector work starts from a
listing. `/praca/<slug>` is a separate route (no redirect either way; `__NEXT_DATA__` reports
`"page":"/"` rather than `/szczegoly/praca/[[...slug]]`) with identical markup and an identical
payload, and it is the shape shared links carry. The pattern covered the postings we opened and missed
the ones a user is *sent*.

The second pattern is scoped to `,oferta,*` rather than to `/praca/*`, because that prefix is also the
board's city-listing prefix — Spec 16 §5's permission-minimising rule, written in the board's own URL
grammar. §5 now carries the general amendment: **open a posting the way a user arrives at one before
writing the match pattern**, since this failure mode is total and silent, and no test in the repo can
see it.

---

## Selector stability

`data-test` hooks and the section wrappers' UPPER_SNAKE ids, verified against live markup **2026-07-22**
across six postings and one listing page; the date lives in the adapter header, per Spec 16. The
description anchor is the board's own contract — an element whose `data-test` **and** `id` are the same
UPPER_SNAKE section key (`REQUIREMENTS`, `PROJECT`, `WORKSTYLE`, `PROGRESS_AND_BENEFITS`,
`RECRUITMENT`, `ABOUT_US`), true on 6 of 6 — rather than a hand-written list that would silently drop
a section the board adds later.

---

## Verification

`npm run typecheck` · `npm run lint` · `npm run test:coverage` (697 tests; 99.21% statements /
95.30% branches, gate 85%) · `npm run build:ext`, with the built `manifest.json` inspected to confirm
the new match pattern and an unchanged `host_permissions`.

Selector work was done against six real postings saved on 2026-07-22 — Polish and English, junior
through senior, with and without a disclosed salary, one, two and zero contract blocks — plus a search
listing, which correctly extracts nothing. Those pages are not committed: pinning live markup is
[backlog 4.2](../backlog.md)'s job, not a unit test's.

**Not verified by an automated test:** that the selectors match the *live* site. True of every adapter
in the repo, and what [backlog 4.2](../backlog.md) (adapter rot detection) exists for.

---

## Next

Boards 3–6 — Bulldogjob, RocketJobs, Indeed, Glassdoor — one PR each, in Spec 16 §6's order. Phase 19
closes when the last of them lands or, for Glassdoor, when §6.3's timebox says to remove the match
pattern instead.
