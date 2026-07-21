'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import type { JobStatus } from '@/types/job';
import type { BoardColumn as BoardColumnData } from '@/features/jobs/lib/board';
import { Badge } from '@/components/ui/badge';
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

/**
 * One Kanban column, rendered as a bordered panel so the board reads as discrete
 * lanes (previously the columns were invisible until you dragged over one).
 *
 * Surface hierarchy is canvas → column → card. `bg-muted/40` rather than
 * `bg-muted` is deliberate: in the dark theme `--muted` (#1b1f2a) is *lighter*
 * than `--card` (#14171f), so a solid muted lane would make its own cards look
 * recessed. Blending it toward the canvas keeps the column just under the card in
 * both themes.
 */
export function BoardColumn({ column, count }: { column: BoardColumnData; count: number }) {
  const tStatus = useTranslations('board.status');
  const { move } = useBoard();
  const [over, setOver] = useState(false);

  return (
    <section
      // flex-1 shares the row when it fits; min-w-44 is the point below which a
      // card stops being readable, and where the row starts scrolling instead.
      className="flex min-w-44 flex-1 flex-col overflow-hidden rounded-lg border bg-muted/40"
      aria-label={tStatus(column.status)}
    >
      <div className="flex items-center justify-between gap-2 border-b px-2.5 py-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <span className={cn('size-2 shrink-0 rounded-sm', STATUS_DOT[column.status])} aria-hidden />
          <span className="truncate">{tStatus(column.status)}</span>
        </span>
        <Badge variant="secondary" className="shrink-0 font-mono tabular-nums">
          {count}
        </Badge>
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const id = e.dataTransfer.getData('text/plain');
          if (id) move(id, column.status);
        }}
        className={cn(
          // Tall by default so the board reads as a full workspace (and is an easy
          // drop target) instead of collapsing to the height of a single card.
          // An inset ring marks the drop target without shifting the layout the
          // way a border would.
          'flex min-h-[60vh] flex-1 flex-col gap-2 p-2 transition-colors',
          over && 'bg-accent/60 ring-2 ring-ring ring-inset',
        )}
      >
        {column.jobs.map((job) => (
          <JobCard key={job.id} job={job} />
        ))}
      </div>
    </section>
  );
}
