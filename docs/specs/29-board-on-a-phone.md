# Spec 29 — The Board on a Phone

- **Status:** 🟢 Approved — implementation is Phase 31
- **Phase:** 31 (Tier 8, item 8.6)
- **Backlog items:** [8.6](../backlog.md#tier-8--the-things-no-spec-was-ever-written-for)
- **Depends on:** [Spec 04](04-dashboard-ui-ux.md) (the board, the ⋮ menu, the DnD state), [Spec 23](23-board-at-scale.md) (the windowed column branch a narrow viewport must not fight)
- **Related:** [Spec 22 §5.1](22-closing-the-gate.md) (the ⋮ menu is proven to produce the same board as a drop), [Spec 24](24-momentum-analytics.md) (the hydration-safety trap this spec meets again), [Spec 07](07-design-system.md)

---

## 1. Goal

The product's primary surface is a six-column horizontal board, and a job seeker checks their
applications on a phone.

> [`board.tsx`](../../src/features/jobs/components/board.tsx) renders the six status columns in a
> horizontally scrolling row with a fixed minimum column width. At 390px — the width of the phone most
> people reading this sentence are holding — that shows **one and a bit** columns. The pipeline, which
> is the entire idea of the product, is off-screen. Dragging a card requires holding it and moving
> laterally inside a container that also scrolls vertically, so the touch gesture is ambiguous by
> construction.

| Item | Deliverable |
| --- | --- |
| 8.6 | Below the `sm` breakpoint the board becomes **one lane at a time**, with a lane selector; moving a card there uses the existing ⋮ menu, and drag is not offered |

---

## 2. The one decision this spec hangs off: **below `sm` the board is not a scaled-down board, it is one lane at a time**

A Kanban board communicates one thing above all: **lateral progression**. Saved is to the left of
Applied is to the left of Interviewing. A viewport that shows one and a half lanes cannot communicate
that, so shrinking the columns does not make a small board — it makes a list with a misleading
horizontal scrollbar.

So the narrow layout stops pretending. One lane fills the width; a selector above it names the lanes
and carries their counts, which is where the *shape* of the pipeline is communicated on a phone — six
numbers in order, which is a truer summary at that width than 1.5 visible columns of cards.

**Nothing about the data model, the store, or the move path changes.** That is the second half of the
decision and the reason this phase is cheap: the move path on a phone is the **⋮ menu**, which already
exists, is the accessible path, and — since [Spec 22 §5.1](22-closing-the-gate.md) — is proven by an
e2e assertion to produce *the same board* as a drop. This phase therefore introduces **no new
interaction model and no new correctness surface**; it is a layout and a selector over machinery that
is already tested.

### 2.1 Why drag is not offered below the breakpoint

Not because touch drag is impossible — dnd-kit's touch sensor works — but because in a single-lane
layout there is **nowhere to drag to**. The other five columns are not on screen. A drag would need
either an auto-scrolling edge zone or a hold-and-hover-a-tab affordance, both of which are new
interaction machinery competing with the browser's own vertical scroll and back gesture, to duplicate
what two taps already do correctly.

---

## 3. The shape

### 3.1 The lane selector

Above the board, replacing the six-column row below `sm`:

- One control per status, in **pipeline order** (Saved → Applied → Interviewing → Offer → Rejected →
  Ghosted), horizontally scrollable if it must be, showing the status name and the **same count badge**
  the column header shows. The search field's filtered-count semantics are unchanged — a badge means
  what it already means, in both layouts.
- Touch targets **≥44px**. This is the one place where a fixed pixel floor beats a token: it is a
  platform ergonomic constant, not a design decision.
- The selected lane is component state. It is **not** in the URL: the board/analytics tab is (Phase
  27b), because that is a shareable view of the page; which lane you last looked at on your phone is
  not, and a `replaceState` per tap is noise.

### 3.2 The lane

The selected status renders as a full-width column, reusing the existing column component — same card,
same ⋮ menu, same empty-column state, same Spec 23 windowing above 50 cards. The column's own header
is redundant under a selector that already names it and is suppressed.

The search field stays (it filters the store, not the column) and, per [Spec 26 §3.2](26-dead-ends.md),
is hidden when the board is empty.

### 3.3 The breakpoint is JavaScript, and that is a problem to solve rather than avoid

**CSS-only duplication — render both layouts and hide one — is wrong here, and the reason is in the
code already:** `board.tsx` carries the comment *"two registrations under one id resolve to the wrong
rect"*. Rendering every card twice registers every draggable id twice with dnd-kit, and the loser is
resolved silently. A `hidden` sibling is still mounted.

So exactly one layout mounts, chosen in JS, which makes it a **hydration** question — the same trap
[Spec 24](24-momentum-analytics.md) hit with the viewer's timezone. Reading `window.matchMedia` during
render is a server/client mismatch by construction; reading it in an effect leaves the server render
empty, and the a11y gate reaches the board **only** through `/preview`'s SSR
([Spec 22 §5.4](22-closing-the-gate.md)), so a layout that does not exist at SSR is a layout nothing
audits.

The answer here is **`useSyncExternalStore` over `matchMedia`** with a **server snapshot of
"desktop"**: React's own API for exactly this, subscribing to the media-query change event and giving
SSR a deterministic answer. The desktop snapshot is the right default — it is what every existing test,
the a11y gate and `/preview` already exercise, so the SSR output is unchanged for them and the narrow
layout swaps in after hydration on the devices that need it. The one-frame desktop flash on a phone is
the accepted cost, and it is stated here so nobody "fixes" it by moving the read into render.

A pure, colocated-tested module owns the query string and the snapshot, because a breakpoint written in
two places (Tailwind's `sm` and a JS literal) is the drift this repo has already fixed twice
(`api-base.ts`, `buildManifest`).

### 3.4 What else a narrow viewport breaks

The phase is not finished at the board. A pass at 390px over every authenticated surface, fixing what
overflows:

- The analytics panel's cards and the deferred chart at `h-56`.
- The job **detail dialog** — the widest fixed-size surface in the app.
- The dashboard header (nav links, locale + theme toggles, the settings link).
- `/settings`' three tabs and `/admin/observability`'s tables and sparklines.

Findings are fixed in this PR; anything deferred is written down here rather than left to be
rediscovered.

**Pass results (Phase 31):**

- **The dashboard header** (`app-header.tsx`) — the nav links, locale + theme toggles and the settings
  link sat in a single non-wrapping flex row; at 390px they overflowed the viewport rather than
  reflowing. Fixed with `flex-wrap`.
- **The momentum cards' legend row** (`momentum-cards.tsx`) — up to four `LegendDot`s (`Applications` /
  `Replies` / `Trend` / `Projected pace`, the longest catalog label) rendered in a non-wrapping row
  alongside the trend-direction sentence; fixed the same way — the dots wrap onto their own row, the
  trend-direction sentence stays on the line beside them.
- **The trend-range `Select`** (same card) — assessed safe: the trigger is a fixed `w-40` and the label
  (`rangeLabel` / `Zakres`) is short; no change needed.
- **The job detail dialog, `/settings`'s three tabs, `/admin/observability`, the analytics panel's
  `CountRow`/`BarRow` bars, the deferred `h-56` chart** — assessed safe at 390px: every fixed-width
  element (labels, counts, percentages) is `shrink-0` beside a `flex-1` track or a dialog that is itself
  full-width below `sm`, and catalog labels here are short enough not to force a wrap. No changes were
  needed, and nothing is deferred.

---

## 4. Testing

- **The breakpoint module** — pure unit tests: the server snapshot is desktop; a matching query yields
  narrow; subscribe/unsubscribe are symmetric (a leaked listener on a component that unmounts per
  navigation is the classic defect here).
- **`board.test.tsx`** — with the narrow layout forced, exactly one lane's cards are in the output, the
  selector lists all six statuses with counts, and **no drag handle is rendered**. The last assertion is
  the one that catches drag machinery leaking back in.
- **Exactly one layout mounts** — a test asserting a given card's draggable id appears **once** in the
  tree. This is the §3.3 defect stated as an assertion.
- **`e2e/a11y.spec.ts` gains a mobile viewport pass** over `/preview` in both themes. The gate currently
  audits one viewport; a layout that only exists below `sm` is otherwise unaudited by construction.
- **The ⋮ move path is already covered** by Phase 25's e2e; no new e2e for moving on mobile, because it
  is the same code path. Stated so the absence reads as reuse, not as a gap.

---

## 5. Out of scope (deliberately)

- **Swipe gestures** to change lane or move a card. A horizontal swipe at the screen edge is the
  browser's back gesture on both major mobile platforms; competing with it is how a board loses a card
  and takes the user off the page in one motion.
- **Touch drag and drop** (§2.1).
- **Within-lane reordering** on any viewport — drops append (Phase 12), and that decision stands.
- **A native or PWA app**, an install prompt, a service worker, or offline support. The extension is
  the product's second client and it is a desktop browser extension.
- **A tablet-specific layout.** `sm` and up already shows the full board; a third layout is a third
  thing to keep audited.

---

## 6. Definition of done

- [x] A pure, tested breakpoint module using `useSyncExternalStore` with a desktop server snapshot.
- [x] Below `sm`: a lane selector with counts and ≥44px targets, one full-width lane, no drag handle.
- [x] At `sm` and up: the shipped board render path is **unchanged**.
- [x] Exactly one layout mounts — asserted, not assumed.
- [x] The 390px pass over dialog, header, analytics, settings and the operator page is done, with any
      deferral written into this spec. (Nothing deferred — see §3.4.)
- [x] `e2e/a11y.spec.ts` audits `/preview` at a mobile viewport in both themes.
- [x] No new copy that is not in both catalogs (status names already are).
- [x] Gate green: typecheck · lint · `test:coverage` ≥85% · build.
