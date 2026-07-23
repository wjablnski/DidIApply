/**
 * Failed-capture retry queue (Spec 17) — a capture that cannot be saved now is
 * saved later, or it is reported. Never dropped in silence.
 *
 * Pure by construction: storage, clock, id generator, `parseJob` and the auth
 * reading are all injected, the way `fetch` is injected into `api.ts`. The
 * chrome glue that supplies the real ones lives in `service-worker.ts` and is
 * excluded from the coverage gate; everything decided here is unit-tested.
 */

import type { ParseJobRequest } from '@/types/parse-job';
import type { QueueState } from '../shared/messages';
import type { ParseJobResult } from './api';

export type { QueueState };

/** A capture waiting to be sent. Held in `chrome.storage.local` (Spec 17 §2). */
export interface QueueEntry {
  id: string;
  payload: ParseJobRequest;
  /**
   * The signed-in email at enqueue time. `null` when the capture failed before
   * an account could be read — such an entry is *held*, never guessed at, and
   * binds to the first account that drains it (Spec 17 §7).
   */
  account: string | null;
  enqueuedAt: string;
  /** Drain attempts made. The inline attempt that caused the enqueue is not one. */
  attempts: number;
  nextAttemptAt: string;
  lastError?: { code: string; message: string };
}

/** The storage adapter. Real implementation wraps `chrome.storage.local`. */
export interface QueueStorage {
  read: () => Promise<QueueEntry[]>;
  write: (entries: QueueEntry[]) => Promise<void>;
}

export interface QueueDeps {
  storage: QueueStorage;
  /** Epoch millis. Injected so backoff is deterministic in tests. */
  now: () => number;
  newId: () => string;
  parseJob: (payload: ParseJobRequest) => Promise<ParseJobResult>;
  getAuthState: () => Promise<{ signedIn: boolean; email?: string }>;
  /** 0..1, spreads retries so a restored network does not produce a thundering herd. */
  jitter?: () => number;
}

/** Give up after this many drain attempts; the entry is evicted and counted failed. */
export const MAX_ATTEMPTS = 5;
/** Hard cap on stored entries — the OLDEST is dropped, a fresh capture matters more. */
export const MAX_QUEUE = 50;
/** Entries older than this are swept on every drain. */
export const TTL_DAYS = 14;
const MS_PER_DAY = 86_400_000;

/** ~1 min, 5, 15, 60, 6 h. Indexed by `attempts`; the last value repeats. */
export const BACKOFF_MS = [60_000, 300_000, 900_000, 3_600_000, 21_600_000] as const;

/**
 * What to do with a failed send. Retrying a request the server *answered* is not
 * resilience, it is a duplicate — so only unanswered and transient outcomes
 * retry (Spec 17 §3).
 *
 * - `retry` — offline, `5xx`, `429`.
 * - `hold`  — `401`. The capture is good, the session is not: do not burn an
 *             attempt on something no amount of waiting fixes.
 * - `drop`  — the server answered definitively (`400`, `422`), or it succeeded.
 *             `duplicate_job` lands here *as a success* (§4): the row is already
 *             on the user's board, which is what they asked for.
 */
export type FailureDisposition = 'retry' | 'hold' | 'drop';

export function classifyFailure(result: ParseJobResult): FailureDisposition {
  if (result.ok) return 'drop';
  const code = result.error?.code;
  // The dangerous case: the insert succeeded but the response never came back
  // (the SW was torn down by the navigation). `uniq_jobs_user_url` makes the
  // replay idempotent, so this is success, not an error.
  if (code === 'duplicate_job') return 'drop';
  if (result.status === 0 || code === 'network_error') return 'retry';
  if (result.status === 401) return 'hold';
  if (result.status === 429) return 'retry';
  if (result.status >= 500) return 'retry';
  return 'drop';
}

/** Does this failure belong in the queue at all? */
export function isQueueable(result: ParseJobResult): boolean {
  const disposition = classifyFailure(result);
  return disposition === 'retry' || disposition === 'hold';
}

/** `duplicate_job` is the one 4xx that means the user got what they wanted (§4). */
export function isEffectiveSuccess(result: ParseJobResult): boolean {
  return result.ok || result.error?.code === 'duplicate_job';
}

function backoffFor(attempts: number, jitter: number): number {
  const base = BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)];
  // ±20% so ten entries queued in one tunnel do not all fire on the same tick.
  return Math.round(base * (0.8 + 0.4 * jitter));
}

/**
 * One serialized read-modify-write chain per storage adapter, plus that
 * adapter's drain lock. Two concurrent `storage.local.set` calls built from the
 * same snapshot silently lose one of them (Spec 17 §5), and only one service
 * worker instance exists per extension — so keying on the adapter is exactly
 * the right granularity, and it keeps tests isolated without a reset hook.
 */
interface QueueLock {
  chain: Promise<unknown>;
  draining: boolean;
}
const locks = new WeakMap<QueueStorage, QueueLock>();

function lockFor(storage: QueueStorage): QueueLock {
  let lock = locks.get(storage);
  if (!lock) {
    lock = { chain: Promise.resolve(), draining: false };
    locks.set(storage, lock);
  }
  return lock;
}

/** Every mutation goes through here — read, transform, write, all serialized. */
async function mutate<T>(
  storage: QueueStorage,
  transform: (entries: QueueEntry[]) => { entries: QueueEntry[]; result: T },
): Promise<T> {
  const lock = lockFor(storage);
  const run = lock.chain.then(async () => {
    const current = await storage.read();
    const { entries, result } = transform(current);
    await storage.write(entries);
    return result;
  });
  // Keep the chain alive even if this link rejects, or one thrown error wedges
  // every later mutation.
  lock.chain = run.catch(() => undefined);
  return run;
}

/** FIFO: oldest capture first. */
function byEnqueuedAt(a: QueueEntry, b: QueueEntry): number {
  return a.enqueuedAt.localeCompare(b.enqueuedAt);
}

/**
 * Record a failed capture. Called from `router.ts`'s `SAVE_JOB` handler only —
 * never from `api.ts` (which stays the pure HTTP caller) and never from the
 * content script (which the navigation is about to destroy).
 */
export async function enqueue(
  deps: QueueDeps,
  payload: ParseJobRequest,
  account: string | null,
  result: ParseJobResult,
): Promise<QueueEntry | null> {
  if (!isQueueable(result)) return null;

  const now = deps.now();
  const held = classifyFailure(result) === 'hold';
  const retryAfter = result.retryAfterMs;
  const entry: QueueEntry = {
    id: deps.newId(),
    payload,
    account,
    enqueuedAt: new Date(now).toISOString(),
    attempts: 0,
    // A held entry is gated by sign-in, not by the clock, so it is due
    // immediately — the next drain after a successful sign-in sends it.
    nextAttemptAt: new Date(
      held ? now : now + (retryAfter ?? backoffFor(0, deps.jitter?.() ?? 0.5)),
    ).toISOString(),
    lastError: result.error,
  };

  return mutate(deps.storage, (entries) => {
    const kept = [...entries].sort(byEnqueuedAt);
    // Drop from the front: a 51st capture matters more than a three-week-old one.
    while (kept.length >= MAX_QUEUE) kept.shift();
    return { entries: [...kept, entry], result: entry };
  });
}

export interface QueueDrainResult {
  /** Entries removed because the job is on the board (incl. `duplicate_job`). */
  sent: number;
  /** Evicted: definitive rejection, attempts exhausted, or TTL. */
  failed: number;
  /** Silently removed because they belong to another account (§7). */
  discarded: number;
  /** Still queued afterwards. */
  remaining: number;
  /** Nothing can be sent until someone signs in. */
  blockedOnAuth: boolean;
  /** True when another drain already held the lock and this call did nothing. */
  skipped: boolean;
  lastError?: { code: string; message: string };
}

/**
 * Send what is due, oldest first, **one at a time** — a parallel drain of ten
 * entries is a burst against the same limiter Phase 10 built.
 */
export async function drain(deps: QueueDeps): Promise<QueueDrainResult> {
  const lock = lockFor(deps.storage);
  if (lock.draining) {
    return { sent: 0, failed: 0, discarded: 0, remaining: await pendingCount(deps), blockedOnAuth: false, skipped: true };
  }
  lock.draining = true;
  try {
    return await runDrain(deps);
  } finally {
    lock.draining = false;
  }
}

async function runDrain(deps: QueueDeps): Promise<QueueDrainResult> {
  const now = deps.now();
  const cutoff = now - TTL_DAYS * MS_PER_DAY;

  // Sweep first: an entry that has aged out is a failure, not a permanent grievance.
  const { survivors, expired } = await mutate(deps.storage, (entries) => {
    const survivors = entries.filter((e) => Date.parse(e.enqueuedAt) >= cutoff);
    return {
      entries: survivors,
      result: { survivors: [...survivors].sort(byEnqueuedAt), expired: entries.length - survivors.length },
    };
  });

  const auth = await deps.getAuthState();
  let sent = 0;
  let failed = expired;
  let discarded = 0;
  let blockedOnAuth = false;
  let lastError: { code: string; message: string } | undefined;

  for (const entry of survivors) {
    // Someone else's capture. Remove it and never tell the current user it
    // existed — it is not theirs to know about.
    if (entry.account !== null && auth.email !== undefined && entry.account !== auth.email) {
      await removeEntry(deps, entry.id);
      discarded += 1;
      continue;
    }

    // Held, not failed: do not send, do not increment, do not expire early.
    if (!auth.signedIn || auth.email === undefined) {
      blockedOnAuth = true;
      lastError ??= entry.lastError;
      continue;
    }

    if (Date.parse(entry.nextAttemptAt) > now) continue;

    const result = await deps.parseJob(entry.payload);

    if (isEffectiveSuccess(result)) {
      await removeEntry(deps, entry.id);
      sent += 1;
      continue;
    }

    const disposition = classifyFailure(result);
    lastError = result.error;

    if (disposition === 'hold') {
      // The session died mid-drain; every later entry would 401 identically.
      blockedOnAuth = true;
      await patchEntry(deps, entry.id, (e) => ({ ...e, lastError: result.error }));
      break;
    }

    if (disposition === 'drop') {
      await removeEntry(deps, entry.id);
      failed += 1;
      continue;
    }

    const attempts = entry.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await removeEntry(deps, entry.id);
      failed += 1;
      continue;
    }
    const wait = result.retryAfterMs ?? backoffFor(attempts, deps.jitter?.() ?? 0.5);
    await patchEntry(deps, entry.id, (e) => ({
      ...e,
      attempts,
      nextAttemptAt: new Date(now + wait).toISOString(),
      lastError: result.error,
    }));
  }

  // Bind a first-drain account to entries that had none (§7).
  if (auth.signedIn && auth.email !== undefined) {
    const email = auth.email;
    await mutate(deps.storage, (entries) => ({
      entries: entries.map((e) => (e.account === null ? { ...e, account: email } : e)),
      result: null,
    }));
  }

  return {
    sent,
    failed,
    discarded,
    remaining: await pendingCount(deps),
    blockedOnAuth,
    skipped: false,
    lastError,
  };
}

function removeEntry(deps: QueueDeps, id: string): Promise<null> {
  return mutate(deps.storage, (entries) => ({ entries: entries.filter((e) => e.id !== id), result: null }));
}

function patchEntry(
  deps: QueueDeps,
  id: string,
  patch: (entry: QueueEntry) => QueueEntry,
): Promise<null> {
  return mutate(deps.storage, (entries) => ({
    entries: entries.map((e) => (e.id === id ? patch(e) : e)),
    result: null,
  }));
}

async function pendingCount(deps: QueueDeps): Promise<number> {
  return (await deps.storage.read()).length;
}

/**
 * What the badge and the popup render. `blockedOnAuth` is what turns "you're
 * offline, we'll save these when you're back" into "sign in to save 3 captures"
 * — the queue knows which sentence applies, so it says which (Spec 17 §6).
 */
export async function getQueueState(deps: QueueDeps): Promise<QueueState> {
  const entries = (await deps.storage.read()).sort(byEnqueuedAt);
  if (entries.length === 0) return { pending: 0, blockedOnAuth: false };
  const auth = await deps.getAuthState();
  return {
    pending: entries.length,
    blockedOnAuth: !auth.signedIn,
    lastError: entries[entries.length - 1].lastError,
  };
}

/** Sign-out empties the queue — those captures are not the next user's (§7). */
export function clearQueue(deps: QueueDeps): Promise<null> {
  return mutate(deps.storage, () => ({ entries: [], result: null }));
}
