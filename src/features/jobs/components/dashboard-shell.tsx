'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import type { Job, JobCreate } from '@/types/job';
import type { JobEvent } from '@/types/timeline';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { isOfferWin } from '@/features/jobs/lib/board';
import { appendPosition, isLastInColumn } from '@/features/jobs/lib/ordering';
import { createJob, deleteJob, updateJob, updateJobStatus } from '@/features/jobs/actions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Reveal } from '@/components/shared/motion';
import { AnalyticsPanel } from '@/features/analytics/components/analytics-panel';
import { Board } from './board';
import { BoardContextProvider, type BoardContextValue } from './board-context';
import { BoardSummary } from './board-summary';
import { JobDetailDialog } from './job-detail-dialog';
import { OfferCelebration } from './offer-celebration';

/**
 * Client shell owning the board store + the optimistic-mutation orchestration
 * (Spec 04 §3.4): each action mutates the store immediately, calls the Server
 * Action, and rolls back with an error toast on failure. Board and Analytics
 * both read from the same store; the detail dialog edits it.
 */
export function DashboardShell({
  initialJobs,
  events = [],
  initialSelectedId = null,
  now,
  preview = false,
}: {
  initialJobs: Job[];
  /**
   * The user's status history (Spec 13), feeding the time-based metrics in
   * Spec 14. Defaults to empty so a surface without history — `/preview` before
   * its fixtures, a pre-Phase-17 board — renders "—" instead of a made-up number.
   */
  events?: JobEvent[];
  initialSelectedId?: string | null;
  /**
   * Reference instant for the silence timer (Spec 10 §7), in epoch ms, taken in
   * the **server render**. Never `Date.now()` during render — that desynchronises
   * hydration; see the note on `BoardContextValue.now`.
   */
  now: number;
  /** Mock mode: mutate the store optimistically and skip the Server Actions. */
  preview?: boolean;
}) {
  const tTabs = useTranslations('dashboard.tabs');
  const tBoard = useTranslations('board');
  const tDetail = useTranslations('job.detail');
  const [store] = useState(() => createBoardStore(initialJobs));
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  // A counter, not a boolean: two offers in a row must each fire, and a boolean
  // that is already `true` cannot re-trigger the effect.
  const [offerWins, setOfferWins] = useState(0);

  // The store is created once, so a background `router.refresh()` (see
  // <AutoRefresh />) would otherwise re-render the server data into nothing.
  // Push each new server snapshot into the store so captured jobs appear live.
  useEffect(() => {
    store.getState().syncJobs(initialJobs);
  }, [store, initialJobs]);

  const move = useCallback<BoardContextValue['move']>(
    (id, status) => {
      const all = store.getState().jobs;
      const before = all.find((job) => job.id === id);
      if (!before) return;

      const destination = all.filter((job) => job.status === status && job.id !== id);
      // Dragging the bottom card to the bottom of its own column is a no-op.
      if (before.status === status && isLastInColumn(before, destination)) return;

      // Every move appends (Spec 04 §3.4a) — the ⋮ menu and a drop agree, so the
      // accessible path and the pointer path produce the same board.
      const position = appendPosition(destination);
      // Mirror the DB trigger (Spec 10 §4.1a): the lane clock restarts only when
      // the lane actually changes, so a same-column reorder keeps its silence.
      const changedAt =
        before.status === status ? before.status_changed_at : new Date().toISOString();
      store.getState().setStatus(id, status, position, changedAt);
      if (isOfferWin(before.status, status)) setOfferWins((n) => n + 1);
      if (preview) return;
      void updateJobStatus(id, status, position).then((res) => {
        if (res.error) {
          // Restore the previous timestamp rather than stamping a new one — a
          // failed move must leave no trace on the silence clock.
          store.getState().setStatus(id, before.status, before.position, before.status_changed_at);
          toast.error(tBoard('moveError'));
        }
      });
    },
    [store, tBoard, preview],
  );

  const remove = useCallback<BoardContextValue['remove']>(
    (id) => {
      const job = store.getState().jobs.find((j) => j.id === id);
      if (!job) return;
      store.getState().removeJob(id);
      setSelectedId((current) => (current === id ? null : current));
      if (preview) {
        toast.success(tDetail('deleted'));
        return;
      }
      void deleteJob(id).then((res) => {
        if (res.error) {
          store.getState().addJob(job);
          toast.error(tDetail('deleteError'));
        } else {
          toast.success(tDetail('deleted'));
        }
      });
    },
    [store, tDetail, preview],
  );

  const save = useCallback<BoardContextValue['save']>(
    async (id, patch) => {
      const job = store.getState().jobs.find((j) => j.id === id);
      if (!job) return false;

      const record = job as unknown as Record<string, unknown>;
      const previous = Object.fromEntries(
        Object.keys(patch).map((key) => [key, record[key]]),
      ) as Partial<Job>;

      store.getState().applyUpdate(id, patch as Partial<Job>);
      if (preview) {
        toast.success(tDetail('saved'));
        return true;
      }
      const res = await updateJob(id, patch);
      if (res.error) {
        store.getState().applyUpdate(id, previous);
        toast.error(tDetail('saveError'));
        return false;
      }
      toast.success(tDetail('saved'));
      return true;
    },
    [store, tDetail, preview],
  );

  const create = useCallback<BoardContextValue['create']>(
    async (input) => {
      if (preview) {
        // The playground has no session, so it demonstrates the feature against
        // the store instead of failing at the network. Everything the board reads
        // must be present, so the row is synthesized in full rather than partially.
        store.getState().addJob(synthesizeJob(input));
        return { error: null };
      }
      const res = await createJob(input);
      return { error: res.error ?? null, duplicateOf: res.duplicateOf };
    },
    [store, preview],
  );

  const value: BoardContextValue = {
    store,
    selectedId,
    now,
    events,
    openDetail: (id) => setSelectedId(id),
    closeDetail: () => setSelectedId(null),
    move,
    remove,
    save,
    create,
  };

  return (
    <BoardContextProvider value={value}>
      {/*
        The entrance is scoped to these two blocks rather than to each job card:
        the board re-renders on every optimistic mutation, so per-card reveals
        would replay the animation every time a job moved (Spec 08 §5a).
      */}
      <Reveal trigger="mount">
        <BoardSummary />
      </Reveal>
      <Reveal trigger="mount" index={1}>
        <Tabs defaultValue="board">
          {/*
          shadcn's inactive trigger is `text-foreground/60`, which lands at
          4.38:1 on the light `--muted` list background — just under WCAG AA.
          `src/components/ui/**` stays pristine, so the override is composed
          here at the call site instead (Spec 07).
        */}
          <TabsList>
            <TabsTrigger value="board" className="text-foreground/70">
              {tTabs('board')}
            </TabsTrigger>
            <TabsTrigger value="analytics" className="text-foreground/70">
              {tTabs('analytics')}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="board">
            <Board />
          </TabsContent>
          <TabsContent value="analytics">
            <AnalyticsPanel />
          </TabsContent>
        </Tabs>
      </Reveal>
      <JobDetailDialog />
      <OfferCelebration trigger={offerWins} />
    </BoardContextProvider>
  );
}

/**
 * A complete `Job` for `/preview`, where there is no database to return one.
 *
 * Deliberately fills every field the board reads — a partial object would render
 * fine and then crash the moment something touched a missing timestamp.
 */
function synthesizeJob(input: JobCreate): Job {
  const now = new Date().toISOString();
  return {
    ...input,
    id: crypto.randomUUID(),
    user_id: '00000000-0000-4000-8000-000000000000',
    ghost_score: 0,
    ghost_reasons: [],
    source: 'manual',
    source_url: null,
    applied_at: input.status === 'applied' ? now : null,
    status_changed_at: now,
    position: null,
    // Never flagged: `/preview` has no board to be a duplicate of.
    duplicate_of: null,
    duplicate_status: null,
    alternate_urls: [],
    created_at: now,
    updated_at: now,
  };
}
