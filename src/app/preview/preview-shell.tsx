'use client';

import { useCallback } from 'react';

import type { BoardJob } from '@/types/job';
import type { JobEvent } from '@/types/timeline';
import { DashboardShell } from '@/features/jobs/components/dashboard-shell';

/**
 * `/preview`'s client boundary.
 *
 * The shell takes a `loadDescription` **function** (Spec 23 §3.3), and a function
 * cannot cross the RSC boundary — only serializable data and Server Actions can.
 * The fixtures also cannot simply move to the client: `mock-jobs.ts` computes its
 * timestamps at module scope with `Date.now()`, which is safe precisely because
 * it is only ever evaluated on the server, and evaluating it in the browser too
 * would desynchronise hydration.
 *
 * So the page passes the descriptions across as a plain record and the loader is
 * built here, one component below. It is `async` because the seam is a promise
 * everywhere else, and preview must exercise the same states the real dialog does
 * — including the moment before the text arrives.
 */
export function PreviewShell({
  jobs,
  events,
  descriptions,
  now,
}: {
  jobs: BoardJob[];
  events: JobEvent[];
  descriptions: Record<string, string | null>;
  now: number;
}) {
  const loadDescription = useCallback(
    async (id: string) => descriptions[id] ?? null,
    [descriptions],
  );

  return (
    <DashboardShell
      initialJobs={jobs}
      events={events}
      now={now}
      preview
      loadDescription={loadDescription}
    />
  );
}
