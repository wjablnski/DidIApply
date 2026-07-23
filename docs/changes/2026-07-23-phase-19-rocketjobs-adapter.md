# Phase 19 — RocketJobs adapter (board 4 of 6)

**Date:** 2026-07-23
**Spec:** [16 — More Site Adapters](../specs/16-site-adapters.md) (§3.1, §4, §5, §6 row 4, new §6.5)
**Scope:** extension only — one new adapter, one Tier-1 fix, one manifest pattern. No DB change, no
API change, no new permission.

---

## What shipped

- [`extension/src/content/extractors/adapters/rocketjobs.ts`](../../extension/src/content/extractors/adapters/rocketjobs.ts)
  — a **separate** adapter (see below), registered for `rocketjobs.pl` and its subdomains.
- A match pattern `https://*.rocketjobs.pl/oferta-pracy/*`. `host_permissions` is unchanged, as
  Spec 16 §5 requires.
- A **Tier-1 fix in [`jsonLd.ts`](../../extension/src/content/extractors/jsonLd.ts)**: HTML entities
  are decoded out of JSON-LD strings. This is not RocketJobs-specific and affects every board.
- A trimmed fixture taken from a live posting, carousel tile included, and 13 adapter tests + 3
  pipeline tests + 3 Tier-1 tests. Coverage gate: 99.21% (adapter: 100% statements/lines).

Verified against **eight live postings** on 2026-07-23.

---

## §6 row 4 asked a question; the answer is "no"

The spec ordered this board fourth on the guess that it might need no new module at all:

> Possibly the justjoin.it adapter behind a second host match — **verify before assuming**; if the
> markup has diverged, a separate module, never a shared one with per-host branches.

Verified: **the shell transfers, the vocabulary does not.** Both boards are the same company's
Next.js + MUI application — build-hashed class names, an `h1` title, an employer name inside an
`<a href="…?companies=X"><h2>` filter link, employment facts rendered as leaf-node chips. Every
*anchor* in the justjoin.it adapter would work here.

But justjoin.it is an IT board and RocketJobs is not, and the chips say so. justjoin.it prints
`B2B` · `Senior` · `Hybrid`; RocketJobs prints `Kontrakt B2B` · `Starszy specjalista / Senior` ·
`Praca hybrydowa`. The justjoin.it chip patterns are anchored full-string — deliberately, so a company
called "B2Bnetwork" cannot qualify — so they match **none** of RocketJobs' values. Making one adapter
serve both would mean per-host branches inside it, which §6 row 4 forbids by name. Hence a separate
module that reuses the shared `dom.ts` helpers and nothing else.

---

## The thing this board actually taught us: a posting page shows other postings' facts

RocketJobs renders a **"Rekomendowane oferty" carousel** under every posting, and its tiles carry the
same four chips in the same vocabulary. A document-wide `firstChipText` has **11 candidates per field**
on a typical page (16 on one sampled posting). The failure that produces is silent and specific: a
posting that omits one of its own chips silently borrows a **stranger's** value for that field, while
every posting that states all of them looks perfect.

Scoping the chips turned out to be the hard part, because every ordinary route is closed:

| Route | Why it fails here |
| --- | --- |
| Containment in the tile's link | The tile's `<a>` is an absolutely-positioned **sibling** of its text — the chips have no `<a>` ancestor either |
| Class names | Every class on the page is build-hashed (`mui-jikuwi`, `mui-k43nrs`) |
| Landmarks | The page contains no `<section>` and no `<article>` |
| Document order (take the first) | The card is first *today*; nothing in the markup says it must stay first |

What is left is structure: **climb from the `h1` and stop at the first ancestor carrying a work-mode
chip** — a field only the posting's own card has above the fold. On 8 of 8 sampled postings that is
exactly **two levels up**, and the element found contains the title, the employer link, all four chips
and the salary, and never contains `.slick-slider`.

Two guards make that safe rather than lucky, and both are now in Spec 16 §6.5:

- **The climb stops at `<body>`, not only at a depth bound.** The body contains the carousel too, so an
  unbounded walk "finds" a card on any page whose `h1` sits shallow. This is not hypothetical — the
  first synthetic test written for the orphaned-`h1` case failed exactly this way, reading all five of
  the tile's fields, before the stop existed.
- **A failed scope reads nothing.** If no card is found, the adapter reads **none** of the chips rather
  than falling back to a document-wide lookup. The only chips on such a page belong to someone else,
  and a gap is worth more than a stranger's facts — Tier 1 still supplies what it has.

---

## A Tier-1 defect found here, fixed for every board

RocketJobs HTML-escapes the title **inside the JSON string**:

```json
"title": "Head of Brand &amp; Content"
```

against an `h1` that reads *Head of Brand & Content*. `contradictsRenderedTitle` normalises whitespace
and case only, so the two disagree, and §3.1's stale-block veto **discards a perfectly fresh block** —
throwing away `datePosted`, `validThrough`, the salary and the description, on every posting whose
title contains an ampersand. Nothing surfaces; the capture just quietly arrives thinner.

Fixed in Tier 1, not in the adapter, because the defect is Tier 1's: `jsonLd.ts` now decodes the
handful of entities boards actually write (`&amp;`, `&nbsp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`) out of
the title, the organisation name and the description. `&amp;` is substituted **last**, so `&amp;lt;`
decodes once to the text `&lt;` rather than twice to `<`. Spec 16 §3.1 now states the general rule:
anything compared against the rendered DOM is normalised to what the DOM would show.

---

## Two contract chips, one enum field

The board renders both a **workload** chip (`Pełny etat` / `Niepełny etat` / `Kontrakt B2B`) and a
**legal form** chip (`UoP` / `B2B` / `UZ` / …). `ContractType` conflates the two, so precedence had to
be decided rather than assumed:

- A **non-employment form wins outright** — B2B is `contract`, a civil-law *umowa zlecenie/o dzieło* is
  `temporary` — even against "Pełny etat", which is the observed case: a full-time B2B engagement is a
  contract, not employment.
- An **employment contract** says nothing about hours, and `full_time` vs `part_time` is exactly what
  the enum records there, so the workload chip refines it.
- A **multi-value form** ("UoP, B2B") or "Dowolna" matches no single form and the workload chip stands
  alone. That is the theprotocol.it precedent: omit rather than narrow — recording whichever form is
  written first would state a claim the employer did not make.

`Praca mobilna` (field work) is in the card-anchor pattern but maps to no `work_mode` value, so those
postings still get a located card — and their seniority and contract chips — while `work_mode` stays an
honest gap.

---

## What did **not** need doing

- **No new exception to Tier-1 primacy.** The count stays at two. This board's `baseSalary` is a
  correct monthly PLN range wherever a salary is disclosed (4 of 8), so §6.1's `preferRenderedRange`
  correctly stays quiet — including on one posting whose genuine point value (5 457 = 5 457) it must
  not touch. Its JSON-LD `description` equals the rendered "Opis stanowiska" section on 8 of 8, so
  §6.4's `preferRenderedDescription` has nothing to correct either.
- **No `#__NEXT_DATA__` reading.** This is an App Router application; the payload §3.2 was written for
  does not exist here.
- **No signals (Spec 16 §4)** — no posted-date phrase, no applicant count, no repost marker. That is
  the second board in a row to record *none*, so §4 now says the quiet part: on a board that publishes
  real JSON-LD dates, "no signals" is the **common** case and costs the ghost score nothing, because
  §3's tiers already rank `datePosted` above a phrase scraped out of prose. The one badge that looks
  like a signal here ("Nowa") appears only on the recommendation tiles, so reading it would have dated
  a stranger's posting. Staleness scores off JSON-LD's real dates, published on all 8.

---

## What Tier 2 is actually for here

Unlike theprotocol.it, Tier 1 carries this board: title, company, description, salary and both dates
all come from JSON-LD. The adapter earns its place three ways:

1. **It arms the §3.1 veto.** The block carries **no `url` and no `@id`**, exactly like justjoin.it's,
   so the rendered title is the only stale-block guard that exists on this board.
2. **It supplies the contract type.** Tier 1 says `employmentType: "OTHER"` on every B2B posting
   (3 of 8) — which maps to nothing — and `"FULL_TIME"` on a posting whose own card says B2B.
3. **It supplies the seniority**, which the JSON-LD does not carry at all.

---

## Files

| File | Change |
| --- | --- |
| `extension/src/content/extractors/adapters/rocketjobs.ts` | New adapter |
| `extension/src/content/extractors/adapters/rocketjobs.test.ts` | 13 tests |
| `extension/src/content/extractors/adapters/__fixtures__/rocketjobs.html` | Trimmed live posting + one carousel tile |
| `extension/src/content/extractors/adapters/registry.ts` · `.test.ts` | Host registration |
| `extension/src/content/extractors/jsonLd.ts` · `.test.ts` | Entity decoding |
| `extension/src/content/extractors/extract.test.ts` | 3 pipeline cases |
| `extension/manifest.config.ts` | `https://*.rocketjobs.pl/oferta-pracy/*` |
| `docs/specs/16-site-adapters.md` | §3.1 + §4 amendments, §6 row 4 shipped, new §6.5 |

## Next

Board 5 — **Indeed** (match pattern already exists; §6.2's aggregator caveats apply), then
**Glassdoor** last and timeboxed per §6.3.
