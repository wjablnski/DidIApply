'use client';

import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useTranslations } from 'next-intl';

import type { Job, JobStatus } from '@/types/job';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { SortableJobCard } from './job-card';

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
 * The column is both a `SortableContext` (so cards slide apart to open a gap
 * exactly where the dragged card will land) and a droppable in its own right, so
 * an **empty** column — which has no cards to hover — is still a valid target.
 * The `jobs` it renders come from the board's drag preview, not straight from the
 * store, which is what makes the reflow follow the pointer.
 */
export function BoardColumn({
  status,
  count,
  jobs,
}: {
  status: JobStatus;
  count: number;
  jobs: Job[];
}) {
  const tStatus = useTranslations('board.status');
  const { setNodeRef, isOver } = useDroppable({ id: status });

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
          isOver && 'bg-accent/40',
        )}
      >
        <SortableContext items={jobs.map((job) => job.id)} strategy={verticalListSortingStrategy}>
          {jobs.map((job) => (
            <SortableJobCard key={job.id} job={job} />
          ))}
        </SortableContext>
      </div>
    </section>
  );
}
