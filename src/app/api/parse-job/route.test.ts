import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Route-level assertions (Spec 32 §2) — the seven things a unit test cannot see
 * because they are about order, side effects, and what does *not* happen:
 *
 *   1. The IP limit is consumed before `auth.getUser()`.
 *   2. A recorded failure carries host (not the full URL) and no `user_id`.
 *   3. Recording a failure does not change the response status code.
 *   4. `duplicate_job` is never recorded as a failure.
 *   5. A fuzzy duplicate does not block the insert — the row lands, flagged.
 *   6. A failing duplicate scan does not fail the save.
 *   7. `ext_version` is recorded and never trusted (absent / present / over-long).
 *
 * Every module the route delegates to (duplicate matching, host reduction, ghost
 * heuristics, windowing) has its own tests at ~99% coverage — this file does not
 * re-assert any of that. It fakes exactly the three things `route.ts` reaches for
 * through `createSupabaseServerClient()` (auth, the rate-limit RPC, the `jobs`
 * table) and observes the order and shape of the calls the route makes.
 *
 * The suite has no authenticated session by design (Spec 22) — this is the
 * Vitest route-handler option Spec 32 §3 recommends over fabricating one.
 */

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(),
}));

import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { DuplicateCandidate } from '@/features/jobs/lib/duplicates';
import { POST } from './route';

type Call =
  | { type: 'rpc'; name: string; params: Record<string, unknown> }
  | { type: 'auth.getUser' }
  | { type: 'select' }
  | { type: 'insert'; payload: Record<string, unknown> };

interface InsertResult {
  data: { id: string; user_id: string; created_at: string; updated_at: string } | null;
  error: { code?: string; message?: string } | null;
}

interface FakeClientOptions {
  user: { id: string } | null;
  calls: Call[];
  recordedFailures: Record<string, unknown>[];
  candidates?: DuplicateCandidate[];
  candidatesError?: boolean;
  insertResult?: InsertResult;
  ipAllowed?: boolean;
  userAllowed?: boolean;
}

/**
 * A fake Supabase client shaped by `route.ts`'s actual usage — nothing more.
 * `store.ts` and `record-failure.ts` each call `createSupabaseServerClient()`
 * themselves, so mocking the one import path intercepts all three collaborators
 * without any change to the route handler.
 */
function createFakeSupabaseClient(opts: FakeClientOptions) {
  const {
    user,
    calls,
    recordedFailures,
    candidates = [],
    candidatesError = false,
    insertResult = {
      data: {
        id: '11111111-1111-4111-8111-111111111111',
        user_id: user?.id ?? '22222222-2222-4222-8222-222222222222',
        created_at: 'now',
        updated_at: 'now',
      },
      error: null,
    },
    ipAllowed = true,
    userAllowed = true,
  } = opts;

  return {
    auth: {
      getUser: async () => {
        calls.push({ type: 'auth.getUser' });
        return { data: { user } };
      },
    },
    rpc: async (name: string, params: Record<string, unknown>) => {
      calls.push({ type: 'rpc', name, params });
      if (name === 'rate_limit_hit') {
        const allowed = params.p_bucket === 'parse_job_ip' ? ipAllowed : userAllowed;
        return {
          data: [{ allowed, remaining: allowed ? 1 : 0, retry_after: allowed ? 0 : 30 }],
          error: null,
        };
      }
      if (name === 'record_parse_failure') {
        recordedFailures.push(params);
        return { data: null, error: null };
      }
      return { data: null, error: null };
    },
    from: (_table: string) => ({
      select: (_columns: string) => ({
        eq: async (_column: string, _value: string) => {
          calls.push({ type: 'select' });
          if (candidatesError) return { data: null, error: new Error('candidate scan failed') };
          return { data: candidates, error: null };
        },
      }),
      insert: (payload: Record<string, unknown>) => {
        calls.push({ type: 'insert', payload });
        return {
          select: (_columns: string) => ({
            single: async () => insertResult,
          }),
        };
      },
    }),
  };
}

const mockCreateClient = vi.mocked(createSupabaseServerClient);

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    extracted: {
      title: 'Senior React Developer',
      company: 'Acme Corp',
      salary_min: null,
      salary_max: null,
      currency: null,
      work_mode: null,
      contract_type: null,
      seniority: null,
      description: null,
      url: 'https://boards.example.com/job/123',
      postedAt: null,
      validThrough: null,
    },
    extractor: 'json-ld',
    completeness: 0.5,
    sourceUrl: 'https://boards.example.com/job/123?utm=abc',
    capturedAt: new Date().toISOString(),
    persist: true,
    applied: false,
    ...overrides,
  };
}

function makeRequest(body: unknown) {
  return new Request('http://localhost/api/parse-job', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const olderCandidate: DuplicateCandidate = {
  id: '33333333-3333-4333-8333-333333333333',
  title: 'Senior React Developer',
  company: 'Acme Corp',
  url: 'https://other-board.example.com/posting/456',
  alternate_urls: [],
  created_at: new Date(Date.now() - 5 * 86_400_000).toISOString(),
  status: 'saved',
};

beforeEach(() => {
  mockCreateClient.mockReset();
});

describe('POST /api/parse-job — ingress ordering and side effects (Spec 32)', () => {
  it('consumes the IP limit before auth.getUser() — a denied IP never reaches auth', async () => {
    const calls: Call[] = [];
    const recordedFailures: Record<string, unknown>[] = [];
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({
        user: { id: '22222222-2222-4222-8222-222222222222' },
        calls,
        recordedFailures,
        ipAllowed: false,
      }) as never,
    );

    const res = await POST(makeRequest(validBody()));

    expect(res.status).toBe(429);
    expect(calls.some((c) => c.type === 'auth.getUser')).toBe(false);
    expect(calls[0]).toMatchObject({ type: 'rpc', name: 'rate_limit_hit' });
  });

  it('reaches auth.getUser() only after the IP limit RPC, on an allowed request', async () => {
    const calls: Call[] = [];
    const recordedFailures: Record<string, unknown>[] = [];
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({ user: { id: '22222222-2222-4222-8222-222222222222' }, calls, recordedFailures }) as never,
    );

    await POST(makeRequest(validBody()));

    const ipRpcIndex = calls.findIndex(
      (c) => c.type === 'rpc' && c.name === 'rate_limit_hit' && c.params.p_bucket === 'parse_job_ip',
    );
    const authIndex = calls.findIndex((c) => c.type === 'auth.getUser');
    expect(ipRpcIndex).toBeGreaterThanOrEqual(0);
    expect(authIndex).toBeGreaterThan(ipRpcIndex);
  });

  it('records a failure with the host only, no user_id, and leaves the status code alone', async () => {
    const calls: Call[] = [];
    const recordedFailures: Record<string, unknown>[] = [];
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({ user: { id: '22222222-2222-4222-8222-222222222222' }, calls, recordedFailures }) as never,
    );

    const res = await POST(
      makeRequest(
        validBody({
          extracted: {
            ...validBody().extracted as Record<string, unknown>,
            title: '   ',
          },
        }),
      ),
    );
    const json = await res.json();

    expect(res.status).toBe(422);
    expect(json.error.code).toBe('unparseable_content');
    expect(recordedFailures).toHaveLength(1);
    const [record] = recordedFailures;
    expect(record.p_board_host).toBe('example.com');
    expect(record).not.toHaveProperty('p_user_id');
    expect(record).not.toHaveProperty('user_id');
    expect(JSON.stringify(record)).not.toContain('utm=abc');
  });

  it('does not record duplicate_job (the unique-URL conflict) as a failure', async () => {
    const calls: Call[] = [];
    const recordedFailures: Record<string, unknown>[] = [];
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({
        user: { id: '22222222-2222-4222-8222-222222222222' },
        calls,
        recordedFailures,
        insertResult: { data: null, error: { code: '23505', message: 'duplicate key' } },
      }) as never,
    );

    const res = await POST(makeRequest(validBody()));
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error.code).toBe('duplicate_job');
    expect(recordedFailures).toHaveLength(0);
  });

  it('lands a fuzzy-duplicate save — flagged, never blocked', async () => {
    const calls: Call[] = [];
    const recordedFailures: Record<string, unknown>[] = [];
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({
        user: { id: '22222222-2222-4222-8222-222222222222' },
        calls,
        recordedFailures,
        candidates: [olderCandidate],
      }) as never,
    );

    const res = await POST(makeRequest(validBody()));

    expect(res.status).toBe(200);
    const insertCall = calls.find((c) => c.type === 'insert');
    expect(insertCall).toBeDefined();
    expect((insertCall as Extract<Call, { type: 'insert' }>).payload).toMatchObject({
      duplicate_of: '33333333-3333-4333-8333-333333333333',
      duplicate_status: 'suspected',
    });
  });

  it('does not fail the save when the duplicate scan itself fails', async () => {
    const calls: Call[] = [];
    const recordedFailures: Record<string, unknown>[] = [];
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({
        user: { id: '22222222-2222-4222-8222-222222222222' },
        calls,
        recordedFailures,
        candidatesError: true,
      }) as never,
    );

    const res = await POST(makeRequest(validBody()));

    expect(res.status).toBe(200);
    const insertCall = calls.find((c) => c.type === 'insert');
    expect(insertCall).toBeDefined();
    expect((insertCall as Extract<Call, { type: 'insert' }>).payload).toMatchObject({
      duplicate_of: null,
      duplicate_status: null,
    });
  });

  it('records ext_version when a failure occurs — null when absent, echoed when present', async () => {
    // `createSupabaseServerClient()` is called multiple times per request (the IP
    // check, the route's own auth call, the per-user check, and the recorder), so
    // each sub-case needs its own persistent `mockResolvedValue` — `...Once` would
    // starve the later calls within a single request.
    const withoutVersion = { calls: [] as Call[], recordedFailures: [] as Record<string, unknown>[] };
    mockCreateClient.mockReset();
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({
        user: { id: '22222222-2222-4222-8222-222222222222' },
        calls: withoutVersion.calls,
        recordedFailures: withoutVersion.recordedFailures,
      }) as never,
    );
    await POST(
      makeRequest(
        validBody({
          extracted: { ...validBody().extracted as Record<string, unknown>, title: '   ' },
        }),
      ),
    );
    expect(withoutVersion.recordedFailures[0].p_ext_version).toBeNull();

    const withVersion = { calls: [] as Call[], recordedFailures: [] as Record<string, unknown>[] };
    mockCreateClient.mockReset();
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({
        user: { id: '22222222-2222-4222-8222-222222222222' },
        calls: withVersion.calls,
        recordedFailures: withVersion.recordedFailures,
      }) as never,
    );
    await POST(
      makeRequest(
        validBody({
          extracted: { ...validBody().extracted as Record<string, unknown>, title: '   ' },
          extensionVersion: '1.2.3',
        }),
      ),
    );
    expect(withVersion.recordedFailures[0].p_ext_version).toBe('1.2.3');
  });

  it('rejects an over-long ext_version at the schema boundary before it is ever trusted', async () => {
    const calls: Call[] = [];
    const recordedFailures: Record<string, unknown>[] = [];
    mockCreateClient.mockResolvedValue(
      createFakeSupabaseClient({ user: { id: '22222222-2222-4222-8222-222222222222' }, calls, recordedFailures }) as never,
    );

    const res = await POST(
      makeRequest(validBody({ extensionVersion: 'x'.repeat(33) })),
    );
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error.code).toBe('invalid_request');
    expect(calls.some((c) => c.type === 'auth.getUser')).toBe(false);
  });
});
