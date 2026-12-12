'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';

import {
  historySpan,
  isDayKey,
  rangePeriod,
  samePeriod,
  type DayKey,
} from '@/features/jobs/lib/period';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useJobs, useNow, usePeriod, usePeriodJobs, useTimeZone } from './board-context';

/**
 * The period bar above the tabs (Spec 34 §2.2). One control drives the board
 * and analytics, so the two never show different dates.
 *
 * "This month" and "All" are one click; the two date pickers pick any from–to
 * range of days. They are native `<input type="date">`: the browser's own
 * calendar, keyboard-operable and localized, with no date-picker dependency.
 * Picking bounds in the wrong order is not an error: `rangePeriod` puts them in
 * order. A line under the controls says how many jobs the period shows,
 * because saved jobs are always visible and a board that looks full can still
 * be hiding most of its applications.
 */
export function PeriodFilter() {
  const t = useTranslations('dashboard.period');
  const { period, defaultPeriod, setPeriod } = usePeriod();
  const allJobs = useJobs();
  const shown = usePeriodJobs().length;
  const now = useNow();
  const timeZone = useTimeZone();
  const fromId = useId();
  const toId = useId();

  // Nothing to narrow on a brand-new board: the first-run screen stays clean
  // (Spec 26 §3.2).
  if (allJobs.length === 0) return null;

  // In "all" mode the pickers show the whole history, so narrowing starts
  // from it rather than from two empty fields.
  const bounds = period.kind === 'range' ? period : historySpan(allJobs, now, timeZone);
  const isThisMonth = samePeriod(period, defaultPeriod);
  const isAll = period.kind === 'all';

  // A cleared or half-typed field reports '' (or an invalid day): ignore it
  // rather than snapping the board to some other period mid-edit.
  const pick = (value: string, other: DayKey) => {
    if (isDayKey(value)) setPeriod(rangePeriod(value, other));
  };

  return (
    <section aria-label={t('label')} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={isThisMonth ? 'secondary' : 'outline'}
          aria-pressed={isThisMonth}
          onClick={() => setPeriod(defaultPeriod)}
        >
          {t('thisMonth')}
        </Button>
        <Button
          size="sm"
          variant={isAll ? 'secondary' : 'outline'}
          aria-pressed={isAll}
          onClick={() => setPeriod({ kind: 'all' })}
        >
          {t('all')}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={fromId} className="text-sm text-muted-foreground">
            {t('from')}
          </Label>
          <Input
            id={fromId}
            type="date"
            value={bounds.from}
            onChange={(event) => pick(event.target.value, bounds.to)}
            className="h-8 w-40 font-mono tabular-nums dark:[color-scheme:dark]"
          />
          <Label htmlFor={toId} className="text-sm text-muted-foreground">
            {t('to')}
          </Label>
          <Input
            id={toId}
            type="date"
            value={bounds.to}
            onChange={(event) => pick(event.target.value, bounds.from)}
            className="h-8 w-40 font-mono tabular-nums dark:[color-scheme:dark]"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {t.rich('showing', {
          shown,
          total: allJobs.length,
          num: (chunks) => <span className="font-mono tabular-nums">{chunks}</span>,
        })}
      </p>
    </section>
  );
}
