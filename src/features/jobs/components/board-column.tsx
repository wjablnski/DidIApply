'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import type { BoardColumn as BoardColumnData } from '@/features/jobs/lib/board';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { JobCard } from './job-card';
import { useBoard } from './board-context';

/** One Kanban column: header (status + count) and a drop target holding its cards. */
export function BoardColumn({ column, count }: { column: BoardColumnData; count: number }) {
  const tStatus = useTranslations('board.status');
  const { move } = useBoard();
  const [over, setOver] = useState(false);

  return (
    <section className="flex w-72 shrink-0 flex-col gap-2" aria-label={tStatus(column.status)}>
      <div className="flex items-center justify-between px-1">
        <span className="text-sm font-medium">{tStatus(column.status)}</span>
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
          'flex min-h-24 flex-col gap-2 rounded-lg border border-dashed border-transparent p-1 transition-colors',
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
