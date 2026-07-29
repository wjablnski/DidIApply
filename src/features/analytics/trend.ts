/**
 * Trend & projection over a selectable range (Spec 24 §3.7).
 *
 * §3.2's fourteen-day series answers *what did the last fortnight look like* and
 * refuses every other question — it cannot say whether a slow month is a slump or
 * the shape of the whole search, and it cannot say where the current pace points.
 * This module adds the range, the fitted line and a short continuation of it.
 *
 * The rules that make it honest, all of them enforced here rather than in the
 * component that draws the result:
 *
 *   1. **The trailing bucket never votes on the slope.** A week that is one day
 *      old always reads as a collapse, and a line fitted through it forecasts
 *      zero. It is still drawn — it is real data — it just does not get a vote.
 *   2. **No line at all below `MIN_TREND_BUCKETS` complete buckets or
 *      `MIN_SAMPLE.pace` applications**, which is the bar Phase 18 already uses
 *      before it will quote a weekly pace. Below it `withheld` says which bar was
 *      missed, so the surface can state a reason rather than draw a flat line the
 *      user would read as "no change".
 *   3. **Responses are drawn, never fitted.** Projecting other people's replies
 *      from six weeks of one job search would be inventing a fact about them.
 *   4. **The projection is clamped at zero** — a negative number of applications
 *      is not a forecast, it is an artefact of extending a straight line.
 *
 * Pure and `now`-injected like `momentum.ts`, so it is fully testable and cannot
 * become a hydration mismatch.
 */

import { dayKey, shiftDayKey } from '@/lib/timezone';
import { MIN_SAMPLE, type AppRecord } from './time-stats';

/** Selectable ranges (Spec 24 §3.7). `all` starts at the earliest application. */
export const TREND_RANGES = ['7d', '30d', '90d', '365d', 'all'] as const;
export type TrendRange = (typeof TREND_RANGES)[number];

/** Opening range: long enough to have a slope, short enough to be about now. */
export const DEFAULT_TREND_RANGE: TrendRange = '30d';

/** Complete buckets required before a line is fitted. Two points fit anything. */
export const MIN_TREND_BUCKETS = 4;

/** How far the fitted line is extended past today. */
export const PROJECTION_BUCKETS = 3;

/** Days each fixed range covers, inclusive of today. */
const RANGE_DAYS: Record<Exclude<TrendRange, 'all'>, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '365d': 365,
};

/** Span above which daily points become a noise band, and then a year of weeks. */
const DAY_MAX_SPAN = 31;
const WEEK_MAX_SPAN = 180;

export type TrendBucket = 'day' | 'week' | 'month';

export interface TrendPoint {
  /** Bucket identity: `YYYY-MM-DD` (day, or a week's first day) or `YYYY-MM`. */
  key: string;
  /** Short, locale-independent axis label. */
  label: string;
  /** `null` on future points, so the solid line stops at today. */
  applications: number | null;
  responses: number | null;
  /** The fitted line over history; `null` when no fit was made. */
  trend: number | null;
  /** The continuation. The last history point carries it too, so the dashed
   *  line joins the solid one instead of floating a bucket to the right. */
  projected: number | null;
  future: boolean;
}

export interface TrendSeries {
  range: TrendRange;
  bucket: TrendBucket;
  points: TrendPoint[];
  fit: { slope: number; intercept: number } | null;
  /** Why no line was drawn: too few complete buckets, or too few applications. */
  withheld: 'buckets' | 'sample' | null;
  totals: { applications: number; responses: number };
}

/**
 * The axis tick for a bucket label — the part of it that actually *changes*.
 *
 * Labels are `MM-DD` (day and week buckets) or `YYYY-MM` (months). Five and
 * seven characters do not fit thirty and twenty-four times across a card, so
 * recharts silently dropped most of the ticks and the axis read as an arbitrary
 * handful of dates rather than as a month of days. Shortening to the varying
 * part — the day number, or the month number — is narrow enough that every
 * bucket gets a tick, and the month (or year) it belongs to is still visible on
 * the bucket where it turns over: the 1st of a month keeps `MM-DD`, January
 * keeps `YYYY-MM`. Nothing is lost, because the tooltip and the `sr-only` table
 * carry the full key either way.
 */
export function axisTick(label: string): string {
  // `YYYY-MM` — a month bucket.
  if (label.length === 7) {
    const month = label.slice(5);
    return month === '01' ? label : String(Number(month));
  }
  // `MM-DD` — a day or a week bucket.
  if (label.length === 5) {
    const day = label.slice(3);
    return day === '01' ? label : String(Number(day));
  }
  return label;
}

/** Whole days between two day keys (`a` later than `b` ⇒ positive). */
function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** `YYYY-MM` plus `offset` months, on the key itself (no instant arithmetic). */
function shiftMonthKey(key: string, offset: number): string {
  const [year, month] = key.split('-').map(Number);
  const total = year * 12 + (month - 1) + offset;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

function monthsBetween(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (ay - by) * 12 + (am - bm);
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** The day a response arrived (`appliedAt + responseDays`), or `''` if none. */
function responseDay(record: AppRecord, timeZone: string): string {
  if (record.outcome !== 'responded' || record.responseDays === null) return '';
  return dayKey(Date.parse(record.appliedAt) + record.responseDays * 86_400_000, timeZone);
}

/** The first day of the range, given the records (`all` reads them). */
function startKeyFor(
  range: TrendRange,
  records: ReadonlyArray<AppRecord>,
  today: string,
  timeZone: string,
): string {
  if (range !== 'all') return shiftDayKey(today, RANGE_DAYS[range] - 1);
  let earliest = '';
  for (const record of records) {
    const key = dayKey(record.appliedAt, timeZone);
    if (key !== '' && (earliest === '' || key < earliest)) earliest = key;
  }
  // No applications at all: fall back to the default window rather than to an
  // empty range, so the card still shows the shape of the last month of nothing.
  if (earliest === '' || earliest > today) return shiftDayKey(today, RANGE_DAYS['30d'] - 1);
  return earliest;
}

function bucketFor(spanDays: number): TrendBucket {
  if (spanDays <= DAY_MAX_SPAN) return 'day';
  if (spanDays <= WEEK_MAX_SPAN) return 'week';
  return 'month';
}

interface Skeleton {
  keys: string[];
  labels: string[];
  /** Bucket index for a day key, or `-1` when it falls outside the range. */
  indexOf: (day: string) => number;
  futureKeys: string[];
  futureLabels: string[];
}

function skeleton(bucket: TrendBucket, startKey: string, today: string): Skeleton {
  const span = daysBetween(today, startKey) + 1;

  if (bucket === 'day') {
    const keys = Array.from({ length: span }, (_, i) => shiftDayKey(today, span - 1 - i));
    return {
      keys,
      labels: keys.map((k) => k.slice(5)),
      indexOf: (day) => {
        const back = daysBetween(today, day);
        return back < 0 || back > span - 1 ? -1 : span - 1 - back;
      },
      futureKeys: Array.from({ length: PROJECTION_BUCKETS }, (_, i) => shiftDayKey(today, -(i + 1))),
      futureLabels: Array.from({ length: PROJECTION_BUCKETS }, (_, i) =>
        shiftDayKey(today, -(i + 1)).slice(5),
      ),
    };
  }

  if (bucket === 'week') {
    // Aligned backwards from the range end, not to an ISO Monday: the rightmost
    // bucket has to be the week the user is living in, and a locale week-start
    // would make it one day wide every Tuesday.
    const weeks = Math.ceil(span / 7);
    const startOf = (fromEnd: number): string => shiftDayKey(today, fromEnd * 7 + 6);
    const keys = Array.from({ length: weeks }, (_, i) => startOf(weeks - 1 - i));
    return {
      keys,
      labels: keys.map((k) => k.slice(5)),
      indexOf: (day) => {
        const back = daysBetween(today, day);
        if (back < 0) return -1;
        const index = weeks - 1 - Math.floor(back / 7);
        return index < 0 ? -1 : index;
      },
      futureKeys: Array.from({ length: PROJECTION_BUCKETS }, (_, i) =>
        shiftDayKey(today, -(7 * (i + 1) - 6)),
      ),
      futureLabels: Array.from({ length: PROJECTION_BUCKETS }, (_, i) =>
        shiftDayKey(today, -(7 * (i + 1) - 6)).slice(5),
      ),
    };
  }

  const startMonth = startKey.slice(0, 7);
  const endMonth = today.slice(0, 7);
  const months = monthsBetween(endMonth, startMonth) + 1;
  const keys = Array.from({ length: months }, (_, i) => shiftMonthKey(startMonth, i));
  return {
    keys,
    labels: keys,
    indexOf: (day) => {
      const index = monthsBetween(day.slice(0, 7), startMonth);
      return index < 0 || index > months - 1 ? -1 : index;
    },
    futureKeys: Array.from({ length: PROJECTION_BUCKETS }, (_, i) => shiftMonthKey(endMonth, i + 1)),
    futureLabels: Array.from({ length: PROJECTION_BUCKETS }, (_, i) =>
      shiftMonthKey(endMonth, i + 1),
    ),
  };
}

/**
 * Applications and responses bucketed over `range`, with a fitted trend and a
 * short projection (Spec 24 §3.7).
 */
export function trendSeries(
  records: ReadonlyArray<AppRecord>,
  now: number,
  timeZone: string,
  range: TrendRange = DEFAULT_TREND_RANGE,
): TrendSeries {
  const today = dayKey(now, timeZone);
  const startKey = startKeyFor(range, records, today, timeZone);
  const spanDays = daysBetween(today, startKey) + 1;
  const bucket = bucketFor(spanDays);
  const { keys, labels, indexOf, futureKeys, futureLabels } = skeleton(bucket, startKey, today);

  const applications = new Array<number>(keys.length).fill(0);
  const responses = new Array<number>(keys.length).fill(0);

  for (const record of records) {
    const applied = dayKey(record.appliedAt, timeZone);
    if (applied !== '' && applied >= startKey) {
      const index = indexOf(applied);
      if (index >= 0) applications[index] += 1;
    }
    const replied = responseDay(record, timeZone);
    if (replied !== '' && replied >= startKey) {
      const index = indexOf(replied);
      if (index >= 0) responses[index] += 1;
    }
  }

  const totals = {
    applications: applications.reduce((sum, n) => sum + n, 0),
    responses: responses.reduce((sum, n) => sum + n, 0),
  };

  // The trailing bucket is in progress, at every granularity — today is a day
  // that has not finished either.
  const completeCount = Math.max(0, keys.length - 1);
  let withheld: TrendSeries['withheld'] = null;
  if (totals.applications < MIN_SAMPLE.pace) withheld = 'sample';
  else if (completeCount < MIN_TREND_BUCKETS) withheld = 'buckets';

  let fit: TrendSeries['fit'] = null;
  if (withheld === null) {
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    for (let i = 0; i < completeCount; i += 1) {
      sumX += i;
      sumY += applications[i];
      sumXY += i * applications[i];
      sumXX += i * i;
    }
    const denominator = completeCount * sumXX - sumX * sumX;
    const slope = denominator === 0 ? 0 : (completeCount * sumXY - sumX * sumY) / denominator;
    const intercept = (sumY - slope * sumX) / completeCount;
    fit = { slope, intercept };
  }

  const at = (index: number): number | null =>
    fit === null ? null : round1(Math.max(0, fit.intercept + fit.slope * index));

  const points: TrendPoint[] = keys.map((key, index) => ({
    key,
    label: labels[index],
    applications: applications[index],
    responses: responses[index],
    trend: at(index),
    // The last history point carries the projection too, so the dashed line
    // starts where the solid one ends instead of a bucket to the right.
    projected: index === keys.length - 1 ? at(index) : null,
    future: false,
  }));

  if (fit !== null) {
    futureKeys.forEach((key, i) => {
      points.push({
        key,
        label: futureLabels[i],
        applications: null,
        responses: null,
        trend: null,
        projected: at(keys.length + i),
        future: true,
      });
    });
  }

  return { range, bucket, points, fit, withheld, totals };
}
