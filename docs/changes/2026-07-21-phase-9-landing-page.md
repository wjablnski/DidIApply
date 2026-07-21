# 2026-07-21 — Phase 9: Public landing page

**Spec:** [08 — Landing Page](../specs/08-landing-page.md) (new)
**Branch:** `feat/phase-9-landing`

## What changed

`/` was a blind `redirect('/dashboard')` — anonymous visitors bounced straight to the login form
without ever learning what DidIApply is. It is now a public marketing landing page, visible to
everyone including logged-out users.

- **`src/app/page.tsx`** — thin: `supabase.auth.getUser()` + `<LandingPage authed>`; the session
  only decides where CTAs point (`/login` vs `/dashboard`). No proxy/route-guard changes — `/` was
  never in `PROTECTED_PREFIXES`.
- **`src/features/landing/components/landing-page.tsx`** — header (logomark, `LocaleToggle`,
  `ModeToggle`, auth CTA), hero, "How it works" (3 real sequence steps: install extension → apply
  and the posting saves itself → run the Kanban pipeline), 4 feature cards (Kanban, Ghostbuster,
  analytics, extension incl. the no-LLM/local-extraction privacy point), closing CTA, footer.
- **`src/features/landing/components/board-mock.tsx`** — decorative mini pipeline board in the hero
  (`aria-hidden`): real `bg-pipeline-*` markers, `board.status.*` labels from the shared catalogs,
  ghost-score pills in the semantic good/risk trio with `font-mono tabular-nums` scores — so the
  illustration can't drift from the actual product design.
- **i18n:** new top-level `landing` namespace in `pl.json` + `en.json`; every string on the page
  comes from the catalogs (Polish written first-class, not translated literally).

## Design notes (Spec 07 compliance)

Tokens only, no gradients — hero depth is border + shadow on `bg-card`/`bg-background` panels. One
`bg-primary` CTA per view; the ghost trio appears only on ghost-risk elements (mock badges, the
Ghostbuster card icon on `bg-risk-soft`). Step numbers are information (a real sequence), not
decoration. Both themes verified via tokens.

## Verification

`npm run typecheck` ✅ · `npm run test:coverage` ✅ (98.98% statements — pure view layer, excluded
from the denominator per Spec 05) · `npm run build` ✅ (`/` renders dynamically) · `npx eslint` ✅.

## Follow-ups

- Screenshot/OG image for link sharing (`metadata.openGraph`).
- A "Download extension" link once the extension is published to the Chrome Web Store (currently
  the extension section describes it without a store link).

---

*Linked from [`claude.md` → Architecture Log](../../claude.md#5-architecture-log).*
