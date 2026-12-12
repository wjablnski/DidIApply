/**
 * The period the board and analytics are looking at (Spec 34 §2).
 *
 * By default the dashboard shows **this month's applications**: a board that
 * has collected six months of jobs answers "what did I apply to?" with all of
 * them at once, which is no answer. The user can widen it to a from–to range
 * of months, or to everything.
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
 * Months are the **viewer's** months (Spec 24 §2): an application at 23:30 on
 * 31 January in Warsaw is a January application, though it is already
 * February in UTC. That is why everything here takes a time zone and goes
 * through `dayKey`.
 *
 * The period lives in the URL, so it is **untrusted input**: `resolvePeriod`
 * narrows anything to a valid period and never throws, the same posture as
 * `resolveBoardTab` and `resolveTimeZone`.
 */
import { dayKey } from '@/lib/timezone';
import type { BoardJob } from '@/types/job';

/** A calendar month, `YYYY-MM`. Ordered correctly by plain string comparison. */
export type MonthKey = string;

export type Period = { kind: 'all' } | { kind: 'range'; from: MonthKey; to: MonthKey };

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * The month selects list at most this many months. Protects against a single
 * bad `applied_at` (say, 1970) producing a dropdown with 600 entries.
 */
export const MAX_MONTH_OPTIONS = 120;

export function isMonthKey(value: unknown): value is MonthKey {
  return typeof value === 'string' && MONTH_KEY.test(value);
}

/** The viewer's calendar month containing `instant`. */
export function monthKey(instant: string | number | Date, timeZone: string): MonthKey {
  return dayKey(instant, timeZone).slice(0, 7);
}

/** The default: the viewer's current month. */
export function currentMonthPeriod(now: number, timeZone: string): Period {
  const month = monthKey(now, timeZone);
  return { kind: 'range', from: month, to: month };
}

export function samePeriod(a: Period, b: Period): boolean {
  if (a.kind === 'all' || b.kind === 'all') return a.kind === b.kind;
  return a.from === b.from && a.to === b.to;
}

function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Narrow untrusted query-string values to a period. **Never throws.**
 *
 * - `?period=all` → everything.
 * - `?from=YYYY-MM&to=YYYY-MM` → that range; reversed bounds are swapped
 *   rather than rejected (the user meant the same months either way).
 * - Only one valid bound → a one-month range at that bound.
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
  const validFrom = isMonthKey(from) ? from : null;
  const validTo = isMonthKey(to) ? to : null;

  if (validFrom && validTo) {
    return validFrom <= validTo
      ? { kind: 'range', from: validFrom, to: validTo }
      : { kind: 'range', from: validTo, to: validFrom };
  }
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
  const month = monthKey(job.applied_at, timeZone);
  return month >= period.from && month <= period.to;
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

/** The month after `key`. */
function nextMonth(key: MonthKey): MonthKey {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, '0')}`;
}

/**
 * The months the from/to selects offer, **newest first**: every month from the
 * earliest application to the current month, plus the bounds of `period` if
 * they fall outside that span (a link to a future month must still show its
 * own selection rather than an empty select). Capped at `MAX_MONTH_OPTIONS`
 * newest months.
 */
export function monthOptions(
  jobs: Pick<BoardJob, 'applied_at'>[],
  period: Period,
  now: number,
  timeZone: string,
): MonthKey[] {
  const current = monthKey(now, timeZone);
  let earliest = current;
  let latest = current;
  for (const job of jobs) {
    if (job.applied_at == null) continue;
    const month = monthKey(job.applied_at, timeZone);
    if (month < earliest) earliest = month;
    if (month > latest) latest = month;
  }
  if (period.kind === 'range') {
    if (period.from < earliest) earliest = period.from;
    if (period.to > latest) latest = period.to;
  }

  const months: MonthKey[] = [];
  for (let key = earliest; key <= latest; key = nextMonth(key)) months.push(key);
  return months.reverse().slice(0, MAX_MONTH_OPTIONS);
}

/**
 * A month's display name in `locale` ("grudzień 2026", "December 2026").
 * Formatted in UTC from a UTC date, so the server and the browser produce the
 * same string whatever the host's zone is.
 */
export function monthLabel(key: MonthKey, locale: string): string {
  const date = Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1);
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** A range from two picked bounds, in order whichever way they were picked. */
export function rangePeriod(a: MonthKey, b: MonthKey): Period {
  return a <= b ? { kind: 'range', from: a, to: b } : { kind: 'range', from: b, to: a };
}
