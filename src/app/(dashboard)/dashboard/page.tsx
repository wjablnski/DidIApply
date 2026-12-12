import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ActivityIcon, SlidersHorizontalIcon } from 'lucide-react';

import { JobEvent } from '@/types/timeline';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requestNow } from '@/lib/now';
import { TIMEZONE_COOKIE, resolveTimeZone } from '@/lib/timezone';
import { resolveWeeklyTarget } from '@/features/preferences/schema';
import { TimeZoneSync } from '@/features/preferences/components/timezone-sync';
import { signOut } from '@/features/auth/actions';
import { fetchAllPages } from '@/features/jobs/lib/paging';
import { resolveBoardTab } from '@/features/jobs/lib/board-tabs';
import { resolvePeriod } from '@/features/jobs/lib/period';
import { BOARD_JOB_COLUMNS, jobsFromRows } from '@/features/jobs/lib/row';
import { AutoRefresh } from '@/features/jobs/components/auto-refresh';
import { DashboardShell } from '@/features/jobs/components/dashboard-shell';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { Button } from '@/components/ui/button';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    job?: string;
    tab?: string;
    period?: string | string[];
    from?: string | string[];
    to?: string | string[];
  }>;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Middleware already guards this route; this is a defensive fallback.
  if (!user) redirect('/login');

  const t = await getTranslations('dashboard');
  // `?tab=` is untrusted input, so it is narrowed rather than read (never throws,
  // unknown values land on the board). It is resolved **here** rather than in the
  // client so the requested tab is in the server render: the a11y gate only ever
  // reaches these surfaces through SSR.
  const { job: selectedId, tab, period, from, to } = await searchParams;

  // Reads happen in the Server Component (RLS-scoped); rows validated at the
  // boundary. Both reads are **paged** (Spec 23 §3.4): PostgREST caps a plain
  // `select()` at 1 000 rows and says nothing about it, so an unpaged board went
  // quietly wrong — missing cards, an undercounted funnel, a response rate over
  // a subset — rather than merely slow.
  //
  // The jobs read projects `BOARD_JOB_COLUMNS` (§3.1): everything except
  // `description`, the largest column in the table and the only one no board
  // surface renders. The detail dialog fetches it for one job, on open.
  //
  // The event log comes along for the ride because the time-based metrics
  // (Spec 14) measure durations, and `status_changed_at` holds only the current
  // lane — a "time to first response" derived from it is wrong for exactly the
  // applications that went well. It rides the `job_events_user_created_idx`
  // built for this query. Newest-first is now required rather than merely
  // preferred: paging over an unordered read can return one row twice and miss
  // another.
  const [rows, eventRows, profile, operator] = await Promise.all([
    fetchAllPages<Record<string, unknown>>(async (from, to) => {
      const { data } = await supabase
        .from('jobs')
        .select(BOARD_JOB_COLUMNS)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .range(from, to);
      // supabase-js can only infer a row type from a *literal* column list, and
      // this one is derived from the schema. The cast costs nothing: these rows
      // are unvalidated DB egress either way, and `jobsFromRows` is the boundary
      // that decides what they are.
      return (data ?? []) as unknown as Record<string, unknown>[];
    }),
    fetchAllPages(async (from, to) => {
      const { data } = await supabase
        .from('job_events')
        .select('id, job_id, type, from_status, to_status, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .range(from, to);
      return data ?? [];
    }),
    // The weekly target (Spec 24 §4). One row, RLS-scoped by `users_self_select`
    // — no `user_id` we chose. Unset is the common case and a real state: with no
    // target, the board renders no target surface at all.
    supabase.from('users').select('weekly_application_target').maybeSingle(),
    // Does this user hold the `operator` role (Spec 20 §6)? Only to decide
    // whether the header shows a link — the route re-checks the same RPC and
    // still answers `notFound()` to anyone else, so this is convenience, never
    // the gate. It runs on the **user-scoped** client, so the database sees the
    // caller's own JWT, and anything but `true` (missing grant, `null`, error)
    // means "not an operator": the link is absent, which is also what keeps the
    // route unenumerable for everybody else.
    supabase.rpc('has_role', { p_role: 'operator' }),
  ]);
  const jobs = jobsFromRows(rows);
  const events = JobEvent.array().parse(eventRows);
  const weeklyTarget = resolveWeeklyTarget(profile.data?.weekly_application_target);

  // `?job=` is untrusted input naming a row (Spec 28 §3.2). The read above is
  // already RLS-scoped to this user, so an id belonging to someone else's job
  // is indistinguishable here from one that doesn't exist at all — both render
  // not-found, never a "you don't have access" screen, which would otherwise
  // be an existence oracle for other users' job ids (the same posture as Spec
  // 20 §6's 404-not-403 and Spec 12's byte-identical reset responses).
  if (selectedId && !jobs.some((job) => job.id === selectedId)) notFound();

  // "Today" is the viewer's day, not the host's (Spec 24 §2): an application at
  // 23:00 in Warsaw has to count today, and a UTC server would put it tomorrow.
  // Read on the server so the first paint is already correct — reading the
  // browser's zone during render is a hydration mismatch, and deferring it to an
  // effect leaves the server render (which the a11y gate audits) empty.
  const timeZone = resolveTimeZone((await cookies()).get(TIMEZONE_COOKIE)?.value);

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader wide>
        <span className="hidden text-sm text-muted-foreground sm:inline">
          {t('signedInAs', { email: user.email ?? '' })}
        </span>
        <LocaleToggle />
        <ModeToggle />
        {operator.data === true ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('observability')}
            title={t('observability')}
            nativeButton={false}
            render={<Link href="/admin/observability" />}
          >
            <ActivityIcon aria-hidden />
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('settings')}
          title={t('settings')}
          nativeButton={false}
          render={<Link href="/settings" />}
        >
          <SlidersHorizontalIcon aria-hidden />
        </Button>
        <form action={signOut}>
          <Button type="submit" variant="outline">
            {t('signOut')}
          </Button>
        </form>
      </AppHeader>

      <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-5 p-6">
        <AutoRefresh />
        <TimeZoneSync current={timeZone} />
        <DashboardShell
          initialJobs={jobs}
          events={events}
          initialSelectedId={selectedId ?? null}
          initialTab={resolveBoardTab(tab)}
          // `?period=` / `?from=` / `?to=` are untrusted input, narrowed here so
          // the requested months are already in the server render (Spec 34 §2).
          initialPeriod={resolvePeriod({ period, from, to }, requestNow(), timeZone)}
          now={requestNow()}
          timeZone={timeZone}
          weeklyTarget={weeklyTarget}
        />
      </main>
    </div>
  );
}
