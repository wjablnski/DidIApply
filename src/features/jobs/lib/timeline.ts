/**
 * Building the rendered timeline (Spec 13 §5).
 *
 * Pure: events and notes in, one ordered list out. The component renders what
 * this returns, so the ordering rules — which are the only place this can go
 * wrong — are unit-tested rather than eyeballed.
 */

import type { JobEvent, JobNote, TimelineEntry } from '@/types/timeline';

/**
 * Merge events and notes into one list, **newest first**.
 *
 * Newest first because the timeline lives in a dialog someone opened to find out
 * *what just happened*; making them scroll past the application to reach the
 * latest call would be backwards.
 *
 * Ties break on `id` so the order is **total**. Two entries can share a
 * timestamp — the `created` and `applied` events for a job captured straight
 * into `applied` are written by the same trigger in the same statement, so they
 * are written at the same `now()`. Without a tie-break their order would be
 * whatever Postgres returned that time, and the list would flicker between
 * renders.
 */
export function buildTimeline(
  events: ReadonlyArray<JobEvent>,
  notes: ReadonlyArray<JobNote>,
): TimelineEntry[] {
  const entries: TimelineEntry[] = [
    ...events.map((event) => ({
      kind: 'event' as const,
      at: event.created_at,
      id: event.id,
      event,
    })),
    ...notes.map((note) => ({ kind: 'note' as const, at: note.created_at, id: note.id, note })),
  ];

  return entries.sort((a, b) => {
    const delta = Date.parse(b.at) - Date.parse(a.at);
    if (delta !== 0 && Number.isFinite(delta)) return delta;
    return a.id.localeCompare(b.id);
  });
}

/**
 * The catalog key describing an event, under `job.timeline.event.*`.
 *
 * Returns a **key**, never a sentence. Rendering history from a stored English
 * string is the mistake the ghost reasons made — they were persisted with
 * English labels and stayed English in the Polish UI until Phase 11 had to
 * retrofit codes. History outlives the copy that describes it.
 */
export type EventMessageKey = 'created' | 'applied' | 'moved' | 'movedFrom' | 'unknown';

export function eventMessageKey(event: Pick<JobEvent, 'type' | 'from_status'>): EventMessageKey {
  switch (event.type) {
    case 'created':
      return 'created';
    case 'applied':
      return 'applied';
    case 'status_changed':
      // The first move has no meaningful "from" to name in a sentence.
      return event.from_status ? 'movedFrom' : 'moved';
    default:
      // An event type added by a later migration and read by an older client
      // degrades to something neutral rather than throwing inside a dialog.
      return 'unknown';
  }
}

/** Did this job ever reach `applied`? Used to explain an empty timeline. */
export function hasHistory(
  events: ReadonlyArray<JobEvent>,
  notes: ReadonlyArray<JobNote>,
): boolean {
  return events.length > 0 || notes.length > 0;
}
