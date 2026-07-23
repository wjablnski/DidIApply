/**
 * Typed message protocol (Spec 03 §3). Every cross-context message is a member
 * of a discriminated union keyed by `type` — no untyped `any`. The chrome glue
 * (`sendMessage`, broadcasts) lives in `messaging.ts`; this file is pure types +
 * runtime guards, unit-tested under the coverage gate.
 */

import type { ParseJobRequest, ParseJobResponse } from '@/types/parse-job';
import type { ExtensionSettings } from './settings';

/**
 * What the popup renders for the retry queue (Spec 17 §6). It lives here rather
 * than in `background/queue.ts` because it is a wire payload: `shared/` may not
 * depend on `background/`, and the popup must not import the queue engine to
 * learn the shape of a message.
 */
export interface QueueState {
  pending: number;
  /** Nothing can be sent until someone signs in — a different sentence to "offline". */
  blockedOnAuth: boolean;
  lastError?: { code: string; message: string };
}

/** Popup / content → background (requests). */
export type OutboundMessage =
  | { type: 'CAPTURE_ACTIVE_PAGE' }
  | { type: 'PARSE_JOB'; payload: ParseJobRequest }
  | { type: 'SAVE_JOB'; payload: ParseJobRequest }
  | { type: 'GET_SETTINGS' }
  | { type: 'SET_SETTINGS'; payload: Partial<ExtensionSettings> }
  | { type: 'GET_AUTH_STATE' }
  | { type: 'GET_QUEUE_STATE' }
  | { type: 'DRAIN_QUEUE_NOW' };

/** Background → popup / content (responses / pushes). */
export type InboundMessage =
  | { type: 'PAGE_CAPTURED'; payload: ParseJobRequest }
  | { type: 'PARSE_RESULT'; payload: ParseJobResponse }
  | {
      type: 'SAVE_RESULT';
      // `queued` — the save failed but the capture was kept for retry (Spec 17),
      // which is a different thing to tell the user than a plain failure.
      payload: { ok: true; jobId: string } | { ok: false; error: string; queued?: boolean };
    }
  | { type: 'SETTINGS_CHANGED'; payload: ExtensionSettings }
  | { type: 'AUTH_STATE'; payload: { signedIn: boolean; email?: string } }
  | { type: 'QUEUE_STATE'; payload: QueueState }
  | { type: 'ERROR'; payload: { code: string; message: string } };

export type ExtensionMessage = OutboundMessage | InboundMessage;

export const OUTBOUND_TYPES = [
  'CAPTURE_ACTIVE_PAGE',
  'PARSE_JOB',
  'SAVE_JOB',
  'GET_SETTINGS',
  'SET_SETTINGS',
  'GET_AUTH_STATE',
  'GET_QUEUE_STATE',
  'DRAIN_QUEUE_NOW',
] as const satisfies ReadonlyArray<OutboundMessage['type']>;

export const INBOUND_TYPES = [
  'PAGE_CAPTURED',
  'PARSE_RESULT',
  'SAVE_RESULT',
  'SETTINGS_CHANGED',
  'AUTH_STATE',
  'QUEUE_STATE',
  'ERROR',
] as const satisfies ReadonlyArray<InboundMessage['type']>;

function messageType(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const type = (value as Record<string, unknown>).type;
  return typeof type === 'string' ? type : null;
}

export function isOutboundMessage(value: unknown): value is OutboundMessage {
  const type = messageType(value);
  return type !== null && (OUTBOUND_TYPES as readonly string[]).includes(type);
}

export function isInboundMessage(value: unknown): value is InboundMessage {
  const type = messageType(value);
  return type !== null && (INBOUND_TYPES as readonly string[]).includes(type);
}

export function isExtensionMessage(value: unknown): value is ExtensionMessage {
  return isOutboundMessage(value) || isInboundMessage(value);
}
