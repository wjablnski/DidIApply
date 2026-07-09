import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { signOut } from '@/features/auth/actions';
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

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Middleware already guards this route; this is a defensive fallback.
  if (!user) redirect('/login');

  const t = await getTranslations('dashboard');

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">DidIApply</h1>
          <p className="text-sm text-muted-foreground">
            {t('signedInAs', { email: user.email ?? '' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <LocaleToggle />
          <ModeToggle />
          <form action={signOut}>
            <Button type="submit" variant="outline">
              {t('signOut')}
            </Button>
          </form>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>{t('boardComingTitle')}</CardTitle>
          <CardDescription>{t('boardComingDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">{t('nextUp')}</CardContent>
      </Card>
    </main>
  );
}
