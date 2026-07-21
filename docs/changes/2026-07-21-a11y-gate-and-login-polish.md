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

## Follow-up round — auth messaging, live validation, board row, ghost labels

User-reported after the first review pass.

**Every auth message is localized.** Supabase's `error.message` was being returned raw, so a Polish
UI showed English ("Invalid login credentials"). Failures now map through `authErrorMessageKey()`
keyed on the stable `AuthError.code` — matching on message prose would mean pattern-matching English
that Supabase is free to reword — with a generic localized fallback so a *future* code can never
leak English either. A test asserts every mapped key exists in **both** catalogs.

**Native browser bubbles are gone.** `required` / `minLength` made the browser validate first, and
its bubbles are worded and localized by the *browser*, not the app — an English popup over a Polish
form. The form is `noValidate`; validation belongs to the Server Action (one schema, already
translated) and renders inline per field with `aria-invalid` + `aria-describedby`. The constraint
attributes stay so assistive tech still announces them.

**Validation clears as you type.** A field error now disappears the moment the value satisfies the
rule, instead of persisting until the next submit. Both the live check and the authoritative one run
the *same* `LoginInput` schema, so they cannot drift — a hand-written client-side copy of the rules
would.

**The brand mark on `/login` was a `<span>`** — there was no way back to the landing page. It is a
`Link` now, like every other surface, with an e2e test.

**The board no longer wraps.** `auto-fit` let columns reflow onto a second row, which reads as two
unrelated groups and destroys the left-to-right pipeline progression. Columns now flex on a single
row down to a readable `min-w-44`, past which the row scrolls horizontally using the existing custom
scrollbar.

**Ghost labels and the bare score.** The bands mixed grammatical forms ("Bezpieczna" / "Ostrożnie" /
"Wysokie ryzyko") and the badge showed an unexplained number. They are now one consistent scale —
**Niskie / Umiarkowane / Wysokie ryzyko** — and the score reads `N/100`, with a tooltip stating what
it measures and which direction is bad before listing the reasons.

## Follow-up round 2 — one header everywhere, hero fidelity

**The header was reimplemented per page, so its padding drifted.** Landing and dashboard used the
shared `AppHeader` (`px-6 py-3`); login had a page-local copy at `p-4` and preview another at `p-6`.
All four surfaces now render the same `AppHeader` — the only variations are the container width
(`wide` for the dashboard) and the right-hand controls, passed as children. Login's content
container moved to `max-w-6xl` to line up with the header above it; Spec 08 now states the rule so
the next page doesn't fork a fifth copy.

**The landing hero no longer advertises a product that doesn't exist.** The board mock predated the
board's redesign: it showed wrapped lanes, bare scores and no employment facts. It is now a faithful
miniature of the real thing — single-row `bg-muted/40` lanes, pipeline-hue markers, mono count
badges, `N/100` scores across all three risk tones, and the seniority/contract/work-mode tags the
extension now extracts. Spec 08 records that keeping it in step with Spec 04 §3 is a requirement,
not a nicety.

Both surfaces stayed green through the a11y gate, including the newly used `caution` tone.

## Verification

`npm run typecheck` ✅ · `npm run test:coverage` ✅ (98.91% statements) · `npm run build` ✅ ·
`npx eslint src e2e` ✅ · `npx playwright test` ✅ (**14 passed** — 7 a11y + 7 functional) ·
`npm ci --dry-run` ✅ (lockfile in sync after adding the dev dependency).

## Follow-ups

- **Drag-and-drop still has no keyboard equivalent**; the per-card ⋮ menu is the accessible path for
  moving a job. Worth a real keyboard DnD affordance later — documented as a known gap in Spec 05 §6.
- The extension popup is not covered by the gate (it is not a page Playwright can visit); it shares
  the token file, so the contrast fixes reach it, but its markup is unaudited.

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
