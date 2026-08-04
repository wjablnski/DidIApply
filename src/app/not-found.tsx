import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { CompassIcon } from 'lucide-react';

import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * The not-found boundary (Spec 28 §3.1/§3.2) — renders inside the root layout
 * (unlike `global-error.tsx`), so `next-intl` is available. Reached both for a
 * genuinely unmatched route and for a `?job=` id the dashboard read didn't
 * return (own row or not — RLS makes the two cases indistinguishable, and
 * both must answer identically rather than leak which one it was).
 */
export default async function NotFound() {
  const t = await getTranslations('notFound');

  return (
    <div className="flex flex-1 items-center justify-center px-6 py-16">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <span className="mb-2 flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <CompassIcon aria-hidden className="size-5" />
          </span>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-center gap-2">
          <Link href="/" className={buttonVariants({ variant: 'outline' })}>
            {t('home')}
          </Link>
          <Link href="/dashboard" className={buttonVariants({ variant: 'default' })}>
            {t('dashboard')}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
