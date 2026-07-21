'use client';

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { JOB_STATUSES, type Job, type JobStatus } from '@/types/job';
import { countByStatus, groupJobsByStatus } from '@/features/jobs/lib/board';
import { moveIdBetweenColumns, positionForDrop } from '@/features/jobs/lib/ordering';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BoardColumn } from './board-column';
import { JobCard } from './job-card';
import { useBoard, useJobs } from './board-context';

/**
 * The Kanban board (Spec 04 §3): six status columns on a **single row**.
 *
 * Columns flex to share the width when it fits and stop at a readable minimum,
 * after which the row scrolls horizontally rather than wrapping — a wrapped
 * pipeline reads as two unrelated groups and breaks the left-to-right
 * progression the board exists to show. The scroll container inherits the app's
 * custom scrollbar from `globals.css` (Spec 07 §2.6).
 *
 * **Drag and drop is dnd-kit (Phase 12).** Hand-rolled HTML5 DnD could highlight
 * a target column but never say *where* in it the card would land — the API
 * gives no drop index — so the slot opened at the bottom while the card actually
 * landed wherever the sort put it. dnd-kit reports the element being hovered,
 * which buys three things at once: a gap that opens in the right place,
 * **keyboard dragging** (the a11y gap open since Phase 4), and touch support,
 * which HTML5 DnD does not have at all.
 *
 * The `DragOverlay` deliberately renders the plain `JobCard`, not the sortable
 * one: two `useSortable` registrations under the same id resolve to the wrong
 * rect and quietly break dropping into other columns.
 *
 * While a drag is in flight this component holds a **preview** of the column
 * contents so the board reflows under the pointer. Nothing is persisted until
 * the drop, and the preview is discarded either way.
 */
export function Board() {
  const jobs = useJobs();
  const { move } = useBoard();
  const tBoard = useTranslations('board');

  const [activeId, setActiveId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Record<JobStatus, string[]> | null>(null);

  const sensors = useSensors(
    // A small distance threshold keeps a plain click on the card — which opens
    // the detail dialog — from being swallowed as a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /**
   * Cards are droppables *inside* a column droppable, and the column is enormous
   * (`min-h-[60vh]`). Distance-based detection therefore keeps resolving to the
   * column the drag started in, which is why cards would not cross into another
   * one. `pointerWithin` asks the only question that matters — what is under the
   * pointer — and `rectIntersection` covers the keyboard sensor, which has no
   * pointer at all.
   */
  const collisionDetection: CollisionDetection = (args) => {
    const hits = pointerWithin(args);
    return hits.length > 0 ? hits : rectIntersection(args);
  };

  const byId = useMemo(() => new Map(jobs.map((job) => [job.id, job])), [jobs]);

  const settled = useMemo(() => {
    const columns = groupJobsByStatus(jobs);
    return Object.fromEntries(columns.map((c) => [c.status, c.jobs.map((j) => j.id)])) as Record<
      JobStatus,
      string[]
    >;
  }, [jobs]);

  const layout = preview ?? settled;
  const counts = countByStatus(jobs);
  const activeJob = activeId ? byId.get(activeId) : undefined;

  /** The column an id belongs to — a card id, or a column's own droppable id. */
  function statusOf(id: string, columns: Record<JobStatus, string[]>): JobStatus | null {
    if ((JOB_STATUSES as readonly string[]).includes(id)) return id as JobStatus;
    return (Object.keys(columns) as JobStatus[]).find((s) => columns[s].includes(id)) ?? null;
  }

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
    setPreview(settled);
  }

  /**
   * Move the card into another **column** as the pointer crosses into it.
   *
   * Reordering *within* a column is deliberately not done here. `SortableContext`
   * already displaces siblings with transforms to open the gap, so rewriting the
   * list on every `dragover` fights it: the reorder changes what is under the
   * pointer, which fires another `dragover`, which reorders again. The list
   * oscillates and the card ends up wherever the thrashing left it — which is why
   * it kept landing at the top. Same-column order is settled once, at the drop.
   */
  function onDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;

    const activeKey = String(active.id);
    const overKey = String(over.id);

    setPreview((current) => {
      const base = current ?? settled;
      const from = statusOf(activeKey, base);
      const to = statusOf(overKey, base);
      if (!from || !to || from === to) return base;

      const overIndex = base[to].indexOf(overKey);
      // Hovering the column itself (its empty space below the cards) appends.
      const toIndex = overIndex === -1 ? base[to].length : overIndex;
      return moveIdBetweenColumns(base, activeKey, to, toIndex);
    });
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    const activeKey = String(active.id);
    const current = preview ?? settled;

    setActiveId(null);
    setPreview(null);
    if (!over) return;

    const overKey = String(over.id);
    const from = statusOf(activeKey, current);
    const to = statusOf(overKey, current) ?? from;
    if (!from || !to) return;

    // Cross-column moves were already applied to the preview; a same-column move
    // is resolved now, against the list as the user last saw it.
    let final = current;
    if (from === to) {
      const overIndex = current[to].indexOf(overKey);
      // Dropping on the column's empty space means "last".
      const toIndex = overIndex === -1 ? current[to].length - 1 : overIndex;
      final = moveIdBetweenColumns(current, activeKey, to, toIndex);
    }

    const toIndex = final[to].indexOf(activeKey);
    if (toIndex === -1) return;

    // Neighbours exclude the card being placed — that is what the drop position
    // is measured between.
    const neighbours = final[to]
      .filter((id) => id !== activeKey)
      .map((id) => byId.get(id))
      .filter((job): job is Job => job !== undefined);

    move(activeKey, to, positionForDrop(neighbours, toIndex));
  }

  if (jobs.length === 0) {
    return (
      <Card className="mt-2">
        <CardHeader>
          <CardTitle>{tBoard('emptyTitle')}</CardTitle>
          <CardDescription>{tBoard('emptyDescription')}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <DndContext
      // A stable id, or dnd-kit derives its ARIA ids (`DndDescribedBy-N`) from a
      // global counter that starts fresh on the client — the server renders
      // `-1`, the browser renders `-0`, and React reports a hydration mismatch on
      // every card.
      id="job-board"
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setPreview(null);
      }}
    >
      <div className="mt-2 flex gap-3 overflow-x-auto pb-4">
        {JOB_STATUSES.map((status) => (
          <BoardColumn
            key={status}
            status={status}
            count={counts[status]}
            jobs={layout[status]
              .map((id) => byId.get(id))
              .filter((job): job is Job => job !== undefined)}
          />
        ))}
      </div>

      {/*
        A DragOverlay rather than the browser's drag image: it follows the pointer
        at full fidelity, and it lets the card leave a real gap behind in the
        column instead of a washed-out copy of itself.
      */}
      <DragOverlay>{activeJob ? <JobCard job={activeJob} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}
