# 2026-07-21 — Fix: salary parsing (decimal commas, "B2B" digit leak, pracuj.pl selector)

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

## Verification

`npm run typecheck` ✅ · `npm run test:coverage` ✅ (98.84% statements) · `npm run build:ext` ✅ ·
`npx eslint extension/src` ✅.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
