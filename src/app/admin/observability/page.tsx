import { notFound, redirect } from 'next/navigation';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseServiceRoleClient } from '@/lib/supabase/service-role';
import { requestNow } from '@/lib/now';
import {
  summarizeFailures,
  type ParseFailureRow,
} from '@/features/observability/lib/summary';
import { ObservabilityDashboard } from '@/features/observability/components/observability-dashboard';
import { AppHeader } from '@/components/shared/app-header';
import { ModeToggle } from '@/components/shared/mode-toggle';

const WINDOW_DAYS = 30;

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
            What is breaking, on which board, and since when — over the last {WINDOW_DAYS} days.
            Diagnostics only: host, not URL; no posting content; no user identity.
          </p>
        </div>
        <ObservabilityDashboard summary={summary} />
      </main>
    </div>
  );
}
