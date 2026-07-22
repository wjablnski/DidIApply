# 2026-07-22 — Phase 19 · NoFluffJobs adapter (board 1 of 6)

**Spec:** [16 — More Site Adapters](../specs/16-site-adapters.md) · **Backlog:** 3.1 · **Scope:** one board, per Spec 16's one-PR-per-board rule.

---

## What shipped

`nofluffjobs.com` is now captured. The board is the largest uncovered Polish IT site and it makes
salary mandatory — which is precisely the field its own JSON-LD gets wrong.

- [`adapters/nofluffjobs.ts`](../../extension/src/content/extractors/adapters/nofluffjobs.ts) — the Tier 2 adapter.
- A one-line registry entry and two **scoped** manifest match patterns (`/job/*` and `/<locale>/job/*`).
- `preferRenderedRange` **and** `preferRenderedDescription` in [`extract.ts`](../../extension/src/content/extractors/extract.ts) — **the part to review**, see below.
- `contractTypeFromText` now recognises the Polish abbreviation **`UoP`**.
- A trimmed fixture plus colocated tests; the adapter is at 100% statements, branches, functions and lines.

`host_permissions` is unchanged (`http://localhost:3000/*`), as Spec 16 §5 requires.

---

## Two findings that have blast radius beyond this board

Both are the same mistake in two fields: **JSON-LD publishes a summary, `mergeDrafts` treats a present
field as authoritative, and the summary wins.** Both are fixed in the orchestrator rather than the
adapter, because field-by-field Tier-1 priority is what makes an adapter fix impossible.

### 1. Salary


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

### 2. Description — found by the user, on a real capture

Reported against this branch before it merged: *"it saves the job … but it don't save all the
description of the offer"*, with the requirements and the daily-tasks sections pasted in. Both were
missing, and the first read of the adapter — it looked only at `#posting-description` — explains only
half of why.

NoFluffJobs renders a posting as **several sections** and publishes exactly one of them as
`JobPosting.description`:

| Section | In the DOM | In JSON-LD |
| --- | --- | --- |
| Opis oferty / Offer description | ✅ | ✅ **this one only** |
| Opis wymagań / Requirements | ✅ | ❌ |
| Zakres obowiązków / Your responsibilities | ✅ | ❌ |
| Szczegóły oferty, Kroki w rekrutacji, Sprzęt, Metodologia… | ✅ | ❌ |

Across ten sampled postings the saved description was **391–3826 characters** where the page carried
**1344–5231**; one posting published its **job title** as the description (20 characters), and one had
no "Opis oferty" section at all. So broadening the adapter's selector was necessary and **not
sufficient** — Tier 1 had a non-null `description`, so `mergeDrafts` kept the fragment either way.

`preferRenderedDescription` is the second exception, held to the same standard as the first: it fires
only where the rendered page is *provably* the fuller source —

> Tier 1's description is replaced when it **adds nothing**: it appears verbatim inside the rendered
> text (a strict subset), or it is nothing but the posting's own title. Where the two genuinely
> differ, neither is provably fuller and **Tier 1 keeps the field**.

Comparison ignores whitespace. That is not laxity — it is the only thing the two serialisations
disagree about: `stripHtml` turns every tag into a space while `blockText` breaks on block tags, so
`<b>Tech stack:</b>Kubernetes` reads "Tech stack: Kubernetes" from one and "Tech stack:Kubernetes"
from the other. On the ten sampled postings that difference, and nothing else, is what a
whitespace-sensitive test would have tripped over — the subset relation held on **9 of 9** postings
that had a description; the tenth is the title case.

On the adapter side the rule is now the board's own markup contract instead of one id: every
`section[data-cy-section^="JobOffer_"]` and `section[id^="posting-"]`, in document order, `<h2>`
headings kept. Three details that markup forces:

- **Nesting.** On some postings `JobOffer_Requirements` wraps sub-`section`s of its own, so a section
  contained by another match is skipped — the outermost already covers it, and taking both prints the
  text twice.
- **Content outside the expander.** "Opis oferty" and "Opis wymagań" wrap their body in
  `nfj-read-more`; "Zakres obowiązków" renders a bare `<ol>` straight into the section. The original
  selector's anchor on the expander is the second half of why the user's tasks section vanished.
- **Chrome.** `common-posting-translate-section` ("Original text. / Show translation") and the
  off-screen `popover-content` tooltips are removed — from a **clone**, since `doc` is the live page
  and adapters are pure.

Choosing *which* sections deserve capture was deliberately not done. Judging the employer's text is
not the extractor's job, and a curated list is one board redesign away from silently dropping content
again.

---

## Triage (Spec 16 §3)

JSON-LD supplies title, company, `datePosted`, `employmentType`, sometimes `jobLocationType`, and a
`description` that is **one section of several** (§2 above). The adapter therefore exists for three
specific gaps, not for the whole draft:

1. **The §3.1 stale-block veto.** The block carries **no `url`** on any sampled posting, so
   `describesOtherPosting` can never fire — the rendered title is the *only* guard against a node left
   behind by a client-side navigation. Reading title + company in the adapter is what arms it.
2. **Salary**, per above.
3. **The rest of the description**, per above — the finding the first pass of this PR missed.

It also supplies seniority, which `extractFromJsonLd` does not read from
`experienceRequirements`, and work mode where the location block states it.

### Two traps in the markup

- **`common-posting-original-salaries`** is a collapsed "Salary details" popover restating the *same*
  posting in the employer's original unit (120 – 150 PLN **per hour** for a job headlined
  20 160 – 25 200 PLN **per month**). It is a second `common-posting-salaries-list` in the DOM.
  `primarySalaryBlock` excludes it by containment (`closest`), not by document order.
- **`nfj-posting-item-*` / `data-cy="…on the job offer listing"`** anchors belong to the *similar
  postings* rail — a different job. Ruled out before any code was written, and the description's
  section selector is scoped so the rail cannot leak into it either.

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

`npm run typecheck` · `npm run lint` · `npm run test:coverage` (675 tests; 99.16% statements /
94.88% branches, gate 85%) · `npm run build:ext`, with the built `manifest.json` inspected to confirm
the two new match patterns and an unchanged `host_permissions`.

The description fix was also run against **live markup**: a temporary harness drove the real
`extract()` over ten saved NoFluffJobs pages (eight postings, two listings). Every posting now yields
a multi-block description of 1344–5231 characters where the pre-fix draft carried 391–3826 — the
title-as-description posting went from 20 characters to 2383 — and both listing pages still correctly
extract nothing. The harness is deliberately not committed: it depends on saved HTML that would rot,
and pinning live markup is [backlog 4.2](../backlog.md)'s job, not a unit test's.

**Not verified by an automated test:** that the selectors match the *live* site. That is true of every
adapter in the repo and is what [backlog 4.2](../backlog.md) (adapter rot detection) exists for.

---

## Next

Boards 2–6 — theprotocol.it, Bulldogjob, RocketJobs, Indeed, Glassdoor — one PR each, in Spec 16 §6's
order. Phase 19 closes when the last of them lands or, for Glassdoor, when §6.3's timebox says to
remove the match pattern instead.
