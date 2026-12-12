'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { BoardJob, type JobCreate } from '@/types/job';
import { defaultTimeZone } from '@/lib/timezone';
import type { JobEvent } from '@/types/timeline';
import { createBoardStore } from '@/features/jobs/store/board-store';
import { isOfferWin } from '@/features/jobs/lib/board';
import { appendPosition, isLastInColumn } from '@/features/jobs/lib/ordering';
import { boardTabUrl, DEFAULT_BOARD_TAB, type BoardTab } from '@/features/jobs/lib/board-tabs';
import { currentMonthPeriod, periodUrl, type Period } from '@/features/jobs/lib/period';
import {
  archiveJob,
  createJob,
  deleteJob,
  getJobDescription,
  restoreJob,
  updateJob,
  updateJobStatus,
} from '@/features/jobs/actions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Reveal } from '@/components/shared/motion';
import { AnalyticsPanel } from '@/features/analytics/components/analytics-panel';
import { Board } from './board';
import { BoardContextProvider, type BoardContextValue } from './board-context';
import { BoardSummary } from './board-summary';
import { DeleteJobDialog } from './delete-job-dialog';
import { JobDetailDialog } from './job-detail-dialog';
import { OfferCelebration } from './offer-celebration';
import { PeriodFilter } from './period-filter';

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
  initialTab = DEFAULT_BOARD_TAB,
  initialPeriod,
  now,
  timeZone = defaultTimeZone,
  weeklyTarget = null,
  preview = false,
  loadDescription: loadDescriptionProp,
}: {
  initialJobs: BoardJob[];
  /**
   * The user's status history (Spec 13), feeding the time-based metrics in
   * Spec 14. Defaults to empty so a surface without history — `/preview` before
   * its fixtures, a pre-Phase-17 board — renders "—" instead of a made-up number.
   */
  events?: JobEvent[];
  initialSelectedId?: string | null;
  /**
   * Which tab the URL asked for, already narrowed by `resolveBoardTab` on the
   * server. Server-rendered rather than corrected in an effect, so a link to
   * `?tab=analytics` paints the analytics panel on the first frame — and so the
   * a11y gate, which only reaches these surfaces through `/preview`'s SSR, sees
   * whichever one it asked for.
   */
  initialTab?: BoardTab;
  /**
   * The period the URL asked for, already narrowed by `resolvePeriod` on the
   * server (Spec 34 §2). Omitted means the viewer's current month.
   */
  initialPeriod?: Period;
  /**
   * Reference instant for the silence timer (Spec 10 §7), in epoch ms, taken in
   * the **server render**. Never `Date.now()` during render — that desynchronises
   * hydration; see the note on `BoardContextValue.now`.
   */
  now: number;
  /**
   * The viewer's IANA zone, resolved on the server from the `DIA_TZ` cookie
   * (Spec 24 §2). Defaults to UTC, which is what a first-time visitor gets for
   * one render before `<TimeZoneSync />` corrects the cookie.
   */
  timeZone?: string;
  /** The user's weekly application target; `null` (the default) means unset. */
  weeklyTarget?: number | null;
  /** Mock mode: mutate the store optimistically and skip the Server Actions. */
  preview?: boolean;
  /**
   * Where a posting's text comes from (Spec 23 §3.3). Defaults to the Server
   * Action; `/preview` has no server, so it injects a loader that resolves from
   * the fixtures. One seam, one more injected function — the same shape `preview`
   * already gives every other mutation.
   */
  loadDescription?: (id: string) => Promise<string | null>;
}) {
  const tTabs = useTranslations('dashboard.tabs');
  const tBoard = useTranslations('board');
  const tDetail = useTranslations('job.detail');
  const [store] = useState(() => createBoardStore(initialJobs));
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [tab, setTab] = useState<BoardTab>(initialTab);
  // The default is derived from the server's `now` and zone, never from the
  // clock during render, so server and client agree on "this month".
  const defaultPeriod = useMemo(() => currentMonthPeriod(now, timeZone), [now, timeZone]);
  const [period, setPeriodState] = useState<Period>(initialPeriod ?? defaultPeriod);
  /**
   * Same URL posture as the tab: `history.replaceState`, not `router.replace`.
   * The server render only needs the initial value, so a soft navigation per
   * change would re-run the page's reads for identical data, and a filter
   * change is not a history entry.
   */
  const setPeriod = useCallback(
    (next: Period) => {
      setPeriodState(next);
      window.history.replaceState(
        null,
        '',
        periodUrl(
          window.location.pathname + window.location.search + window.location.hash,
          next,
          defaultPeriod,
        ),
      );
    },
    [defaultPeriod],
  );
  /**
   * The job whose deletion is awaiting confirmation (`null` = nothing pending).
   *
   * The id alone would not do: the dialog names the job, and the row is about to
   * leave the store — holding the record means the confirmation keeps saying
   * what it is about right up to the moment it is gone.
   */
  const [pendingDelete, setPendingDelete] = useState<BoardJob | null>(null);
  /**
   * Was the pending deletion requested *from the open detail dialog*? Transient
   * bookkeeping for one round trip, so a ref rather than state — it never needs
   * to cause a render of its own, and it is always read after the state it
   * accompanies has already been set.
   */
  const reopenDetail = useRef(false);
  // A counter, not a boolean: two offers in a row must each fire, and a boolean
  // that is already `true` cannot re-trigger the effect.
  const [offerWins, setOfferWins] = useState(0);
  /**
   * Posting texts fetched on demand (Spec 23 §3.3), keyed by job id.
   *
   * A ref, not state: nothing re-renders when it changes — the dialog awaits the
   * promise and holds the result itself. `undefined` means "never loaded" and
   * `null` means "loaded, and the posting has no text"; those are different
   * answers, which is the whole reason `BoardJob` drops the field instead of
   * carrying it as a nullable one.
   */
  const descriptions = useRef(new Map<string, string | null>());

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

  /**
   * Deleting asks first (see `DeleteJobDialog`). `remove` therefore *requests* a
   * deletion rather than performing one — both call sites (the card's ⋮ menu and
   * the detail dialog) keep calling exactly what they called before, so neither
   * can end up with its own idea of whether a confirmation is required.
   *
   * When the request comes *from* the detail dialog, that dialog is closed first.
   * The two dialogs are siblings rather than nested, so leaving both open means
   * two modal focus traps over each other and an `Escape` that dismisses both —
   * the confirmation would be answered "no" while the detail vanished anyway.
   * Cancelling puts the user back where they were.
   */
  const remove = useCallback<BoardContextValue['remove']>(
    (id) => {
      const job = store.getState().jobs.find((j) => j.id === id);
      if (!job) return;
      reopenDetail.current = selectedId === id;
      if (reopenDetail.current) setSelectedId(null);
      setPendingDelete(job);
    },
    [store, selectedId],
  );

  const cancelDelete = useCallback(() => {
    if (reopenDetail.current && pendingDelete) setSelectedId(pendingDelete.id);
    reopenDetail.current = false;
    setPendingDelete(null);
  }, [pendingDelete]);

  const confirmDelete = useCallback(
    (job: BoardJob) => {
      const id = job.id;
      reopenDetail.current = false;
      setPendingDelete(null);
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

  /**
   * Archive/restore toggle `archived_at` only — never `status` — so the
   * `touch_status_changed_at` trigger cannot fire and reset Spec 10's silence
   * clock on a job the user is simply putting away or bringing back.
   */
  const archive = useCallback<BoardContextValue['archive']>(
    (id) => {
      const job = store.getState().jobs.find((j) => j.id === id);
      if (!job) return;
      const previous = job.archived_at;
      store.getState().applyUpdate(id, { archived_at: new Date().toISOString() });
      if (preview) {
        toast.success(tBoard('archived'));
        return;
      }
      void archiveJob(id).then((res) => {
        if (res.error) {
          store.getState().applyUpdate(id, { archived_at: previous });
          toast.error(tBoard('archiveError'));
        } else {
          toast.success(tBoard('archived'));
        }
      });
    },
    [store, tBoard, preview],
  );

  const restore = useCallback<BoardContextValue['restore']>(
    (id) => {
      const job = store.getState().jobs.find((j) => j.id === id);
      if (!job) return;
      const previous = job.archived_at;
      store.getState().applyUpdate(id, { archived_at: null });
      if (preview) {
        toast.success(tBoard('restored'));
        return;
      }
      void restoreJob(id).then((res) => {
        if (res.error) {
          store.getState().applyUpdate(id, { archived_at: previous });
          toast.error(tBoard('restoreError'));
        } else {
          toast.success(tBoard('restored'));
        }
      });
    },
    [store, tBoard, preview],
  );

  const save = useCallback<BoardContextValue['save']>(
    async (id, patch) => {
      const job = store.getState().jobs.find((j) => j.id === id);
      if (!job) return false;

      // `description` is not in the store at all (Spec 23 §3.2) — it lives in the
      // on-demand cache. Splitting it out here keeps the optimistic board update
      // from re-introducing the very field the type removed, and keeps the
      // rollback snapshot honest: `record.description` would be `undefined`, and
      // restoring that on failure would write `undefined` over nothing.
      const { description, ...boardPatch } = patch;
      const record = job as unknown as Record<string, unknown>;
      const previous = Object.fromEntries(
        Object.keys(boardPatch).map((key) => [key, record[key]]),
      ) as Partial<BoardJob>;
      const previousDescription = descriptions.current.get(id);

      store.getState().applyUpdate(id, boardPatch as Partial<BoardJob>);
      if (description !== undefined) descriptions.current.set(id, description);
      if (preview) {
        toast.success(tDetail('saved'));
        return true;
      }
      const res = await updateJob(id, patch);
      if (res.error) {
        store.getState().applyUpdate(id, previous);
        if (description !== undefined) {
          // `undefined` means "never loaded"; deleting restores exactly that, so a
          // reopened dialog re-fetches instead of showing the edit that failed.
          if (previousDescription === undefined) descriptions.current.delete(id);
          else descriptions.current.set(id, previousDescription);
        }
        toast.error(tDetail('saveError'));
        return false;
      }
      toast.success(tDetail('saved'));
      return true;
    },
    [store, tDetail, preview],
  );

  const loadDescription = useCallback<BoardContextValue['loadDescription']>(
    async (id) => {
      const cached = descriptions.current.get(id);
      if (cached !== undefined) return cached;

      if (loadDescriptionProp) {
        const injected = await loadDescriptionProp(id);
        descriptions.current.set(id, injected);
        return injected;
      }

      const res = await getJobDescription(id);
      // Reject, never resolve to null: `null` is a posting with no text, and the
      // dialog must be able to tell that apart from a read that failed.
      if (res.error) throw new Error(res.error);
      const text = res.description ?? null;
      descriptions.current.set(id, text);
      return text;
    },
    [loadDescriptionProp],
  );

  const create = useCallback<BoardContextValue['create']>(
    async (input) => {
      if (preview) {
        // The playground has no session, so it demonstrates the feature against
        // the store instead of failing at the network. Everything the board reads
        // must be present, so the row is synthesized in full rather than partially.
        const job = synthesizeJob(input);
        store.getState().addJob(job);
        // Seed the cache so reopening the new card shows the text that was just
        // typed — the injected preview loader only knows about the fixtures.
        descriptions.current.set(job.id, input.description ?? null);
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
    timeZone,
    weeklyTarget,
    events,
    period,
    defaultPeriod,
    setPeriod,
    openDetail: (id) => setSelectedId(id),
    closeDetail: () => setSelectedId(null),
    move,
    remove,
    archive,
    restore,
    save,
    create,
    loadDescription,
  };

  return (
    <BoardContextProvider value={value}>
      {/*
        The entrance is scoped to these two blocks rather than to each job card:
        the board re-renders on every optimistic mutation, so per-card reveals
        would replay the animation every time a job moved (Spec 08 §5a).
      */}
      <Reveal trigger="mount">
        <PeriodFilter />
      </Reveal>
      <Reveal trigger="mount">
        <BoardSummary />
      </Reveal>
      <Reveal trigger="mount" index={1}>
        {/*
          The tab is in the URL (`?tab=analytics`), synced with
          `history.replaceState` rather than `router.replace`: the server render
          does not depend on the tab beyond its initial value, so a soft
          navigation per click would re-run the page's four Supabase reads to
          produce identical markup — and two tabs on one page are not two history
          entries, so pushing them would make Back mean *previous tab* and trap
          the user on the dashboard. Exactly the posture `/settings` takes.
        */}
        <Tabs
          value={tab}
          onValueChange={(next) => {
            const value = next as BoardTab;
            setTab(value);
            // The fragment is carried through: `boardTabUrl` preserves whatever
            // it is given, so dropping it here would silently strip a `#`
            // target from the address bar on a tab click.
            window.history.replaceState(
              null,
              '',
              boardTabUrl(
                window.location.pathname + window.location.search + window.location.hash,
                value,
              ),
            );
          }}
        >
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
      <DeleteJobDialog
        job={pendingDelete}
        onCancel={cancelDelete}
        onConfirm={() => pendingDelete && confirmDelete(pendingDelete)}
      />
      <OfferCelebration trigger={offerWins} />
    </BoardContextProvider>
  );
}

/**
 * A complete `BoardJob` for `/preview`, where there is no database to return one.
 *
 * Deliberately fills every field the board reads — a partial object would render
 * fine and then crash the moment something touched a missing timestamp. The typed
 * `description` is pulled out rather than spread in: the board never holds one
 * (Spec 23 §3.2), and the caller puts it in the on-demand cache instead.
 */
function synthesizeJob(input: JobCreate): BoardJob {
  const now = new Date().toISOString();
  // Parsed rather than asserted: `BoardJob` strips unknown keys, so the typed
  // `description` the form collected is dropped here by the same mechanism that
  // drops it from a DB row (`boardJobFromRow`), instead of riding a spread into
  // the store. The caller puts it in the on-demand cache.
  return BoardJob.parse({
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
  });
}
