# 2026-07-21 — Fix: pracuj.pl extraction (salary parsing, description sections, contract type)

**Spec:** [02 — Parse-Job API §5.2](../specs/02-api-parse-job.md#5-extraction--scoring)
**Branch:** `fix/salary-parsing`

## Problem

A pracuj.pl posting advertising **"140,00 – 180,00 zł net (+ VAT) / hr. | B2B contract"** saved as
**"2 zł – 18 000 zł"**. Verified against the live offer page (pracuj.pl ships **no JSON-LD**, so the
adapter is the only extraction source there). Two independent parser defects plus one selector
defect lined up:

1. **Digits embedded in words leaked into amounts.** `parseSalaryText`'s naked-digit fallback
   (`…|\d`) matched the "2" in **"B2B"** → `salary_min: 2`.
2. **Decimal commas were treated as thousands separators.** All separators were stripped blindly,
   so hourly "180,00" became 18 000 (and justjoin.it's "1 951,16" would have become 195 116).
3. **The adapter read the whole salary section**, which on live pracuj.pl wraps the amount *and* the
   "net (+ VAT) / hr. | B2B contract" text in one container.

## Fix (`extension/src/content/extractors/`)

- `dom.ts` — `AMOUNT_RE` requires standalone digit groups (letter/digit lookarounds); new
  `parseAmount()` treats a trailing comma/dot + 1–2 digits as a decimal part and everything else as
  thousands separators ("140,00" → 140, "1 000" → 1000, "1,000" → 1000, "1 951,16" → 1951.16).
- `pracujpl.ts` — salary selector list now prefers the bare `[data-test="text-earningAmount"]`
  element before the wrapping section (verified against live markup 2026-07-21).

Tests: the live pracuj.pl label verbatim, nbsp-thousands + comma-decimals (justjoin.it format),
"Kontrakt B2B" yielding no figures, and the earningAmount-vs-section preference.

Jobs saved while the bug was live keep their wrong figures — delete and re-save (or ignore; salary
is not editable by design, Spec 04 §4).

## Round 2 — description sections + contract type (user-reported)

Descriptions never saved from pracuj.pl, and B2B offers were indistinguishable from employment
contracts on the board.

- **Description:** live pracuj.pl has **no** `section-description` at all — the posting body is a
  series of sections (`section-about-project`, `-responsibilities`, `-requirements`,
  `-technologies`, `-offered`, `-benefits`, `-recruitment-stages`). The adapter now concatenates
  them in page order with their own headings ("Twoja odpowiedzialność", "Nasze wymagania", "Proces
  rekrutacji", …) preserved via `blockText`, so the panel shows the full structured posting. Old
  selectors kept as fallback.
- **Contract type:** new `contractTypeFromText()` in `dom.ts` maps pl/en labels from
  `[data-test="text-contractTypeName"]` / `sections-benefit-contracts` onto the enum. **`contract`
  is reserved for B2B** (labels renamed to "Kontrakt B2B" / "B2B contract" in the catalogs);
  civil-law umowa zlecenie/o dzieło map to `temporary` so that label stays truthful; umowa o pracę
  → `full_time`.

## Round 3 — employment facts on every board (user-requested)

justjoin.it and LinkedIn (and pracuj.pl) now also extract **contract type, seniority and work
mode**; seniority is a **new model field** (`seniority` enum `intern|junior|mid|senior|lead`,
migration `0003_seniority.sql`, applied to the remote DB — local=remote=0003).

- **Shared mappers** (`dom.ts`): `seniorityFromText` / `workModeFromText` (pl/en; "starszy
  specjalista" resolves before the bare "specjalista"→mid rule; "3 onsite / 2 remote" → hybrid;
  "home office" no longer double-counts as office) + `firstChipText` — first *leaf* element whose
  whole text matches, the only stable anchor for justjoin's hash-classed MUI chips ("B2Bnetwork"
  the company can never satisfy the `^B2B$` chip).
- **justjoin.it:** chips → contract (B2B/Permanent/Mandate…), seniority (Intern…C-level), work mode
  (Fully remote/Hybrid/Office/"3 onsite / 2 remote"). Note: justjoin's JSON-LD `employmentType` is
  unreliable (a B2B posting shipped `FULL_TIME`, another `OTHER`) — where JSON-LD yields null the
  chip fills in.
- **LinkedIn:** top-card scan scoped to the title's own card (min-text 60 so a results list stops
  at the open card, not the whole list); seniority only from the posting's **own title** or the
  explicit level-pill vocabulary (Internship/Entry/Associate/Mid-Senior/Director) — a sibling
  card's "Junior …" title can't mislabel the open posting.
- **pracuj.pl:** benefit-list items (`sections-benefit-employment-type-name`, `…work-modes-home-office`,
  `…work-schedule` as contract fallback).
- **UI:** seniority badge on the job card + read-only "Poziom/Seniority" row in the detail dialog;
  `job.seniority.*` labels in both catalogs.
- Zod: `seniority` defaulted to null on `Job`/draft/payload so pre-0003 rows and old extension
  bundles still validate.

## Verification

`npm run typecheck` ✅ · `npm run test:coverage` ✅ (98.84% statements) · `npm run build:ext` ✅ ·
`npx eslint extension/src` ✅.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
