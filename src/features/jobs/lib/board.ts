import { JOB_STATUSES, type Job, type JobStatus } from '@/types/job';

/** A Kanban column: a status plus the jobs currently in it. */
export interface BoardColumn {
  status: JobStatus;
  jobs: Job[];
}

/**
 * Group jobs into Kanban columns in canonical board order (Spec 04 §3.1).
 * Every status column is always present, even when empty. Within a column,
 * jobs keep newest-first order by `created_at`.
 */
export function groupJobsByStatus(jobs: Job[]): BoardColumn[] {
  const byStatus = new Map<JobStatus, Job[]>();
  for (const status of JOB_STATUSES) byStatus.set(status, []);
  for (const job of jobs) byStatus.get(job.status)?.push(job);

  for (const status of JOB_STATUSES) {
    byStatus
      .get(status)!
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  return JOB_STATUSES.map((status) => ({ status, jobs: byStatus.get(status)! }));
}

/** Count of jobs per status (for column header badges). */
export function countByStatus(jobs: Job[]): Record<JobStatus, number> {
  const counts = Object.fromEntries(
    JOB_STATUSES.map((s) => [s, 0]),
  ) as Record<JobStatus, number>;
  for (const job of jobs) counts[job.status] += 1;
  return counts;
}
