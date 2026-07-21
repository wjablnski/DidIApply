'use client';

import { createContext, useContext } from 'react';
import { useStore } from 'zustand';

import type { Job, JobStatus, JobUpdate } from '@/types/job';
import type { BoardStore } from '@/features/jobs/store/board-store';

/**
 * Board context: exposes the Zustand store plus the orchestration callbacks
 * (optimistic mutate → Server Action → rollback/toast) that the shell owns, so
 * cards/columns/dialog stay presentational (Spec 04 §3.4, §7).
 */
export interface BoardContextValue {
  store: BoardStore;
  selectedId: string | null;
  openDetail: (id: string) => void;
  closeDetail: () => void;
  /** Move a job to a column, optionally at a specific spot in it (Spec 04 §3.4). */
  move: (id: string, status: JobStatus, position?: number) => void;
  remove: (id: string) => void;
  save: (id: string, patch: JobUpdate) => Promise<boolean>;
}

const BoardContext = createContext<BoardContextValue | null>(null);

export const BoardContextProvider = BoardContext.Provider;

export function useBoard(): BoardContextValue {
  const ctx = useContext(BoardContext);
  if (!ctx) throw new Error('useBoard must be used within a BoardContextProvider');
  return ctx;
}

/** Subscribe to the current job list. */
export function useJobs(): Job[] {
  const { store } = useBoard();
  return useStore(store, (state) => state.jobs);
}

/** Subscribe to the currently-selected job (or null). */
export function useSelectedJob(): Job | null {
  const { store, selectedId } = useBoard();
  return useStore(store, (state) => state.jobs.find((job) => job.id === selectedId) ?? null);
}
