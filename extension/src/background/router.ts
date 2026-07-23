/**
 * Background message router (Spec 03 §2, §4) — the pure heart of the service
 * worker. Every `OutboundMessage` maps to exactly one `InboundMessage` reply.
 * All side-effects (network, storage, tabs) are injected as `RouterDeps`, so the
 * routing logic is fully unit-tested under the coverage gate.
 */

import type { ParseJobRequest } from '@/types/parse-job';
import type { InboundMessage, OutboundMessage, QueueState } from '../shared/messages';
import type { ExtensionSettings } from '../shared/settings';
import type { ParseJobResult } from './api';

export interface RouterDeps {
  parseJob: (request: ParseJobRequest) => Promise<ParseJobResult>;
  getSettings: () => Promise<ExtensionSettings>;
  setSettings: (patch: Partial<ExtensionSettings>) => Promise<ExtensionSettings>;
  broadcastSettings: (settings: ExtensionSettings) => Promise<void> | void;
  getAuthState: () => Promise<{ signedIn: boolean; email?: string }>;
  captureActivePage: () => Promise<ParseJobRequest | null>;
  /**
   * Retry queue (Spec 17). `enqueueFailedSave` decides for itself whether the
   * failure is retryable — the router hands it every failed save and does not
   * duplicate the classification.
   */
  enqueueFailedSave: (request: ParseJobRequest, result: ParseJobResult) => Promise<boolean>;
  getQueueState: () => Promise<QueueState>;
  drainQueue: () => Promise<QueueState>;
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
      // The save failed. Before reporting it, try to keep it: a capture fired
      // from a click on *Apply* has nobody watching, and "Save failed." on a
      // page the user is already leaving is the silent drop Spec 17 exists to
      // end. `queued` lets the toast say "we'll save this later" truthfully.
      const queued = await deps.enqueueFailedSave({ ...message.payload, persist: true }, result);
      return {
        type: 'SAVE_RESULT',
        payload: { ok: false, error: result.error?.message ?? 'Save failed.', queued },
      };
    }

    case 'GET_QUEUE_STATE':
      return { type: 'QUEUE_STATE', payload: await deps.getQueueState() };

    case 'DRAIN_QUEUE_NOW':
      return { type: 'QUEUE_STATE', payload: await deps.drainQueue() };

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
