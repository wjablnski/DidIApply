import { expect, test } from '@playwright/test';

/**
 * Early-exit contract checks for POST /api/parse-job (Spec 02 §4.3, §6).
 * These paths run before any DB access, so they need no secrets and are safe
 * under CI's dummy Supabase env.
 */
const validDraft = {
  title: 'Senior Engineer',
  company: 'Acme',
  salary_min: null,
  salary_max: null,
  currency: null,
  work_mode: 'remote',
  contract_type: 'full_time',
  description: 'Build things.',
  url: null,
  postedAt: null,
  validThrough: null,
};

test.describe('parse-job API', () => {
  test('rejects an invalid request body with 400 invalid_request', async ({ request }) => {
    // No extracted draft / extractor / sourceUrl → fails ParseJobRequest before auth.
    const res = await request.post('/api/parse-job', { data: { hello: 'world' } });
    expect(res.status()).toBe(400);
    expect((await res.json()).error.code).toBe('invalid_request');
  });

  test('rejects a well-formed but unauthenticated request with 401', async ({ request }) => {
    const res = await request.post('/api/parse-job', {
      data: {
        extracted: validDraft,
        extractor: 'json-ld',
        completeness: 0.5,
        sourceUrl: 'https://boards.example/jobs/1',
        capturedAt: new Date().toISOString(),
        persist: false,
      },
    });
    expect(res.status()).toBe(401);
    expect((await res.json()).error.code).toBe('unauthenticated');
  });
});
