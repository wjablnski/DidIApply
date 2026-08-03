/**
 * Dashboard analytics (Spec 04 §5) — pure aggregations over the user's jobs.
 * No I/O; consumed by the Analytics tab and fully unit-tested.
 */

import { GHOST_BANDS, type BoardJob, type GhostBand, type JobStatus, ghostBand } from '@/types/job';
import { countByStatus, isArchived } from '@/features/jobs/lib/board';

/** Jobs per status, in board order (pipeline funnel). */
export function pipelineFunnel(jobs: BoardJob[]): Record<JobStatus, number> {
  return countByStatus(jobs);
}

/** Jobs per ghost band (clear / caution / high_risk), all bands always present. */
export function ghostDistribution(jobs: BoardJob[]): Record<GhostBand, number> {
  const dist = Object.fromEntries(GHOST_BANDS.map((b) => [b, 0])) as Record<GhostBand, number>;
  for (const job of jobs) dist[ghostBand(job.ghost_score)] += 1;
  return dist;
}

/** Mean ghost score across jobs, rounded. 0 when there are none. */
export function averageGhostScore(jobs: BoardJob[]): number {
  if (jobs.length === 0) return 0;
  const total = jobs.reduce((sum, j) => sum + j.ghost_score, 0);
  return Math.round(total / jobs.length);
}

export interface ReasonTally {
  code: string;
  label: string;
  count: number;
}

/** Most common ghost-reason codes across jobs, most-frequent first. */
export function topGhostReasons(jobs: BoardJob[], limit = 5): ReasonTally[] {
  const tally = new Map<string, ReasonTally>();
  for (const job of jobs) {
    for (const reason of job.ghost_reasons) {
      const existing = tally.get(reason.code);
      if (existing) existing.count += 1;
      else tally.set(reason.code, { code: reason.code, label: reason.label, count: 1 });
    }
  }
  return [...tally.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

// --- Actionable ghost insights (Spec 04 §5) --------------------------------

/** Statuses where the user has actively invested effort (worth flagging ghost risk). */
export const ACTIVE_PURSUIT_STATUSES = ['applied', 'interviewing'] as const satisfies readonly JobStatus[];

/**
 * High-risk postings the user has actually applied to / is interviewing for — the
 * ones worth worrying about. Excludes archived jobs (Spec 30 §4.2): this is a
 * *prompt* — it exists to flag risk on jobs still being pursued — not a count,
 * and a job the user has deliberately put away is not one they want flagged.
 */
export function atRiskPursuedCount(jobs: BoardJob[]): number {
  const active = new Set<JobStatus>(ACTIVE_PURSUIT_STATUSES);
  return jobs.filter(
    (j) => !isArchived(j) && active.has(j.status) && ghostBand(j.ghost_score) === 'high_risk',
  ).length;
}

/** Number of jobs carrying a given ghost-reason code (e.g. the deterministic `expired_posting`). */
export function reasonCodeCount(jobs: BoardJob[], code: string): number {
  return jobs.filter((job) => job.ghost_reasons.some((reason) => reason.code === code)).length;
}

/** Number of jobs that disclosed any salary figure. */
export function salaryDisclosedCount(jobs: BoardJob[]): number {
  return jobs.filter((job) => job.salary_min !== null || job.salary_max !== null).length;
}

export interface GhostInsights {
  /** High-risk postings in an active-pursuit status. */
  atRiskPursued: number;
  /** Postings flagged as expired (JSON-LD `validThrough` in the past). */
  expired: number;
  /** Postings that disclosed a salary. */
  salaryDisclosed: number;
  total: number;
}

/** Bundle the actionable insight counts for the dashboard's Insights card. */
export function ghostInsights(jobs: BoardJob[]): GhostInsights {
  return {
    atRiskPursued: atRiskPursuedCount(jobs),
    expired: reasonCodeCount(jobs, 'expired_posting'),
    salaryDisclosed: salaryDisclosedCount(jobs),
    total: jobs.length,
  };
}
