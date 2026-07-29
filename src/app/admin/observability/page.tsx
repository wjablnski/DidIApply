import { notFound, redirect } from 'next/navigation';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { requestNow } from '@/lib/now';
import {
  summarizeFailures,
  type ParseFailureRow,
} from '@/features/observability/lib/summary';
import {
  summarizeTraffic,
  type RateLimitHitRow,
} from '@/features/observability/lib/traffic';
import { fetchAllPages } from '@/features/jobs/lib/paging';
import { ObservabilityDashboard } from '@/features/observability/components/observability-dashboard';
import { TrafficPanel } from '@/features/observability/components/traffic-panel';
import { AppHeader } from '@/components/shared/app-header';
import { ModeToggle } from '@/components/shared/mode-toggle';

const WINDOW_DAYS = 30;

/**
 * The traffic window (Spec 25 §5). Not a preference: `rate_limit_hit()` sweeps
 * windows older than a day, so a wider view would show a stretch that empties
 * itself as it ages — a lull that never happened.
 */
const TRAFFIC_WINDOW_HOURS = 24;

/**
 * Operator-only observability dashboard (Spec 20 §6). Two gates, in order:
 *
 * 1. Signed in — the middleware already enforces this (`/admin` is in
 *    `PROTECTED_PREFIXES`); the `redirect` here is a defensive fallback.
 * 2. Operator — a role held **as data**, checked by the `has_role` RPC (a
 *    `security definer` function that tests the caller's own `auth.uid()` against
 *    the RLS-locked `user_roles` table). A signed-in non-operator gets
 *    `notFound()` — a **404, not a 403** — so the route does not even confirm it
 *    exists (Spec 12's enumeration-safety posture). The check runs on the
 *    **user-scoped** client, so the JWT the database sees is the caller's own;
 *    the RPC treats a missing grant, a `null` result, or an error as "not an
 *    operator" (fail closed).
 */
export default async function ObservabilityPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: isOperator } = await supabase.rpc('has_role', { p_role: 'operator' });
  if (isOperator !== true) {
    notFound();
  }

  // The failure stream is read with the service-role client — the only reader that
  // can see the RLS-locked `parse_failures` table (no select policy exists). It is
  // constructed here, in a Server Component, past the operator gate, and never
  // imported anywhere that reaches the browser. It reads; it never writes.
  // `requestNow()` is the request's one clock reading (Spec 10's pure, cache()d
  // instant) — the window floor and the summary's `now` must share it.
  const nowMs = requestNow();
  const since = new Date(nowMs - WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const service = createSupabaseServiceRoleClient();
  const { data } = await service
    .from('parse_failures')
    .select('at, code, board_host, extractor, completeness, ext_version')
    .gte('at', since)
    .order('at', { ascending: false });

  const summary = summarizeFailures((data ?? []) as ParseFailureRow[], {
    now: new Date(nowMs),
    windowDays: WINDOW_DAYS,
  });

  // The limiter's own counters (Spec 25 §5). `rate_limit_hits` is RLS-locked with
  // no policies exactly like `parse_failures`, so the service-role client is again
  // the only reader — and again it only reads.
  //
  // **Paged, and therefore ordered.** One row per caller per window is by far the
  // busiest table here: a single minute of parse traffic from many IPs already
  // outruns PostgREST's silent 1 000-row ceiling, and an unordered paged read can
  // return one row twice while missing another (Spec 23 §3.4). A truncated read
  // would not look broken — it would look like a quiet day.
  //
  // `subject` is selected because the distinct-caller count cannot be computed
  // without it, and it stops there: `summarizeTraffic` counts it into a `Set` and
  // its output has no field that could carry one to the browser (Spec 25 §5.1).
  const trafficSince = new Date(
    nowMs - TRAFFIC_WINDOW_HOURS * 60 * 60 * 1000,
  ).toISOString();
  const hits = await fetchAllPages<RateLimitHitRow>(async (from, to) => {
    const { data: rows } = await service
      .from('rate_limit_hits')
      .select('bucket, subject, window_start, hits')
      .gte('window_start', trafficSince)
      .order('window_start', { ascending: true })
      .order('bucket', { ascending: true })
      .order('subject', { ascending: true })
      .range(from, to);
    return (rows ?? []) as RateLimitHitRow[];
  });

  const traffic = summarizeTraffic(hits, {
    now: new Date(nowMs),
    windowHours: TRAFFIC_WINDOW_HOURS,
  });

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader wide>
        <span className="hidden text-sm text-muted-foreground sm:inline">Observability</span>
        <ModeToggle />
      </AppHeader>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-semibold">Parse failures &amp; platform health</h1>
          <p className="text-sm text-muted-foreground">
            What is breaking, on which board, and since when — over the last {WINDOW_DAYS} days —
            and what is calling the rate-limited endpoints over the last {TRAFFIC_WINDOW_HOURS}{' '}
            hours. Diagnostics only: host, not URL; no posting content; no user identity; callers
            counted, never listed.
          </p>
        </div>
        <ObservabilityDashboard summary={summary} />
        <TrafficPanel summary={traffic} />
      </main>
    </div>
  );
}
