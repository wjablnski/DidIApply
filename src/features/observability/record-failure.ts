/**
 * Best-effort observability writer (Spec 20 §4) — the glue around the pure
 * `record.ts`. This is the load-bearing rule of the whole feature: **an advisory
 * record that can take down the write path is worse than no record.**
 *
 * So everything here is swallowed. A failed `record_parse_failure` (store down,
 * network blip, missing env) never propagates: the caller returns the exact
 * `422`/`400`/`500` it was already going to return. Observability that adds a
 * failure mode to the thing it observes is a net loss.
 *
 * The client is the ordinary user-scoped one — the RPC is a `security definer`
 * writer granted to `anon`/`authenticated`, so no privilege is needed to record,
 * and the RLS-locked table stays unreadable regardless.
 */

import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  buildParseFailureRecord,
  type ParseFailureInput,
} from '@/features/observability/lib/record';

async function writeRecord(input: ParseFailureInput): Promise<void> {
  try {
    const record = buildParseFailureRecord(input);
    const supabase = await createSupabaseServerClient();
    await supabase.rpc('record_parse_failure', {
      p_code: record.code,
      p_board_host: record.board_host,
      p_extractor: record.extractor,
      p_completeness: record.completeness,
      p_ext_version: record.ext_version,
    });
  } catch {
    // Best-effort by design: swallow everything. The response is already decided.
  }
}

/**
 * Record a parse-failure exit. Awaited by the route (so the write completes
 * before a serverless instance freezes) but never able to throw — its result is
 * ignored. Recording a `duplicate_job` is the caller's responsibility to avoid;
 * it is not a failure (Spec 20 §5).
 */
export async function recordParseFailure(input: ParseFailureInput): Promise<void> {
  await writeRecord(input);
}

/**
 * Record a limiter fail-open (Spec 20 §4). Fired from `enforce`'s catch alongside
 * the `console.warn` it already logs. The policy name rides in the `extractor`
 * column (there is no dedicated one; the board diagnostics are all null for this
 * row), so "how healthy is the platform" stays one table, one query.
 */
export async function recordRateLimitFailOpen(policyName: string): Promise<void> {
  await writeRecord({ code: 'rate_limit_store_unavailable', extractor: policyName });
}
