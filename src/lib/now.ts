import { cache } from 'react';

/**
 * The reference instant for this request, in epoch ms.
 *
 * Feeds the silence timer (Spec 10 §7), which must compare every card against
 * **one** clock reading. Two problems this solves that a bare `Date.now()` does
 * not:
 *
 * 1. **Purity.** Calling `Date.now()` during render is an impure call — React's
 *    compiler rejects it — because a re-render would silently produce a different
 *    value. `cache()` memoizes per request, so every caller in a single render
 *    pass sees the same instant and re-rendering is idempotent.
 * 2. **Hydration.** The value is taken on the server and flows down as a prop.
 *    Reading the clock on the client instead would give a different number than
 *    the server rendered with, and the mismatch surfaces as a hydration error —
 *    the same class of bug as the dnd-kit id mismatch in Phase 12.
 *
 * It advances between requests, and the board re-fetches periodically
 * (`<AutoRefresh />`), which is far finer than a day counter needs.
 */
export const requestNow = cache((): number => Date.now());
