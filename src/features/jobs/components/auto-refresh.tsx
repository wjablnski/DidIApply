'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

/** Slow poll while the tab is visible; focus/visibility are the primary triggers. */
const POLL_MS = 60_000;

/**
 * The floor between two refreshes, whatever asked for them.
 *
 * Alt-tabbing back fires `focus` **and** `visibilitychange`, so one switch to the
 * board ran the whole dashboard read twice, back to back — four Supabase queries
 * each time, two of them paged. A user moving between a job board and this app
 * does that dozens of times an hour.
 */
const MIN_INTERVAL_MS = 15_000;

/**
 * Keeps the dashboard in sync with jobs saved outside it — the extension captures
 * a posting on Apply-click in a different tab, so the Server Component's data goes
 * stale with no client-side event to notice it.
 *
 * Refreshes on tab focus / becoming visible (the moment the user actually looks at
 * the board, which is when staleness matters) plus a slow interval while visible.
 * `router.refresh()` re-runs the Server Component and streams new props down; the
 * shell syncs those into the board store.
 *
 * Both halves are budgeted. The **interval** is a minute rather than thirty
 * seconds: it exists for a tab left open and watched, where a capture lands within
 * a minute either way, and it is not the trigger that matters — focus is, and
 * focus is untouched. The **floor** is the more important of the two, because
 * every trigger passes through it: the duplicate pair a single alt-tab produces
 * collapses to one refresh, and no burst of events can become a burst of queries.
 * The timestamp is a **ref** deliberately — transient state that must never cause
 * a render of its own.
 */
export function AutoRefresh() {
  const router = useRouter();
  const lastRefresh = useRef(0);

  useEffect(() => {
    const refreshIfVisible = (): void => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRefresh.current < MIN_INTERVAL_MS) return;
      lastRefresh.current = now;
      router.refresh();
    };

    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    const timer = window.setInterval(refreshIfVisible, POLL_MS);

    return () => {
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
      window.clearInterval(timer);
    };
  }, [router]);

  return null;
}
