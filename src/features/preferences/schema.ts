import { z } from 'zod';

/**
 * User preferences (Spec 24 §4) — the boundary schema for the one piece of new
 * stored state in Tier 6.
 *
 * The bounds are duplicated in the column's `check` on purpose: "1–100" is a fact
 * about the data, not about one code path, so the database enforces it even if a
 * future writer forgets this schema.
 */

/**
 * A weekly application target. `null` means **no target**, which is a real,
 * settable choice — the product never invents a goal for the user, and setting
 * one has to be undoable (Spec 24 §4).
 */
export const WeeklyTarget = z
  .number()
  .int()
  .min(1)
  .max(100)
  .nullable();
export type WeeklyTarget = z.infer<typeof WeeklyTarget>;

/**
 * Parse an untrusted target (a form value, a DB column) into `WeeklyTarget`,
 * falling back to "no target" rather than throwing. A stored value outside the
 * range should degrade to *unset*, not break the dashboard.
 */
export function resolveWeeklyTarget(value: unknown): WeeklyTarget {
  const parsed = WeeklyTarget.safeParse(value ?? null);
  return parsed.success ? parsed.data : null;
}
