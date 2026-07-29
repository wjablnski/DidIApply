import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveWeeklyTarget } from '@/features/preferences/schema';
import { WeeklyTargetPanel } from '@/features/preferences/components/weekly-target-panel';
import { ExportPanel } from '@/features/account/components/export-panel';
import { DeleteAccountPanel } from '@/features/account/components/delete-account-panel';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { Button } from '@/components/ui/button';

/**
 * Account & data settings (Spec 19 §6): the one place a user exports or deletes
 * everything we hold about them.
 *
 * `/settings` is in `PROTECTED_PREFIXES`, so the middleware already requires a
 * session; the `redirect` here is the same defensive fallback the dashboard uses.
 * The email is read from the **verified** session and passed to the delete panel
 * only to render the confirmation hint — the deletion still re-derives identity
 * server-side and never trusts a value from the form (Spec 19 §4).
 */
export default async function SettingsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const t = await getTranslations('settings');
  const email = user.email ?? '';

  // Scoped by RLS, not by a `user_id` we chose — `users_self_select` (0001)
  // already restricts this to `auth.uid()`. A read that fails degrades to "no
  // target", which is the same state a new account is in.
  const { data: profile } = await supabase
    .from('users')
    .select('weekly_application_target')
    .maybeSingle();
  const weeklyTarget = resolveWeeklyTarget(profile?.weekly_application_target);

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader wide>
        <span className="hidden text-sm text-muted-foreground sm:inline">
          {t('signedInAs', { email })}
        </span>
        <LocaleToggle />
        <ModeToggle />
        <Button variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>
          {t('backToDashboard')}
        </Button>
      </AppHeader>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-semibold">{t('title')}</h1>
          <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
        <WeeklyTargetPanel target={weeklyTarget} />
        <ExportPanel />
        <DeleteAccountPanel email={email} />
      </main>
    </div>
  );
}
