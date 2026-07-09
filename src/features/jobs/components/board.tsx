'use client';

import { useTranslations } from 'next-intl';

import { countByStatus, groupJobsByStatus } from '@/features/jobs/lib/board';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BoardColumn } from './board-column';
import { useJobs } from './board-context';

/** The Kanban board: six status columns that scroll horizontally (Spec 04 §3). */
export function Board() {
  const jobs = useJobs();
  const tBoard = useTranslations('board');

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

  const columns = groupJobsByStatus(jobs);
  const counts = countByStatus(jobs);

  return (
    <div className="mt-2 flex gap-4 overflow-x-auto pb-4">
      {columns.map((column) => (
        <BoardColumn key={column.status} column={column} count={counts[column.status]} />
      ))}
    </div>
  );
}
