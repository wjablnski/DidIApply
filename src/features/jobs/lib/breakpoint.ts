'use client';

import { useSyncExternalStore } from 'react';

/**
 * Below this, the board is one lane at a time rather than six columns
 * (Spec 29 §2) — matches Tailwind's `sm` breakpoint so the switch lines up
 * with every other responsive rule in the app.
 */
export const DESKTOP_QUERY = '(min-width: 40rem)';

function subscribe(onChange: () => void): () => void {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

/**
 * Desktop, always — not a guess but the literal SSR truth: the server has no
 * viewport. Every existing test, the a11y gate and `/preview` reach the board
 * only through this render, so pinning it to desktop keeps that whole surface
 * exercising the render path it has always exercised; a phone gets one frame
 * of the desktop layout before hydration swaps it, which is the accepted cost
 * (Spec 29 §3.3) rather than a defect to chase.
 */
function getServerSnapshot(): boolean {
  return true;
}

/**
 * Which board layout to mount. `matchMedia` is read from `useSyncExternalStore`
 * rather than during render (a server/client mismatch by construction, same
 * trap Spec 24 hit with the viewer's timezone) or from an effect (leaves the
 * SSR output empty, and the a11y gate never sees the mobile layout at all).
 *
 * This is the one place that is allowed to decide the layout: `board.tsx`
 * renders exactly one branch off this value, never both, because rendering
 * both would register every draggable id with dnd-kit twice and silently
 * lose the loser (Spec 29 §3.3).
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
