/**
 * Supabase-backed rate-limit store (Spec 09 §3).
 *
 * Thin glue over one RPC — all decision logic lives in `rate-limit.ts`, which is
 * where the tests are. The counter table is RLS-locked with no policies, so this
 * `security definer` function is the only way in; the anon key is enough and the
 * service-role key is deliberately not used.
 *
 * Throws on any transport or SQL error, which `enforce` turns into fail-open.
 */

import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { RateLimitPolicy } from './policies';
import type { RateLimitDecision, RateLimitStore } from './rate-limit';

interface RateLimitRow {
  allowed: boolean;
  remaining: number;
  retry_after: number;
}

export const supabaseRateLimitStore: RateLimitStore = async (
  policy: RateLimitPolicy,
  subject: string,
): Promise<RateLimitDecision> => {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase.rpc('rate_limit_hit', {
    p_bucket: policy.name,
    p_subject: subject,
    p_limit: policy.limit,
    p_window_seconds: policy.windowSeconds,
  });

  if (error) throw new Error(`rate_limit_hit failed: ${error.message}`);

  // `returns table` yields a one-row set.
  const row = (Array.isArray(data) ? data[0] : data) as RateLimitRow | undefined;
  if (!row) throw new Error('rate_limit_hit returned no row');

  return { allowed: row.allowed, remaining: row.remaining, retryAfter: row.retry_after };
};
