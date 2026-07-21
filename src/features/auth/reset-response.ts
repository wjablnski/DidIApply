/**
 * The single response every reset request produces (Spec 12 §4).
 *
 * The whole point of this module is that the mapping is **explicit and total**:
 * every outcome the request step can reach is listed, and every one of them
 * returns the identical state. A future branch that returns something different
 * for, say, a rate-limited call fails the test rather than quietly reopening the
 * oracle.
 *
 * Why it matters: a form that distinguishes "we sent you a link" from "no account
 * with that email" is a free account-existence oracle. An attacker harvests valid
 * addresses and moves on to credential stuffing against a far smaller haystack.
 * The same applies to being throttled — if being rate-limited looked different
 * from succeeding, the limiter would become the oracle this closes.
 */

export type ResetOutcome =
  /** Supabase accepted the request and an email is on its way. */
  | 'sent'
  /** No account for that address. Supabase reports success here anyway. */
  | 'unknown_address'
  /** Our own limiter refused before Supabase was called. */
  | 'rate_limited'
  /** Supabase or the network failed. */
  | 'transport_failed';

export const RESET_OUTCOMES: readonly ResetOutcome[] = [
  'sent',
  'unknown_address',
  'rate_limited',
  'transport_failed',
];

/**
 * The two form states, defined here rather than beside their Server Actions.
 *
 * A `'use server'` module may only export async functions: a `export type { … }`
 * re-export compiles to a runtime reference and the page 500s with
 * `ReferenceError` — in the **production build only**, so typecheck and dev both
 * pass and an e2e run is the first thing that notices.
 */
export interface ResetRequestState {
  message?: string;
  fieldErrors?: { email?: string };
}

export interface NewPasswordState {
  error?: string;
  fieldErrors?: { password?: string; confirm?: string };
}

/**
 * The confirmation shown for **every** outcome.
 *
 * `outcome` is accepted and deliberately unused: it documents that the caller
 * knows which case it is in and is choosing not to reveal it, and it gives the
 * test something to enumerate over.
 */
export function resetResponseFor(outcome: ResetOutcome, message: string): ResetRequestState {
  void outcome;
  return { message };
}
