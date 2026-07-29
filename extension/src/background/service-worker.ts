/**
 * Background service worker entry (Spec 03 §2) — the ONLY network caller. Thin
 * glue: wire chrome messaging to the pure `routeMessage`, providing real deps
 * (API fetch, settings store, tab capture, auth check). Excluded from the gate.
 */

import type { ParseJobRequest } from '@/types/parse-job';
import { callParseJob, type ParseJobResult } from './api';
import {
  drain,
  enqueue,
  getQueueState as readQueueState,
  type QueueDeps,
  type QueueEntry,
  type QueueStorage,
} from './queue';
import { routeMessage, type RouterDeps } from './router';
import { resolveApiBase } from '../shared/api-base';
import {
  isInboundMessage,
  isOutboundMessage,
  type InboundMessage,
  type QueueState,
} from '../shared/messages';
import { broadcast } from '../shared/messaging';
import { getSettings, setSettings } from '../shared/settings-store';

const API_BASE = resolveApiBase(import.meta.env.VITE_API_BASE as string | undefined);

async function getAuthState(): Promise<{ signedIn: boolean; email?: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/auth-state`, { credentials: 'include' });
    if (!res.ok) return { signedIn: false };
    return (await res.json()) as { signedIn: boolean; email?: string };
  } catch {
    return { signedIn: false };
  }
}

async function captureActivePage(): Promise<ParseJobRequest | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null) return null;
  const reply: unknown = await chrome.tabs
    .sendMessage(tab.id, { type: 'CAPTURE_ACTIVE_PAGE' })
    .catch(() => null);
  return isInboundMessage(reply) && reply.type === 'PAGE_CAPTURED' ? reply.payload : null;
}

/* ------------------------------------------------------------------ *
 * Retry queue (Spec 17). The decisions live in `queue.ts`; this is the
 * chrome glue that gives it storage, a clock and a way to be woken.
 * ------------------------------------------------------------------ */

const QUEUE_KEY = 'didiapply.queue';
const QUEUE_ALARM = 'didiapply.queue.drain';
/**
 * Coarser than the backoff table's first step (1 min) on purpose: the alarm is
 * a wake-up, not the schedule. An entry whose `nextAttemptAt` has not come is
 * skipped, so a slow tick costs a little latency and no correctness.
 */
const ALARM_PERIOD_MINUTES = 5;
/** `--primary` from `src/app/globals.css` (light). The chrome API takes a literal. */
const BADGE_COLOR = '#3452e1';

const queueStorage: QueueStorage = {
  read: async () => {
    const stored = (await chrome.storage.local.get(QUEUE_KEY))[QUEUE_KEY];
    return Array.isArray(stored) ? (stored as QueueEntry[]) : [];
  },
  write: async (entries) => {
    await chrome.storage.local.set({ [QUEUE_KEY]: entries });
  },
};

const queueDeps: QueueDeps = {
  storage: queueStorage,
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
  parseJob: (payload) => callParseJob(fetch, API_BASE, payload),
  getAuthState,
  jitter: () => Math.random(),
};

/** Badge + alarm both follow the same fact: is anything waiting? (Spec 17 §5, §6) */
async function syncQueueUi(pending: number): Promise<void> {
  await chrome.action.setBadgeText({ text: pending > 0 ? String(pending) : '' });
  if (pending === 0) {
    await chrome.alarms.clear(QUEUE_ALARM);
    return;
  }
  await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOR });
  // Create only when absent: `alarms.create` REPLACES an existing alarm of the
  // same name, so re-creating it on every drain would push the next tick out
  // forever and the periodic trigger would never actually fire.
  if (!(await chrome.alarms.get(QUEUE_ALARM))) {
    await chrome.alarms.create(QUEUE_ALARM, { periodInMinutes: ALARM_PERIOD_MINUTES });
  }
}

async function queueState(): Promise<QueueState> {
  const state = await readQueueState(queueDeps);
  await syncQueueUi(state.pending);
  return state;
}

async function drainQueue(): Promise<QueueState> {
  await drain(queueDeps);
  return queueState();
}

/**
 * Fired by anything that wakes the worker. Reads storage first so an empty
 * queue costs one local read rather than an auth round-trip on every scan.
 */
async function maybeDrain(): Promise<void> {
  const pending = (await queueStorage.read()).length;
  if (pending === 0) {
    await syncQueueUi(0);
    return;
  }
  await drainQueue();
}

async function enqueueFailedSave(
  request: ParseJobRequest,
  result: ParseJobResult,
): Promise<boolean> {
  // Offline, this read fails too and yields no email — the entry is then held
  // and bound to the first account that drains it, never guessed (§7).
  const auth = await getAuthState();
  const entry = await enqueue(queueDeps, request, auth.email ?? null, result);
  if (entry) await syncQueueUi((await queueStorage.read()).length);
  return entry !== null;
}

const deps: RouterDeps = {
  parseJob: (request) => callParseJob(fetch, API_BASE, request),
  getSettings,
  setSettings,
  broadcastSettings: (settings) => broadcast({ type: 'SETTINGS_CHANGED', payload: settings }),
  getAuthState,
  captureActivePage,
  enqueueFailedSave,
  getQueueState: queueState,
  drainQueue,
};

chrome.runtime.onStartup.addListener(() => void maybeDrain());
chrome.runtime.onInstalled.addListener(() => void maybeDrain());
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === QUEUE_ALARM) void maybeDrain();
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isOutboundMessage(message)) return undefined;
  // Any message means the worker is awake and the user is active — a free
  // drain trigger (§5). `DRAIN_QUEUE_NOW` is left to the router so the reply
  // reflects the drain it asked for rather than a concurrent one the lock
  // would have skipped.
  if (message.type !== 'DRAIN_QUEUE_NOW') void maybeDrain();
  routeMessage(message, deps)
    .then(sendResponse)
    .catch((err: unknown) => {
      const error: InboundMessage = {
        type: 'ERROR',
        payload: { code: 'internal_error', message: err instanceof Error ? err.message : 'Unknown error' },
      };
      sendResponse(error);
    });
  return true; // keep the message channel open for the async response
});
