import { describe, expect, it } from 'vitest';

import { GHOST_RULES, reasonFromCode, summarizeGhost } from '@/features/ghostbuster/rules';
import type { LlmJobExtraction } from './extraction';
import { assembleParsedJob, llmReasons, toJobInsert } from './assemble';

function extraction(overrides: Partial<LlmJobExtraction> = {}): LlmJobExtraction {
  return {
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: 'remote',
    contract_type: 'full_time',
    description: 'Build things.',
    url: 'https://acme.example/jobs/1',
    confidence: 0.8,
    warnings: ['salary inferred'],
    ghost_signals: [],
    ...overrides,
  };
}

describe('llmReasons', () => {
  it('maps signals to canonical reasons and folds the note into the label', () => {
    const reasons = llmReasons(extraction({ ghost_signals: [{ code: 'vague_description', note: 'no duties' }] }));
    expect(reasons[0].code).toBe('vague_description');
    expect(reasons[0].label).toBe(`${GHOST_RULES.vague_description.label} — no duties`);
  });

  it('uses the default label when the note is blank', () => {
    const reasons = llmReasons(extraction({ ghost_signals: [{ code: 'evergreen_language', note: '  ' }] }));
    expect(reasons[0].label).toBe(GHOST_RULES.evergreen_language.label);
  });
});

describe('assembleParsedJob', () => {
  it('merges heuristic + LLM reasons and scores them', () => {
    const heuristicReasons = [reasonFromCode('no_salary_disclosed')];
    const ext = extraction({ ghost_signals: [{ code: 'evergreen_language', note: 'always hiring' }] });
    const { payload, ghost } = assembleParsedJob({
      extraction: ext,
      heuristicReasons,
      sourceUrl: 'https://acme.example/jobs/1',
    });

    const expected = summarizeGhost([
      reasonFromCode('no_salary_disclosed'),
      reasonFromCode('evergreen_language'),
    ]);
    expect(ghost.score).toBe(expected.score);
    expect(payload.ghost_score).toBe(expected.score);
    expect(payload.ghost_reasons.map((r) => r.code)).toEqual(['no_salary_disclosed', 'evergreen_language']);
    expect(payload.status).toBe('saved');
    expect(payload.source_url).toBe('https://acme.example/jobs/1');
  });

  it('keeps a valid extracted url', () => {
    const { payload } = assembleParsedJob({
      extraction: extraction({ url: 'https://acme.example/jobs/1' }),
      heuristicReasons: [],
      sourceUrl: 'https://board.example/x',
    });
    expect(payload.url).toBe('https://acme.example/jobs/1');
  });

  it('falls back to the source url when the extracted url is invalid or null', () => {
    for (const url of [null, 'not-a-url', 'ftp://nope']) {
      const { payload } = assembleParsedJob({
        extraction: extraction({ url }),
        heuristicReasons: [],
        sourceUrl: 'https://board.example/x',
      });
      expect(payload.url).toBe('https://board.example/x');
    }
  });

  it('passes confidence and warnings through to parsing metadata', () => {
    const { parsing } = assembleParsedJob({
      extraction: extraction({ confidence: 0.42, warnings: ['a', 'b'] }),
      heuristicReasons: [],
      sourceUrl: 'https://x.example',
    });
    expect(parsing).toEqual({ confidence: 0.42, warnings: ['a', 'b'] });
  });
});

describe('toJobInsert', () => {
  it('adds the user id and maps all persisted columns', () => {
    const { payload } = assembleParsedJob({
      extraction: extraction({ salary_min: 100, salary_max: 200, currency: 'USD' }),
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
