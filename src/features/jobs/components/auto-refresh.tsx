'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Slow poll while the tab is visible; focus/visibility are the primary triggers. */
const POLL_MS = 30_000;

/**
 * Keeps the dashboard in sync with jobs saved outside it — the extension captures
 * a posting on Apply-click in a different tab, so the Server Component's data goes
 * stale with no client-side event to notice it.
 *
 * Refreshes on tab focus / becoming visible (the moment the user actually looks at
 * the board, which is when staleness matters) plus a slow interval while visible.
 * `router.refresh()` re-runs the Server Component and streams new props down; the
 * shell syncs those into the board store.
 */
export function AutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    const refreshIfVisible = (): void => {
      if (document.visibilityState === 'visible') router.refresh();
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
