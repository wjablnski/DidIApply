'use client';

import { MoreVerticalIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { ghostBand, JOB_STATUSES, type Job } from '@/types/job';
import { formatMoney } from '@/features/jobs/lib/board';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { GhostBadge } from './ghost-badge';
import { useBoard } from './board-context';

/** A single job card on the board (Spec 04 §3.3). Draggable + click/Enter to open details. */
export function JobCard({ job }: { job: Job }) {
  const { openDetail, move, remove } = useBoard();
  const locale = useLocale();
  const tCard = useTranslations('board.card');
  const tStatus = useTranslations('board.status');
  const tWork = useTranslations('job.workMode');
  const tContract = useTranslations('job.contractType');
  const tJob = useTranslations('job');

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
    <Card
      draggable
      role="button"
      tabIndex={0}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', job.id)}
      onClick={() => openDetail(job.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openDetail(job.id);
        }
      }}
      className="cursor-grab gap-2 p-3 active:cursor-grabbing"
    >
      <CardHeader className="gap-1 p-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" title={job.title}>
              {job.title}
            </p>
            <p className="truncate text-xs text-muted-foreground">{job.company}</p>
          </div>
          {/* shrink-0: without it a long title squeezes the actions button out of view. */}
          <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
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
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-1.5 p-0">
        <GhostBadge score={job.ghost_score} band={ghostBand(job.ghost_score)} reasons={job.ghost_reasons} />
        {job.work_mode ? <Badge variant="outline">{tWork(job.work_mode)}</Badge> : null}
        {job.contract_type ? <Badge variant="outline">{tContract(job.contract_type)}</Badge> : null}
        {salary ? <span className="text-xs text-muted-foreground">{salary}</span> : null}
      </CardContent>
    </Card>
  );
}
