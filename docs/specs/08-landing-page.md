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

`AppHeader` is the **only** header implementation: landing, login and dashboard all render it, so
brand, padding (`px-6 py-3`) and container behaviour are identical everywhere. Page-local copies are
what let the paddings drift apart in the first place (login shipped `p-4`).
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

---

## 5a. Motion (Phase 11)

**Library: `framer-motion` v12.** The only new runtime dependency. The shared primitives live in
`src/components/shared/motion.tsx` and the timing tokens in `src/lib/motion.ts`, because landing,
login and the dashboard all use them — every surface should move the same way. **The extension popup
stays static**: it is a 400 px panel the user opens for two seconds, and shipping an animation
library into an MV3 bundle to fade it in is not a trade worth making.

### Why animate at all

A landing page has to answer "what is this?" before the visitor scrolls. Motion earns its place only
where it *carries* that answer; everywhere else it is noise that costs bundle size and a11y risk. So
the rule for this page is: **animate to explain, or to acknowledge an action — never to decorate.**

### The motion vocabulary

| Element | Motion | What it says |
| --- | --- | --- |
| Hero (eyebrow → title → subtitle → CTAs) | staggered fade + 12 px rise on mount | reading order, made visible |
| Hero board mock | lanes fade in, then a **pointer picks a card up and drags it Saved → Applied**, and back, on a loop | this is what the product *does* |
| Section content | fade + rise when scrolled into view, **once** | the page is alive without being busy |
| Cards (steps, features) | lift on hover (2 px) | this is a surface, not a picture |

Nothing loops except the board card, and that loop is the product demo.

**The cursor renders inside the card it is dragging.** That is what makes the sequence read as a
drag rather than a card moving under its own power: the card's FLIP transform carries the cursor with
it, so they cannot drift apart or arrive at different times. Positioning the cursor over the lane
instead — the first attempt — left a visible offset and looked wrong.

**The mock's lanes are a fixed height.** A lane that grows as the card arrives and shrinks as it
leaves is both a layout animation (main-thread work, see below) and, in practice, ugly: the whole
panel resizes mid-drag. The height also has to clear the lifted card, or the drag clips it.

A count-up on the mock's ghost score was built and then cut: it animates a *fabricated* number, so it
explains nothing — which is the rule at the top of this section.

### Hard constraints

1. **`prefers-reduced-motion` is honoured in CSS, not with a JS branch.** Animated elements carry a
   `data-motion` attribute, and `globals.css` pins those to their resting state under the media
   query. Branching on `useReducedMotion()` instead — the obvious approach, and the first one tried —
   renders one tree on the server and a different one on the client, handing React a hydration
   mismatch for exactly the users who asked for less motion. A media query has neither problem and
   applies *before* hydration. A reveal left at `opacity: 0` waiting for a scroll observer is a
   content-visibility bug, so the e2e suite asserts every `[data-motion]` element is opaque under
   reduced motion.
2. **Nothing below the fold may depend on JS to become readable** in the reduced-motion path (see 1),
   so the page degrades to the Phase 9 static layout.
3. **Server Components stay server components.** `landing-page.tsx` keeps `getTranslations`; the
   animated pieces are small `'use client'` primitives that receive already-translated strings as
   props. Translation must not be pulled into the client bundle for the sake of a fade.
4. **Durations and easings are tokens** (`src/lib/motion.ts`), not magic numbers scattered across
   components — the one piece of real logic here, and it is unit-tested.
5. **Still no gradients** (Spec 07 rule 3). Movement is the new depth cue; it does not license a mesh
   background.
6. **`transform` and `opacity` only.** Those two are composited, so they hold 60 fps and reach the
   panel's refresh rate (120 Hz where it offers one) without touching layout or paint. Animating
   width, height, `top` or `box-shadow` puts the work back on the main thread — that is the
   difference between an interface that feels immediate and one that feels cheap. Card travel is a
   framer-motion FLIP, which is a transform, not a re-layout.

### Colour (Phase 11)

The Phase 9 page was correct and grey. It gains colour **only where the colour means something**:

- **How-it-works steps carry pipeline hues** — capture → `pipeline-saved`, apply →
  `pipeline-applied`, track → `pipeline-interviewing`. The three steps *are* the first three pipeline
  stages, so the hue is a fact about the content, not a palette swatch.
- **Feature icons take the hue of the thing they describe** — Kanban → `pipeline-applied`,
  Ghostbuster → `risk` (semantic, already correct), analytics → `chart-2`, extension → `primary`.
- The ghost trio remains **ghost-risk only** (Spec 07 rule 4). Chart hues are not promoted to accents.

## 6. Testing & acceptance

Pure view layer (`.tsx` — excluded from the unit-coverage denominator per Spec 05); the motion tokens
in `motion.ts` are real logic and **are** tested. Acceptance:

- [ ] Anonymous visit to `/` renders the landing page (no redirect), pl by default.
- [ ] Locale + theme toggles work; all copy comes from catalogs (no hardcoded strings).
- [ ] Authenticated visit shows "Go to dashboard" CTAs; anonymous shows "Sign in".
- [ ] With `prefers-reduced-motion: reduce`, **every** section is readable without scrolling triggers.
- [ ] The axe gate still passes in both themes (it runs with reduced motion, so it audits the
      settled page — see Spec 05 §6).
- [ ] `npm run typecheck`, `npm run test:coverage`, `npm run build` pass.
