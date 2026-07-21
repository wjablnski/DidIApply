# Spec 08 — Public Landing Page

> **Status:** approved · **Phase:** 9
> Depends on: [Spec 06 — Internationalization](06-internationalization.md),
> [Spec 07 — Design System](07-design-system.md)

## 1. Purpose

`/` is currently a blind redirect to `/dashboard` (which bounces anonymous visitors to `/login`) —
a first-time visitor never learns what DidIApply *is*. This spec defines a public marketing landing
page at `/`, visible to **everyone including logged-out users**, that explains what the product
does, how to use it, and what it includes (Kanban tracker, Ghostbuster, analytics, Chrome
extension).

## 2. Route & access

- **Route:** `/` (`src/app/page.tsx`) — replaces the redirect. Thin page: session lookup +
  composition only; all sections live in `src/features/landing/components/`.
- **Access:** public. `/` is *not* added to `PROTECTED_PREFIXES` (it never was). No proxy changes.
- **Logged-in visitors are not redirected away** — they see the same page with the header/hero CTAs
  swapped to "Go to dashboard" (server-side `supabase.auth.getUser()`; no client auth state).
- SSG is not used — the page is dynamic anyway (cookie locale + session CTA), consistent with the
  rest of the app.

## 3. Page structure (top to bottom)

| # | Section | Content |
| --- | --- | --- |
| 1 | **Header** | The shared `AppHeader` (`src/components/shared/app-header.tsx`) — pipeline-dot logomark + product name linking to `/`, then `LocaleToggle`, `ModeToggle`, auth CTA (`Sign in` / `Go to dashboard`) |
| 2 | **Hero** | Claim: track every application *and* detect ghost postings. Primary CTA → `/login` (or `/dashboard` when authed); secondary anchor → `#how-it-works`. Right: a mini **pipeline board** mock — pure decoration (`aria-hidden`) but a faithful miniature of the real board (single-row `bg-muted/40` lanes, pipeline-hue markers, mono count badges, `N/100` ghost scores, employment-fact tags). **It must be kept in step with Spec 04 §3:** a hero promising a different product than the one behind the login is worse than no hero |
| 3 | **How it works** (`#how-it-works`) | 3 numbered steps: ① install the extension ② apply — the posting saves itself (auto-capture) with a ghost score ③ manage the pipeline on the Kanban board |
| 4 | **Features grid** | 4 cards: Kanban tracker · Ghostbuster (ghost trio only here, as semantic colour) · Analytics & insights · Chrome extension (deterministic extraction, no LLM — privacy point) |
| 5 | **Footer** | Product name, short tagline, `Sign in` link |

The step numbers in §3 are real sequence information (install → apply → manage), not decoration.

## 3a. One header, every surface

`AppHeader` is the **only** header implementation: landing, login, dashboard and preview all render
it, so brand, padding (`px-6 py-3`) and container behaviour are identical everywhere. Page-local
copies are what let the paddings drift apart in the first place (login shipped `p-4`, preview `p-6`).
Only two things vary, both via props: the container width (`wide` for the dashboard's `max-w-[100rem]`)
and the right-hand controls, passed as children.

**A page's content container must match its header's**, or the brand will not line up with the
content below it.

---

## 4. i18n

- New top-level namespace **`landing`** in `src/i18n/messages/{pl,en}.json` — every string on the
  page, including the board-mock column labels (reuse `board.status.*` instead where shown as
  pipeline stages). Polish is the default locale and is written first-class, not translated
  literally from English.

## 5. Design (Spec 07 rules apply)

- Tokens only; **no gradients** — hero depth comes from a `bg-card` mock panel + border + shadow.
- One `bg-primary` CTA per view (hero primary); header CTA is `outline`.
- Ghost trio (green/amber/red) appears **only** on ghost-risk elements (badge in the mock, the
  Ghostbuster feature card's icon) — never as decoration.
- Pipeline hues label the mock board columns (`bg-pipeline-*` markers).
- Figures (score numbers) in `font-mono tabular-nums`.
- Both themes first-class; verified in light and dark.

## 6. Testing & acceptance

Pure view layer (`.tsx` — excluded from the unit-coverage denominator per Spec 05); no business
logic may be introduced in components. Acceptance:

- [ ] Anonymous visit to `/` renders the landing page (no redirect), pl by default.
- [ ] Locale + theme toggles work; all copy comes from catalogs (no hardcoded strings).
- [ ] Authenticated visit shows "Go to dashboard" CTAs; anonymous shows "Sign in".
- [ ] `npm run typecheck`, `npm run test:coverage`, `npm run build` pass.
