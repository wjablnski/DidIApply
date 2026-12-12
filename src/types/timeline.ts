import { z } from 'zod';

import { JobStatus } from './job';

/**
 * Application history and notes (Spec 13).
 *
 * Two shapes on purpose. A **note** is authored, edited and deleted by the user;
 * an **event** is an immutable fact about what happened, written by a database
 * trigger and never updated. Merging them would force a choice between mutable
 * history and uneditable notes.
 */

export const JOB_EVENT_TYPES = ['created', 'applied', 'status_changed'] as const;
export const JobEventType = z.enum(JOB_EVENT_TYPES);
export type JobEventType = z.infer<typeof JobEventType>;

export const JobEvent = z.object({
  id: z.uuid(),
  job_id: z.uuid(),
  type: JobEventType,
  from_status: JobStatus.nullable().default(null),
  to_status: JobStatus.nullable().default(null),
  /**
   * The move was made by the daily auto-ghost job, not by the user (Spec 34 §3).
   * Optional so rows read without the column (the board's own select) and
   * fixtures from before migration 0018 still parse; absent means "by the user".
   */
  automatic: z.boolean().optional(),
  created_at: z.string(),
});
export type JobEvent = z.infer<typeof JobEvent>;

export const JobNote = z.object({
  id: z.uuid(),
  job_id: z.uuid(),
  body: z.string().min(1),
  created_at: z.string(),
  updated_at: z.string(),
});
export type JobNote = z.infer<typeof JobNote>;

/** What a user may write. Trimmed, bounded to match the column's CHECK. */
export const NoteInput = z.object({
  body: z.string().trim().min(1).max(5000),
});
export type NoteInput = z.infer<typeof NoteInput>;

/** One row of the rendered timeline — an event or a note, on one scale. */
export type TimelineEntry =
  | { kind: 'event'; at: string; id: string; event: JobEvent }
  | { kind: 'note'; at: string; id: string; note: JobNote };
