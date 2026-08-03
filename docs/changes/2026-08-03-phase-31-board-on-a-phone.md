# Phase 31 — The board on a phone

**Date:** 2026-08-03
**Spec:** [29 — The Board on a Phone](../specs/29-board-on-a-phone.md)
**Tier:** 8
**Migration:** none · **Dependency:** none · **Outside the repo:** nothing

---

## 1. What was wrong

A Kanban board communicates lateral progression above everything else, and at 390px the six-column grid
showed one column and a sliver of the next — not a small board, a list with a misleading horizontal
scrollbar. Nothing about the product's data model needed to change to fix this; nothing about the move
path did either, since [Spec 22 §5.1](../specs/22-closing-the-gate.md) already proves by e2e that the ⋮
menu produces the same board as a drop.

## 2. The rule

> Below `sm` the board is not a scaled-down board — it is **one lane at a time**.

The six statuses render above the lane as a selector carrying the count badges the board already
computes; the ⋮ menu is the only move path there, because a single-lane layout has nowhere to drag to.
No new interaction model, no new correctness surface.

## 3. Why the breakpoint is JavaScript, not CSS

The obvious shortcut — render both layouts and `hidden` one with a media query — is the shortcut
`board.tsx` already carries a comment refusing, for dnd-kit specifically: two registrations under one
draggable id resolve to the wrong rect. A `hidden` sibling is still mounted, so a CSS-only split would
register every card's id twice and silently lose one registration to the other.

So [`breakpoint.ts`](../../src/features/jobs/lib/breakpoint.ts) resolves the layout in JavaScript via
`useSyncExternalStore`, subscribing to `window.matchMedia('(min-width: 40rem)')` — the same `sm`
breakpoint Tailwind uses everywhere else, so the switch cannot drift from the rest of the app's
responsive rules. This is the same hydration trap Phase 26 hit with the viewer's timezone: reading
`matchMedia` during render is a server/client mismatch by construction (the server has no viewport), and
deferring to an effect leaves the SSR output empty — which matters here because the a11y gate reaches the
board **only** through `/preview`'s server render, so a mobile layout that only exists after an effect is
a layout nothing audits. The server snapshot is pinned to **desktop, always** — not a guess, the literal
SSR truth — so every existing test and the a11y gate keep exercising the render path they always have,
and a phone gets one frame of the desktop layout before hydration swaps it in, an accepted cost rather
than a defect to chase.

`board.tsx` renders **exactly one branch** off `useIsDesktop()` — never both — which is the whole
guarantee against the double-registration defect. A test asserts a card's draggable id appears in the
tree exactly once.

## 4. The narrow layout

[`lane-selector.tsx`](../../src/features/jobs/components/lane-selector.tsx) lists all six statuses with
their counts, ≥44px touch targets, and the current lane marked. `board-column.tsx` gained two props
(`showHeader`, `draggable`) rather than a second component, so the narrow branch reuses the same card
rendering, search filtering and empty-state handling as the desktop columns — the only difference is
which columns mount and whether a drag handle renders. No drag handle below the breakpoint: the assertion
that catches drag machinery leaking back in is `board.test.tsx`'s narrow-layout test checking none is
rendered.

## 5. The 390px pass (§3.4)

A pass over every authenticated surface at 390px, fixing what overflowed:

- **The dashboard header** ([`app-header.tsx`](../../src/components/shared/app-header.tsx)) — nav links,
  locale + theme toggles and the settings link sat in one non-wrapping flex row and overflowed the
  viewport. Fixed with `flex-wrap`.
- **The momentum cards' legend row** ([`momentum-cards.tsx`](../../src/features/analytics/components/momentum-cards.tsx))
  — up to four legend dots (`Applications` / `Replies` / `Trend` / `Projected pace`, the longest catalog
  label) rendered in a non-wrapping row beside the trend-direction sentence. Fixed the same way: the dots
  wrap onto their own row.
- **The trend-range select, the job detail dialog, `/settings`'s three tabs, `/admin/observability`, the
  analytics panel's bar rows and the deferred chart** — assessed and left unchanged: every fixed-width
  element (a label, a count, a percentage) sits `shrink-0` beside a `flex-1` track or a full-width dialog,
  and the catalog labels involved are short enough not to force a wrap.

Nothing from this pass is deferred — see Spec 29 §3.4 for the write-up.

## 6. Testing

- **`breakpoint.test.ts`** — pure unit tests: the server snapshot is desktop; a matching query yields
  narrow; a change event after mount flips the value; unmount leaves no leaked `matchMedia` listener; the
  hook queries the `sm` breakpoint specifically.
- **`board.test.tsx`** — with the narrow layout forced, exactly one lane's cards render, the selector
  lists all six statuses with counts, and no drag handle is rendered.
- **`e2e/a11y.spec.ts`** gains a 390×844 viewport pass over `/preview` in both themes — the layout that
  only exists below `sm` was otherwise unaudited by construction, since every other a11y test runs at the
  default desktop viewport.
- **No new e2e for the ⋮ move path on mobile** — it is the same code path Phase 25's keyboard-drag e2e
  already exercises, stated so the absence reads as reuse rather than a gap.

## 7. Verification

typecheck ✅ · lint ✅ · `test:coverage` ✅ (98.99%, 1265 tests) · build ✅ · `e2e/a11y.spec.ts` ✅ (17
passed, including the two new mobile tests) · `e2e/board-keyboard-dnd.spec.ts` ✅ (3 passed, unchanged —
confirms the desktop drag path is untouched).

**Nothing to do outside the repo.**
