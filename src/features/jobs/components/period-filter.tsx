'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import {
  monthLabel,
  monthOptions,
  rangePeriod,
  samePeriod,
  type MonthKey,
} from '@/features/jobs/lib/period';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useJobs, useNow, usePeriod, usePeriodJobs, useTimeZone } from './board-context';

/**
 * The period bar above the tabs (Spec 34 §2.2). One control drives the board
 * and analytics, so the two never show different months.
 *
 * "This month" and "All" are one click; the two selects pick a from–to range
 * of months. Picking bounds in the wrong order is not an error: `rangePeriod`
 * puts them in order. A line under the controls says how many jobs the period
 * shows, because saved jobs are always visible and a board that looks full can
 * still be hiding most of its applications.
 */
export function PeriodFilter() {
  const t = useTranslations('dashboard.period');
  const locale = useLocale();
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

  const options = monthOptions(allJobs, period, now, timeZone);
  // In "all" mode the selects show the full span, so narrowing starts from it.
  const from: MonthKey = period.kind === 'range' ? period.from : options[options.length - 1];
  const to: MonthKey = period.kind === 'range' ? period.to : options[0];
  const isThisMonth = samePeriod(period, defaultPeriod);
  const isAll = period.kind === 'all';

  const monthSelect = (id: string, value: MonthKey, onChange: (next: MonthKey) => void) => (
    <Select value={value} onValueChange={(next) => onChange(next as MonthKey)}>
      <SelectTrigger id={id} size="sm" className="w-44">
        {/* Derived label: an empty <SelectValue /> would show the raw `YYYY-MM`. */}
        <SelectValue>{(key: MonthKey) => monthLabel(key, locale)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((key) => (
          <SelectItem key={key} value={key}>
            {monthLabel(key, locale)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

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
          {monthSelect(fromId, from, (next) => setPeriod(rangePeriod(next, to)))}
          <Label htmlFor={toId} className="text-sm text-muted-foreground">
            {t('to')}
          </Label>
          {monthSelect(toId, to, (next) => setPeriod(rangePeriod(from, next)))}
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
