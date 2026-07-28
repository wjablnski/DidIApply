/**
 * Kanban board state (Spec 04 §3.4). A vanilla Zustand store, fully decoupled
 * from the view: it holds the job list and the optimistic mutators. Components
 * read via selectors and call these actions; the async Server Action + rollback
 * orchestration lives in the view (which re-applies the previous value on error).
 *
 * Exposed as a factory so it's created per board mount and unit-tested directly.
 */

import { createStore } from 'zustand/vanilla';

import type { BoardJob, JobStatus } from '@/types/job';

export interface BoardState {
  jobs: BoardJob[];
  /**
   * Move a job to another column, and optionally to a spot within it
   * (optimistic). `position` is the manual board order from Spec 04 §3.4.
   *
   * `statusChangedAt` mirrors what the DB trigger will do (Spec 10 §4.1a) so the
   * silence timer stays honest between the optimistic move and the next refresh.
   * Without it, advancing a 40-day-silent card to `interviewing` would carry the
   * old timestamp into the stricter interviewing thresholds and flag the card as
   * ghosted the instant the user progressed it. The caller passes it — a rollback
   * restores the *previous* timestamp rather than inventing a new one.
   */
  setStatus: (
    id: string,
    status: JobStatus,
    position?: number | null,
    statusChangedAt?: string | null,
  ) => void;
  /** Patch a job's editable fields (optimistic save). */
  applyUpdate: (id: string, patch: Partial<BoardJob>) => void;
  /** Remove a job (optimistic delete). */
  removeJob: (id: string) => void;
  /** Re-insert a job (rollback of a failed delete), newest-first. */
  addJob: (job: BoardJob) => void;
  /**
   * Replace the list with authoritative server data after a background refresh
   * (e.g. the extension saved a job from another tab). Server state wins, so any
   * still-unconfirmed optimistic edit is superseded.
   */
  syncJobs: (jobs: BoardJob[]) => void;
}

export type BoardStore = ReturnType<typeof createBoardStore>;

export function createBoardStore(initialJobs: BoardJob[]) {
  return createStore<BoardState>((set) => ({
    jobs: initialJobs,
    setStatus: (id, status, position, statusChangedAt) =>
      set((state) => ({
        jobs: state.jobs.map((job) =>
          job.id === id
            ? {
                ...job,
                status,
                ...(position === undefined ? {} : { position }),
                ...(statusChangedAt === undefined
                  ? {}
                  : { status_changed_at: statusChangedAt }),
              }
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
