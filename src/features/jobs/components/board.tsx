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
} from '@dnd-kit/core';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { JOB_STATUSES, type JobStatus } from '@/types/job';
import { countByStatus, groupJobsByStatus } from '@/features/jobs/lib/board';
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
 * **Drops land at the end of the column — always** (Spec 04 §3.4). Mid-column
 * insertion was built and removed: reordering under the pointer fought the
 * sortable's own displacement and kept mis-landing cards, and picking an exact
 * slot is not a decision this board needs. With one drop target per column the
 * machinery collapses: columns are the only droppables, cards are plain
 * draggables, there is no `onDragOver` bookkeeping, and dnd-kit's job shrinks to
 * "which column is under the pointer".
 *
 * While a card is in the air it is **removed from its source column** (the gap
 * closes behind it; a framer `layout` transform slides the cards below up) and
 * the hovered column shows a card-sized skeleton slot at its end — the literal
 * spot the card will land. The `DragOverlay` carries the card itself; it renders
 * the plain `JobCard`, which must never register a draggable of its own — two
 * registrations under one id resolve to the wrong rect.
 */
export function Board() {
  const jobs = useJobs();
  const { move } = useBoard();
  const tBoard = useTranslations('board');

  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    // A small distance threshold keeps a plain click on the card — which opens
    // the detail dialog — from being swallowed as a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    // Grip handle → Space lifts, arrows steer the overlay, Space drops. The ⋮
    // menu remains the primary accessible path and does exactly what a drop does.
    useSensor(KeyboardSensor),
  );

  /**
   * `pointerWithin` asks the only question this board has — what is under the
   * pointer; `rectIntersection` covers the keyboard sensor, which has no pointer.
   */
  const collisionDetection: CollisionDetection = (args) => {
    const hits = pointerWithin(args);
    return hits.length > 0 ? hits : rectIntersection(args);
  };

  const columns = useMemo(() => groupJobsByStatus(jobs), [jobs]);
  const counts = countByStatus(jobs);
  const activeJob = activeId ? jobs.find((job) => job.id === activeId) : undefined;

  function onDragEnd(event: DragEndEvent) {
    const id = String(event.active.id);
    const over = event.over ? String(event.over.id) : null;
    setActiveId(null);

    // Columns are the only droppables, so `over` IS the destination status.
    if (!over || !(JOB_STATUSES as readonly string[]).includes(over)) return;
    move(id, over as JobStatus);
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
      onDragStart={(event) => setActiveId(String(event.active.id))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="mt-2 flex gap-3 overflow-x-auto pb-4">
        {columns.map((column) => (
          <BoardColumn
            key={column.status}
            status={column.status}
            count={counts[column.status]}
            // The card in the air leaves its column so the gap closes behind it.
            jobs={activeId ? column.jobs.filter((job) => job.id !== activeId) : column.jobs}
            dragActive={activeId !== null}
          />
        ))}
      </div>

      {/*
        A DragOverlay rather than the browser's drag image: it follows the pointer
        at full fidelity, which is what lets the source card be removed from its
        column instead of lingering as a washed-out copy.
      */}
      <DragOverlay>{activeJob ? <JobCard job={activeJob} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}
