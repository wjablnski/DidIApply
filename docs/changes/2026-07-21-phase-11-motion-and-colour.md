# 2026-07-21 — Phase 11: motion + colour across the app

**Specs:** [08 §5a — Motion](../specs/08-landing-page.md#5a-motion-phase-11) (new section),
[07 §2.7 — Motion tokens](../specs/07-design-system.md), [05 §6 — a11y gate](../specs/05-testing-strategy.md)
**New dependency:** `framer-motion` ^12.42.2

---

## Why

The landing page was correct and grey — it stated what the product does and left the visitor to
imagine it. Nothing on it moved, nothing carried colour, and the hero's board mock was a still life of
the one thing the product is actually about: cards moving through a pipeline.

## What shipped

### Motion, as a system rather than per-component flourishes

Timing lives in `src/lib/motion.ts` (one easing, three durations, a capped stagger helper) and the
primitives in `src/components/shared/motion.tsx`, shared by landing, login and the dashboard. The
governing rule, written into Spec 08 §5a: **animate to explain or to acknowledge an action — never to
decorate.**

- **Landing hero** — staggered entrance, then the board mock runs the product demo as a scripted
  sequence: a card is dragged Saved → Applied, the card already in Applied is dragged on to
  Interviewing, and both are then dragged back so the loop returns to its start without anything
  snapping. The script lives next to the mock data it names.
- **Sections** — fade + 12 px rise on scroll, once each.
- **Cards** — 2 px lift on hover, so a tile reads as a surface rather than a picture.
- **Login / dashboard** — staggered entrance on mount.
- **Analytics** — its cards reveal on `whileInView`, not on mount. The tab panel is hidden until
  selected, so a mount-triggered entrance played unseen behind the board and the tab appeared with no
  animation at all — which is exactly what it did.

The cursor renders **inside the card it drags**. That is the detail that makes it read as a drag: the
card's FLIP transform carries the cursor along, so they cannot drift or arrive at different times.
The first attempt positioned it over the lane and it looked exactly as wrong as that sounds.

**Everything animates `transform` and `opacity` only**, so the compositor owns every frame and the
sequences hold 60 fps and reach the panel's refresh rate where it offers 120 Hz. The mock's lanes are
a **fixed height** for the same reason plus an aesthetic one: a lane that grows and shrinks as the
card leaves and arrives is a main-thread layout animation *and* makes the whole panel resize mid-drag.
The height also has to clear the lifted card, or the drag clips it.

**Reduced motion is handled in CSS**, not by branching on `useReducedMotion()`. That hook resolves to
`false` during SSR and to the real preference on the client, so branching on it renders two different
trees and hands React a hydration mismatch — for precisely the users who asked for less motion.
Animated elements carry `data-motion`; `globals.css` pins them to their resting state under the media
query, which also applies before hydration. A new e2e test walks every `[data-motion]` element and
asserts it is opaque under reduced motion, because a reveal stuck at `opacity: 0` is a
content-visibility bug that looks like working code.

### Colour, only where it means something

- **How-it-works steps carry pipeline hues** — capture → `pipeline-saved`, apply →
  `pipeline-applied`, track → `pipeline-interviewing`. Those three steps *are* the first three
  pipeline stages, so the hue is a fact about the content.
- **Feature icons take the hue of what they describe** — Kanban → `pipeline-applied`, Ghostbuster →
  `risk` (semantic, already correct), analytics → `chart-2`, extension → `primary`.
- Hues sit on **markers and icon tiles, never on body text**, so the AA contrast the a11y gate
  enforces is never in question. The ghost trio stays ghost-risk only (Spec 07 rule 4).
- Still no gradients. Movement is the new depth cue; it does not license a mesh background.

### Cut

- **A count-up on the mock's ghost score.** It animates a fabricated number, so it explains nothing —
  it failed the rule at the top of the section it was written under. Removing it also removed a
  setState-in-effect and a hydration hazard.
- **The ghost badge's tooltip.** On a Kanban card the badge sits inside a drag handle, so the tooltip
  fired mid-drag and covered the very columns the user was aiming at. The badge keeps the band, the
  score and its `aria-label`; the reasons and the explanation of what the number means moved into the
  **job detail dialog**, where the reasons already were and where someone who wants the detail is
  already headed. `job.ghostScoreLabel` was dropped with it — it restated the badge.
- **The B2B tag** on the hero mock's first card, so lane content no longer shifts during the drag.

### The board's drag now moves space, not just a highlight

Picking a card up removes it from its source column, so the cards below close the gap; the column
under the pointer opens a card-sized dashed slot. Previously a ring appeared around the target
column — that answered *where* the drop would land, but not what the board would look like
afterwards, which is the question being asked. The list animates with framer's `layout`.

Two HTML5 drag mechanics had to be handled for this to work at all:

- The `dragstart` handler defers its state update by one frame. Removing the drag source
  synchronously inside `dragstart` aborts the drag before the browser takes its drag image.
- `dragleave` also fires when the pointer crosses onto a child element, so events whose
  `relatedTarget` is still inside the column are ignored — otherwise the slot flickers shut over
  every card the pointer passes.

Both are symptoms of the underlying API, which is why **Phase 12 is recorded** for a real DnD
library: keyboard dragging (the a11y gap open since Phase 4), dropping *between* cards, and touch
support are all things HTML5 DnD cannot give us.

### Reaching Offer is celebrated

An offer is the outcome the entire pipeline exists for, and the board treated it like any other
status change: a card moves, a toast confirms it. Dropping a card into **Offer** now brings up a
short banner and a confetti burst in the pipeline/chart hues (never the ghost trio — that means
risk). It fires on *arrival* only (`isOfferWin`, unit-tested), so re-dropping a card already in
Offer does not replay it; a moment that repeats stops meaning anything.

The burst geometry is a **pure seeded function** (`burstPieces`) rather than `Math.random()` in
render — React's compiler rejects impure render, and a pure function is the only version a test can
pin down. Successive offers still burst differently, which is all the randomness was for.

The banner is `pointer-events-none` and self-dismissing, so it never traps focus or blocks the board,
and it announces itself through `aria-live="polite"` rather than stealing focus. Under reduced motion
the banner appears and holds still — no burst, no scale. This component branches on
`useReducedMotion()` directly, which is safe here precisely because it only ever mounts client-side in
response to a drag: there is no server render to disagree with.

### Two i18n bugs found on the way

- **Ghost reasons were never translated.** They are scored server-side and persisted with an English
  `label`; every call site rendered that raw, so a Polish user read "No salary disclosed" on an
  otherwise Polish page. The code is the stable identity, so `GhostReasonText` now translates by code
  (new `job.ghostReason.*` catalogs, all nine rules, pl + en) and falls back to the stored label for a
  code this build does not know — a row written by an older or newer deployment gets stale English
  rather than a raw key.
- **The hero mock's fact tags were hardcoded**, so "Hybryda" and "Zdalna" stayed put when the locale
  changed. They now come from the same `job.seniority.*` / `job.workMode.*` catalogs the real board
  uses.

### Housekeeping

`.prettierrc.json` now pins the repo's actual style (single quotes, 100 columns, trailing commas).
There was no config, so any `npx prettier` run reformatted whole files to its own defaults — one
almost landed in this branch as several hundred lines of unrelated churn.

`vitest.setup.ts` stubs `IntersectionObserver` and `ResizeObserver`, which jsdom does not implement:
without them any component wrapping content in `<Reveal>` throws on mount. The stub reports targets as
already intersecting, so tests assert against revealed content rather than an animation that never
ran.

## `/preview`: removed, then restored deliberately

It was deleted first, on request. That turned out to cost more than it saved: `/preview` was not a
playground but the **a11y gate's only path to the board, job cards, the detail dialog and analytics**,
since `/dashboard` needs a Supabase session CI does not have. Without it the axe gate covered landing
and login only, and contrast or labelling regressions on the board would have gone uncaught.

It is back, with its access story unchanged and now written down: `notFound()` unless
`ENABLE_PREVIEW=1`, a **server-only** variable set solely by `playwright.config.ts`. It is a 404 for
every user in every other build, and being server-only the flag cannot leak into a client bundle or a
deployed build's static output.

**It is test infrastructure, not a demo, so it has to be kept in step with the UI.** A board change
that is not mirrored in the preview page and its mock data leaves the suite passing against a page the
product no longer resembles. Spec 05 §6 now states this as part of the board's definition of done:
new card fields, new columns and new panels land in `src/app/preview/` in the **same PR**.

## Verified

- `npm run typecheck`, `npm run lint`, `npm run build` — clean; `/preview` gone from the route list.
- `npm run test:coverage` — 98.95% statements / 94.67% branches, above the 85% gate.
- e2e runs in CI (a local run reuses whatever dev server is on :3000, which is not the built app).
