/**
 * Momentum — "what have I actually done" (Spec 24 §3.1–§3.3, items 6.1–6.3).
 *
 * Everything the dashboard measured before this module is about **someone else**:
 * the posting's age, the employer's reply rate, the market. Nothing reflected the
 * user's own effort, which is the one thing they control and the only thing that
 * keeps a job search going through a month of silence.
 *
 * Three rules hold this file together.
 *
 *   1. **An application is the transition into `applied`**, read from the event
 *      log — never `jobs.created_at`, which is when a posting was *captured*.
 *      Saving twelve interesting jobs on a Sunday is not twelve applications, and
 *      a streak built on it would be a lie the product tells the user daily. So
 *      every figure here is computed from `applicationRecords()` (§3.0): one
 *      definition of "an application", shared with Spec 14, never a parallel one.
 *
 *   2. **Days are the viewer's days.** Every bucket is a `dayKey` in an injected
 *      IANA zone (§2). A Polish user applying at 23:00 must see it counted today.
 *
 *   3. **Pure and `now`-injected**, like `time-stats.ts` and `silence.ts` — a
 *      figure that read the clock in render would differ between server and
 *      client, which is a hydration mismatch, and could not be tested.
 */

import { dayKey, shiftDayKey } from '@/lib/timezone';
import type { AppRecord } from './time-stats';

/** The viewer's current calendar day, as a `YYYY-MM-DD` key. */
export function todayKey(now: number, timeZone: string): string {
  return dayKey(now, timeZone);
}

/** How many applications were sent on one calendar day (Spec 24 §3.1, item 6.1). */
export function countAppliedOn(
  records: ReadonlyArray<AppRecord>,
  key: string,
  timeZone: string,
): number {
  if (key === '') return 0;
  let count = 0;
  for (const record of records) {
    if (dayKey(record.appliedAt, timeZone) === key) count += 1;
  }
  return count;
}

export interface StreakSummary {
  /** Consecutive days applied, ending today **or yesterday**. */
  current: number;
  /** The longest such run ever recorded. */
  longest: number;
}

/**
 * The applying streak (Spec 24 §3.3, item 6.3).
 *
 * The one judgement here: **a run that ended yesterday is still current.** A day
 * is not over until it is over, and a counter that resets to 0 at midnight tells
 * a user who applied every day for three weeks that they have a streak of zero
 * for the fourteen hours before they next sit down — punishing them for being
 * asleep. It reads 0 only once a whole day has passed with nothing in it.
 */
export function streak(
  records: ReadonlyArray<AppRecord>,
  now: number,
  timeZone: string,
): StreakSummary {
  const applied = new Set<string>();
  for (const record of records) {
    const key = dayKey(record.appliedAt, timeZone);
    if (key !== '') applied.add(key);
  }
  if (applied.size === 0) return { current: 0, longest: 0 };

  const today = todayKey(now, timeZone);
  const yesterday = shiftDayKey(today, 1);

  let current = 0;
  const anchor = applied.has(today) ? today : applied.has(yesterday) ? yesterday : '';
  if (anchor !== '') {
    let cursor = anchor;
    while (applied.has(cursor)) {
      current += 1;
      cursor = shiftDayKey(cursor, 1);
    }
  }

  // Longest run: sorted keys are calendar-ordered, so a run continues exactly
  // while each key is the day after the previous one.
  const sorted = [...applied].sort();
  let longest = 0;
  let run = 0;
  let previous = '';
  for (const key of sorted) {
    run = previous !== '' && shiftDayKey(key, 1) === previous ? run + 1 : 1;
    if (run > longest) longest = run;
    previous = key;
  }

  return { current, longest };
}

export interface WeeklyProgress {
  /** Applications in the rolling last seven days (today included). */
  applications: number;
  /** The user's target, or `null` when they have not set one. */
  target: number | null;
  /** `applications / target`, **uncapped**; `null` without a target. */
  ratio: number | null;
}

/**
 * Progress against the weekly target (Spec 24 §3.3, item 6.3).
 *
 * The week is **rolling** — the last seven day keys — not calendar. A target
 * measured Monday-to-Sunday reads as failure every Monday morning and as success
 * every Sunday night, which says more about the day of the week than about the
 * user.
 *
 * `target === null` means no target is set, and then **nothing about a target is
 * rendered** (§4): the product does not invent a goal. `ratio` is left uncapped
 * here so exceeding a target is visible as a fact; only the bar clamps it.
 */
export function weeklyProgress(
  records: ReadonlyArray<AppRecord>,
  now: number,
  timeZone: string,
  target: number | null,
): WeeklyProgress {
  const today = todayKey(now, timeZone);
  const week = new Set<string>();
  for (let back = 0; back < 7; back += 1) week.add(shiftDayKey(today, back));

  let applications = 0;
  for (const record of records) {
    if (week.has(dayKey(record.appliedAt, timeZone))) applications += 1;
  }

  return {
    applications,
    target,
    ratio: target === null || target <= 0 ? null : applications / target,
  };
}
