/**
 * Parse-Job API caller (Spec 03 §8) — the ONLY network target. `fetch` is
 * injected so the request/response handling is unit-tested without a network.
 * Authenticates with the user's session cookie (`credentials: 'include'`);
 * the extension never holds any secret.
 */

import type { ParseJobRequest, ParseJobResponse } from '@/types/parse-job';

export interface ParseJobResult {
  ok: boolean;
  status: number;
  data?: ParseJobResponse;
  error?: { code: string; message: string };
  /**
   * `Retry-After` in millis, when the server sent one (Phase 10's limiter does
   * on every 429). The retry queue prefers it over its own backoff table: the
   * server said exactly when it will listen again (Spec 17 §5).
   */
  retryAfterMs?: number;
}

/**
 * `Retry-After` is either delta-seconds or an HTTP-date (RFC 9110). Both are
 * accepted; anything else is ignored rather than guessed at.
 */
export function parseRetryAfter(header: string | null, now: number): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  // A numeric header is delta-seconds and nothing else — falling through to
  // `Date.parse` on e.g. "-5" would "succeed" and invent a wait.
  const seconds = Number(trimmed);
  if (trimmed !== '' && Number.isFinite(seconds)) {
    return seconds >= 0 ? seconds * 1000 : undefined;
  }
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.max(0, date - now);
  return undefined;
}

export async function callParseJob(
  fetchFn: typeof fetch,
  apiBase: string,
  request: ParseJobRequest,
): Promise<ParseJobResult> {
  try {
    const res = await fetchFn(`${apiBase}/api/parse-job`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
    });
    const json = (await res.json().catch(() => null)) as
      | ParseJobResponse
      | { error?: { code: string; message: string } }
      | null;

    if (res.ok && json && 'job' in json) {
      return { ok: true, status: res.status, data: json };
    }
    const error =
      json && 'error' in json && json.error
        ? json.error
        : { code: 'internal_error', message: 'Unexpected response from the server.' };
    return {
      ok: false,
      status: res.status,
      error,
      retryAfterMs: parseRetryAfter(res.headers?.get('retry-after') ?? null, Date.now()),
    };
  } catch {
    return { ok: false, status: 0, error: { code: 'network_error', message: 'Network request failed.' } };
  }
}
