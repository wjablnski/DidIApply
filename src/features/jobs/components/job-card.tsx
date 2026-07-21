'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { MoreVerticalIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { ghostBand, JOB_STATUSES, type Job } from '@/types/job';
import { formatMoney } from '@/features/jobs/lib/board';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { GhostBadge } from './ghost-badge';
import { useBoard } from './board-context';

/**
 * A single job card on the board (Spec 04 §3.3). Sortable + click to open
 * details.
 *
 * `useSortable` supplies the transform that slides this card aside to open a gap
 * for one being dragged, and the listeners that make it a drag handle for
 * pointer, touch **and** keyboard. The card that is currently in the air is
 * rendered at low opacity in place and drawn full-fidelity in the board's
 * `DragOverlay`, so the column keeps a real gap where it came from.
 *
 * `overlay` renders the same card outside the sortable context, for that overlay.
 */
export function JobCard({ job, overlay = false }: { job: Job; overlay?: boolean }) {
  const { openDetail, move, remove } = useBoard();
  const locale = useLocale();
  const tCard = useTranslations('board.card');
  const tStatus = useTranslations('board.status');
  const tWork = useTranslations('job.workMode');
  const tContract = useTranslations('job.contractType');
  const tSeniority = useTranslations('job.seniority');
  const tJob = useTranslations('job');

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: job.id,
    disabled: overlay,
  });

  const { salary_min, salary_max, currency } = job;
  let salary: string | null = null;
  if (salary_min != null && salary_max != null) {
    salary = tJob('salary.range', {
      min: formatMoney(salary_min, currency, locale),
      max: formatMoney(salary_max, currency, locale),
    });
  } else if (salary_min != null) {
    salary = tJob('salary.from', { value: formatMoney(salary_min, currency, locale) });
  } else if (salary_max != null) {
    salary = tJob('salary.upTo', { value: formatMoney(salary_max, currency, locale) });
  }

  return (
    /*
      The card is a plain container, not `role="button"`: it holds the actions
      menu, and an interactive element wrapping another focusable one is an axe
      `nested-interactive` violation — screen readers cannot express "button
      inside button". The click handler stays as a mouse affordance, while
      keyboard and assistive tech get the real, focusable title button below.
    */
    <Card
      ref={overlay ? undefined : setNodeRef}
      style={overlay ? undefined : { transform: CSS.Transform.toString(transform), transition }}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
      onClick={() => openDetail(job.id)}
      className={cn(
        'cursor-grab gap-2 p-3 active:cursor-grabbing',
        // The original stays in place as a faint outline so the gap it leaves
        // reads as *its* gap; the DragOverlay carries the solid card.
        isDragging && 'opacity-40',
        overlay && 'cursor-grabbing shadow-lg',
      )}
    >
      <CardHeader className="gap-1 p-0">
        {/*
          CardHeader is a grid, and grid items default to `min-width: auto` — they
          refuse to shrink below their content. A long title therefore widened this
          row and pushed the actions button out of the card. `min-w-0` lets the
          text track shrink so `truncate` can do its job, and CardAction puts the
          menu in the header's dedicated `auto` column (see the
          `has-data-[slot=card-action]:grid-cols-[1fr_auto]` rule on CardHeader).
        */}
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => openDetail(job.id)}
            title={job.title}
            className="block w-full truncate rounded-sm text-left text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {job.title}
          </button>
          <p className="truncate text-xs text-muted-foreground">{job.company}</p>
        </div>
        <CardAction onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" size="icon-sm" aria-label={tCard('actions')}>
                    <MoreVerticalIcon />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => openDetail(job.id)}>
                  {tCard('openDetails')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{tCard('moveTo')}</DropdownMenuLabel>
                  {JOB_STATUSES.map((status) => (
                    <DropdownMenuItem
                      key={status}
                      disabled={status === job.status}
                      onClick={() => move(job.id, status)}
                    >
                      {tStatus(status)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                {job.url ? (
                  <DropdownMenuItem
                    onClick={() => window.open(job.url as string, '_blank', 'noopener,noreferrer')}
                  >
                    {tCard('openOriginal')}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem className="text-destructive" onClick={() => remove(job.id)}>
                  {tCard('delete')}
                </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-1.5 p-0">
        <GhostBadge score={job.ghost_score} band={ghostBand(job.ghost_score)} />
        {job.seniority ? <Badge variant="outline">{tSeniority(job.seniority)}</Badge> : null}
        {job.work_mode ? <Badge variant="outline">{tWork(job.work_mode)}</Badge> : null}
        {job.contract_type ? <Badge variant="outline">{tContract(job.contract_type)}</Badge> : null}
        {salary ? <span className="text-xs text-muted-foreground">{salary}</span> : null}
      </CardContent>
    </Card>
  );
}
