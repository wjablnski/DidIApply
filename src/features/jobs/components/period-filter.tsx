'use client';

import { useState, type ComponentProps } from 'react';
import { CalendarIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { enUS, pl } from 'react-day-picker/locale';
import type { Locale } from 'react-day-picker';

import {
  calendarDayLabel,
  dateToDayKey,
  dayKeyToDate,
  dayLabel,
  historySpan,
  samePeriod,
  withEnd,
  withStart,
  type DayKey,
} from '@/features/jobs/lib/period';
import { Button } from '@/components/ui/button';
import { Calendar, CalendarDayButton } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useJobs, useNow, usePeriod, usePeriodJobs, useTimeZone } from './board-context';

type Bound = 'from' | 'to';

/**
 * The dark-theme hover on a calendar day, composed here so the shadcn
 * primitive stays pristine. Its default is `hover:bg-muted/50` (barely visible
 * on the popover) plus `hover:text-foreground`, which also turned the selected
 * day's dark number light on cobalt and made it unreadable. Instead:
 *
 * - an ordinary day gets a cobalt tint, so the day under the pointer is
 *   obvious;
 * - the selected day stays full cobalt with its dark number. A translucent
 *   cobalt here (it was `/85`) mixes with the dark popover and drops the
 *   number to 3.4:1, under AA. The selected rules carry more attribute
 *   selectors, so they win over the ordinary-day hover on the same element.
 */
const DAY_HOVER = cn(
  'dark:hover:bg-primary/35 dark:hover:text-foreground',
  'dark:data-[selected-single=true]:hover:bg-primary dark:data-[selected-single=true]:hover:text-primary-foreground',
);

/** One day-button component per locale, created once: a component defined in render would remount every day on each render. */
function dayButtonFor(locale: Partial<Locale>) {
  return function DayButton(props: ComponentProps<typeof CalendarDayButton>) {
    return (
      <CalendarDayButton {...props} locale={locale} className={cn(DAY_HOVER, props.className)} />
    );
  };
}

const DAY_BUTTONS = { pl: dayButtonFor(pl), en: dayButtonFor(enUS) };

/**
 * The period bar above the tabs (Spec 34 §2.2). One control drives the board
 * and analytics, so the two never show different dates.
 *
 * "This month" and "All" are one click. *From* and *To* are two independent
 * shadcn calendars, each in its own popover: picking one day changes only that
 * bound. The other bound moves only on a conflict (a start after the end, or an
 * end before the start), and then it moves to the day just picked, so the
 * user's pick is never overridden (`withStart` / `withEnd`).
 *
 * A line under the controls says how many jobs the period shows, because saved
 * jobs are always visible and a board that looks full can still be hiding most
 * of its applications.
 */
export function PeriodFilter() {
  const t = useTranslations('dashboard.period');
  const locale = useLocale();
  const { period, defaultPeriod, setPeriod } = usePeriod();
  const allJobs = useJobs();
  const shown = usePeriodJobs().length;
  const now = useNow();
  const timeZone = useTimeZone();
  const [open, setOpen] = useState<Bound | null>(null);

  // Nothing to narrow on a brand-new board: the first-run screen stays clean
  // (Spec 26 §3.2).
  if (allJobs.length === 0) return null;

  // In "all" mode the pickers show the whole history, so neither reads empty
  // and narrowing starts from everything.
  const bounds = period.kind === 'range' ? period : historySpan(allJobs, now, timeZone);
  const isThisMonth = samePeriod(period, defaultPeriod);
  const isAll = period.kind === 'all';
  const isCustom = !isThisMonth && !isAll;
  const calendarLocale = locale === 'pl' ? pl : enUS;

  const pick = (bound: Bound, day: Date | undefined) => {
    // Clicking the selected day again deselects it in single mode; keep it.
    if (day) {
      const key = dateToDayKey(day);
      setPeriod(bound === 'from' ? withStart(bounds, key) : withEnd(bounds, key));
    }
    setOpen(null);
  };

  const picker = (bound: Bound, value: DayKey) => (
    <div className="flex items-center gap-1.5">
      <span className="text-sm text-muted-foreground" aria-hidden>
        {t(bound)}
      </span>
      <Popover open={open === bound} onOpenChange={(next) => setOpen(next ? bound : null)}>
        <PopoverTrigger
          render={
            <Button
              size="sm"
              variant={isCustom ? 'secondary' : 'outline'}
              aria-label={t(bound === 'from' ? 'fromLabel' : 'toLabel', {
                date: dayLabel(value, locale),
              })}
              className="font-mono tabular-nums"
            >
              <CalendarIcon aria-hidden />
              {dayLabel(value, locale)}
            </Button>
          }
        />
        <PopoverContent align="start" className="w-auto">
          <Calendar
            mode="single"
            selected={dayKeyToDate(value)}
            onSelect={(day) => pick(bound, day)}
            defaultMonth={dayKeyToDate(value)}
            captionLayout="dropdown"
            locale={calendarLocale}
            labels={{
              labelDayButton: (date, modifiers) =>
                calendarDayLabel(date, locale, modifiers, {
                  today: t('dayToday'),
                  selected: t('daySelected'),
                }),
            }}
            components={{ DayButton: locale === 'pl' ? DAY_BUTTONS.pl : DAY_BUTTONS.en }}
            // The other bound, for orientation: days outside the range are
            // still pickable, the other bound just follows.
            modifiers={{ range: { from: dayKeyToDate(bounds.from), to: dayKeyToDate(bounds.to) } }}
            modifiersClassNames={{ range: 'bg-muted rounded-(--cell-radius)' }}
          />
        </PopoverContent>
      </Popover>
    </div>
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
        {picker('from', bounds.from)}
        {picker('to', bounds.to)}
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
