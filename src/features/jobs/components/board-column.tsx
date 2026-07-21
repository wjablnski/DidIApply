'use client';

import { useDroppable } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import type { Job, JobStatus } from '@/types/job';
import { Badge } from '@/components/ui/badge';
import { DURATION, EASE_OUT } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { DraggableJobCard } from './job-card';

/** Pipeline stage hues (Spec 07): a colour marker so status reads at a glance. */
const STATUS_DOT: Record<JobStatus, string> = {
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
}: {
  status: JobStatus;
  count: number;
  /** Already excludes the card currently in the air (see `board.tsx`). */
  jobs: Job[];
  dragActive: boolean;
}) {
  const tStatus = useTranslations('board.status');
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const showSlot = dragActive && isOver;

  return (
    <section
      // flex-1 shares the row when it fits; min-w-44 is the point below which a
      // card stops being readable, and where the row starts scrolling instead.
      className="flex min-w-44 flex-1 flex-col overflow-hidden rounded-lg border bg-muted/40"
      aria-label={tStatus(status)}
    >
      <div className="flex items-center justify-between gap-2 border-b px-2.5 py-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <span className={cn('size-2 shrink-0 rounded-sm', STATUS_DOT[status])} aria-hidden />
          <span className="truncate">{tStatus(status)}</span>
        </span>
        <Badge variant="secondary" className="shrink-0 font-mono tabular-nums">
          {count}
        </Badge>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          // Tall by default so the board reads as a full workspace (and is an easy
          // drop target) instead of collapsing to the height of a single card.
          'flex min-h-[60vh] flex-1 flex-col gap-2 p-2 transition-colors',
          showSlot && 'bg-accent/40',
        )}
      >
        {/*
          `popLayout` pops exiting cards out of the flow, so when the search
          filter removes one (or a drag lifts it) the cards below slide up
          immediately instead of waiting for the exit fade (Spec 04 §3.5).
          `initial={false}` keeps first paint quiet — the shell's Reveal already
          animates the entrance.
        */}
        <AnimatePresence mode="popLayout" initial={false}>
          {jobs.map((job) => (
            <motion.div
              key={job.id}
              layout
              data-motion="board-card"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: DURATION.feedback, ease: EASE_OUT }}
            >
              <DraggableJobCard job={job} />
            </motion.div>
          ))}
        </AnimatePresence>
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
      </div>
    </section>
  );
}
