/**
 * Which sentence the popup shows about the retry queue (Spec 17 §6).
 *
 * "Copy is a diagnosis, not a shrug": *you are offline*, *sign in*, and *the
 * server is unhappy* are three different situations with three different next
 * actions, and the queue already knows which one applies. It lives in `shared/`
 * (not in the popup component, which the coverage gate excludes, and not in
 * `background/queue.ts`, which the popup must not import) so the mapping is
 * unit-tested like every other piece of logic.
 */

import type { QueueState } from './messages';

/** Suffix of a `popup.queue.reason*` catalog key. `null` = nothing to say. */
export type QueueReason = 'auth' | 'offline' | 'rateLimited' | 'server' | 'unknown';

export function queueReason(state: QueueState): QueueReason | null {
  if (state.pending === 0) return null;
  // Checked first: a signed-out user cannot fix anything else until they act,
  // and whatever the last error was, it is not the reason nothing is moving.
  if (state.blockedOnAuth) return 'auth';

  switch (state.lastError?.code) {
    case undefined:
      return 'unknown';
    case 'network_error':
      return 'offline';
    case 'rate_limited':
      return 'rateLimited';
    case 'unauthenticated':
      // A 401 that has not yet been reflected in the auth state — still the
      // sign-in sentence, not a mysterious "the last attempt failed".
      return 'auth';
    case 'internal_error':
      return 'server';
    default:
      return 'unknown';
  }
}
