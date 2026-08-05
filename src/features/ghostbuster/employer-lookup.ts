/**
 * The shared shape of "ask the employer-response aggregate before scoring"
 * (Spec 33 §4, §6).
 *
 * Mirrors `detectDuplicate` (Spec 18 §3.3) on purpose: the RPC call itself
 * stays in the route (outside the unit gate), and what is worth testing is
 * the advisory decision around it, so the query arrives as an injected
 * loader.
 */

import type { EmployerResponseStats } from './employer-response';

/** Loads the aggregate for one company. Injected so the decision is testable. */
export type EmployerStatsLoader = () => Promise<EmployerResponseStats | null>;

/**
 * Look up the employer's response history, or null.
 *
 * **Never throws, and never rejects.** The signal is advisory (Spec 33 §4.1) —
 * it runs on the scan path too (`persist: false`), and a lookup failure must
 * degrade to "no employer reason", never to a failed capture. This is the same
 * contract `detectDuplicate` already follows for the duplicate scan.
 */
export async function lookupEmployerStats(
  load: EmployerStatsLoader,
): Promise<EmployerResponseStats | null> {
  try {
    return await load();
  } catch {
    return null;
  }
}
