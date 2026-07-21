# 2026-07-21 — Accessibility CI gate, contrast fixes, login hero (closes Phases 6 & 8)

**Specs:** [05 — Testing Strategy §6](../specs/05-testing-strategy.md#6-accessibility-gate-e2ea11yspects) ·
[07 — Design System §2.2a](../specs/07-design-system.md)
**Branch:** `feat/a11y-gate-and-login-polish`

## Why

Phase 6 still listed "dark/light QA, extraction hardening, a11y" and Phase 8 listed "page-level
polish (login hero), a11y contrast audit" — with the contrast audit tracked **twice**. Extraction
hardening had in fact shipped across the recent bug-fix PRs and simply never got credited. What was
genuinely outstanding: nothing had ever audited accessibility, and no theme sweep had happened.

## The gate (`e2e/a11y.spec.ts`)

`@axe-core/playwright`, WCAG 2.1 A/AA, over landing · login · board+analytics — **each in both
themes** — plus the job detail dialog audited *after* opening (focus/labelling defects only exist
post-interaction). A one-off manual audit rots on the next component; this fails the build instead.

Two deliberate design decisions:

- **Both themes, always.** Playwright's `colorScheme` drives `prefers-color-scheme`, which is what
  next-themes resolves in its default `system` mode. This is not ceremony: *every* contrast failure
  below existed in **light only** — the palette was authored dark-first, so a single-theme audit
  would have reported a clean bill of health.
- **`/preview` for the board.** The real `/dashboard` needs a Supabase session e2e does not have, so
  the board, cards and analytics would have gone unaudited. The existing mock-data preview route now
  honours a **server-only** `ENABLE_PREVIEW=1` (set by the Playwright webServer). It remains a 404 in
  any normal production build, and being server-only — not `NEXT_PUBLIC_` — the flag is read at
  request time and can never be baked into a client bundle.

Violations are asserted as one readable line each (rule, impact, selector, HTML, fix hint), so a red
build says what to change rather than dumping nested axe JSON.

## What it found (all real, all fixed)

**Light-theme contrast — every semantic pair failed AA** (dark passed everywhere):

| token | was | ratio on its surface | now | ratio |
| --- | --- | --- | --- | --- |
| `--good` | `#12a66b` | 2.69 | `#0b7048` | 5.26 |
| `--caution` | `#e1930a` | 2.18 | `#8a5a05` | 5.14 |
| `--risk` | `#e0483b` | 3.33 | `#b02d22` | 5.29 |
| `--destructive` | `#e0483b` | 4.07 | `#b02d22` | 6.47 |
| `--muted-foreground` | `#6b7385` | 4.36 on `bg-muted/40` | `#5c6474` | 5.45 |

Plus the inactive tab trigger: shadcn ships `text-foreground/60`, which lands at 4.38:1 on the light
`--muted` list. `src/components/ui/**` stays pristine, so the override is composed at the call site
(`text-foreground/70` → 6.02:1).

**`label` (critical) — the notes textarea had no accessible name.** `Field` rendered a `<Label>`
with no `htmlFor` and the control had no `id`, so the label was decorative text: screen-reader users
got an unlabelled edit box. `htmlFor` is now a **required** prop, which makes the bug unrepeatable
rather than merely fixed; the status select was wired up the same way.

**`nested-interactive` (serious) — job cards.** The card was `role="button"` *and* contained the
actions-menu button; "button inside button" has no accessible expression. The card is now a plain
container (keeping its click handler as a mouse affordance) and the **title is a real `<button>`**,
so keyboard and AT users get a genuine, focusable control instead of a fake one.

## Login hero (Phase 8 page-level polish)

`/login` was a bare centred card — the one surface the design system never reached. It is now a
two-column hero matching the landing page (same `Logomark`, eyebrow, claim and three propositions),
stacking **form-first** on mobile where the pitch sits between the user and their task. Copy is
**reused** from the `landing` catalog rather than duplicated, because a second copy of the same three
propositions would drift.

## Verification

`npm run typecheck` ✅ · `npm run test:coverage` ✅ (98.9% statements) · `npm run build` ✅ ·
`npx eslint src e2e` ✅ · `npx playwright test` ✅ (**12 passed** — 7 a11y + 5 pre-existing) ·
`npm ci --dry-run` ✅ (lockfile in sync after adding the dev dependency).

## Follow-ups

- **Drag-and-drop still has no keyboard equivalent**; the per-card ⋮ menu is the accessible path for
  moving a job. Worth a real keyboard DnD affordance later — documented as a known gap in Spec 05 §6.
- The extension popup is not covered by the gate (it is not a page Playwright can visit); it shares
  the token file, so the contrast fixes reach it, but its markup is unaudited.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
