import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { GHOST_DAYS } from '@/features/ghostbuster/employer-response';
import { SILENCE_THRESHOLDS } from './silence';

/**
 * Migration 0018 moves `applied` jobs to `ghosted` after N days (Spec 34 §3).
 * SQL cannot import the TypeScript threshold, so this test is what keeps the
 * two in agreement: the badge on a card must not say "likely ghosted" on a day
 * the database disagrees about.
 */
const sql = readFileSync(
  join(process.cwd(), 'supabase', 'migrations', '0018_auto_ghost.sql'),
  'utf8',
);

describe('migration 0018 — auto-ghost', () => {
  it('uses the same threshold as the silence timer and the employer signal', () => {
    const match = sql.match(/status_changed_at <= now\(\) - interval '(\d+) days'/);
    expect(match).not.toBeNull();
    const days = Number(match?.[1]);
    expect(days).toBe(SILENCE_THRESHOLDS.applied.ghosted_likely);
    expect(days).toBe(GHOST_DAYS);
  });

  it('only ever moves `applied` jobs, and only to `ghosted`', () => {
    expect(sql).toMatch(/set status = 'ghosted'\s+where status = 'applied'/);
  });

  it('is not callable by any client role', () => {
    expect(sql).toMatch(
      /revoke all on function public\.auto_ghost_stale_applications\(\) from public, anon, authenticated;/,
    );
  });
});
