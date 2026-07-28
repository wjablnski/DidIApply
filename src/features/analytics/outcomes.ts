/**
 * Outcomes — "what came back" (Spec 24 §3.4–§3.5, items 6.4–6.5).
 *
 * Two figures the board could not answer, both about *reach* rather than about
 * where cards happen to sit today.
 *
 * Pure and computed from the append-only event log, like everything else in this
 * folder; `applied` comes from `applicationRecords()` so the funnel's first bar
 * is the same number the response rate divides by, always.
 */

import type { JobEvent } from '@/types/timeline';
import type { BoardJob } from '@/types/job';
import { applicationRecords, MIN_SAMPLE, type AppRecord } from './time-stats';

export interface ReachFunnel {
  /** Applications sent (the same denominator Spec 14 uses). */
  applied: number;
  /** Applications that reached an interview **at any point**. */
  interviewed: number;
  /** Applications that reached an offer **at any point**. */
  offered: number;
  /** `interviewed / applied`, or `null` below the minimum sample. */
  toInterview: number | null;
  /** `offered / interviewed`, or `null` below the minimum sample. */
  toOffer: number | null;
}

/**
 * Cumulative reach: how far applications got, ever (Spec 24 §3.4, item 6.4).
 *
 * ## Why not the existing pipeline funnel
 *
 * `pipelineFunnel` counts the **current** lane, which answers a different
 * question and answers this one wrongly: a user who interviewed four times and
 * was turned down each time has four cards in `rejected` and is told they
 * interviewed **zero** times. That is the opposite of the truth, and it is the
 * single most encouraging fact in their history. Reading the event log instead,
 * a job that *passed through* `interviewing` counts as interviewed no matter
 * where it ended up.
 *
 * An offer does **not** have to have passed through `interviewing` — some do not,
 * and requiring it would silently drop the best outcomes a user has.
 */
export function reachFunnel(
  events: ReadonlyArray<JobEvent>,
  jobs: ReadonlyArray<BoardJob>,
): ReachFunnel {
  const records = applicationRecords(events, jobs);
  const isApplication = new Set(records.map((record) => record.jobId));

  const interviewedJobs = new Set<string>();
  const offeredJobs = new Set<string>();
  for (const event of events) {
    if (!isApplication.has(event.job_id)) continue;
    if (event.to_status === 'interviewing') interviewedJobs.add(event.job_id);
    else if (event.to_status === 'offer') offeredJobs.add(event.job_id);
  }

  const applied = records.length;
  const interviewed = interviewedJobs.size;
  const offered = offeredJobs.size;
  const min = MIN_SAMPLE.responseRate;

  return {
    applied,
    interviewed,
    offered,
    toInterview: applied >= min ? interviewed / applied : null,
    toOffer: interviewed >= min ? offered / interviewed : null,
  };
}

/**
 * The histogram's buckets, in **whole days** from application to first response.
 *
 * Deliberately unequal and deliberately fixed: replies cluster hard in the first
 * fortnight and then trail for months, so equal-width buckets would draw one tall
 * bar and a row of empty ones. `max: null` is the open-ended tail — the bucket
 * that says "some employers take longer than a month", which is exactly the fact
 * a waiting user needs.
 *
 * Exported and tested so the bucketing is a fact of the module, not an
 * implementation detail of a chart component.
 */
export const RESPONSE_BUCKETS = [
  { key: '0-1', min: 0, max: 1 },
  { key: '2-3', min: 2, max: 3 },
  { key: '4-7', min: 4, max: 7 },
  { key: '8-14', min: 8, max: 14 },
  { key: '15-30', min: 15, max: 30 },
  { key: '31+', min: 31, max: null },
] as const;

export type ResponseBucketKey = (typeof RESPONSE_BUCKETS)[number]['key'];

export interface ResponseBucket {
  key: ResponseBucketKey;
  count: number;
}

export interface ResponseShape {
  buckets: ResponseBucket[];
  /** Total responses measured — the histogram's sample size. */
  samples: number;
  /**
   * Whether there is enough to draw. Below `MIN_SAMPLE.responseTime` a histogram
   * of two replies is a shape the eye reads as a distribution and is not one
   * (the same bar Spec 14 §5 sets for the median).
   */
  enough: boolean;
}

/**
 * How long replies took, as a distribution (Spec 24 §3.5, item 6.5).
 *
 * A median says "half were faster than this"; it cannot say whether the other
 * half came back in a week or never at all in under two months. The shape can.
 *
 * `responseDays` is fractional (Spec 14 keeps it unrounded for honest medians),
 * so it is **floored** into whole days here: a reply after 1.9 days arrived on
 * day one, and rounding it up into `2-3` would report a wait the user did not have.
 */
export function responseTimeHistogram(records: ReadonlyArray<AppRecord>): ResponseShape {
  const buckets: ResponseBucket[] = RESPONSE_BUCKETS.map((bucket) => ({ key: bucket.key, count: 0 }));

  let samples = 0;
  for (const record of records) {
    if (record.outcome !== 'responded' || record.responseDays === null) continue;
    const days = Math.max(0, Math.floor(record.responseDays));
    const index = RESPONSE_BUCKETS.findIndex(
      (bucket) => days >= bucket.min && (bucket.max === null || days <= bucket.max),
    );
    if (index === -1) continue;
    buckets[index].count += 1;
    samples += 1;
  }

  return { buckets, samples, enough: samples >= MIN_SAMPLE.responseTime };
}
