'use client';

import { useDraggable } from '@dnd-kit/core';
import { GripVerticalIcon, MoreVerticalIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { ghostBand, JOB_STATUSES, type BoardJob } from '@/types/job';
import { formatMoney, isArchived } from '@/features/jobs/lib/board';
import {
  daysUntilNextAction,
  isOverdue,
  nextActionKind,
} from '@/features/jobs/lib/next-action';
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
import { DuplicateBadge } from './duplicate-panel';
import { GhostBadge } from './ghost-badge';
import { SilenceBadge } from './silence-badge';
import { useBoard } from './board-context';

/**
 * A single job card on the board (Spec 04 §3.3).
 *
 * **Split in two on purpose.** `JobCard` is presentation only; `DraggableJobCard`
 * adds `useDraggable`. The board's `DragOverlay` renders a second copy of the
 * card being dragged, and if that copy also registered a draggable there would be
 * two registrations under the same id — dnd-kit then resolves the id to the
 * wrong (overlay) rect and dropping quietly breaks. Keeping the hook out of the
 * shared component makes that impossible rather than merely avoided.
 */
export function JobCard({
  job,
  overlay = false,
  dragHandle = true,
  nodeRef,
  bodyProps,
  handleRef,
  handleProps,
}: {
  job: BoardJob;
  /** This is the floating copy under the pointer. */
  overlay?: boolean;
  /**
   * The mobile lane (Spec 29 §2.1) has nowhere to drag a card *to* — the move
   * path there is the ⋮ menu below, same as every other layout — so the grip
   * is omitted entirely rather than rendered inert, which is also what lets a
   * test assert "no drag handle" instead of "a disabled one".
   */
  dragHandle?: boolean;
  /** The draggable node itself (the whole card). */
  nodeRef?: (node: HTMLElement | null) => void;
  /** Pointer listeners — on the card body, so it can be grabbed anywhere. */
  bodyProps?: Record<string, unknown>;
  /** The keyboard activator: ref + ARIA attributes for the grip button. */
  handleRef?: (node: HTMLElement | null) => void;
  handleProps?: Record<string, unknown>;
}) {
  const { openDetail, move, remove, archive, restore, now, timeZone } = useBoard();
  const locale = useLocale();
  const tCard = useTranslations('board.card');
  const tStatus = useTranslations('board.status');
  const tWork = useTranslations('job.workMode');
  const tContract = useTranslations('job.contractType');
  const tSeniority = useTranslations('job.seniority');
  const tJob = useTranslations('job');
  const tNextAction = useTranslations('job.nextAction');

  const archived = isArchived(job);
  const kind = nextActionKind(job.status);
  const days =
    kind && job.next_action_at ? daysUntilNextAction(job.next_action_at, now, timeZone) : null;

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
      ref={nodeRef}
      {...bodyProps}
      onClick={() => openDetail(job.id)}
      className={cn(
        'cursor-grab gap-2 p-3 active:cursor-grabbing',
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
        <CardAction className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
          {/*
            A real handle, not `role="button"` on the card. dnd-kit's `attributes`
            put a role and a tabindex on whatever they are spread onto, and this
            card contains a title button and a menu — an interactive element
            wrapping focusable ones is an axe `nested-interactive` violation, the
            same one Phase 6 fixed. Keeping the ARIA on a dedicated grip keeps
            keyboard dragging *and* a clean tree; the body still carries the
            pointer listeners, so the card can be grabbed anywhere.
          */}
          {dragHandle ? (
            <Button
              ref={handleRef}
              variant="ghost"
              size="icon-sm"
              aria-label={tCard('dragHandle')}
              className="cursor-grab text-muted-foreground active:cursor-grabbing"
              {...(handleProps ?? {})}
            >
              <GripVerticalIcon />
            </Button>
          ) : null}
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
                {/*
                  A real anchor, not `window.open` in a click handler: a
                  navigation rendered as a button loses middle-click, ⌘/Ctrl-click,
                  "open in new tab" and the status-bar preview of where it goes —
                  and this one leaves the app for a third-party posting, which is
                  exactly when a user wants to see the destination first.
                  `job.url` is scheme-checked at the Zod boundary (`types/job.ts`),
                  so `javascript:` never reaches an `href`.
                */}
                {job.url ? (
                  <DropdownMenuItem
                    render={
                      <a href={job.url} target="_blank" rel="noopener noreferrer">
                        {tCard('openOriginal')}
                      </a>
                    }
                  />
                ) : null}
                <DropdownMenuItem
                  onClick={() => (archived ? restore(job.id) : archive(job.id))}
                >
                  {archived ? tCard('restore') : tCard('archive')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onClick={() => remove(job.id)}>
                  {tCard('delete')}
                </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-1.5 p-0">
        <GhostBadge
          score={job.ghost_score}
          band={ghostBand(job.ghost_score)}
          assessed={job.source !== 'manual'}
        />
        {/*
          Two different ghosts, side by side (Spec 10 §3): the badge above scores
          whether the POSTING is fake, this one whether the APPLICATION has gone
          unanswered. They share colour semantics and nothing else.
        */}
        <SilenceBadge job={job} />
        {/*
          A third marker, and pointedly not a third *risk* marker: this one is
          neutral (Spec 18 §4). The two above score the posting and the
          application; this one only says the board has the same job twice.
        */}
        <DuplicateBadge job={job} />
        {kind && job.next_action_at && days !== null ? (
          <Badge variant="outline" className={cn(isOverdue(days) && 'font-semibold')}>
            {tNextAction(`kind.${kind}`)}
            {': '}
            {days === 0
              ? tNextAction('today')
              : days === 1
                ? tNextAction('tomorrow')
                : isOverdue(days)
                  ? tNextAction('overdueDays', { days: Math.abs(days) })
                  : tNextAction('inDays', { days })}
          </Badge>
        ) : null}
        {job.seniority ?<Badge variant="outline">{tSeniority(job.seniority)}</Badge> : null}
        {job.work_mode ? <Badge variant="outline">{tWork(job.work_mode)}</Badge> : null}
        {job.contract_type ? <Badge variant="outline">{tContract(job.contract_type)}</Badge> : null}
        {salary ? <span className="text-xs text-muted-foreground">{salary}</span> : null}
      </CardContent>
    </Card>
  );
}

/**
 * The board's draggable card. Plain `useDraggable` — nothing sorts during a drag
 * (Spec 04 §3.4: drops always land at the end of a column), so the sortable
 * machinery is gone. The board removes this card from its column while it is in
 * the air, so no transform is applied here either; the `DragOverlay` carries the
 * visuals.
 */
export function DraggableJobCard({ job }: { job: BoardJob }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef } = useDraggable({ id: job.id });

  return (
    <JobCard
      job={job}
      nodeRef={setNodeRef}
      // Pointer listeners on the body so the whole card is grabbable, but the
      // ARIA that makes it a control lives only on the grip (see JobCard).
      bodyProps={listeners}
      handleRef={setActivatorNodeRef}
      handleProps={{ ...attributes, ...listeners }}
    />
  );
}

/**
 * The mobile lane's card (Spec 29 §2.1): no `useDraggable`, so it never
 * registers a draggable id with dnd-kit — the desktop columns are unmounted
 * in this layout, but a card that *did* register here would revive the exact
 * "two registrations under one id" defect the split between `JobCard` and
 * `DraggableJobCard` exists to prevent. The move path is the ⋮ menu only.
 */
export function StaticJobCard({ job }: { job: BoardJob }) {
  return <JobCard job={job} dragHandle={false} />;
}
