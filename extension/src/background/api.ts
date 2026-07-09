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
    return { ok: false, status: res.status, error };
  } catch {
    return { ok: false, status: 0, error: { code: 'network_error', message: 'Network request failed.' } };
  }
}
