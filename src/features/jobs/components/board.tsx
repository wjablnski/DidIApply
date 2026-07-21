'use client';

import { useTranslations } from 'next-intl';

import { countByStatus, groupJobsByStatus } from '@/features/jobs/lib/board';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BoardColumn } from './board-column';
import { useJobs } from './board-context';

/**
 * The Kanban board (Spec 04 §3): six status columns on a **single row**.
 *
 * Columns flex to share the width when it fits and stop at a readable minimum,
 * after which the row scrolls horizontally rather than wrapping — a wrapped
 * pipeline reads as two unrelated groups and breaks the left-to-right
 * progression the board exists to show. The scroll container inherits the app's
 * custom scrollbar from `globals.css` (Spec 07 §2.6).
 */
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
    <div className="mt-2 flex gap-3 overflow-x-auto pb-4">
      {columns.map((column) => (
        <BoardColumn key={column.status} column={column} count={counts[column.status]} />
      ))}
    </div>
  );
}
