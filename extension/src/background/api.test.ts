import { describe, expect, it, vi } from 'vitest';

import { callParseJob } from './api';
import type { ParseJobRequest } from '@/types/parse-job';

const request = {
  rawText: 'Engineer at Acme',
  sourceUrl: 'https://x.example/1',
  capturedAt: '2026-07-09T00:00:00.000Z',
  persist: false,
} as ParseJobRequest;

function response(init: { ok: boolean; status: number; body: unknown }) {
  return {
    ok: init.ok,
    status: init.status,
    json: async () => init.body,
  } as Response;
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
});
