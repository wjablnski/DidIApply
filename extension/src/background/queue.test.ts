import { describe, expect, it, vi } from 'vitest';

import type { ParseJobRequest } from '@/types/parse-job';
import type { ParseJobResult } from './api';
import {
  BACKOFF_MS,
  classifyFailure,
  clearQueue,
  drain,
  enqueue,
  getQueueState,
  isEffectiveSuccess,
  isQueueable,
  MAX_ATTEMPTS,
  MAX_QUEUE,
  TTL_DAYS,
  type QueueDeps,
  type QueueEntry,
  type QueueStorage,
} from './queue';

const T0 = Date.parse('2026-07-23T12:00:00.000Z');
const MS_PER_DAY = 86_400_000;

function request(sourceUrl = 'https://justjoin.it/offers/dev'): ParseJobRequest {
  return {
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
      url: sourceUrl,
      postedAt: null,
      validThrough: null,
    },
    extractor: 'json-ld',
    completeness: 0.5,
    sourceUrl,
    capturedAt: new Date(T0).toISOString(),
    persist: true,
    applied: true,
  };
}

/** In-memory storage adapter. A fresh one per test = a fresh lock (see queue.ts). */
function memoryStorage(initial: QueueEntry[] = []): QueueStorage & { entries: QueueEntry[] } {
  const store = { entries: [...initial] };
  return {
    get entries() {
      return store.entries;
    },
    set entries(next: QueueEntry[]) {
      store.entries = next;
    },
    read: async () => [...store.entries],
    write: async (entries) => {
      store.entries = [...entries];
    },
  };
}

function makeDeps(overrides: Partial<QueueDeps> = {}): QueueDeps & { storage: ReturnType<typeof memoryStorage> } {
  const storage = (overrides.storage as ReturnType<typeof memoryStorage>) ?? memoryStorage();
  let seq = 0;
  const base: QueueDeps = {
    storage,
    now: () => T0,
    newId: () => `id-${++seq}`,
    parseJob: async () => ok(),
    getAuthState: async () => ({ signedIn: true, email: 'user@example.com' }),
    // Deterministic middle-of-the-band jitter: backoff === the table value.
    jitter: () => 0.5,
  };
  // `storage` last: an override may bring its own, but the local must be the one
  // both the deps and the assertions see.
  return { ...base, ...overrides, storage };
}

/** A promise plus its resolver — lets a test wait for a real await point. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function ok(): ParseJobResult {
  return { ok: true, status: 200, data: { job: { id: 'job-1' } } as never };
}
function fail(status: number, code: string, retryAfterMs?: number): ParseJobResult {
  return { ok: false, status, error: { code, message: `${code} happened` }, retryAfterMs };
}
const OFFLINE = fail(0, 'network_error');

function entry(overrides: Partial<QueueEntry> = {}): QueueEntry {
  return {
    id: 'e1',
    payload: request(),
    account: 'user@example.com',
    enqueuedAt: new Date(T0 - 1000).toISOString(),
    attempts: 0,
    nextAttemptAt: new Date(T0 - 1000).toISOString(),
    ...overrides,
  };
}

describe('classifyFailure', () => {
  it.each([
    [OFFLINE, 'retry'],
    [fail(500, 'internal_error'), 'retry'],
    [fail(503, 'internal_error'), 'retry'],
    [fail(429, 'rate_limited'), 'retry'],
    [fail(401, 'unauthenticated'), 'hold'],
    [fail(400, 'invalid_request'), 'drop'],
    [fail(422, 'unparseable_content'), 'drop'],
    [fail(409, 'duplicate_job'), 'drop'],
  ])('classifies %o as %s', (result, expected) => {
    expect(classifyFailure(result)).toBe(expected);
  });

  it('treats a success as nothing to queue', () => {
    expect(classifyFailure(ok())).toBe('drop');
    expect(isQueueable(ok())).toBe(false);
  });

  it('only queues retryable and held failures', () => {
    expect(isQueueable(OFFLINE)).toBe(true);
    expect(isQueueable(fail(401, 'unauthenticated'))).toBe(true);
    expect(isQueueable(fail(422, 'unparseable_content'))).toBe(false);
    expect(isQueueable(fail(409, 'duplicate_job'))).toBe(false);
  });

  it('counts duplicate_job as success — the row is already on the board', () => {
    expect(isEffectiveSuccess(fail(409, 'duplicate_job'))).toBe(true);
    expect(isEffectiveSuccess(ok())).toBe(true);
    expect(isEffectiveSuccess(OFFLINE)).toBe(false);
  });
});

describe('enqueue', () => {
  it('stores a capture that failed on the network', async () => {
    const deps = makeDeps();
    const stored = await enqueue(deps, request(), 'user@example.com', OFFLINE);
    expect(stored).not.toBeNull();
    expect(deps.storage.entries).toHaveLength(1);
    expect(deps.storage.entries[0]).toMatchObject({ attempts: 0, account: 'user@example.com' });
    expect(deps.storage.entries[0].lastError?.code).toBe('network_error');
  });

  it('does not store a definitive rejection', async () => {
    const deps = makeDeps();
    expect(await enqueue(deps, request(), 'user@example.com', fail(400, 'invalid_request'))).toBeNull();
    expect(await enqueue(deps, request(), 'user@example.com', fail(422, 'unparseable_content'))).toBeNull();
    expect(await enqueue(deps, request(), 'user@example.com', fail(409, 'duplicate_job'))).toBeNull();
    expect(deps.storage.entries).toHaveLength(0);
  });

  it('schedules the first retry one backoff step out', async () => {
    const deps = makeDeps();
    await enqueue(deps, request(), 'user@example.com', OFFLINE);
    expect(Date.parse(deps.storage.entries[0].nextAttemptAt)).toBe(T0 + BACKOFF_MS[0]);
  });

  it('honours Retry-After over its own table', async () => {
    const deps = makeDeps();
    await enqueue(deps, request(), 'user@example.com', fail(429, 'rate_limited', 90_000));
    expect(Date.parse(deps.storage.entries[0].nextAttemptAt)).toBe(T0 + 90_000);
  });

  it('makes a held (401) entry due immediately — waiting does not fix a session', async () => {
    const deps = makeDeps();
    await enqueue(deps, request(), null, fail(401, 'unauthenticated'));
    expect(Date.parse(deps.storage.entries[0].nextAttemptAt)).toBe(T0);
    expect(deps.storage.entries[0].account).toBeNull();
  });

  it('drops the OLDEST entry at the cap, not the newest', async () => {
    const full = Array.from({ length: MAX_QUEUE }, (_, i) =>
      entry({ id: `old-${i}`, enqueuedAt: new Date(T0 - (MAX_QUEUE - i) * 1000).toISOString() }),
    );
    const deps = makeDeps({ storage: memoryStorage(full) });
    await enqueue(deps, request('https://justjoin.it/offers/newest'), 'user@example.com', OFFLINE);

    expect(deps.storage.entries).toHaveLength(MAX_QUEUE);
    expect(deps.storage.entries.some((e) => e.id === 'old-0')).toBe(false);
    expect(deps.storage.entries[deps.storage.entries.length - 1].payload.sourceUrl).toBe(
      'https://justjoin.it/offers/newest',
    );
  });
});

describe('drain', () => {
  it('sends a due entry and removes it', async () => {
    const parseJob = vi.fn(async () => ok());
    const deps = makeDeps({ storage: memoryStorage([entry()]), parseJob });
    const result = await drain(deps);

    expect(parseJob).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ sent: 1, failed: 0, remaining: 0, skipped: false });
    expect(deps.storage.entries).toHaveLength(0);
  });

  it('treats duplicate_job as success — the capture already landed', async () => {
    const deps = makeDeps({
      storage: memoryStorage([entry()]),
      parseJob: async () => fail(409, 'duplicate_job'),
    });
    const result = await drain(deps);
    expect(result).toMatchObject({ sent: 1, failed: 0 });
    expect(deps.storage.entries).toHaveLength(0);
  });

  it('skips an entry whose time has not come rather than attempting it', async () => {
    const parseJob = vi.fn(async () => ok());
    const deps = makeDeps({
      storage: memoryStorage([entry({ nextAttemptAt: new Date(T0 + 60_000).toISOString() })]),
      parseJob,
    });
    const result = await drain(deps);

    expect(parseJob).not.toHaveBeenCalled();
    expect(result).toMatchObject({ sent: 0, failed: 0, remaining: 1 });
  });

  it('advances the backoff on a repeated failure', async () => {
    const deps = makeDeps({
      storage: memoryStorage([entry({ attempts: 1 })]),
      parseJob: async () => OFFLINE,
    });
    await drain(deps);

    expect(deps.storage.entries[0].attempts).toBe(2);
    expect(Date.parse(deps.storage.entries[0].nextAttemptAt)).toBe(T0 + BACKOFF_MS[2]);
  });

  it('lets a 429 Retry-After override the backoff table', async () => {
    const deps = makeDeps({
      storage: memoryStorage([entry()]),
      parseJob: async () => fail(429, 'rate_limited', 42_000),
    });
    await drain(deps);
    expect(Date.parse(deps.storage.entries[0].nextAttemptAt)).toBe(T0 + 42_000);
  });

  it('evicts an entry that exhausts MAX_ATTEMPTS, counting it failed', async () => {
    const deps = makeDeps({
      storage: memoryStorage([entry({ attempts: MAX_ATTEMPTS - 1 })]),
      parseJob: async () => OFFLINE,
    });
    const result = await drain(deps);

    expect(result).toMatchObject({ sent: 0, failed: 1, remaining: 0 });
    expect(deps.storage.entries).toHaveLength(0);
  });

  it('evicts an entry past its TTL without attempting it', async () => {
    const parseJob = vi.fn(async () => ok());
    const deps = makeDeps({
      storage: memoryStorage([
        entry({ enqueuedAt: new Date(T0 - (TTL_DAYS + 1) * MS_PER_DAY).toISOString() }),
      ]),
      parseJob,
    });
    const result = await drain(deps);

    expect(parseJob).not.toHaveBeenCalled();
    expect(result).toMatchObject({ failed: 1, remaining: 0 });
  });

  it('drops a definitive rejection instead of retrying it forever', async () => {
    const deps = makeDeps({
      storage: memoryStorage([entry()]),
      parseJob: async () => fail(422, 'unparseable_content'),
    });
    const result = await drain(deps);

    expect(result).toMatchObject({ sent: 0, failed: 1, remaining: 0 });
    expect(result.lastError?.code).toBe('unparseable_content');
  });

  it('sends oldest-first, one at a time', async () => {
    const order: string[] = [];
    let inFlight = 0;
    const deps = makeDeps({
      storage: memoryStorage([
        entry({ id: 'b', enqueuedAt: new Date(T0 - 1000).toISOString(), payload: request('https://x/b') }),
        entry({ id: 'a', enqueuedAt: new Date(T0 - 5000).toISOString(), payload: request('https://x/a') }),
      ]),
      parseJob: async (payload) => {
        inFlight += 1;
        expect(inFlight).toBe(1); // serial: never two at once
        order.push(payload.sourceUrl);
        await Promise.resolve();
        inFlight -= 1;
        return ok();
      },
    });
    await drain(deps);
    expect(order).toEqual(['https://x/a', 'https://x/b']);
  });

  it('discards another account’s capture silently', async () => {
    const parseJob = vi.fn(async () => ok());
    const deps = makeDeps({
      storage: memoryStorage([entry({ account: 'someone.else@example.com' })]),
      parseJob,
    });
    const result = await drain(deps);

    expect(parseJob).not.toHaveBeenCalled();
    expect(result).toMatchObject({ discarded: 1, sent: 0, failed: 0, remaining: 0 });
    // Not surfaced: the current user must not learn it existed.
    expect(result.lastError).toBeUndefined();
  });

  it('holds when signed out, without burning an attempt', async () => {
    const parseJob = vi.fn(async () => ok());
    const deps = makeDeps({
      storage: memoryStorage([entry({ attempts: 2 })]),
      getAuthState: async () => ({ signedIn: false }),
      parseJob,
    });
    const result = await drain(deps);

    expect(parseJob).not.toHaveBeenCalled();
    expect(result).toMatchObject({ blockedOnAuth: true, remaining: 1 });
    expect(deps.storage.entries[0].attempts).toBe(2);
  });

  it('stops the drain when the session dies mid-run', async () => {
    const parseJob = vi.fn(async () => fail(401, 'unauthenticated'));
    const deps = makeDeps({
      storage: memoryStorage([
        entry({ id: 'a', enqueuedAt: new Date(T0 - 5000).toISOString() }),
        entry({ id: 'b', enqueuedAt: new Date(T0 - 1000).toISOString() }),
      ]),
      parseJob,
    });
    const result = await drain(deps);

    expect(parseJob).toHaveBeenCalledTimes(1); // the second would 401 identically
    expect(result).toMatchObject({ blockedOnAuth: true, remaining: 2 });
    expect(deps.storage.entries.find((e) => e.id === 'a')?.attempts).toBe(0);
  });

  it('binds an account-less entry to the account that drained it', async () => {
    const deps = makeDeps({
      storage: memoryStorage([
        entry({ account: null, nextAttemptAt: new Date(T0 + 60_000).toISOString() }),
      ]),
    });
    await drain(deps);
    expect(deps.storage.entries[0].account).toBe('user@example.com');
  });

  it('does not double-send when two drains overlap', async () => {
    const inFlight = deferred();
    const release = deferred();
    const parseJob = vi.fn(async () => {
      inFlight.resolve();
      await release.promise;
      return ok();
    });
    const deps = makeDeps({ storage: memoryStorage([entry()]), parseJob });

    const first = drain(deps);
    await inFlight.promise; // the lock is definitely held now
    const second = await drain(deps);
    expect(second.skipped).toBe(true);

    release.resolve();
    const result = await first;
    expect(parseJob).toHaveBeenCalledTimes(1);
    expect(result.sent).toBe(1);
  });

  it('does not lose an entry enqueued while a drain is running', async () => {
    const inFlight = deferred();
    const release = deferred();
    const deps = makeDeps({
      storage: memoryStorage([entry({ id: 'draining' })]),
      parseJob: async () => {
        inFlight.resolve();
        await release.promise;
        return ok();
      },
    });

    const draining = drain(deps);
    await inFlight.promise;
    // Enqueued mid-drain: the serialized mutation chain must not let the
    // drain's read-modify-write overwrite it from a stale snapshot.
    const enqueued = enqueue(deps, request('https://x/new'), 'user@example.com', OFFLINE);
    release.resolve();
    await Promise.all([draining, enqueued]);

    expect(deps.storage.entries).toHaveLength(1);
    expect(deps.storage.entries[0].payload.sourceUrl).toBe('https://x/new');
  });

  it('is a no-op on an empty queue', async () => {
    const parseJob = vi.fn(async () => ok());
    const deps = makeDeps({ parseJob });
    const result = await drain(deps);
    expect(parseJob).not.toHaveBeenCalled();
    expect(result).toMatchObject({ sent: 0, failed: 0, remaining: 0, blockedOnAuth: false });
  });

  it('spreads retries with jitter when one is supplied', async () => {
    const deps = makeDeps({
      storage: memoryStorage([entry()]),
      parseJob: async () => OFFLINE,
      jitter: () => 1,
    });
    await drain(deps);
    // 0.8 + 0.4 * 1 = 1.2x the table value.
    expect(Date.parse(deps.storage.entries[0].nextAttemptAt)).toBe(T0 + Math.round(BACKOFF_MS[1] * 1.2));
  });

  it('falls back to a mid-band delay when no jitter source is injected', async () => {
    const storage = memoryStorage([entry()]);
    const deps: QueueDeps = {
      storage,
      now: () => T0,
      newId: () => 'x',
      parseJob: async () => OFFLINE,
      getAuthState: async () => ({ signedIn: true, email: 'user@example.com' }),
    };
    await drain(deps);
    expect(Date.parse(storage.entries[0].nextAttemptAt)).toBe(T0 + BACKOFF_MS[1]);
  });
});

describe('getQueueState', () => {
  it('reports nothing pending on an empty queue', async () => {
    expect(await getQueueState(makeDeps())).toEqual({ pending: 0, blockedOnAuth: false });
  });

  it('reports the count and the most recent failure', async () => {
    const deps = makeDeps({
      storage: memoryStorage([
        entry({ id: 'a', enqueuedAt: new Date(T0 - 5000).toISOString(), lastError: { code: 'old', message: 'old' } }),
        entry({
          id: 'b',
          enqueuedAt: new Date(T0 - 1000).toISOString(),
          lastError: { code: 'network_error', message: 'offline' },
        }),
      ]),
    });
    expect(await getQueueState(deps)).toEqual({
      pending: 2,
      blockedOnAuth: false,
      lastError: { code: 'network_error', message: 'offline' },
    });
  });

  it('distinguishes "sign in" from "you are offline"', async () => {
    const deps = makeDeps({
      storage: memoryStorage([entry()]),
      getAuthState: async () => ({ signedIn: false }),
    });
    expect(await getQueueState(deps)).toMatchObject({ pending: 1, blockedOnAuth: true });
  });
});

describe('clearQueue', () => {
  it('empties the queue on sign-out', async () => {
    const deps = makeDeps({ storage: memoryStorage([entry(), entry({ id: 'e2' })]) });
    await clearQueue(deps);
    expect(deps.storage.entries).toHaveLength(0);
  });
});
