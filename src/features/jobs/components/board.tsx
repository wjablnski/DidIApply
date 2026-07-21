'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import type { JobStatus } from '@/types/job';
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
 *
 * The board owns the drag state — which card is in the air, and which column the
 * pointer is over — because both columns need it: the source has to close the gap
 * the card left behind, and the target has to open one for it. Two levels of prop
 * drilling beat a context for state this short-lived.
 */
export function Board() {
  const jobs = useJobs();
  const tBoard = useTranslations('board');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overStatus, setOverStatus] = useState<JobStatus | null>(null);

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
        <BoardColumn
          key={column.status}
          column={column}
          count={counts[column.status]}
          draggingId={draggingId}
          isOver={overStatus === column.status}
          onDragStateChange={{ setDraggingId, setOverStatus }}
        />
      ))}
    </div>
  );
}
