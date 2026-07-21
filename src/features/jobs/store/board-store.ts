/**
 * Kanban board state (Spec 04 §3.4). A vanilla Zustand store, fully decoupled
 * from the view: it holds the job list and the optimistic mutators. Components
 * read via selectors and call these actions; the async Server Action + rollback
 * orchestration lives in the view (which re-applies the previous value on error).
 *
 * Exposed as a factory so it's created per board mount and unit-tested directly.
 */

import { createStore } from 'zustand/vanilla';

import type { Job, JobStatus } from '@/types/job';

export interface BoardState {
  jobs: Job[];
  /**
   * Move a job to another column, and optionally to a spot within it
   * (optimistic). `position` is the manual board order from Spec 04 §3.4.
   */
  setStatus: (id: string, status: JobStatus, position?: number | null) => void;
  /** Patch a job's editable fields (optimistic save). */
  applyUpdate: (id: string, patch: Partial<Job>) => void;
  /** Remove a job (optimistic delete). */
  removeJob: (id: string) => void;
  /** Re-insert a job (rollback of a failed delete), newest-first. */
  addJob: (job: Job) => void;
  /**
   * Replace the list with authoritative server data after a background refresh
   * (e.g. the extension saved a job from another tab). Server state wins, so any
   * still-unconfirmed optimistic edit is superseded.
   */
  syncJobs: (jobs: Job[]) => void;
}

export type BoardStore = ReturnType<typeof createBoardStore>;

export function createBoardStore(initialJobs: Job[]) {
  return createStore<BoardState>((set) => ({
    jobs: initialJobs,
    setStatus: (id, status, position) =>
      set((state) => ({
        jobs: state.jobs.map((job) =>
          job.id === id
            ? { ...job, status, ...(position === undefined ? {} : { position }) }
            : job,
        ),
      })),
    applyUpdate: (id, patch) =>
      set((state) => ({
        jobs: state.jobs.map((job) => (job.id === id ? { ...job, ...patch } : job)),
      })),
    removeJob: (id) =>
      set((state) => ({ jobs: state.jobs.filter((job) => job.id !== id) })),
    addJob: (job) => set((state) => ({ jobs: [job, ...state.jobs] })),
    syncJobs: (jobs) => set({ jobs }),
  }));
}
