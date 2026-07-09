/**
 * Background service worker entry (Spec 03 §2) — the ONLY network caller. Thin
 * glue: wire chrome messaging to the pure `routeMessage`, providing real deps
 * (API fetch, settings store, tab capture, auth check). Excluded from the gate.
 */

import type { ParseJobRequest } from '@/types/parse-job';
import { callParseJob } from './api';
import { routeMessage, type RouterDeps } from './router';
import { isInboundMessage, isOutboundMessage, type InboundMessage } from '../shared/messages';
import { broadcast } from '../shared/messaging';
import { getSettings, setSettings } from '../shared/settings-store';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:3000';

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

const deps: RouterDeps = {
  parseJob: (request) => callParseJob(fetch, API_BASE, request),
  getSettings,
  setSettings,
  broadcastSettings: (settings) => broadcast({ type: 'SETTINGS_CHANGED', payload: settings }),
  getAuthState,
  captureActivePage,
};

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isOutboundMessage(message)) return undefined;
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
