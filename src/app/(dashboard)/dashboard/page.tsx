import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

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
  const { data: rows } = await supabase
    .from('jobs')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  const jobs = jobsFromRows(rows ?? []);

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader wide>
        <span className="hidden text-sm text-muted-foreground sm:inline">
          {t('signedInAs', { email: user.email ?? '' })}
        </span>
        <LocaleToggle />
        <ModeToggle />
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
          initialSelectedId={selectedId ?? null}
          now={requestNow()}
        />
      </main>
    </div>
  );
}
