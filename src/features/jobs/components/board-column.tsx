'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import type { JobStatus } from '@/types/job';
import type { BoardColumn as BoardColumnData } from '@/features/jobs/lib/board';
import { Badge } from '@/components/ui/badge';
import { DURATION, EASE_OUT } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { JobCard } from './job-card';
import { useBoard } from './board-context';

/** Pipeline stage hues (Spec 07): a colour marker so status reads at a glance. */
const STATUS_DOT: Record<JobStatus, string> = {
  saved: 'bg-pipeline-saved',
  applied: 'bg-pipeline-applied',
  interviewing: 'bg-pipeline-interviewing',
  offer: 'bg-pipeline-offer',
  rejected: 'bg-pipeline-rejected',
  ghosted: 'bg-pipeline-ghosted',
};

export interface DragStateSetters {
  setDraggingId: (id: string | null) => void;
  setOverStatus: (status: JobStatus | null) => void;
}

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
 * **Dragging moves real space, not just a highlight.** The card in the air is
 * pulled out of its source column so the cards below it close the gap, and the
 * column under the pointer opens a slot the size of a card. A ring around the
 * target said *where* the drop would land; the gap shows what the board will look
 * like afterwards, which is the question the user is actually asking. The list
 * animates with framer's `layout`, so cards slide instead of jumping.
 */
export function BoardColumn({
  column,
  count,
  draggingId,
  isOver,
  onDragStateChange,
}: {
  column: BoardColumnData;
  count: number;
  draggingId: string | null;
  isOver: boolean;
  onDragStateChange: DragStateSetters;
}) {
  const tStatus = useTranslations('board.status');
  const { move } = useBoard();
  const { setDraggingId, setOverStatus } = onDragStateChange;

  // The dragged card leaves its column the moment it is picked up.
  const jobs = draggingId ? column.jobs.filter((job) => job.id !== draggingId) : column.jobs;
  const showSlot = isOver && draggingId !== null;

  return (
    <section
      // flex-1 shares the row when it fits; min-w-44 is the point below which a
      // card stops being readable, and where the row starts scrolling instead.
      className="flex min-w-44 flex-1 flex-col overflow-hidden rounded-lg border bg-muted/40"
      aria-label={tStatus(column.status)}
    >
      <div className="flex items-center justify-between gap-2 border-b px-2.5 py-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <span
            className={cn('size-2 shrink-0 rounded-sm', STATUS_DOT[column.status])}
            aria-hidden
          />
          <span className="truncate">{tStatus(column.status)}</span>
        </span>
        <Badge variant="secondary" className="shrink-0 font-mono tabular-nums">
          {count}
        </Badge>
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOverStatus(column.status);
        }}
        onDragLeave={(e) => {
          // `dragleave` also fires when the pointer crosses onto a child, which
          // would flicker the slot shut over every card it passes. Only clear
          // once the pointer has actually left the column's subtree.
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setOverStatus(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOverStatus(null);
          setDraggingId(null);
          const id = e.dataTransfer.getData('text/plain');
          if (id) move(id, column.status);
        }}
        className={cn(
          // Tall by default so the board reads as a full workspace (and is an easy
          // drop target) instead of collapsing to the height of a single card.
          'flex min-h-[60vh] flex-1 flex-col gap-2 p-2 transition-colors',
          showSlot && 'bg-accent/40',
        )}
      >
        <AnimatePresence initial={false}>
          {jobs.map((job) => (
            <motion.div
              key={job.id}
              layout
              transition={{ duration: DURATION.feedback, ease: EASE_OUT }}
            >
              <JobCard
                job={job}
                onDragStart={() => setDraggingId(job.id)}
                onDragEnd={() => {
                  // Fires on the source card however the drag ended, including a
                  // drop outside every column — without it the card would stay
                  // missing from its own list.
                  setDraggingId(null);
                  setOverStatus(null);
                }}
              />
            </motion.div>
          ))}
          {showSlot && (
            <motion.div
              key="drop-slot"
              layout
              aria-hidden
              className="shrink-0 rounded-xl border-2 border-dashed border-ring/60 bg-accent/50"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 76 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: DURATION.feedback, ease: EASE_OUT }}
            />
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
