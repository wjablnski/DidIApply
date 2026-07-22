# 2026-07-22 — Phase 19 · NoFluffJobs adapter (board 1 of 6)

**Spec:** [16 — More Site Adapters](../specs/16-site-adapters.md) · **Backlog:** 3.1 · **Scope:** one board, per Spec 16's one-PR-per-board rule.

---

## What shipped

`nofluffjobs.com` is now captured. The board is the largest uncovered Polish IT site and it makes
salary mandatory — which is precisely the field its own JSON-LD gets wrong.

- [`adapters/nofluffjobs.ts`](../../extension/src/content/extractors/adapters/nofluffjobs.ts) — the Tier 2 adapter.
- A one-line registry entry and two **scoped** manifest match patterns (`/job/*` and `/<locale>/job/*`).
- `preferRenderedRange` in [`extract.ts`](../../extension/src/content/extractors/extract.ts) — **the part to review**, see below.
- `contractTypeFromText` now recognises the Polish abbreviation **`UoP`**.
- A trimmed fixture plus colocated tests; the adapter is at 100% statements, branches, functions and lines.

`host_permissions` is unchanged (`http://localhost:3000/*`), as Spec 16 §5 requires.

---

## The finding that has blast radius beyond this board

NoFluffJobs publishes a `JobPosting` block whose `baseSalary` is always a **single figure on an
arbitrary period**, while the page renders a real monthly range. Across five sampled postings:

| JSON-LD `baseSalary` | What the page shows |
| --- | --- |
| `150 / Hour` | 20 160 – 25 200 PLN / month |
| `130 / Hour` | 16 800 – 21 840 PLN / month |
| `220 / Hour` | 30 240 – 36 960 PLN / month |
| **`340000 / Year`** | **20 000 – 28 333 PLN / month** |
| `30000 / Month` | 20 000 – 30 000 PLN / month |

`mergeDrafts` gives Tier 1 priority **field by field**, so an adapter alone cannot fix this: the
adapter's correct range is discarded as a non-gap and the card reads **340 000 PLN** for a job that
pays 20 000 – 28 333. That number appears nowhere on the posting — the same defect Spec 16 §6.1 names
when it forbids blending two contract blocks, and Spec 11 presents extracted fields as a record of
what was published.

So `preferRenderedRange` is a narrow, single-field exception to Tier-1 primacy:

> When JSON-LD's salary **collapsed to one number** (`min === max`) and the adapter read a **genuine
> range** off the rendered page, the rendered range wins — taken **whole** (min, max and currency
> together) so the two sources are never interleaved.

A JSON-LD block that carries a real range is untouched, and the rule cannot fire when the adapter
itself read a single figure. It is general rather than NoFluffJobs-specific because the underlying
mistake — summarising a range as a point on a period of the board's choosing — is not.

---

## Triage (Spec 16 §3)

JSON-LD supplies title, company, description, `datePosted`, `employmentType` and sometimes
`jobLocationType`. The adapter therefore exists for two specific gaps, not for the whole draft:

1. **The §3.1 stale-block veto.** The block carries **no `url`** on any sampled posting, so
   `describesOtherPosting` can never fire — the rendered title is the *only* guard against a node left
   behind by a client-side navigation. Reading title + company in the adapter is what arms it.
2. **Salary**, per above.

It also supplies seniority, which `extractFromJsonLd` does not read from
`experienceRequirements`, and work mode where the location block states it.

### Two traps in the markup

- **`common-posting-original-salaries`** is a collapsed "Salary details" popover restating the *same*
  posting in the employer's original unit (120 – 150 PLN **per hour** for a job headlined
  20 160 – 25 200 PLN **per month**). It is a second `common-posting-salaries-list` in the DOM.
  `primarySalaryBlock` excludes it by containment (`closest`), not by document order.
- **`nfj-posting-item-*` / `data-cy="…on the job offer listing"`** anchors belong to the *similar
  postings* rail — a different job. Ruled out before any code was written.

### Signals (Spec 16 §4)

NoFluffJobs publishes **no applicant count** anywhere, and the posting page's time info shows only
"Oferta ważna do / Offer valid until", which is `validThrough` — not a posted date. `datePosted`
comes from JSON-LD alone, and `domScanner`'s existing bilingual phrases need no board-specific anchor.

---

## What was *not* observed, and is tested anyway

Spec 16 §8 asks for the §6.1 two-contract-block case "where it applies". **It did not apply here**:
all nine sampled postings that render a salary list rendered exactly **one** block, because
NoFluffJobs headlines a single contract type per posting. Rather than fabricate a fixture and present
it as live markup, the fixture is a faithful trim of a real posting, and the first-block rule is
pinned by a separate, explicitly labelled synthetic case. It is a guarantee about our code, not a
transcription of theirs — and the adapter header says so.

---

## Selector stability

Anchors are custom element names, ids and QA hooks. Nothing is anchored on build output: the utility
classes are Tailwind JIT and every `_ngcontent-*` attribute carries a build hash. The two bare classes
used, `.salary` and `.type`, are the component's own structural names inside
`common-posting-salaries-list`. Verified against live markup **2026-07-22**; the date lives in the
adapter header, per Spec 16.

---

## Verification

`npm run typecheck` · `npm run lint` · `npm run test:coverage` (99.06% statements / 94.22% branches,
gate 85%) · `npm run build:ext`, with the built `manifest.json` inspected to confirm the two new match
patterns and an unchanged `host_permissions`.

**Not verified by an automated test:** that the selectors match the *live* site. That is true of every
adapter in the repo and is what [backlog 4.2](../backlog.md) (adapter rot detection) exists for.

---

## Next

Boards 2–6 — theprotocol.it, Bulldogjob, RocketJobs, Indeed, Glassdoor — one PR each, in Spec 16 §6's
order. Phase 19 closes when the last of them lands or, for Glassdoor, when §6.3's timebox says to
remove the match pattern instead.
