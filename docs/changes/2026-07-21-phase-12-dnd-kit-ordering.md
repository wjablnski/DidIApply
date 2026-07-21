# 2026-07-21 — Phase 12: real drag & drop (dnd-kit), drops always land at the column's end

**Specs:** [04 §3.4 / §3.4a](../specs/04-dashboard-ui-ux.md), [01 — `jobs.position`](../specs/01-database-schema.md)
**Migration:** `supabase/migrations/0005_job_position.sql` — **applied to remote**
**New dependency:** `@dnd-kit/core`

---

## Why

The board ran on raw HTML5 drag-and-drop, which cannot say *where* in a column a card will land (the
API has no drop index), does not support **touch** at all, and offers no **keyboard** path — the ⋮
menu was the workaround for an accessibility gap open since Phase 4.

## The design: one drop target per column

**A dropped card always lands at the end of the column.** There is no dropping between cards and no
dropping at the top.

That is a retreat from the first Phase 12 design, and a deliberate one. Mid-column insertion was
built in full — sortable contexts, a live reorder preview, fractional midpoint positions — and it
shipped broken twice: the preview reordered the list under the pointer, which changed what the
pointer was over, which reordered again; cards oscillated and landed at the top regardless of where
the gap opened. On top of that, a silent edit failure left the computed position unpersisted, so even
correct drops did not survive a refresh. Slot-picking is not a decision this board needs, and with it
gone the machinery collapses:

- **Columns are the only droppables; cards are plain `useDraggable`s.** No sortable contexts, no
  `onDragOver` bookkeeping, no preview state. `@dnd-kit/sortable` and `@dnd-kit/utilities` are
  uninstalled; only `@dnd-kit/core` remains.
- **The affordance tells the truth.** The card in the air leaves its source column (the gap closes
  behind it; cards below slide up via a framer `layout` transform), and the hovered column shows a
  card-sized dashed **skeleton slot after its last card** — the literal spot the card will land. The
  slot only fades: it sits at the end, so nothing below it ever needs to move.
- **Keyboard and touch stay.** Grip handle → Space lifts, arrows steer the `DragOverlay`, Space
  drops; the ⋮ menu remains the primary accessible path — and now does *exactly* what a drop does.

## Ordering (`jobs.position`) — append-only

A drop only means something if it survives a refresh, so migration 0005's `position` column stays
load-bearing: without it a dropped card would land at the end and jump back to its date-sorted spot
on the next background refresh (`AutoRefresh` runs `router.refresh()` continuously).

- **Every move appends:** the stored position is `max(effective position in the destination) + 1`,
  computed in **one place** — the shell's `move()` — so the menu and the drag produce the same board.
- **One comparable scale:** rows never moved sort at `-created_at`, so untouched cards keep the
  newest-first order the board has always had; moved cards accumulate below in the order the user
  placed them. No backfill.
- Dragging the bottom card to the bottom of its own column is a detected no-op (`isLastInColumn`).
- The midpoint helpers (`positionBetween`, `positionForDrop`, `moveIdBetweenColumns`) are deleted
  with their tests; `ordering.ts` is now three small pure functions, fully covered.

**Why migration 0005 is not "removed":** it is already applied to the remote database (removing the
file would only desync the migration history), and the column is what makes a drop stick across
refreshes. What was removed is the machinery *around* it — the fractional-midpoint scheme the column
type was chosen for. Appends only ever write integers; the `double precision` type is a harmless
leftover recorded in Spec 01.

## dnd-kit traps encountered (kept for the next person)

1. **Never register a draggable in the `DragOverlay` copy.** Two registrations under one id resolve
   to the wrong rect and dropping quietly breaks. `JobCard` is presentation-only;
   `DraggableJobCard` wraps it; the overlay renders the plain one.
2. **dnd-kit's `attributes` cannot go on the card.** They add `role="button"` + `tabindex` to an
   element that contains a title button and a menu — an axe `nested-interactive` violation the a11y
   gate caught in CI. The ARIA and keyboard activator live on a dedicated **grip handle**
   (`setActivatorNodeRef`); pointer listeners stay on the body so the card is grabbable anywhere.
3. **`DndContext` needs a stable `id`.** Its generated ARIA ids come from a module counter that
   starts fresh on the client, so SSR renders `DndDescribedBy-1`, the browser `-0`, and React
   reports a hydration mismatch on every card.
4. **Do not reorder a sortable list in `onDragOver`** (moot now, recorded because it cost the most:
   the oscillation described above).

## Verified

- `npm run typecheck`, `npm run lint`, `npm run build` — clean; lockfile regenerated with npm 10.
- `npm run test:coverage` — 428 tests, 98.98% statements / 94.64% branches against the 85% gate.
- Migration 0005 applied to the remote database (dry-run first).

## Still open

No automated test drives a keyboard drag end-to-end (Space/arrows through a move). The grip is a
real, labelled control and the menu path is equivalent, so Spec 04 §8's gap reads "untested", not
"absent".
