'use client';

import { useTranslations } from 'next-intl';

import { JOB_STATUSES, type JobStatus } from '@/types/job';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { STATUS_DOT } from './board-column';

/**
 * The mobile lane selector (Spec 29 §3.1): one control per status, in
 * pipeline order, each carrying the same count the column header would show.
 *
 * The selected lane is local component state, not URL state — unlike the
 * board/analytics tab, which lands in the URL because it is a shareable view.
 * Which lane you last looked at on your phone is not, and a `replaceState`
 * per tap would be noise.
 *
 * `min-h-11` (44px) is the one place a fixed pixel floor beats a spacing
 * token — a platform touch-target constant, not a design decision.
 */
export function LaneSelector({
  selected,
  onSelect,
  counts,
}: {
  selected: JobStatus;
  onSelect: (status: JobStatus) => void;
  counts: Record<JobStatus, number>;
}) {
  const tBoard = useTranslations('board');
  const tStatus = useTranslations('board.status');

  return (
    <div
      role="group"
      aria-label={tBoard('lane.selectorLabel')}
      className="flex gap-2 overflow-x-auto pb-1"
    >
      {JOB_STATUSES.map((status) => {
        const isSelected = status === selected;
        return (
          <button
            key={status}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onSelect(status)}
            className={cn(
              'flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              isSelected
                ? 'border-ring bg-accent text-accent-foreground'
                : 'border-transparent bg-muted/40 text-muted-foreground hover:text-foreground',
            )}
          >
            <span className={cn('size-2 shrink-0 rounded-sm', STATUS_DOT[status])} aria-hidden />
            {tStatus(status)}
            <Badge variant="secondary" className="shrink-0 font-mono tabular-nums">
              {counts[status]}
            </Badge>
          </button>
        );
      })}
    </div>
  );
}
