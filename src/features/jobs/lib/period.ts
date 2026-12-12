/**
 * The period the board and analytics are looking at (Spec 34 §2).
 *
 * By default the dashboard shows **this month's applications**: a board that
 * has collected six months of jobs answers "what did I apply to?" with all of
 * them at once, which is no answer. The user can pick any from–to range of
 * days with a date picker, or show everything.
 *
 * Two rules decide what "in the period" means:
 *
 * 1. **The key is `applied_at`**, the moment the user applied, not when the
 *    card was created. A job captured in November and applied to in December is
 *    a December application.
 * 2. **A job never applied to is always visible.** A saved posting is a to-do,
 *    not history; hiding it because it was saved last month would lose exactly
 *    the jobs the user still has to act on.
 *
 * Days are the **viewer's** days (Spec 24 §2): an application at 23:30 on
 * 31 January in Warsaw is a 31 January application there, though it is
 * already 1 February in UTC. That is why everything here takes a time zone
 * and goes through `dayKey`.
 *
 * The period lives in the URL, so it is **untrusted input**: `resolvePeriod`
 * narrows anything to a valid period and never throws, the same posture as
 * `resolveBoardTab` and `resolveTimeZone`.
 */
import { dayKey } from '@/lib/timezone';
import type { BoardJob } from '@/types/job';

/**
 * A calendar day, `YYYY-MM-DD`: the format `dayKey` produces and
 * `<input type="date">` reads and writes. Plain string comparison orders it.
 */
export type DayKey = string;

export type Period = { kind: 'all' } | { kind: 'range'; from: DayKey; to: DayKey };

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Is `value` a real calendar day? The shape alone would accept `2026-02-31`,
 * so the parts are round-tripped through a UTC date.
 */
export function isDayKey(value: unknown): value is DayKey {
  if (typeof value !== 'string') return false;
  const match = DAY_KEY.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** The default: the viewer's current month, from its 1st to its last day. */
export function currentMonthPeriod(now: number, timeZone: string): Period {
  const today = dayKey(now, timeZone);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  // Day 0 of the next month is the last day of this one.
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = today.slice(0, 8);
  return {
    kind: 'range',
    from: `${prefix}01`,
    to: `${prefix}${String(lastDay).padStart(2, '0')}`,
  };
}

export function samePeriod(a: Period, b: Period): boolean {
  if (a.kind === 'all' || b.kind === 'all') return a.kind === b.kind;
  return a.from === b.from && a.to === b.to;
}

/** A range from two picked bounds, in order whichever way they were picked. */
export function rangePeriod(a: DayKey, b: DayKey): Period {
  return a <= b ? { kind: 'range', from: a, to: b } : { kind: 'range', from: b, to: a };
}

function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Narrow untrusted query-string values to a period. **Never throws.**
 *
 * - `?period=all` → everything.
 * - `?from=YYYY-MM-DD&to=YYYY-MM-DD` → that range; reversed bounds are swapped
 *   rather than rejected (the user meant the same days either way).
 * - Only one valid bound → a one-day range at that bound.
 * - Anything else → the viewer's current month.
 */
export function resolvePeriod(
  params: { period?: unknown; from?: unknown; to?: unknown },
  now: number,
  timeZone: string,
): Period {
  if (first(params.period) === 'all') return { kind: 'all' };

  const from = first(params.from);
  const to = first(params.to);
  const validFrom = isDayKey(from) ? from : null;
  const validTo = isDayKey(to) ? to : null;

  if (validFrom && validTo) return rangePeriod(validFrom, validTo);
  const single = validFrom ?? validTo;
  if (single) return { kind: 'range', from: single, to: single };

  return currentMonthPeriod(now, timeZone);
}

/**
 * The URL that represents `period`, keeping every other parameter and the
 * fragment (`?job=` and `?tab=` must survive a period change).
 *
 * The **default period drops the parameters entirely**, like `boardTabUrl`
 * does for the default tab: the canonical dashboard URL is the bare one.
 */
export function periodUrl(current: string, period: Period, defaultPeriod: Period): string {
  const url = new URL(current, 'http://localhost');
  url.searchParams.delete('period');
  url.searchParams.delete('from');
  url.searchParams.delete('to');
  if (!samePeriod(period, defaultPeriod)) {
    if (period.kind === 'all') {
      url.searchParams.set('period', 'all');
    } else {
      url.searchParams.set('from', period.from);
      url.searchParams.set('to', period.to);
    }
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Is this job visible in `period`? Jobs never applied to always are. */
export function inPeriod(
  job: Pick<BoardJob, 'applied_at'>,
  period: Period,
  timeZone: string,
): boolean {
  if (period.kind === 'all' || job.applied_at == null) return true;
  const day = dayKey(job.applied_at, timeZone);
  return day >= period.from && day <= period.to;
}

/** `jobs` narrowed to `period`. Returns the same array when nothing is filtered. */
export function filterByPeriod<T extends Pick<BoardJob, 'applied_at'>>(
  jobs: T[],
  period: Period,
  timeZone: string,
): T[] {
  if (period.kind === 'all') return jobs;
  return jobs.filter((job) => inPeriod(job, period, timeZone));
}

/**
 * The dates the pickers show when everything is shown: the earliest
 * application day to today, so narrowing starts from the whole history rather
 * than from two empty fields. With no applications both are today.
 */
export function historySpan(
  jobs: Pick<BoardJob, 'applied_at'>[],
  now: number,
  timeZone: string,
): { from: DayKey; to: DayKey } {
  const today = dayKey(now, timeZone);
  let earliest = today;
  for (const job of jobs) {
    if (job.applied_at == null) continue;
    const day = dayKey(job.applied_at, timeZone);
    if (day < earliest) earliest = day;
  }
  return { from: earliest, to: today };
}

/**
 * A day key as the calendar wants it: a local-midnight `Date`. The picker
 * deals in calendar days, not instants, so the browser's own zone is the right
 * one here: it only has to round-trip through `dateToDayKey`.
 */
export function dayKeyToDate(key: DayKey): Date {
  return new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));
}

/** The day key of a date the calendar picked (its local calendar day). */
export function dateToDayKey(date: Date): DayKey {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * A day's display form in `locale` ("1 gru 2026", "Dec 1, 2026"). Formatted in
 * UTC from a UTC date, so the server and the browser produce the same string
 * whatever the host's zone is.
 */
export function dayLabel(key: DayKey, locale: string): string {
  const date = Date.UTC(
    Number(key.slice(0, 4)),
    Number(key.slice(5, 7)) - 1,
    Number(key.slice(8, 10)),
  );
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * The accessible name of one day in the period calendar. react-day-picker's
 * default is date-fns `PPPP`, which in English reads "November 29th": the
 * visible "29" is then not a word of the name, which fails WCAG 2.5.3 (Label in
 * Name) for every day. `Intl` writes the bare number in both locales. `date` is
 * a local-midnight `Date` from the calendar, so no time zone is applied.
 */
export function calendarDayLabel(
  date: Date,
  locale: string,
  state: { today?: boolean; selected?: boolean },
  words: { today: string; selected: string },
): string {
  const label = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return [state.today ? words.today : null, label, state.selected ? words.selected : null]
    .filter(Boolean)
    .join(', ');
}

/**
 * A new start day, keeping the end unless the two now conflict: a start after
 * the end pulls the end along to it, so the picked start is never overridden.
 */
export function withStart(bounds: { from: DayKey; to: DayKey }, from: DayKey): Period {
  return { kind: 'range', from, to: from > bounds.to ? from : bounds.to };
}

/**
 * A new end day, keeping the start unless the two now conflict: an end before
 * the start pulls the start back to it, so the picked end is never overridden.
 */
export function withEnd(bounds: { from: DayKey; to: DayKey }, to: DayKey): Period {
  return { kind: 'range', from: to < bounds.from ? to : bounds.from, to };
}
