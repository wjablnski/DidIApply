import { describe, expect, it } from 'vitest';

import {
  ApiError,
  ApiErrorCode,
  ExtractedJobDraft,
  ParseJobRequest,
  ParseJobResponse,
  ParsedJobPayload,
} from './parse-job';

const validDraft = {
  title: 'Dev',
  company: 'Acme',
  salary_min: null,
  salary_max: null,
  currency: null,
  work_mode: null,
  contract_type: null,
  description: null,
  url: null,
  postedAt: null,
  validThrough: null,
};

describe('ExtractedJobDraft', () => {
  it('parses a draft with nullable fields', () => {
    expect(ExtractedJobDraft.parse(validDraft).title).toBe('Dev');
  });

  it('requires a non-empty title and company', () => {
    expect(ExtractedJobDraft.safeParse({ ...validDraft, title: '' }).success).toBe(false);
    expect(ExtractedJobDraft.safeParse({ ...validDraft, company: '' }).success).toBe(false);
  });

  it('accepts ISO dates for postedAt / validThrough', () => {
    const parsed = ExtractedJobDraft.parse({
      ...validDraft,
      postedAt: '2026-06-01T00:00:00.000Z',
      validThrough: '2026-08-01T00:00:00.000Z',
    });
    expect(parsed.postedAt).toBe('2026-06-01T00:00:00.000Z');
  });
});

describe('ParseJobRequest', () => {
  const base = {
    extracted: validDraft,
    extractor: 'json-ld' as const,
    completeness: 0.5,
    sourceUrl: 'https://boards.example.com/job/9',
    capturedAt: '2026-07-08T12:00:00.000Z',
  };

  it('accepts a well-formed request and defaults persist to true', () => {
    expect(ParseJobRequest.parse(base).persist).toBe(true);
  });

  it('rejects a request without an extracted draft', () => {
    const { extracted, ...withoutDraft } = base;
    void extracted;
    expect(ParseJobRequest.safeParse(withoutDraft).success).toBe(false);
  });

  it('rejects an unknown extractor kind', () => {
    expect(ParseJobRequest.safeParse({ ...base, extractor: 'llm' }).success).toBe(false);
  });

  it('rejects completeness outside 0..1', () => {
    expect(ParseJobRequest.safeParse({ ...base, completeness: 1.5 }).success).toBe(false);
  });

  it('rejects an invalid sourceUrl', () => {
    expect(ParseJobRequest.safeParse({ ...base, sourceUrl: 'not-a-url' }).success).toBe(false);
  });

  it('rejects an invalid capturedAt datetime', () => {
    expect(ParseJobRequest.safeParse({ ...base, capturedAt: 'yesterday' }).success).toBe(false);
  });

  it('accepts optional signals', () => {
    const parsed = ParseJobRequest.parse({
      ...base,
      signals: { postedDateText: 'Posted 45 days ago', repostHint: true },
    });
    expect(parsed.signals?.repostHint).toBe(true);
  });

  it('records the extension version when the build sends it (Spec 21 §4)', () => {
    const parsed = ParseJobRequest.parse({ ...base, extensionVersion: '1.0.0' });
    expect(parsed.extensionVersion).toBe('1.0.0');
  });

  it('is back-compatible: a build from before Spec 21 sends no version', () => {
    // The guarantee the field exists for — an older bundle omits it entirely,
    // and the server reads undefined rather than rejecting the capture.
    const parsed = ParseJobRequest.parse(base);
    expect(parsed.extensionVersion).toBeUndefined();
  });

  it('rejects an over-long extension version (storage-abuse cap)', () => {
    expect(
      ParseJobRequest.safeParse({ ...base, extensionVersion: '9'.repeat(33) }).success,
    ).toBe(false);
  });
});

describe('ParsedJobPayload', () => {
  const draft = {
    title: 'Dev',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
    description: null,
    status: 'saved',
    url: null,
    ghost_score: 40,
    ghost_reasons: [],
    source_url: null,
  };

  it('parses a draft without id/user_id', () => {
    expect(ParsedJobPayload.parse(draft).id).toBeUndefined();
  });

  it('parses a persisted payload with id/user_id', () => {
    const persisted = {
      ...draft,
      id: '11111111-1111-4111-8111-111111111111',
      user_id: '22222222-2222-4222-8222-222222222222',
    };
    expect(ParsedJobPayload.parse(persisted).id).toBeDefined();
  });
});

describe('ParseJobResponse', () => {
  it('parses a full response with the deterministic parsing metadata', () => {
    const response = {
      job: { ...validDraft, status: 'saved', ghost_score: 65, ghost_reasons: [], source_url: null },
      parsing: { extractor: 'adapter', completeness: 0.6, warnings: ['No salary found in the posting.'] },
      ghost: {
        score: 65,
        band: 'high_risk',
        reasons: [{ code: 'evergreen_language', label: 'Always hiring', weight: 20, severity: 'high' }],
      },
    };
    const parsed = ParseJobResponse.parse(response);
    expect(parsed.ghost.band).toBe('high_risk');
    expect(parsed.parsing.extractor).toBe('adapter');
  });
});

describe('ApiError', () => {
  it('validates known error codes and rejects the removed llm code', () => {
    expect(ApiErrorCode.parse('rate_limited')).toBe('rate_limited');
    expect(ApiErrorCode.safeParse('llm_upstream_error').success).toBe(false);
  });

  it('validates the error envelope', () => {
    const parsed = ApiError.parse({ error: { code: 'unauthenticated', message: 'no session' } });
    expect(parsed.error.code).toBe('unauthenticated');
  });
});
