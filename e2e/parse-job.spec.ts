import { expect, test } from '@playwright/test';

/**
 * Early-exit contract checks for POST /api/parse-job (Spec 02 §4.3, §6).
 * These paths run before any OpenAI or DB access, so they need no secrets and
 * are safe under CI's dummy Supabase env.
 */
test.describe('parse-job API', () => {
  test('rejects an invalid request body with 400 invalid_request', async ({ request }) => {
    // Missing sourceUrl + capturedAt → fails ParseJobRequest before auth.
    const res = await request.post('/api/parse-job', { data: { rawText: 'hi' } });
    expect(res.status()).toBe(400);
    expect((await res.json()).error.code).toBe('invalid_request');
  });

  test('rejects a well-formed but unauthenticated request with 401', async ({ request }) => {
    const res = await request.post('/api/parse-job', {
      data: {
        rawText: 'Senior Engineer at Acme. Remote. Build things.',
        sourceUrl: 'https://boards.example/jobs/1',
        capturedAt: new Date().toISOString(),
        persist: false,
      },
    });
    expect(res.status()).toBe(401);
    expect((await res.json()).error.code).toBe('unauthenticated');
  });
});
