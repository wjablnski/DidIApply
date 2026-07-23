import { describe, expect, it, vi } from 'vitest';

import { callParseJob, parseRetryAfter } from './api';
import type { ParseJobRequest } from '@/types/parse-job';

const request: ParseJobRequest = {
  extracted: {
    title: 'Engineer',
    company: 'Acme',
    salary_min: null,
    salary_max: null,
    currency: null,
    work_mode: null,
    contract_type: null,
  seniority: null,
    description: null,
    url: null,
    postedAt: null,
    validThrough: null,
  },
  extractor: 'json-ld',
  completeness: 0.5,
  sourceUrl: 'https://x.example/1',
  capturedAt: '2026-07-09T00:00:00.000Z',
  persist: false,
  applied: false,
};

function response(init: { ok: boolean; status: number; body: unknown; retryAfter?: string }) {
  return {
    ok: init.ok,
    status: init.status,
    json: async () => init.body,
    headers: { get: (name: string) => (name === 'retry-after' ? (init.retryAfter ?? null) : null) },
  } as unknown as Response;
}

describe('callParseJob', () => {
  it('posts to /api/parse-job with credentials and JSON body', async () => {
    const fetchFn = vi.fn(async () =>
      response({ ok: true, status: 200, body: { job: { id: 'j1' }, parsing: {}, ghost: {} } }),
    );
    await callParseJob(fetchFn as unknown as typeof fetch, 'https://api.test', request);

    expect(fetchFn).toHaveBeenCalledWith(
      'https://api.test/api/parse-job',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify(request),
      }),
    );
  });

  it('returns ok with data when the response contains a job', async () => {
    const fetchFn = vi.fn(async () =>
      response({ ok: true, status: 200, body: { job: { id: 'j1' }, parsing: {}, ghost: {} } }),
    );
    const result = await callParseJob(fetchFn as unknown as typeof fetch, 'https://api.test', request);
    expect(result.ok).toBe(true);
    expect(result.data?.job.id).toBe('j1');
  });

  it('surfaces the API error envelope on a non-ok response', async () => {
    const fetchFn = vi.fn(async () =>
      response({ ok: false, status: 401, body: { error: { code: 'unauthenticated', message: 'sign in' } } }),
    );
    const result = await callParseJob(fetchFn as unknown as typeof fetch, 'https://api.test', request);
    expect(result).toMatchObject({ ok: false, status: 401, error: { code: 'unauthenticated' } });
  });

  it('falls back to internal_error when a non-ok body has no error envelope', async () => {
    const fetchFn = vi.fn(async () => response({ ok: false, status: 500, body: null }));
    const result = await callParseJob(fetchFn as unknown as typeof fetch, 'https://api.test', request);
    expect(result.error?.code).toBe('internal_error');
  });

  it('returns network_error when fetch throws', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('offline');
    });
    const result = await callParseJob(fetchFn as unknown as typeof fetch, 'https://api.test', request);
    expect(result).toMatchObject({ ok: false, status: 0, error: { code: 'network_error' } });
  });

  it('surfaces Retry-After on a 429 so the queue can honour it (Spec 17 §5)', async () => {
    const fetchFn = vi.fn(async () =>
      response({
        ok: false,
        status: 429,
        body: { error: { code: 'rate_limited', message: 'slow down' } },
        retryAfter: '30',
      }),
    );
    const result = await callParseJob(fetchFn as unknown as typeof fetch, 'https://api.test', request);
    expect(result.retryAfterMs).toBe(30_000);
  });

  it('leaves retryAfterMs undefined when the server sent no header', async () => {
    const fetchFn = vi.fn(async () =>
      response({ ok: false, status: 500, body: { error: { code: 'internal_error', message: 'boom' } } }),
    );
    const result = await callParseJob(fetchFn as unknown as typeof fetch, 'https://api.test', request);
    expect(result.retryAfterMs).toBeUndefined();
  });
});

describe('parseRetryAfter', () => {
  const now = Date.parse('2026-07-23T12:00:00.000Z');

  it('reads delta-seconds', () => {
    expect(parseRetryAfter('30', now)).toBe(30_000);
    expect(parseRetryAfter('  5 ', now)).toBe(5_000);
    expect(parseRetryAfter('0', now)).toBe(0);
  });

  it('reads an HTTP-date, relative to now', () => {
    expect(parseRetryAfter('Thu, 23 Jul 2026 12:01:00 GMT', now)).toBe(60_000);
  });

  it('never returns a negative wait for a date already in the past', () => {
    expect(parseRetryAfter('Thu, 23 Jul 2026 11:00:00 GMT', now)).toBe(0);
  });

  it('ignores a missing or unparseable header rather than guessing', () => {
    expect(parseRetryAfter(null, now)).toBeUndefined();
    expect(parseRetryAfter('', now)).toBeUndefined();
    expect(parseRetryAfter('soon', now)).toBeUndefined();
    expect(parseRetryAfter('-5', now)).toBeUndefined();
  });
});

