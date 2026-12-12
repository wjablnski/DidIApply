'use client';

import { createContext, useContext, useMemo } from 'react';
import { useStore } from 'zustand';

import type { BoardJob, JobCreate, JobStatus, JobUpdate } from '@/types/job';
import type { JobEvent } from '@/types/timeline';
import type { BoardStore } from '@/features/jobs/store/board-store';
import type { DuplicateNotice } from '@/features/jobs/actions';
import { filterByPeriod, type Period } from '@/features/jobs/lib/period';

/**
 * Board context: exposes the Zustand store plus the orchestration callbacks
 * (optimistic mutate → Server Action → rollback/toast) that the shell owns, so
 * cards/columns/dialog stay presentational (Spec 04 §3.4, §7).
 */
export interface BoardContextValue {
  store: BoardStore;
  selectedId: string | null;
  /**
   * The reference instant for the silence timer (Spec 10 §7), in epoch ms.
   *
   * Originates in the **server render** and flows down. Reading `Date.now()`
   * during render would give the server and the client different values and
   * desynchronise hydration — the same class of bug as the dnd-kit id mismatch in
   * Phase 12. It advances on its own because the board re-fetches periodically
   * (`<AutoRefresh />`), and a day counter needs nothing finer.
   */
  now: number;
  /**
   * The user's append-only status history (Spec 13), as read on the server.
   *
   * Time-based analytics (Spec 14) measure durations, and the only honest source
   * for them is this log — `status_changed_at` holds just the current lane. It is
   * deliberately **not** part of the optimistic store: events are written by a DB
   * trigger, so the client cannot know an event's id or its server timestamp, and
   * appending a guess would put invented rows into the very metrics this feeds.
   * A move therefore shows up in the figures on the next refresh
   * (`<AutoRefresh />`), which is the right trade for a day-scale metric.
   */
  events: JobEvent[];
  /**
   * The viewer's IANA time zone, resolved on the **server** from the `DIA_TZ`
   * cookie (Spec 24 §2).
   *
   * Every momentum figure buckets by calendar day, and "today" is the user's day,
   * not the host's: an application at 23:00 in Warsaw has to count today. It
   * arrives as a prop for the same reason `now` does — reading the browser's zone
   * during render resolves differently on each side and is a hydration mismatch.
   */
  timeZone: string;
  /**
   * The user's weekly application target, or `null` when they have not set one
   * (Spec 24 §4). `null` is a real state, not a missing value: with no target,
   * **no target surface renders at all** — the product does not invent a goal and
   * then measure the user against it.
   */
  weeklyTarget: number | null;
  /**
   * The months the board and analytics are narrowed to (Spec 34 §2). A view
   * filter only: the store, drops and every mutation still work on all jobs.
   */
  period: Period;
  /** The viewer's current month, i.e. what an unparameterised URL shows. */
  defaultPeriod: Period;
  setPeriod: (period: Period) => void;
  openDetail: (id: string) => void;
  closeDetail: () => void;
  /** Move a job to a column; it lands at the column's end (Spec 04 §3.4). */
  move: (id: string, status: JobStatus) => void;
  remove: (id: string) => void;
  /** Hide a job from the board without deleting it; every metric still counts it (Spec 30 §4). */
  archive: (id: string) => void;
  /** Bring an archived job back onto the board (Spec 30 §4.3). */
  restore: (id: string) => void;
  save: (id: string, patch: JobUpdate) => Promise<boolean>;
  /** Add a job the user typed in (Spec 11). */
  create: (input: JobCreate) => Promise<CreateOutcome>;
  /**
   * Fetch a job's posting text (Spec 23 §3.3).
   *
   * The store holds `BoardJob`, which has no `description` at all — the board
   * fetch omits the column, because it is the largest one and no card renders it.
   * The detail dialog calls this when it opens.
   *
   * **Rejects** on failure rather than resolving to `null`: the column is
   * nullable, so `null` is a real posting with no text and must not be
   * indistinguishable from a read that did not happen. The dialog shows a
   * retryable error for the second and an empty field for the first.
   */
  loadDescription: (id: string) => Promise<string | null>;
}

/**
 * What `create` reports back.
 *
 * `error` is a **code**, not a message — Server Actions have no locale, so the
 * dialog translates it. `duplicateOf` is not an error at all: the job was saved
 * (Spec 18 §2 — a fuzzy match never blocks a write), and this only names the
 * earlier card so the dialog can mention it while the user is still looking.
 */
export interface CreateOutcome {
  error: string | null;
  duplicateOf?: DuplicateNotice;
}

const BoardContext = createContext<BoardContextValue | null>(null);

export const BoardContextProvider = BoardContext.Provider;

export function useBoard(): BoardContextValue {
  const ctx = useContext(BoardContext);
  if (!ctx) throw new Error('useBoard must be used within a BoardContextProvider');
  return ctx;
}

/** The server-provided reference instant for silence calculations. */
export function useNow(): number {
  return useBoard().now;
}

/** The server-resolved viewer time zone behind every day bucket (Spec 24 §2). */
export function useTimeZone(): string {
  return useBoard().timeZone;
}

/** The user's weekly application target, or `null` if unset (Spec 24 §4). */
export function useWeeklyTarget(): number | null {
  return useBoard().weeklyTarget;
}

/** The period the board and analytics are narrowed to (Spec 34 §2). */
export function usePeriod(): Pick<BoardContextValue, 'period' | 'defaultPeriod' | 'setPeriod'> {
  const { period, defaultPeriod, setPeriod } = useBoard();
  return { period, defaultPeriod, setPeriod };
}

/** The server-provided status history behind the time-based metrics (Spec 14). */
export function useJobEvents(): JobEvent[] {
  return useBoard().events;
}

/** Subscribe to the current job list. */
export function useJobs(): BoardJob[] {
  const { store } = useBoard();
  return useStore(store, (state) => state.jobs);
}

/**
 * The job list narrowed to the selected period (Spec 34 §2). For **views**
 * only: anything that mutates or orders (drops, positions) must keep using
 * `useJobs()`, or a filtered-out card would be invisible to the append rule.
 */
export function usePeriodJobs(): BoardJob[] {
  const jobs = useJobs();
  const { period, timeZone } = useBoard();
  return useMemo(() => filterByPeriod(jobs, period, timeZone), [jobs, period, timeZone]);
}

/** Subscribe to the currently-selected job (or null). */
export function useSelectedJob(): BoardJob | null {
  const { store, selectedId } = useBoard();
  return useStore(store, (state) => state.jobs.find((job) => job.id === selectedId) ?? null);
}
