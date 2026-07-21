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

/** One Kanban column: header (status + count) and a drop target holding its cards. */
export function BoardColumn({ column, count }: { column: BoardColumnData; count: number }) {
  const tStatus = useTranslations('board.status');
  const { move } = useBoard();
  const [over, setOver] = useState(false);

  return (
    <section className="flex min-w-0 flex-col gap-2" aria-label={tStatus(column.status)}>
      <div className="flex items-center justify-between px-1">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className={cn('size-2 rounded-sm', STATUS_DOT[column.status])} aria-hidden />
          {tStatus(column.status)}
        </span>
        <Badge variant="secondary">{count}</Badge>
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
          'flex min-h-[60vh] flex-1 flex-col gap-2 rounded-lg border border-dashed border-transparent p-1 transition-colors',
          over && 'border-ring bg-muted/50',
        )}
      >
        {column.jobs.map((job) => (
          <JobCard key={job.id} job={job} />
        ))}
      </div>
    </section>
  );
}
