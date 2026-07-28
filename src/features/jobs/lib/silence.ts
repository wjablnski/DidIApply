/**
 * The silence timer (Spec 10) — has this employer stopped replying to *me*?
 *
 * This is **not** the ghost score. That score asks whether a *posting* is fake,
 * is computed once at capture from posting signals, and is stored with an
 * auditable list of reasons. This asks whether the *user's application* has gone
 * unanswered, and is a pure function of two dates. They are shown near each other
 * and share nothing: folding a moving, user-specific value into `ghost_score`
 * would make the stored number disagree with its own stored reasons.
 *
 * Nothing here is persisted. A stored stage updated by a nightly job would be
 * wrong between runs (a card crosses 21 days at 03:00 and the UI lies until the
 * job fires), needs a scheduler to maintain a value already implied by data we
 * have, and could disagree with its own timestamp. A derived value cannot drift.
 *
 * `now` is always a PARAMETER, never `Date.now()` read inside. Reading the clock
 * during render gives the server and the client different values and desyncs
 * hydration — the same class of bug as the dnd-kit id mismatch in Phase 12. It is
 * also what makes every threshold boundary testable without mocking time.
 */

import type { BoardJob, JobStatus } from '@/types/job';

const DAY_MS = 86_400_000;

/** Statuses where the user is waiting on somebody else to act. */
export const WAITING_STATUSES = ['applied', 'interviewing'] as const;
export type WaitingStatus = (typeof WAITING_STATUSES)[number];

export type SilenceStage = 'active' | 'quiet' | 'stale' | 'ghosted_likely';

/** The stages that are worth showing. `active` is the silent default. */
export type NotableStage = Exclude<SilenceStage, 'active'>;

export interface Silence {
  /** Whole elapsed days since the job entered its current status. */
  days: number;
  stage: SilenceStage;
}

/**
 * Day counts at which each stage begins, per waiting status.
 *
 * `interviewing` is deliberately impatient. Before any response, two weeks of
 * silence is ordinary — pipelines are slow and recruiters batch. After an
 * interview the employer has an active process and a candidate they have met, so
 * a week of nothing already means something. The asymmetry is the point.
 *
 * One table, so tuning these is a one-line change with tests attached rather than
 * a hunt for literals.
 */
export const SILENCE_THRESHOLDS: Record<WaitingStatus, Record<NotableStage, number>> = {
  applied: { quiet: 14, stale: 21, ghosted_likely: 30 },
  interviewing: { quiet: 7, stale: 14, ghosted_likely: 21 },
};

/** Is this a status where somebody owes the user a reply? */
export function isWaitingStatus(status: JobStatus): status is WaitingStatus {
  return (WAITING_STATUSES as readonly string[]).includes(status);
}

type Timed = Pick<BoardJob, 'status' | 'status_changed_at' | 'created_at'>;

/**
 * When the job entered its current lane.
 *
 * Falls back to `created_at` when `status_changed_at` is absent — the same
 * evidence migration 0006's backfill uses. The column is `NOT NULL` in Postgres,
 * so this only covers a row read by a client deployed ahead of the migration;
 * without it those rows would silently lose their clock instead of degrading to
 * their honest floor.
 */
function enteredLaneAt(job: Timed): string {
  return job.status_changed_at ?? job.created_at;
}

/**
 * How long the job has been silent, or `null` when no clock runs.
 *
 * `null` means the question does not apply — the job is not in a waiting lane
 * (`saved` was never applied to; `offer` / `rejected` / `ghosted` already have an
 * answer), or its timestamp is unusable. Callers render nothing for `null` and
 * nothing for `active`; a silence marker on a three-day-old application would
 * only train users to ignore it.
 */
export function silenceOf(job: Timed, now: number): Silence | null {
  if (!isWaitingStatus(job.status)) return null;

  const since = Date.parse(enteredLaneAt(job));
  if (Number.isNaN(since) || !Number.isFinite(now)) return null;

  // Whole elapsed 24-hour periods, on UTC instants. Calendar-day arithmetic would
  // report "1 day of silence" for an application sent two hours ago that happened
  // to cross midnight, and would drag DST and the viewer's timezone into a number
  // that must not depend on either.
  // Clamped at 0: clock skew can put the timestamp slightly in the future, and
  // "-1 days of silence" is worse than saying nothing.
  const days = Math.max(0, Math.floor((now - since) / DAY_MS));

  return { days, stage: stageFor(job.status, days) };
}

function stageFor(status: WaitingStatus, days: number): SilenceStage {
  const t = SILENCE_THRESHOLDS[status];
  if (days >= t.ghosted_likely) return 'ghosted_likely';
  if (days >= t.stale) return 'stale';
  if (days >= t.quiet) return 'quiet';
  return 'active';
}

/** Has this job gone quiet enough to be worth surfacing? */
export function isSilent(job: Timed, now: number): boolean {
  const silence = silenceOf(job, now);
  return silence !== null && silence.stage !== 'active';
}

/**
 * How many jobs have gone quiet — for the board summary and analytics, so the
 * signal survives a scrolled or filtered board.
 */
export function countSilent(jobs: ReadonlyArray<Timed>, now: number): number {
  return jobs.reduce((total, job) => total + (isSilent(job, now) ? 1 : 0), 0);
}

/** The jobs the app would suggest moving to `ghosted`, worst first. */
export function likelyGhosted(jobs: ReadonlyArray<BoardJob>, now: number): BoardJob[] {
  return jobs
    .map((job) => ({ job, silence: silenceOf(job, now) }))
    .filter((entry) => entry.silence?.stage === 'ghosted_likely')
    .sort((a, b) => (b.silence?.days ?? 0) - (a.silence?.days ?? 0))
    .map((entry) => entry.job);
}
