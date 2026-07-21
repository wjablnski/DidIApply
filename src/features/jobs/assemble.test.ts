import { describe, expect, it } from 'vitest';

import type { ExtractedJobDraft } from '@/types/parse-job';
import { reasonFromCode, summarizeGhost } from '@/features/ghostbuster/rules';
import { assembleParsedJob, draftWarnings, toJobInsert } from './assemble';

function draft(overrides: Partial<ExtractedJobDraft> = {}): ExtractedJobDraft {
  return {
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: 'remote',
    contract_type: 'full_time',
    seniority: null,
    description: 'Build things.',
    url: 'https://acme.example/jobs/1',
    postedAt: null,
    validThrough: null,
    ...overrides,
  };
}

describe('draftWarnings', () => {
  it('notes the adapter fallback, missing salary, and missing description', () => {
    const warnings = draftWarnings(
      draft({ salary_min: null, salary_max: null, description: null }),
      'adapter',
    );
    expect(warnings).toEqual([
      'Structured data (JSON-LD) unavailable; used a site adapter.',
      'No salary found in the posting.',
      'No description extracted.',
    ]);
  });

  it('is empty for a complete JSON-LD draft', () => {
    expect(draftWarnings(draft({ salary_min: 100 }), 'json-ld')).toEqual([]);
  });
});

describe('assembleParsedJob', () => {
  it('scores the heuristic reasons and shapes the payload', () => {
    const heuristicReasons = [reasonFromCode('no_salary_disclosed'), reasonFromCode('vague_description')];
    const { payload, ghost } = assembleParsedJob({
      extracted: draft(),
      extractor: 'json-ld',
      heuristicReasons,
      sourceUrl: 'https://acme.example/jobs/1',
    });

    const expected = summarizeGhost(heuristicReasons);
    expect(ghost.score).toBe(expected.score);
    expect(payload.ghost_score).toBe(expected.score);
    expect(payload.ghost_reasons.map((r) => r.code)).toEqual(['no_salary_disclosed', 'vague_description']);
    expect(payload.status).toBe('saved');
    expect(payload.source_url).toBe('https://acme.example/jobs/1');
  });

  it('records an Apply-click capture as applied, with a timestamp', () => {
    const now = new Date('2026-07-21T10:42:00.000Z');
    const { payload } = assembleParsedJob({
      extracted: draft(),
      extractor: 'json-ld',
      heuristicReasons: [],
      sourceUrl: 'https://acme.example/jobs/1',
      applied: true,
      now: () => now,
    });
    expect(payload.status).toBe('applied');
    expect(payload.applied_at).toBe('2026-07-21T10:42:00.000Z');
  });

  it('falls back to the real clock when none is injected', () => {
    const before = Date.now();
    const { payload } = assembleParsedJob({
      extracted: draft(),
      extractor: 'json-ld',
      heuristicReasons: [],
      sourceUrl: 'https://acme.example/jobs/1',
      applied: true,
    });
    const stamped = Date.parse(payload.applied_at ?? '');
    expect(stamped).toBeGreaterThanOrEqual(before);
    expect(stamped).toBeLessThanOrEqual(Date.now());
  });

  it('leaves a plain save unapplied', () => {
    const { payload } = assembleParsedJob({
      extracted: draft(),
      extractor: 'json-ld',
      heuristicReasons: [],
      sourceUrl: 'https://acme.example/jobs/1',
    });
    expect(payload.status).toBe('saved');
    expect(payload.applied_at).toBeNull();
  });

  it('keeps a valid extracted url', () => {
    const { payload } = assembleParsedJob({
      extracted: draft({ url: 'https://acme.example/jobs/1' }),
      extractor: 'json-ld',
      heuristicReasons: [],
      sourceUrl: 'https://board.example/x',
    });
    expect(payload.url).toBe('https://acme.example/jobs/1');
  });

  it('falls back to the source url when the extracted url is invalid or null', () => {
    for (const url of [null, 'not-a-url', 'ftp://nope']) {
      const { payload } = assembleParsedJob({
        extracted: draft({ url }),
        extractor: 'adapter',
        heuristicReasons: [],
        sourceUrl: 'https://board.example/x',
      });
      expect(payload.url).toBe('https://board.example/x');
    }
  });

  it('returns warnings alongside the payload', () => {
    const { warnings } = assembleParsedJob({
      extracted: draft({ salary_min: null, salary_max: null }),
      extractor: 'adapter',
      heuristicReasons: [],
      sourceUrl: 'https://x.example',
    });
    expect(warnings).toContain('No salary found in the posting.');
  });
});

describe('toJobInsert', () => {
  it('adds the user id and maps all persisted columns', () => {
    const { payload } = assembleParsedJob({
      extracted: draft({ salary_min: 100, salary_max: 200, currency: 'USD' }),
      extractor: 'json-ld',
      heuristicReasons: [],
      sourceUrl: 'https://x.example',
    });
    const row = toJobInsert(payload, 'user-123');
    expect(row.user_id).toBe('user-123');
    expect(row.title).toBe('Engineer');
    expect(row.salary_min).toBe(100);
    expect(row.currency).toBe('USD');
    expect(row.status).toBe('saved');
    expect(row).not.toHaveProperty('id');
  });
});
