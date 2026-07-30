import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { signOut } from '@/features/auth/actions';
import { resolveWeeklyTarget } from '@/features/preferences/schema';
import { WeeklyTargetPanel } from '@/features/preferences/components/weekly-target-panel';
import { ExportPanel } from '@/features/account/components/export-panel';
import { DeleteAccountPanel } from '@/features/account/components/delete-account-panel';
import { SettingsTabs } from '@/features/account/components/settings-tabs';
import { resolveSettingsTab } from '@/features/account/lib/settings-tabs';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

/**
 * Settings (Spec 19 §6 + §6.1, Spec 24 §5.3), in **three tabs**.
 *
 * The page began as one column holding three unrelated panels, and the ordering
 * was the whole problem: a weekly goal, a data export and **permanent account
 * deletion** are not three steps of one task, and stacking them puts an
 * irreversible control one scroll below a number input. The tabs are drawn along
 * the line the user is actually on — *how I work* / *my data* / *my account* —
 * so the danger zone is somewhere you go, not somewhere you end up. It is also
 * what makes the page extensible: the next preference is a panel inside the
 * first tab rather than a fourth thing to scroll past.
 *
 * The active tab is a **URL parameter**, so `/settings?tab=account` is a real
 * link and a reload keeps the user where they were; the value is untrusted
 * input and goes through `resolveSettingsTab` before it reaches the UI.
 *
 * `/settings` is in `PROTECTED_PREFIXES`, so the middleware already requires a
 * session; the `redirect` here is the same defensive fallback the dashboard uses.
 * The email is read from the **verified** session and passed to the delete panel
 * only to render the confirmation hint — the deletion still re-derives identity
 * server-side and never trusts a value from the form (Spec 19 §4).
 */
export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const t = await getTranslations('settings');
  const email = user.email ?? '';
  const initialTab = resolveSettingsTab((await searchParams).tab);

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

        {/*
          Every panel is server-rendered here and handed to the client tab strip
          as a prop, so a screen reader and the a11y gate see the same content
          the flat page had — the tabs decide what is *shown*, never what exists,
          and no data crosses the server/client boundary that did not before.
        */}
        <SettingsTabs
          initialTab={initialTab}
          labels={{
            preferences: t('tabs.preferences'),
            data: t('tabs.data'),
            account: t('tabs.account'),
          }}
          panels={{
            preferences: (
              <>
                <p className="text-sm text-muted-foreground">{t('tabs.preferencesHint')}</p>
                <WeeklyTargetPanel target={weeklyTarget} />
              </>
            ),
            data: (
              <>
                <p className="text-sm text-muted-foreground">{t('tabs.dataHint')}</p>
                <ExportPanel />
              </>
            ),
            account: (
              <>
                <p className="text-sm text-muted-foreground">{t('tabs.accountHint')}</p>
                {/*
                  Sign-out lives here because this is where the extension's
                  "Manage account" link lands (Spec 26 §4.1–§4.2). The extension
                  cannot sign anybody out — it holds no session and rides this
                  cookie — so the control has to exist somewhere it actually
                  works, and the dashboard header's copy of it is not where a
                  user sent here would look. Reversible, so it sits **above** the
                  deletion panel and asks nothing before acting.
                */}
                <Card>
                  <CardHeader>
                    <CardTitle>{t('account.signOutTitle')}</CardTitle>
                    <CardDescription>{t('account.signOutDescription')}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form action={signOut}>
                      <Button type="submit" variant="outline">
                        {t('account.signOut')}
                      </Button>
                    </form>
                  </CardContent>
                </Card>
                <DeleteAccountPanel email={email} />
              </>
            ),
          }}
        />
      </main>
    </div>
  );
}
