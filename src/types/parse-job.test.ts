import { describe, expect, it } from 'vitest';

import {
  ApiError,
  ApiErrorCode,
  ExtractedJob,
  ParseJobRequest,
  ParseJobResponse,
  ParsedJobPayload,
} from './parse-job';

describe('ParseJobRequest', () => {
  const base = {
    sourceUrl: 'https://boards.example.com/job/9',
    capturedAt: '2026-07-08T12:00:00.000Z',
  };

  it('accepts a request with rawText and defaults persist to true', () => {
    const parsed = ParseJobRequest.parse({ ...base, rawText: 'Job description here' });
    expect(parsed.persist).toBe(true);
  });

  it('accepts a request with rawHtml only', () => {
    expect(ParseJobRequest.safeParse({ ...base, rawHtml: '<div>job</div>' }).success).toBe(true);
  });

  it('rejects when neither rawText nor rawHtml is present', () => {
    expect(ParseJobRequest.safeParse({ ...base }).success).toBe(false);
  });

  it('rejects an invalid sourceUrl', () => {
    expect(
      ParseJobRequest.safeParse({ ...base, rawText: 'x', sourceUrl: 'not-a-url' }).success,
    ).toBe(false);
  });

  it('rejects an invalid capturedAt datetime', () => {
    expect(
      ParseJobRequest.safeParse({ ...base, rawText: 'x', capturedAt: 'yesterday' }).success,
    ).toBe(false);
  });

  it('accepts optional signals', () => {
    const parsed = ParseJobRequest.parse({
      ...base,
      rawText: 'x',
      signals: { postedDateText: 'Posted 45 days ago', repostHint: true },
    });
    expect(parsed.signals?.repostHint).toBe(true);
  });
});

describe('ExtractedJob', () => {
  it('parses an extraction with nullable fields', () => {
    const parsed = ExtractedJob.parse({
      title: 'Dev',
      company: 'Acme',
      salary_min: null,
      salary_max: null,
      currency: null,
      work_mode: null,
      contract_type: null,
      description: null,
      url: null,
    });
    expect(parsed.title).toBe('Dev');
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
  it('parses a full response', () => {
    const response = {
      job: {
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
        ghost_score: 65,
        ghost_reasons: [
          { code: 'evergreen_language', label: 'Always hiring', weight: 20, severity: 'high' },
        ],
        source_url: null,
      },
      parsing: { model: 'gpt-4o-mini', confidence: 0.9, warnings: [] },
      ghost: {
        score: 65,
        band: 'high_risk',
        reasons: [
          { code: 'evergreen_language', label: 'Always hiring', weight: 20, severity: 'high' },
        ],
      },
    };
    expect(ParseJobResponse.parse(response).ghost.band).toBe('high_risk');
  });
});

describe('ApiError', () => {
  it('validates known error codes', () => {
    expect(ApiErrorCode.parse('rate_limited')).toBe('rate_limited');
    expect(ApiErrorCode.safeParse('teapot').success).toBe(false);
  });

  it('validates the error envelope', () => {
    const parsed = ApiError.parse({ error: { code: 'unauthenticated', message: 'no session' } });
    expect(parsed.error.code).toBe('unauthenticated');
  });
});
