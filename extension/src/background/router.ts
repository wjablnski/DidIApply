/**
 * Background message router (Spec 03 §2, §4) — the pure heart of the service
 * worker. Every `OutboundMessage` maps to exactly one `InboundMessage` reply.
 * All side-effects (network, storage, tabs) are injected as `RouterDeps`, so the
 * routing logic is fully unit-tested under the coverage gate.
 */

import type { ParseJobRequest } from '@/types/parse-job';
import type { InboundMessage, OutboundMessage } from '../shared/messages';
import type { ExtensionSettings } from '../shared/settings';
import type { ParseJobResult } from './api';

export interface RouterDeps {
  parseJob: (request: ParseJobRequest) => Promise<ParseJobResult>;
  getSettings: () => Promise<ExtensionSettings>;
  setSettings: (patch: Partial<ExtensionSettings>) => Promise<ExtensionSettings>;
  broadcastSettings: (settings: ExtensionSettings) => Promise<void> | void;
  getAuthState: () => Promise<{ signedIn: boolean; email?: string }>;
  captureActivePage: () => Promise<ParseJobRequest | null>;
}

export async function routeMessage(
  message: OutboundMessage,
  deps: RouterDeps,
): Promise<InboundMessage> {
  switch (message.type) {
    case 'PARSE_JOB': {
      const result = await deps.parseJob({ ...message.payload, persist: false });
      return result.ok && result.data
        ? { type: 'PARSE_RESULT', payload: result.data }
        : { type: 'ERROR', payload: result.error ?? fallbackError() };
    }

    case 'SAVE_JOB': {
      const result = await deps.parseJob({ ...message.payload, persist: true });
      if (result.ok && result.data) {
        const jobId = result.data.job.id;
        return {
          type: 'SAVE_RESULT',
          payload: jobId
            ? { ok: true, jobId }
            : { ok: false, error: 'The server did not return a job id.' },
        };
      }
      return { type: 'SAVE_RESULT', payload: { ok: false, error: result.error?.message ?? 'Save failed.' } };
    }

    case 'GET_SETTINGS':
      return { type: 'SETTINGS_CHANGED', payload: await deps.getSettings() };

    case 'SET_SETTINGS': {
      const next = await deps.setSettings(message.payload);
      await deps.broadcastSettings(next);
      return { type: 'SETTINGS_CHANGED', payload: next };
    }

    case 'GET_AUTH_STATE':
      return { type: 'AUTH_STATE', payload: await deps.getAuthState() };

    case 'CAPTURE_ACTIVE_PAGE': {
      const captured = await deps.captureActivePage();
      return captured
        ? { type: 'PAGE_CAPTURED', payload: captured }
        : { type: 'ERROR', payload: { code: 'no_page', message: 'Could not capture the active tab.' } };
    }
  }
}

function fallbackError(): { code: string; message: string } {
  return { code: 'internal_error', message: 'Unexpected error.' };
}
