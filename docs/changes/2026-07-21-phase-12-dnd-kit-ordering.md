# 2026-07-21 — Phase 12: real drag & drop (dnd-kit) + manual card ordering

**Specs:** [04 §3.4 / §3.4a](../specs/04-dashboard-ui-ux.md), [01 — `jobs.position`](../specs/01-database-schema.md)
**Migration:** `supabase/migrations/0005_job_position.sql` — **applied to remote**
**New dependencies:** `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`

---

## Why

Phase 11 made the board's drag *look* right — the source gap closed, the target opened a slot, the
list animated. It was still built on raw HTML5 drag-and-drop, and that API has no concept of a drop
index. So the slot could only open at the bottom of a column while the card actually landed wherever
the sort put it — usually the top. The affordance was lying about the outcome, which is worse than no
affordance.

Two more things HTML5 DnD cannot do, both of which had been carried as known gaps:

- **Keyboard dragging.** Open since Phase 4; the ⋮ menu was the workaround.
- **Touch.** Not supported at all — the board was undraggable on a phone.

## What shipped

**dnd-kit.** A `DndContext` on the board; every column is both a `SortableContext`
(`verticalListSortingStrategy`, so cards slide apart to open the gap) and a `useDroppable`, so an
empty column — which has no cards to hover — is still a valid target. A `DragOverlay` carries the card
under the pointer while the original stays in place at 40% opacity, so the gap it leaves reads as
*its* gap rather than as a washed-out copy of itself.

The pointer sensor has a **5 px activation distance**: without it a plain click on a card is swallowed
as a drag and never opens the detail dialog.

While a drag is in flight the board holds a **preview** of the column contents and reflows it on every
`dragover`. Nothing is persisted until the drop, and the preview is discarded either way. The
reordering itself is a pure function, so it is unit-tested without a DOM.

**Manual ordering that persists** (`jobs.position`, `double precision`). Dropping between two cards
only means something if the position survives a refresh.

- **One comparable scale.** A row with no stored position sorts at `-created_at`, so cards that have
  never been dragged keep the newest-first order the board has always had, and a dragged card
  interleaves with them correctly. That is what makes this a nullable column with **no backfill** and
  no two-tier sort.
- **Fractional positions.** Inserting between two neighbours is their midpoint, so a drop writes
  **one row** rather than renumbering the column. Repeated splitting at the same spot eventually
  exhausts float precision; a test pins 30 successive midpoints as still strictly ordered, which is
  far beyond realistic use.

## Files

- `src/features/jobs/lib/ordering.ts` + test — `effectivePosition`, `compareForBoard`,
  `positionBetween`, `positionForDrop`, `moveIdBetweenColumns`. All pure; this is where the logic
  lives precisely so the DnD components stay presentational.
- `src/features/jobs/components/board.tsx` — `DndContext`, sensors, drag preview, `DragOverlay`.
- `src/features/jobs/components/board-column.tsx` — `SortableContext` + `useDroppable`.
- `src/features/jobs/components/job-card.tsx` — `useSortable`; `overlay` variant for the drag layer.
- `src/features/jobs/actions.ts` — `updateJobStatus(id, status, position?)`.
- `src/features/jobs/store/board-store.ts`, `board-context.tsx` — `position` threaded through the
  optimistic path, including rollback to the *previous* position on failure.
- `src/types/job.ts`, `docs/specs/01`, `docs/specs/04` — schema + spec.

## Verified

- `npm run typecheck`, `npm run lint`, `npm run build` — clean.
- `npm run test:coverage` — 99% statements / 94.7% branches, above the 85% gate; the new ordering
  module is fully covered, including the pathological repeated-midpoint case.
- Migration 0005 dry-run then applied to the remote database.

## Two dnd-kit traps worth knowing

Both showed up as the same symptom — cards refusing to cross into another column — and both are
structural, not tuning:

1. **Never call `useSortable` in the `DragOverlay` copy.** The overlay renders the same card, so a
   hook call there registers a *second* droppable under the same id and dnd-kit resolves that id to
   the wrong rect. `JobCard` is now presentation-only and `SortableJobCard` wraps it; the overlay
   uses the plain one, so the mistake is impossible rather than merely avoided.
2. **Distance-based collision detection loses when droppables nest.** Cards are droppables inside a
   column droppable that is `min-h-[60vh]`, so `closestCorners` kept resolving to the column the drag
   started in. `pointerWithin` asks the only question that matters — what is under the pointer — with
   `rectIntersection` as the fallback for the keyboard sensor, which has no pointer at all.

3. **`attributes` cannot go on the card.** They add `role="button"` and `tabindex="0"` to whatever
   they are spread onto, and the card contains a title button and an actions menu — an interactive
   element wrapping focusable ones is an axe `nested-interactive` violation, the same one Phase 6
   fixed. The a11y gate caught this on the first CI run. Cards now have a **grip handle** carrying
   the ARIA and the keyboard activator (`setActivatorNodeRef`), while the pointer listeners stay on
   the body so the card is still grabbable anywhere. That is the a11y-correct pattern anyway: tab to
   the handle, space to lift.

4. **Do not reorder *within* a column in `onDragOver`.** `SortableContext` already displaces
   siblings with transforms to open the gap, so rewriting the list on every `dragover` fights it: the
   reorder changes what is under the pointer, which fires another `dragover`, which reorders again.
   The list oscillates and the card lands wherever the thrashing left it — in practice, the top,
   regardless of where the gap appeared. `onDragOver` now only moves a card **between** columns;
   same-column order is settled once, at the drop, against the list as the user last saw it.

## Still open

The a11y gate does not yet *exercise* keyboard dragging — the capability is there and the handle is
now a real, labelled control, but no test drives space/arrow-keys through a move. Spec 04 §8's known
gap is narrower than it was, not closed: it should read "untested" rather than "absent".
