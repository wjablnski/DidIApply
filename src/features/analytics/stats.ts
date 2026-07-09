/**
 * Dashboard analytics (Spec 04 §5) — pure aggregations over the user's jobs.
 * No I/O; consumed by the Analytics tab and fully unit-tested.
 */

import { GHOST_BANDS, type GhostBand, type Job, type JobStatus, ghostBand } from '@/types/job';
import { countByStatus } from '@/features/jobs/lib/board';

/** Jobs per status, in board order (pipeline funnel). */
export function pipelineFunnel(jobs: Job[]): Record<JobStatus, number> {
  return countByStatus(jobs);
}

/** Jobs per ghost band (clear / caution / high_risk), all bands always present. */
export function ghostDistribution(jobs: Job[]): Record<GhostBand, number> {
  const dist = Object.fromEntries(GHOST_BANDS.map((b) => [b, 0])) as Record<GhostBand, number>;
  for (const job of jobs) dist[ghostBand(job.ghost_score)] += 1;
  return dist;
}

/** Mean ghost score across jobs, rounded. 0 when there are none. */
export function averageGhostScore(jobs: Job[]): number {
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
export function topGhostReasons(jobs: Job[], limit = 5): ReasonTally[] {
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
