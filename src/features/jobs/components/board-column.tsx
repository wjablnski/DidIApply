'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import type { BoardJob, JobStatus } from '@/types/job';
import { cardWindow, shouldVirtualize } from '@/features/jobs/lib/window';
import { Badge } from '@/components/ui/badge';
import { DURATION, EASE_OUT } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { DraggableJobCard, StaticJobCard } from './job-card';

/**
 * The column's CSS, as numbers the window arithmetic can use (Spec 23 §4.4).
 *
 * `CARD_GAP` is `gap-2`; `ROW_STRIDE` is the drop slot's `h-22` plus that gap —
 * the height the board itself already treats as "one card". Both are only
 * starting values: the real stride and viewport are measured from the live
 * scroller below, because a card with wrapping badges is taller than the slot.
 * A seeded viewport (rather than 0) matters — a column that measured itself at
 * zero on first paint would fall back to rendering all 900 cards exactly once,
 * which is the render this whole branch exists to avoid.
 */
const CARD_GAP = 8;
const ROW_STRIDE = 88 + CARD_GAP;
const ESTIMATED_VIEWPORT = 640;

/**
 * Pipeline stage hues (Spec 07): a colour marker so status reads at a glance.
 * Exported so the mobile lane selector (Spec 29 §3.1) draws the same dot next
 * to the same status rather than a second hand-picked copy that could drift.
 */
export const STATUS_DOT: Record<JobStatus, string> = {
  saved: 'bg-pipeline-saved',
  applied: 'bg-pipeline-applied',
  interviewing: 'bg-pipeline-interviewing',
  offer: 'bg-pipeline-offer',
  rejected: 'bg-pipeline-rejected',
  ghosted: 'bg-pipeline-ghosted',
};

/**
 * One Kanban column, rendered as a bordered panel so the board reads as discrete
 * lanes (previously the columns were invisible until you dragged over one).
 *
 * Surface hierarchy is canvas → column → card. `bg-muted/40` rather than
 * `bg-muted` is deliberate: in the dark theme `--muted` (#1b1f2a) is *lighter*
 * than `--card` (#14171f), so a solid muted lane would make its own cards look
 * recessed. Blending it toward the canvas keeps the column just under the card in
 * both themes.
 *
 * The column is the **only** droppable (Spec 04 §3.4 — drops always land at its
 * end), so hovering it during a drag shows a card-sized dashed **skeleton slot**
 * after the last card: the literal spot the card will land. The slot only fades
 * — no height animation — because it sits at the end, where nothing below it
 * needs to move; the cards themselves carry a framer `layout` transform so the
 * gap the dragged card leaves behind closes with a slide, not a jump.
 */
export function BoardColumn({
  status,
  count,
  jobs,
  dragActive,
  showHeader = true,
  draggable = true,
  archivedCount = 0,
  archivedJobs = [],
  revealed = false,
  onToggleReveal,
}: {
  status: JobStatus;
  count: number;
  /** Already excludes the card currently in the air (see `board.tsx`). */
  jobs: BoardJob[];
  dragActive: boolean;
  /**
   * The mobile lane (Spec 29 §3.2) is named by the lane selector above it, so
   * the column's own status dot + name + count badge would say the same thing
   * twice — suppressed there, shown everywhere else.
   */
  showHeader?: boolean;
  /**
   * The mobile lane has nowhere to drag a card to (Spec 29 §2.1), so its cards
   * skip `useDraggable` entirely rather than being disabled draggables — the
   * column stays droppable (harmless; nothing there ever lifts a card).
   */
  draggable?: boolean;
  /**
   * Archiving hides jobs from the column by default (Spec 30 §4.3) — the count
   * stays visible so it never reads as data loss, and a one-click toggle brings
   * them back. Desktop-only: the mobile lane suppresses `showHeader`, and there
   * is nowhere else in that layout to put the control without duplicating the
   * lane selector's own count badge.
   */
  archivedCount?: number;
  /** Rendered only when `revealed` — never counted toward virtualization. */
  archivedJobs?: BoardJob[];
  revealed?: boolean;
  onToggleReveal?: () => void;
}) {
  const tStatus = useTranslations('board.status');
  const tArchived = useTranslations('board.archivedToggle');
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const showSlot = dragActive && isOver;

  // Above the threshold the column becomes its own scroller and renders only the
  // cards near the viewport (Spec 23 §4). Below it — every board today — nothing
  // here engages and the markup is the one that has always shipped.
  const virtualized = shouldVirtualize(jobs.length);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [metrics, setMetrics] = useState({ viewport: ESTIMATED_VIEWPORT, row: ROW_STRIDE });

  // dnd-kit owns a ref on this node too, and it is the droppable — merging here
  // rather than nesting keeps the column the single drop target it has been
  // since Phase 12, which is also why keyboard drag survives windowing (§4.3).
  const setScroller = useCallback(
    (node: HTMLDivElement | null) => {
      scrollerRef.current = node;
      setNodeRef(node);
    },
    [setNodeRef],
  );

  useEffect(() => {
    const node = scrollerRef.current;
    if (!virtualized || !node) return;

    const onScroll = () => setScrollTop(node.scrollTop);
    node.addEventListener('scroll', onScroll, { passive: true });

    // Measured, not assumed: a card's height depends on how many fact badges wrap,
    // and a stride that is wrong by a few pixels drifts the spacers out of step
    // with the cards over hundreds of rows. Re-measured on resize because the
    // column narrows with the viewport, which is exactly when badges rewrap.
    const measure = () => {
      const card = node.querySelector<HTMLElement>('[data-board-row]');
      const viewport = node.clientHeight || ESTIMATED_VIEWPORT;
      const row = card ? card.getBoundingClientRect().height + CARD_GAP : ROW_STRIDE;
      setMetrics((prev) => (prev.viewport === viewport && prev.row === row ? prev : { viewport, row }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);

    return () => {
      node.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, [virtualized]);

  const { start, end, padTop, padBottom } = cardWindow(
    scrollTop,
    metrics.viewport,
    metrics.row,
    jobs.length,
  );
  const visible = virtualized ? jobs.slice(start, end) : jobs;

  const slot = (
    <AnimatePresence>
      {showSlot && (
        <motion.div
          key="drop-slot"
          data-motion="drop-slot"
          aria-hidden
          className="flex h-22 shrink-0 flex-col gap-2 rounded-xl border-2 border-dashed border-ring/60 bg-accent/50 p-3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: DURATION.feedback, ease: EASE_OUT }}
        >
          {/* Skeleton lines, so the slot reads as "a card appears here". */}
          <div className="h-3 w-2/3 rounded-sm bg-muted-foreground/25" />
          <div className="h-2.5 w-2/5 rounded-sm bg-muted-foreground/15" />
          <div className="mt-auto h-4 w-16 rounded-full bg-muted-foreground/15" />
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <section
      // flex-1 shares the row when it fits; min-w-44 is the point below which a
      // card stops being readable, and where the row starts scrolling instead.
      className="flex min-w-44 flex-1 flex-col overflow-hidden rounded-lg border bg-muted/40"
      aria-label={tStatus(status)}
    >
      {showHeader ? (
        <div className="flex items-center justify-between gap-2 border-b px-2.5 py-2">
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
            <span className={cn('size-2 shrink-0 rounded-sm', STATUS_DOT[status])} aria-hidden />
            <span className="truncate">{tStatus(status)}</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {archivedCount > 0 && onToggleReveal ? (
              <button
                type="button"
                onClick={onToggleReveal}
                className="text-xs text-muted-foreground underline-offset-2 hover:underline"
              >
                {revealed ? tArchived('hide') : tArchived('show', { count: archivedCount })}
              </button>
            ) : null}
            <Badge variant="secondary" className="font-mono tabular-nums">
              {count}
            </Badge>
          </span>
        </div>
      ) : null}
      <div
        ref={setScroller}
        className={cn(
          // Tall by default so the board reads as a full workspace (and is an easy
          // drop target) instead of collapsing to the height of a single card.
          'flex min-h-[60vh] flex-1 flex-col gap-2 p-2 transition-colors',
          showSlot && 'bg-accent/40',
          // A bounded scroller is what makes a window meaningful; without it the
          // page scrolls and every column is always "in view".
          virtualized && 'max-h-[70vh] overflow-y-auto',
        )}
      >
        {virtualized ? (
          // Spacers as padding on a wrapper rather than as sibling elements: the
          // flex `gap` applies between children, so two spacer divs would add two
          // phantom gaps and drift the column by 16px. The wrapper is sized for
          // **all** the cards, so the scrollbar tells the truth (§4.2, invariant 4).
          <div
            className="flex flex-col gap-2"
            style={{ paddingTop: padTop, paddingBottom: padBottom }}
          >
            {/*
              Plain divs, not `motion` ones: a card leaving the *window* is off
              screen, and paying for an exit animation — or a layout transform on
              every one of hundreds of rows — is jank nobody can see (§4.3).
            */}
            {visible.map((job) => (
              <div key={job.id} data-board-row>
                {draggable ? <DraggableJobCard job={job} /> : <StaticJobCard job={job} />}
              </div>
            ))}
            {slot}
          </div>
        ) : (
          <>
            {/*
              `popLayout` pops exiting cards out of the flow, so when the search
              filter removes one (or a drag lifts it) the cards below slide up
              immediately instead of waiting for the exit fade (Spec 04 §3.5).
              `initial={false}` keeps first paint quiet — the shell's Reveal already
              animates the entrance.
            */}
            <AnimatePresence mode="popLayout" initial={false}>
              {visible.map((job) => (
                <motion.div
                  key={job.id}
                  layout
                  data-motion="board-card"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: DURATION.feedback, ease: EASE_OUT }}
                >
                  {draggable ? <DraggableJobCard job={job} /> : <StaticJobCard job={job} />}
                </motion.div>
              ))}
            </AnimatePresence>
            {slot}
          </>
        )}
        {revealed && archivedJobs.length > 0 ? (
          // Archived cards never enter `jobs`/the window above — an archive-heavy
          // column would otherwise inflate the virtualization arithmetic for cards
          // that are hidden by default. Always static: an archived card is not a
          // drop target for the pipeline it just left (Spec 30 §4.3).
          <div className="mt-2 flex flex-col gap-2 border-t pt-2">
            {archivedJobs.map((job) => (
              <StaticJobCard key={job.id} job={job} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
