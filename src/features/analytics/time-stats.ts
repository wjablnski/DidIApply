/**
 * Time-based analytics (Spec 14) — response rate, time-to-first-response, pace,
 * and slices, computed **from the append-only event log** (Spec 13), never from
 * the jobs table's point-in-time columns.
 *
 * Pure and `now`-injected, exactly like `features/jobs/lib/silence.ts`: the same
 * hydration and testability reasons apply — a metric that read `Date.now()` in
 * render would differ between server and client, and one that reached for I/O
 * could not be unit-tested against the fixtures Spec 14 §8 enumerates.
 *
 * ## Why the event log, not `status_changed_at`
 *
 * `status_changed_at` holds only the **current** lane's entry time (Spec 14 §2):
 * for `applied → interviewing → offer` it is the moment it reached *offer*, so a
 * "time to first response" derived from it is wrong for exactly the applications
 * that went well. The event log records every transition, so the first departure
 * from `applied` is recoverable no matter where the card sits now.
 */

import type { BoardJob, JobStatus, WorkMode, Seniority, JobSource } from '@/types/job';
import type { JobEvent } from '@/types/timeline';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

/**
 * Minimum sample sizes below which a figure renders as "—" rather than a number
 * (Spec 14 §5). Three applications and one reply is not a 33% response rate; it
 * is noise with a percent sign a user will read as a fact about themselves.
 *
 * One exported, tested table so raising a bar later is a one-line change.
 */
export const MIN_SAMPLE = {
  /** Resolved applications required before a response **rate** is shown. */
  responseRate: 5,
  /** Response-time samples required before a **median / p75** is shown. */
  responseTime: 3,
  /** Applications required before a weekly **pace** is shown. */
  pace: 3,
  /** Resolved applications required before a **slice's** rate is shown (§6). */
  slice: 5,
} as const;

/** A response is the first move out of `applied` into any of these (Spec 14 §3). */
const RESPONSE_STATUSES = new Set<JobStatus>(['interviewing', 'offer', 'rejected']);

/**
 * What became of one application, as read from its event history.
 *
 * - `responded` — a reply arrived (moved into interviewing / offer / rejected).
 * - `no_response` — resolved *without* a reply (moved into `ghosted`).
 * - `pending` — applied and not yet resolved; **not** the same as no response
 *   (Spec 14 §3), and never counted in the rate denominator.
 */
export type AppOutcome = 'pending' | 'responded' | 'no_response';

export interface Classification {
  outcome: AppOutcome;
  /** The application moment: the earliest event reaching `applied`. */
  appliedAt: string;
  /** Days from applied to first response; `null` unless `outcome === 'responded'`. */
  responseDays: number | null;
}

/** Fractional days between two ISO instants. Kept unrounded for honest medians. */
function daysBetween(fromISO: string, toISO: string): number {
  return (Date.parse(toISO) - Date.parse(fromISO)) / DAY_MS;
}

/** Chronological, tie-broken on `id` so the order is total (matches `lib/timeline.ts`). */
function byChrono(a: JobEvent, b: JobEvent): number {
  const delta = Date.parse(a.created_at) - Date.parse(b.created_at);
  if (delta !== 0 && Number.isFinite(delta)) return delta;
  return a.id.localeCompare(b.id);
}

/**
 * Classify one job from its events, or `null` if it is **not an application**.
 *
 * A job with no event ever reaching `applied` — a pre-Phase-17 row with no
 * history, or one entered straight into `interviewing` — is excluded entirely
 * rather than counted as pending or as zero-days (Spec 14 §8). Inventing an
 * applied moment it never had would poison the very metrics this computes.
 *
 * The applied moment is the **earliest** event with `to_status === 'applied'`
 * (both the `applied` event and the `created`/`status_changed` that carried it
 * there qualify — whichever came first). The response is the **first** departure
 * from `applied`, with two that do not count: `→ saved` is a correction (skip it
 * and keep scanning, so a later real reply still counts, once), and `→ ghosted`
 * is the *absence* of a reply (resolved, but `no_response`).
 */
export function classifyApplication(events: ReadonlyArray<JobEvent>): Classification | null {
  const sorted = [...events].sort(byChrono);

  const applied = sorted.find((e) => e.to_status === 'applied');
  if (!applied) return null;
  const appliedAt = applied.created_at;

  for (const e of sorted) {
    if (e.type !== 'status_changed' || e.from_status !== 'applied') continue;
    const to = e.to_status;
    if (to === 'saved') continue; // a correction, not an event in the world
    if (to === 'ghosted') return { outcome: 'no_response', appliedAt, responseDays: null };
    if (to && RESPONSE_STATUSES.has(to)) {
      return { outcome: 'responded', appliedAt, responseDays: daysBetween(appliedAt, e.created_at) };
    }
  }
  return { outcome: 'pending', appliedAt, responseDays: null };
}

/** One classified application joined to its job (for slice dimensions). */
export interface AppRecord extends Classification {
  jobId: string;
  job: BoardJob;
}

/**
 * Turn the raw event log + the job list into one application record per job that
 * has an applied moment. Events for a job not in the list (already deleted — its
 * events cascade with it) are ignored, so records and slices count the same set.
 */
export function applicationRecords(
  events: ReadonlyArray<JobEvent>,
  jobs: ReadonlyArray<BoardJob>,
): AppRecord[] {
  const byJob = new Map<string, JobEvent[]>();
  for (const event of events) {
    const list = byJob.get(event.job_id);
    if (list) list.push(event);
    else byJob.set(event.job_id, [event]);
  }

  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const records: AppRecord[] = [];
  for (const [jobId, jobEvents] of byJob) {
    const job = jobById.get(jobId);
    if (!job) continue;
    const classification = classifyApplication(jobEvents);
    if (!classification) continue;
    records.push({ jobId, job, ...classification });
  }
  return records;
}

// --- Quantiles --------------------------------------------------------------

/**
 * The standard median (the mean of the two middle values for an even count).
 * `null` for an empty input. Used instead of the mean because time-to-response
 * is long-tailed and one four-month reply would drag a mean off any real
 * application (Spec 14 §4).
 */
export function median(values: ReadonlyArray<number>): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * The `q`-quantile by the nearest-rank method (`q` in 0..1), or `null` when
 * empty. p75 is shown beside the median so "half the time it is faster than
 * this" carries a sense of the spread (Spec 14 §4).
 */
export function quantile(values: ReadonlyArray<number>, q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(q * sorted.length));
  return sorted[rank - 1];
}

// --- Response summary -------------------------------------------------------

export interface ResponseSummary {
  /** Every application (responded + no_response + pending). */
  applications: number;
  responded: number;
  noResponse: number;
  /** The rate's denominator: applications that have been **resolved**. */
  resolved: number;
  /** Applied and awaiting — shown alongside, never folded into the rate (§3). */
  pending: number;
  /** `responded / resolved` (0..1), or `null` below the minimum sample. */
  responseRate: number | null;
  /** Median days to first response, or `null` below the minimum sample. */
  medianResponseDays: number | null;
  /** 75th-percentile days to first response, or `null` below the minimum sample. */
  p75ResponseDays: number | null;
}

/**
 * Aggregate classified records into the headline response numbers.
 *
 * `rateMin` is a parameter only so a slice can carry a different bar than the
 * board total (§6); it defaults to the §5 rate threshold.
 */
export function responseSummary(
  records: ReadonlyArray<AppRecord>,
  rateMin: number = MIN_SAMPLE.responseRate,
): ResponseSummary {
  let responded = 0;
  let noResponse = 0;
  let pending = 0;
  const responseDays: number[] = [];

  for (const record of records) {
    if (record.outcome === 'responded') {
      responded += 1;
      if (record.responseDays !== null) responseDays.push(record.responseDays);
    } else if (record.outcome === 'no_response') {
      noResponse += 1;
    } else {
      pending += 1;
    }
  }

  const resolved = responded + noResponse;
  const enough = responseDays.length >= MIN_SAMPLE.responseTime;

  return {
    applications: records.length,
    responded,
    noResponse,
    resolved,
    pending,
    responseRate: resolved >= rateMin ? responded / resolved : null,
    medianResponseDays: enough ? median(responseDays) : null,
    p75ResponseDays: enough ? quantile(responseDays, 0.75) : null,
  };
}

// --- Pace -------------------------------------------------------------------

export interface PaceSummary {
  applications: number;
  /** Applications per week over the observed span, or `null` below the minimum. */
  applicationsPerWeek: number | null;
  /** Whole days from the first application to `now` (for context/labelling). */
  spanDays: number;
}

/**
 * Applications per week (Spec 14 §1). The span runs from the first application
 * to `now`; its denominator is **floored at one week** so a burst of applications
 * on day one does not report an absurd "20 per week" — the honest reading of a
 * three-day-old account is "this week", not "this week annualised".
 */
export function pace(records: ReadonlyArray<AppRecord>, now: number): PaceSummary {
  const applications = records.length;
  if (applications < MIN_SAMPLE.pace) {
    return { applications, applicationsPerWeek: null, spanDays: 0 };
  }

  let earliest = Infinity;
  for (const record of records) {
    const at = Date.parse(record.appliedAt);
    if (at < earliest) earliest = at;
  }

  const rawSpan = now - earliest;
  const spanMs = Math.max(rawSpan, WEEK_MS);
  return {
    applications,
    applicationsPerWeek: applications / (spanMs / WEEK_MS),
    spanDays: Math.max(0, Math.floor(rawSpan / DAY_MS)),
  };
}

// --- Slices -----------------------------------------------------------------

/** The dimensions a response rate is broken down by (Spec 14 §6). */
export const SLICE_DIMENSIONS = ['work_mode', 'seniority', 'source'] as const;
export type SliceDimension = (typeof SLICE_DIMENSIONS)[number];

/** The value read off a job for a dimension — always a string or absent. */
type SliceValue = WorkMode | Seniority | JobSource | null;

export interface Slice {
  /** The dimension value, e.g. `'remote'` — the catalog key the UI localizes. */
  value: string;
  summary: ResponseSummary;
}

export interface SliceGroup {
  dimension: SliceDimension;
  slices: Slice[];
}

/**
 * Response numbers per value of one dimension, biggest group first.
 *
 * Rows whose dimension is `null` are skipped (an unknown work mode is not a
 * bucket). Each slice honours §5 through the (possibly stricter) `MIN_SAMPLE.slice`
 * bar, so a two-application slice shows "—" rather than a made-up percentage.
 */
export function sliceBy(records: ReadonlyArray<AppRecord>, dimension: SliceDimension): SliceGroup {
  const groups = new Map<string, AppRecord[]>();
  for (const record of records) {
    const value = record.job[dimension] as SliceValue;
    if (value == null) continue;
    const list = groups.get(value);
    if (list) list.push(record);
    else groups.set(value, [record]);
  }

  const slices = [...groups.entries()]
    .map(([value, recs]) => ({ value, summary: responseSummary(recs, MIN_SAMPLE.slice) }))
    .sort((a, b) => b.summary.applications - a.summary.applications || a.value.localeCompare(b.value));

  return { dimension, slices };
}

// --- Everything the panel needs ---------------------------------------------

export interface TimeAnalytics {
  response: ResponseSummary;
  pace: PaceSummary;
  slices: SliceGroup[];
}

/** Compute the full Spec 14 bundle from the event log, the jobs, and `now`. */
export function timeAnalytics(
  events: ReadonlyArray<JobEvent>,
  jobs: ReadonlyArray<BoardJob>,
  now: number,
): TimeAnalytics {
  const records = applicationRecords(events, jobs);
  return {
    response: responseSummary(records),
    pace: pace(records, now),
    slices: SLICE_DIMENSIONS.map((dimension) => sliceBy(records, dimension)),
  };
}
