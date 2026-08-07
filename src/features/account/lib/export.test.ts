import { describe, expect, it } from 'vitest';

import type { Job } from '@/types/job';
import type { JobEvent, JobNote } from '@/types/timeline';
import {
  EXPORT_FORMAT_VERSION,
  JOBS_CSV_COLUMNS,
  buildExportDocument,
  csvField,
  jobsToCsv,
  type ExportProfile,
} from './export';

const PROFILE: ExportProfile = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'user@example.com',
  display_name: null,
  weekly_application_target: 5,
  created_at: '2026-01-01T00:00:00.000Z',
};

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    id: '22222222-2222-2222-2222-222222222222',
    user_id: PROFILE.id,
    title: 'Backend Engineer',
    company: 'Acme',
    company_key: 'acme',
    salary_min: 18000,
    salary_max: 24000,
    currency: 'PLN',
    work_mode: 'remote',
    contract_type: 'contract',
    seniority: 'senior',
    description: 'A normal description.',
    status: 'applied',
    url: 'https://example.com/jobs/1',
    ghost_score: 12,
    ghost_reasons: [{ code: 'no_salary_disclosed', label: 'No salary', weight: 12, severity: 'low' }],
    source_url: 'https://example.com/jobs/1',
    source: 'extension',
    applied_at: '2026-01-02T00:00:00.000Z',
    status_changed_at: '2026-01-02T00:00:00.000Z',
    position: null,
    duplicate_of: null,
    duplicate_status: null,
    alternate_urls: [],
    next_action_at: null,
    archived_at: null,
    created_at: '2026-01-02T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
    ...overrides,
  };
}

const EVENT: JobEvent = {
  id: '33333333-3333-3333-3333-333333333333',
  job_id: '22222222-2222-2222-2222-222222222222',
  type: 'applied',
  from_status: 'saved',
  to_status: 'applied',
  created_at: '2026-01-02T00:00:00.000Z',
};

const NOTE: JobNote = {
  id: '44444444-4444-4444-4444-444444444444',
  job_id: '22222222-2222-2222-2222-222222222222',
  body: 'Recruiter called.',
  created_at: '2026-01-03T00:00:00.000Z',
  updated_at: '2026-01-03T00:00:00.000Z',
};

describe('buildExportDocument', () => {
  it('assembles the full portable document with an injected timestamp', () => {
    const doc = buildExportDocument({
      profile: PROFILE,
      jobs: [makeJob()],
      events: [EVENT],
      notes: [NOTE],
      now: new Date('2026-07-27T10:30:00.000Z'),
    });

    expect(doc.exported_at).toBe('2026-07-27T10:30:00.000Z');
    expect(doc.format_version).toBe(EXPORT_FORMAT_VERSION);
    expect(doc.profile).toEqual(PROFILE);
    // Spec 24 §4: a preference stored on the profile row is the user's data, so
    // an Art. 15 copy that dropped it would be quietly incomplete.
    expect(doc.profile.weekly_application_target).toBe(5);
    expect(doc.jobs).toHaveLength(1);
    expect(doc.events).toEqual([EVENT]);
    expect(doc.notes).toEqual([NOTE]);
  });

  it('passes jobs through verbatim — every column of the row survives', () => {
    const job = makeJob({ duplicate_of: PROFILE.id, alternate_urls: ['https://b.example/x'] });
    const doc = buildExportDocument({
      profile: PROFILE,
      jobs: [job],
      events: [],
      notes: [],
      now: new Date('2026-07-27T00:00:00.000Z'),
    });
    // The document must not drop structured fields the CSV omits.
    expect(doc.jobs[0].ghost_reasons).toEqual(job.ghost_reasons);
    expect(doc.jobs[0].alternate_urls).toEqual(['https://b.example/x']);
    expect(doc.jobs[0].duplicate_of).toBe(PROFILE.id);
  });

  it('handles an empty account — no jobs, no history', () => {
    const doc = buildExportDocument({
      profile: PROFILE,
      jobs: [],
      events: [],
      notes: [],
      now: new Date('2026-07-27T00:00:00.000Z'),
    });
    expect(doc.jobs).toEqual([]);
    expect(doc.events).toEqual([]);
    expect(doc.notes).toEqual([]);
    expect(doc.profile).toEqual(PROFILE);
  });
});

describe('csvField', () => {
  it('renders null and undefined as empty, never the string "null"', () => {
    expect(csvField(null)).toBe('');
    expect(csvField(undefined)).toBe('');
  });

  it('leaves a plain value untouched', () => {
    expect(csvField('Acme')).toBe('Acme');
    expect(csvField(18000)).toBe('18000');
    expect(csvField(0)).toBe('0');
  });

  it('quotes and doubles internal quotes', () => {
    expect(csvField('a "quoted" title')).toBe('"a ""quoted"" title"');
  });

  it('quotes a value containing a comma', () => {
    expect(csvField('Warsaw, Poland')).toBe('"Warsaw, Poland"');
  });

  it('quotes a value containing a newline or carriage return', () => {
    expect(csvField('line one\nline two')).toBe('"line one\nline two"');
    expect(csvField('line one\r\nline two')).toBe('"line one\r\nline two"');
  });

  it('space-joins an array', () => {
    expect(csvField(['https://a.example/x', 'https://b.example/y'])).toBe(
      'https://a.example/x https://b.example/y',
    );
  });
});

describe('jobsToCsv', () => {
  it('starts with the header row of column names', () => {
    const csv = jobsToCsv([]);
    expect(csv).toBe(JOBS_CSV_COLUMNS.join(','));
  });

  it('separates records with CRLF and empties nulls', () => {
    const csv = jobsToCsv([makeJob({ salary_min: null, currency: null })]);
    const [header, row] = csv.split('\r\n');
    expect(header).toBe(JOBS_CSV_COLUMNS.join(','));
    const cells = row.split(',');
    // salary_min (index 6) and currency (index 8) render empty, not "null".
    expect(cells[JOBS_CSV_COLUMNS.indexOf('salary_min')]).toBe('');
    expect(cells[JOBS_CSV_COLUMNS.indexOf('currency')]).toBe('');
  });

  it('keeps a description with commas, quotes and newlines inside one quoted cell', () => {
    const nasty = 'Duties: build, ship.\nUse "clean" code.';
    const csv = jobsToCsv([makeJob({ description: nasty })]);
    // Exactly one record after the header: the embedded newline must not split it.
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(csv).toContain('"Duties: build, ship.\nUse ""clean"" code."');
  });

  it('flattens alternate_urls to a space-joined cell', () => {
    const csv = jobsToCsv([makeJob({ alternate_urls: ['https://a.example/x', 'https://b.example/y'] })]);
    expect(csv).toContain('https://a.example/x https://b.example/y');
  });

  /**
   * Spec 30: "the column joins the export" — a user's own scheduled date and
   * archive state are their data, and an Art. 15/20 copy that dropped them
   * would be quietly incomplete, the same GDPR regression Spec 24 flagged for
   * `weekly_application_target`.
   */
  it('includes next_action_at and archived_at columns', () => {
    expect(JOBS_CSV_COLUMNS).toContain('next_action_at');
    expect(JOBS_CSV_COLUMNS).toContain('archived_at');

    const csv = jobsToCsv([
      makeJob({ next_action_at: '2026-08-10T09:00:00.000Z', archived_at: '2026-07-20T00:00:00.000Z' }),
    ]);
    const [, row] = csv.split('\r\n');
    const cells = row.split(',');
    expect(cells[JOBS_CSV_COLUMNS.indexOf('next_action_at')]).toBe('2026-08-10T09:00:00.000Z');
    expect(cells[JOBS_CSV_COLUMNS.indexOf('archived_at')]).toBe('2026-07-20T00:00:00.000Z');
  });

  it('renders next_action_at empty when unset', () => {
    const csv = jobsToCsv([makeJob({ next_action_at: null })]);
    const [, row] = csv.split('\r\n');
    expect(row.split(',')[JOBS_CSV_COLUMNS.indexOf('next_action_at')]).toBe('');
  });
});
