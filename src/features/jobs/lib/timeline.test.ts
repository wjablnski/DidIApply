import { describe, expect, it } from 'vitest';

import { NoteInput, type JobEvent, type JobNote } from '@/types/timeline';
import { buildTimeline, eventMessageKey, hasHistory } from './timeline';

function event(id: string, at: string, over: Partial<JobEvent> = {}): JobEvent {
  return {
    id,
    job_id: 'job',
    type: 'status_changed',
    from_status: 'saved',
    to_status: 'applied',
    created_at: at,
    ...over,
  } as JobEvent;
}

function note(id: string, at: string, body = 'Recruiter called'): JobNote {
  return { id, job_id: 'job', body, created_at: at, updated_at: at };
}

describe('buildTimeline', () => {
  it('interleaves events and notes, newest first', () => {
    const entries = buildTimeline(
      [event('e1', '2026-07-01T10:00:00Z'), event('e2', '2026-07-05T10:00:00Z')],
      [note('n1', '2026-07-03T10:00:00Z')],
    );
    expect(entries.map((e) => e.id)).toEqual(['e2', 'n1', 'e1']);
  });

  it('tags each entry with its kind, so the view never guesses', () => {
    const entries = buildTimeline(
      [event('e1', '2026-07-01T10:00:00Z')],
      [note('n1', '2026-07-02T10:00:00Z')],
    );
    expect(entries.map((e) => e.kind)).toEqual(['note', 'event']);
  });

  it('is a total order — identical timestamps break on id', () => {
    // The `created` and `applied` events for a job captured straight into
    // `applied` are written by one trigger in one statement, so they genuinely
    // share a timestamp. Without a tie-break the list flickers between renders.
    const at = '2026-07-01T10:00:00Z';
    const first = buildTimeline([event('b', at), event('a', at)], []).map((e) => e.id);
    const second = buildTimeline([event('a', at), event('b', at)], []).map((e) => e.id);
    expect(first).toEqual(second);
    expect(first).toEqual(['a', 'b']);
  });

  it('handles an empty history', () => {
    expect(buildTimeline([], [])).toEqual([]);
  });

  it('does not throw on an unparseable timestamp', () => {
    const entries = buildTimeline(
      [event('e1', 'not-a-date'), event('e2', '2026-07-01T10:00:00Z')],
      [],
    );
    expect(entries).toHaveLength(2);
  });
});

describe('eventMessageKey', () => {
  it.each([
    ['created', { type: 'created', from_status: null }, 'created'],
    ['applied', { type: 'applied', from_status: null }, 'applied'],
    ['a move with a known origin', { type: 'status_changed', from_status: 'saved' }, 'movedFrom'],
    ['a move with no origin', { type: 'status_changed', from_status: null }, 'moved'],
  ])('maps %s', (_label, input, expected) => {
    expect(eventMessageKey(input as Pick<JobEvent, 'type' | 'from_status'>)).toBe(expected);
  });

  it('degrades to a neutral key for a type it does not know', () => {
    // An older client reading an event type added by a later migration must not
    // throw inside a dialog.
    const future = { type: 'interview_scheduled', from_status: null } as unknown as JobEvent;
    expect(eventMessageKey(future)).toBe('unknown');
  });

  it('returns a key, never a sentence', () => {
    // History outlives the copy describing it. Storing English and rendering it
    // is the mistake the ghost reasons made and Phase 11 had to retrofit.
    const key = eventMessageKey({ type: 'created', from_status: null });
    expect(key).not.toContain(' ');
  });
});

describe('hasHistory', () => {
  it('is false only when there is nothing at all', () => {
    expect(hasHistory([], [])).toBe(false);
    expect(hasHistory([event('e1', '2026-07-01T10:00:00Z')], [])).toBe(true);
    expect(hasHistory([], [note('n1', '2026-07-01T10:00:00Z')])).toBe(true);
  });
});

describe('NoteInput', () => {
  it('accepts an ordinary note and trims it', () => {
    const parsed = NoteInput.safeParse({ body: '  Called back on Thursday  ' });
    expect(parsed.success && parsed.data.body).toBe('Called back on Thursday');
  });

  it('rejects empty and whitespace-only bodies', () => {
    expect(NoteInput.safeParse({ body: '' }).success).toBe(false);
    expect(NoteInput.safeParse({ body: '   ' }).success).toBe(false);
  });

  it('rejects a body longer than the column allows', () => {
    // Matching the DB CHECK here means the user gets a message, not a 500.
    expect(NoteInput.safeParse({ body: 'x'.repeat(5001) }).success).toBe(false);
    expect(NoteInput.safeParse({ body: 'x'.repeat(5000) }).success).toBe(true);
  });
});
