'use client';

import { useState } from 'react';
import { CalendarIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { enUS, pl } from 'react-day-picker/locale';

import {
  dateToDayKey,
  dayKeyToDate,
  dayLabel,
  historySpan,
  rangePeriod,
  samePeriod,
  type DayKey,
} from '@/features/jobs/lib/period';
import { useIsDesktop } from '@/features/jobs/lib/breakpoint';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useJobs, useNow, usePeriod, usePeriodJobs, useTimeZone } from './board-context';

/**
 * The period bar above the tabs (Spec 34 §2.2). One control drives the board
 * and analytics, so the two never show different dates.
 *
 * "This month" and "All" are one click. The date-range button opens the
 * shadcn calendar in a popover: the **first click picks the start, the second
 * the end**, in either order (`rangePeriod` sorts them), and the period
 * applies on the second click. Until then the board keeps its current period,
 * so a half-picked range never empties it. A line under the controls says how
 * many jobs the period shows, because saved jobs are always visible and a
 * board that looks full can still be hiding most of its applications.
 */
export function PeriodFilter() {
  const t = useTranslations('dashboard.period');
  const locale = useLocale();
  const { period, defaultPeriod, setPeriod } = usePeriod();
  const allJobs = useJobs();
  const shown = usePeriodJobs().length;
  const now = useNow();
  const timeZone = useTimeZone();
  // Two months side by side on desktop; one on a phone, where two overflow.
  const isDesktop = useIsDesktop();
  const [open, setOpen] = useState(false);
  /** The start picked by the first click, while the end is still to come. */
  const [pendingStart, setPendingStart] = useState<DayKey | null>(null);

  // Nothing to narrow on a brand-new board: the first-run screen stays clean
  // (Spec 26 §3.2).
  if (allJobs.length === 0) return null;

  // In "all" mode the button shows the whole history, so it never reads empty.
  const bounds = period.kind === 'range' ? period : historySpan(allJobs, now, timeZone);
  const isThisMonth = samePeriod(period, defaultPeriod);
  const isAll = period.kind === 'all';
  const rangeLabel = `${dayLabel(bounds.from, locale)} – ${dayLabel(bounds.to, locale)}`;

  const selected = pendingStart
    ? { from: dayKeyToDate(pendingStart), to: undefined }
    : { from: dayKeyToDate(bounds.from), to: dayKeyToDate(bounds.to) };

  const pickDay = (day: Date) => {
    const key = dateToDayKey(day);
    if (pendingStart === null) {
      setPendingStart(key);
      return;
    }
    setPeriod(rangePeriod(pendingStart, key));
    setPendingStart(null);
    setOpen(false);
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
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            // Closing mid-pick abandons the half-picked range.
            if (!next) setPendingStart(null);
          }}
        >
          <PopoverTrigger
            render={
              <Button
                size="sm"
                variant={!isThisMonth && !isAll ? 'secondary' : 'outline'}
                aria-label={t('rangeLabel', { range: rangeLabel })}
                className="font-mono tabular-nums"
              >
                <CalendarIcon aria-hidden />
                {rangeLabel}
              </Button>
            }
          />
          <PopoverContent align="start" className="w-auto">
            <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
              {pendingStart === null ? t('pickStart') : t('pickEnd')}
            </p>
            <Calendar
              mode="range"
              selected={selected}
              // The library's own range arithmetic is bypassed: two clicks
              // always mean start and end, whatever was selected before.
              onSelect={(_range, day) => pickDay(day)}
              defaultMonth={dayKeyToDate(pendingStart ?? bounds.from)}
              numberOfMonths={isDesktop ? 2 : 1}
              captionLayout="dropdown"
              locale={locale === 'pl' ? pl : enUS}
            />
          </PopoverContent>
        </Popover>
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
