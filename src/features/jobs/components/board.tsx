'use client';

import {
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { motion } from 'framer-motion';
import { SearchIcon, SearchXIcon, XIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';

import { JOB_STATUSES, type JobStatus } from '@/types/job';
import { archivedCountByStatus, countByStatus, groupJobsByStatus, isArchived } from '@/features/jobs/lib/board';
import { useIsDesktop } from '@/features/jobs/lib/breakpoint';
import { nextColumnLeft } from '@/features/jobs/lib/keyboard-drag';
import { filterJobs } from '@/features/jobs/lib/search';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DURATION, EASE_OUT } from '@/lib/motion';
import { AddJobDialog } from './add-job-dialog';
import { BoardColumn } from './board-column';
import { JobCard } from './job-card';
import { LaneSelector } from './lane-selector';
import { useBoard, useJobs, usePeriodJobs } from './board-context';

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
/**
 * One arrow press moves the lifted card **one column** (Spec 22 §3.2).
 *
 * dnd-kit's default getter nudges the rect 25px, which on a board whose cards
 * are as wide as its columns means roughly four presses before anything happens
 * — the keyboard path working while feeling broken. The arithmetic lives in
 * `keyboard-drag.ts`, tested; this is the adapter that reads dnd-kit's live
 * rects and hands back the new position.
 *
 * `undefined` means "no move": vertical arrows never change the outcome (a drop
 * lands at the column's end regardless), and neither does stepping past either
 * end of the board. Returning it also leaves the key event alone, so the page
 * can still scroll — dnd-kit calls `preventDefault` only when it actually moves.
 */
const columnStepCoordinateGetter: KeyboardCoordinateGetter = (
  event,
  { currentCoordinates, context },
) => {
  const direction =
    event.code === KeyboardCode.Right ? 1 : event.code === KeyboardCode.Left ? -1 : 0;
  if (direction === 0) return undefined;

  const { collisionRect, droppableRects, droppableContainers } = context;
  if (!collisionRect) return undefined;

  const columns = droppableContainers.getEnabled().flatMap((container) => {
    const rect = droppableRects.get(container.id);
    return rect ? [{ id: String(container.id), left: rect.left, width: rect.width }] : [];
  });

  const left = nextColumnLeft(columns, collisionRect.left, collisionRect.width, direction);
  return left == null ? undefined : { ...currentCoordinates, x: left };
};

export function Board() {
  const jobs = useJobs();
  const { move } = useBoard();
  const tBoard = useTranslations('board');
  const isDesktop = useIsDesktop();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // Local, not URL, state (Spec 29 §3.1) — which lane you last looked at on
  // your phone isn't a shareable view the way the board/analytics tab is.
  const [selectedLane, setSelectedLane] = useState<JobStatus>('saved');

  const sensors = useSensors(
    // A small distance threshold keeps a plain click on the card — which opens
    // the detail dialog — from being swallowed as a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    // Grip handle → Space lifts, arrows steer the overlay one column at a time,
    // Space drops. The ⋮ menu remains the primary accessible path and does
    // exactly what a drop does.
    useSensor(KeyboardSensor, { coordinateGetter: columnStepCoordinateGetter }),
  );

  /**
   * `pointerWithin` asks the only question this board has — what is under the
   * pointer; `rectIntersection` covers the keyboard sensor, which has no pointer.
   */
  const collisionDetection: CollisionDetection = (args) => {
    const hits = pointerWithin(args);
    return hits.length > 0 ? hits : rectIntersection(args);
  };

  // Search filters the view only (Spec 04 §3.5): grouping and the count badges
  // follow the visible set, while drops keep appending against the full store.
  // The period (Spec 34 §2) narrows the view the same way, before search. The
  // empty-board check below still reads the full store, so an account whose
  // jobs all fall outside the period never sees the first-run screen.
  const periodJobs = usePeriodJobs();
  const visibleJobs = useMemo(() => filterJobs(periodJobs, query), [periodJobs, query]);
  // Archiving hides a job from its column by default (Spec 30 §4.3) — but only
  // from the *board's* view. `groupJobsByStatus`/`countByStatus` stay archive-
  // blind (they also feed analytics), so the filtering happens here, once, before
  // either is called.
  const boardVisibleJobs = useMemo(
    () => visibleJobs.filter((job) => !isArchived(job)),
    [visibleJobs],
  );
  const columns = useMemo(() => groupJobsByStatus(boardVisibleJobs), [boardVisibleJobs]);
  const counts = countByStatus(boardVisibleJobs);
  const archivedCounts = useMemo(() => archivedCountByStatus(visibleJobs), [visibleJobs]);
  const archivedJobsByStatus = useMemo(() => {
    const map = new Map<JobStatus, typeof visibleJobs>();
    for (const status of JOB_STATUSES) {
      map.set(
        status,
        visibleJobs.filter((job) => job.status === status && isArchived(job)),
      );
    }
    return map;
  }, [visibleJobs]);
  // Which columns' archived cards are currently revealed — local, not URL, state
  // (mirrors the mobile lane selection): it's a view preference for this visit,
  // not something worth sharing a link to.
  const [revealedStatuses, setRevealedStatuses] = useState<Set<JobStatus>>(new Set());
  const toggleRevealed = (status: JobStatus) => {
    setRevealedStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  };
  const activeJob = activeId ? jobs.find((job) => job.id === activeId) : undefined;
  const noResults = query.trim() !== '' && visibleJobs.length === 0;

  function onDragEnd(event: DragEndEvent) {
    const id = String(event.active.id);
    const over = event.over ? String(event.over.id) : null;
    setActiveId(null);

    // Columns are the only droppables, so `over` IS the destination status.
    if (!over || !(JOB_STATUSES as readonly string[]).includes(over)) return;
    move(id, over as JobStatus);
  }

  const isEmpty = jobs.length === 0;

  /**
   * The row that owns "the things that act on the board as a whole" (Spec 26
   * §3.2). It renders in **both** states, so there is no second place for the
   * add button to be missing from — the Phase 28 defect was that this row lived
   * inside the non-empty branch and held the repo's only `<AddJobDialog />`.
   *
   * Search is hidden on an empty board: there is nothing to search, and an empty
   * search box on a first-run screen competes with the one control that matters.
   */
  const actionRow = (
    <div className="flex flex-wrap items-center gap-2">
      {!isEmpty && (
        <div className="relative w-full max-w-xs">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tBoard('search.placeholder')}
            aria-label={tBoard('search.label')}
            className="px-8 [&::-webkit-search-cancel-button]:hidden"
          />
          {query !== '' && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={tBoard('search.clear')}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <XIcon className="size-4" />
            </button>
          )}
        </div>
      )}
      <AddJobDialog />
    </div>
  );

  // The empty panel keeps the early return: six empty columns shows the
  // product's structure to somebody with no reason to care about it yet, and is
  // six drop targets with nothing to drop. No demo cards — a seeded row is a
  // real row, and Phases 18/24/26 would measure a fictional application.
  if (isEmpty) {
    return (
      <div className="mt-2 flex flex-col gap-3">
        {actionRow}
        <Card>
          <CardHeader>
            <CardTitle>{tBoard('emptyTitle')}</CardTitle>
            <CardDescription>{tBoard('emptyDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-start gap-4">
            <AddJobDialog prominent />
            {/* The extension is prose, not a link: there is no listing URL yet
                (backlog 4.4), and a `#` href on the product's first screen is
                worse than a sentence — Spec 26 §3.3. */}
            <p className="max-w-prose text-sm text-muted-foreground">
              {tBoard('emptyExtension')}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const noResultsPanel = (
    <motion.div
      data-motion="no-results"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.enter, ease: EASE_OUT }}
      className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center"
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <SearchXIcon aria-hidden className="size-5" />
      </span>
      <div>
        <p className="font-medium">{tBoard('search.noResultsTitle', { query: query.trim() })}</p>
        <p className="mt-1 text-sm text-muted-foreground">{tBoard('search.noResultsBody')}</p>
      </div>
      <Button variant="outline" onClick={() => setQuery('')}>
        {tBoard('search.clear')}
      </Button>
    </motion.div>
  );

  // Below `sm` the board is one lane at a time (Spec 29 §2): the six-column
  // row becomes a lane selector plus a single full-width column, reusing
  // `BoardColumn` with its header suppressed (the selector already names the
  // lane) and its cards non-draggable (§2.1 — nowhere on screen to drag to).
  // No `DndContext` wraps this branch at all, so it can never double-register
  // a draggable id alongside the desktop layout — only one layout ever mounts.
  if (!isDesktop) {
    const laneJobs = columns.find((column) => column.status === selectedLane)?.jobs ?? [];
    return (
      <div className="mt-2 flex flex-col gap-3">
        {actionRow}
        {noResults ? (
          noResultsPanel
        ) : (
          <>
            <LaneSelector selected={selectedLane} onSelect={setSelectedLane} counts={counts} />
            <BoardColumn
              status={selectedLane}
              count={counts[selectedLane]}
              jobs={laneJobs}
              dragActive={false}
              showHeader={false}
              draggable={false}
            />
          </>
        )}
      </div>
    );
  }

  const columnProps = (status: JobStatus) => ({
    archivedCount: archivedCounts[status],
    archivedJobs: revealedStatuses.has(status) ? (archivedJobsByStatus.get(status) ?? []) : [],
    revealed: revealedStatuses.has(status),
    onToggleReveal: () => toggleRevealed(status),
  });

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
      <div className="mt-2 flex flex-col gap-3">
        {/* Search and "add" sit on one row: both act on the board as a whole,
            and the add button is the only way in without the extension. */}
        {actionRow}

        {noResults ? (
          noResultsPanel
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-4">
            {columns.map((column) => (
              <BoardColumn
                key={column.status}
                status={column.status}
                count={counts[column.status]}
                // The card in the air leaves its column so the gap closes behind it.
                jobs={activeId ? column.jobs.filter((job) => job.id !== activeId) : column.jobs}
                dragActive={activeId !== null}
                {...columnProps(column.status)}
              />
            ))}
          </div>
        )}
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
