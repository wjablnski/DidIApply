import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { SlidersHorizontalIcon } from 'lucide-react';

import { JobEvent } from '@/types/timeline';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requestNow } from '@/lib/now';
import { signOut } from '@/features/auth/actions';
import { jobsFromRows } from '@/features/jobs/lib/row';
import { AutoRefresh } from '@/features/jobs/components/auto-refresh';
import { DashboardShell } from '@/features/jobs/components/dashboard-shell';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { Button } from '@/components/ui/button';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ job?: string }>;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Middleware already guards this route; this is a defensive fallback.
  if (!user) redirect('/login');

  const t = await getTranslations('dashboard');
  const { job: selectedId } = await searchParams;

  // Reads happen in the Server Component (RLS-scoped); rows validated at the boundary.
  //
  // The event log comes along for the ride because the time-based metrics
  // (Spec 14) measure durations, and `status_changed_at` holds only the current
  // lane — a "time to first response" derived from it is wrong for exactly the
  // applications that went well. It rides the `job_events_user_created_idx`
  // built for this query. Newest-first on purpose: if the row cap ever truncates
  // a very long history, the oldest jobs lose their `applied` event and are
  // *excluded* from the metrics rather than misread as never-answered — missing
  // beats wrong-and-plausible (Spec 14 §2).
  const [{ data: rows }, { data: eventRows }] = await Promise.all([
    supabase
      .from('jobs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('job_events')
      .select('id, job_id, type, from_status, to_status, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
  ]);
  const jobs = jobsFromRows(rows ?? []);
  const events = JobEvent.array().parse(eventRows ?? []);

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader wide>
        <span className="hidden text-sm text-muted-foreground sm:inline">
          {t('signedInAs', { email: user.email ?? '' })}
        </span>
        <LocaleToggle />
        <ModeToggle />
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
        <DashboardShell
          initialJobs={jobs}
          events={events}
          initialSelectedId={selectedId ?? null}
          now={requestNow()}
        />
      </main>
    </div>
  );
}
