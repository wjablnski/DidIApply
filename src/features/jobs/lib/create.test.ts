import { describe, expect, it } from 'vitest';

import { JobCreate, JobUpdate, ManualJobUpdate, updateSchemaForSource } from '@/types/job';
import { DUPLICATE_URL, toCreateInsert } from './create';

const NOW = new Date('2026-07-21T12:00:00Z');
const USER = '00000000-0000-4000-8000-000000000000';

/** The minimum a user must type: the two `NOT NULL` columns plus a lane. */
const minimal = { title: 'Backend Engineer', company: 'Acme', status: 'saved' };

describe('JobCreate', () => {
  it('accepts the minimum — only title, company and status are required', () => {
    const parsed = JobCreate.safeParse(minimal);
    expect(parsed.success).toBe(true);
    // Everything else defaults to null rather than being absent, so the insert
    // shape is the same whether or not the user opened the optional section.
    expect(parsed.success && parsed.data.salary_min).toBeNull();
    expect(parsed.success && parsed.data.work_mode).toBeNull();
  });

  it.each([
    ['a missing title', { ...minimal, title: undefined }],
    ['a blank title', { ...minimal, title: '   ' }],
    ['a missing company', { ...minimal, company: undefined }],
    ['an unknown status', { ...minimal, status: 'archived' }],
    ['a non-http url', { ...minimal, url: 'javascript:alert(1)' }],
    ['a two-letter currency', { ...minimal, currency: 'PL' }],
    ['a negative salary', { ...minimal, salary_min: -1 }],
  ])('rejects %s', (_label, input) => {
    expect(JobCreate.safeParse(input).success).toBe(false);
  });

  it('rejects salary_max below salary_min, like the DB CHECK does', () => {
    const parsed = JobCreate.safeParse({ ...minimal, salary_min: 9000, salary_max: 5000 });
    expect(parsed.success).toBe(false);
    expect(parsed.success === false && parsed.error.issues[0].path).toEqual(['salary_max']);
  });

  it('accepts an absent url, but not an empty string', () => {
    // A blank field is not an error — but it must arrive as null. `''` is not a
    // link, and the column's `check (url ~ '^https?://')` would reject it as a
    // raw constraint error after the round trip. The form normalizes it.
    expect(JobCreate.safeParse({ ...minimal, url: null }).success).toBe(true);
    expect(JobCreate.safeParse(minimal).success).toBe(true);
    expect(JobCreate.safeParse({ ...minimal, url: '' }).success).toBe(false);
  });

  it.each([
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
  ])('rejects a %s url — z.url() alone would accept it', (_label, url) => {
    // Not merely a malformed link: the card feeds `job.url` to `window.open`,
    // so an accepted `javascript:` URL is a stored script-execution sink.
    expect(JobCreate.safeParse({ ...minimal, url }).success).toBe(false);
  });

  it('rejects stray keys instead of silently dropping them', () => {
    // `.strict()` — a payload trying to set ghost_score or source must fail loudly.
    expect(JobCreate.safeParse({ ...minimal, ghost_score: 0 }).success).toBe(false);
    expect(JobCreate.safeParse({ ...minimal, source: 'extension' }).success).toBe(false);
    expect(JobCreate.safeParse({ ...minimal, user_id: USER }).success).toBe(false);
  });

  it('normalizes the currency to upper case', () => {
    const parsed = JobCreate.safeParse({ ...minimal, currency: 'pln' });
    expect(parsed.success && parsed.data.currency).toBe('PLN');
  });
});

describe('updateSchemaForSource', () => {
  // The whole point of the `source` column: the permission comes from the row,
  // not the payload, so a crafted request cannot widen its own permissions.
  it('gives an extracted job the narrow schema', () => {
    expect(updateSchemaForSource('extension')).toBe(JobUpdate);
  });

  it('gives a user-authored job the wide schema', () => {
    expect(updateSchemaForSource('manual')).toBe(ManualJobUpdate);
  });

  it('lets a manual row edit a field an extracted row may not', () => {
    const patch = { company: 'Corrected Name' };
    expect(updateSchemaForSource('manual').safeParse(patch).success).toBe(true);
    expect(updateSchemaForSource('extension').safeParse(patch).success).toBe(false);
  });

  it('still lets an extracted row edit the two fields the user owns', () => {
    for (const patch of [{ status: 'applied' }, { description: 'called back' }]) {
      expect(updateSchemaForSource('extension').safeParse(patch).success).toBe(true);
    }
  });

  it('keeps the salary ordering rule on manual edits', () => {
    const schema = updateSchemaForSource('manual');
    expect(schema.safeParse({ salary_min: 100, salary_max: 50 }).success).toBe(false);
    // A partial patch touching only one end has nothing to compare against.
    expect(schema.safeParse({ salary_max: 50 }).success).toBe(true);
  });
});

describe('toCreateInsert', () => {
  const create = (over: Record<string, unknown> = {}) =>
    toCreateInsert(JobCreate.parse({ ...minimal, ...over }), USER, NOW);

  it('marks the row as user-authored and unscored', () => {
    const row = create();
    expect(row.source).toBe('manual');
    // Not a verdict — the heuristics score posting signals a typed job does not
    // have. `source` is what lets the badge say "not assessed" rather than lie
    // with a green "Clear".
    expect(row.ghost_score).toBe(0);
    expect(row.ghost_reasons).toEqual([]);
    expect(row.source_url).toBeNull();
  });

  it('scopes the row to the user', () => {
    expect(create().user_id).toBe(USER);
  });

  it('stamps applied_at when the job is created already in applied', () => {
    // A job in `applied` must always carry the timestamp — the silence timer
    // (Spec 10) depends on the invariant, and this is the one path that could
    // otherwise create a hole in it.
    expect(create({ status: 'applied' }).applied_at).toBe(NOW.toISOString());
  });

  it('leaves applied_at null for every other status', () => {
    for (const status of ['saved', 'interviewing', 'offer', 'rejected', 'ghosted'] as const) {
      expect(create({ status }).applied_at).toBeNull();
    }
  });

  it('turns blank optional fields into NULL rather than empty strings', () => {
    const row = create({ description: '   ' });
    expect(row.url).toBeNull();
    expect(row.description).toBeNull();
  });

  it('trims the required text fields', () => {
    const row = create({ title: '  Backend Engineer  ', company: '  Acme  ' });
    expect(row.title).toBe('Backend Engineer');
    expect(row.company).toBe('Acme');
  });

  it('passes the optional facts through untouched', () => {
    const row = create({
      salary_min: 12000,
      salary_max: 18000,
      currency: 'PLN',
      work_mode: 'remote',
      contract_type: 'full_time',
      seniority: 'senior',
    });
    expect(row).toMatchObject({
      salary_min: 12000,
      salary_max: 18000,
      currency: 'PLN',
      work_mode: 'remote',
      contract_type: 'full_time',
      seniority: 'senior',
    });
  });
});

describe('DUPLICATE_URL', () => {
  it('is a stable sentinel, not a user-facing message', () => {
    // Server Actions have no locale, so the duplicate case has to cross the
    // boundary as a code the dialog can translate.
    expect(DUPLICATE_URL).toBe('duplicate_url');
  });
});
