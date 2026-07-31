'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { TriangleAlertIcon } from 'lucide-react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * The shared body for every **segment** error boundary (Spec 28 §3.1) — the
 * dashboard's and the auth group's `error.tsx` are both thin wrappers around
 * this, so the copy and layout cannot drift between them. Unlike
 * `global-error.tsx`, a segment boundary renders *inside* the root layout, so
 * `next-intl` and the design system tokens are available and expected.
 *
 * `error.message` is never rendered — a Server Component throw can carry a
 * raw database string, and this screen is reachable by anyone who hits a bug.
 * `digest` is a short, non-sensitive reference id, safe to surface so a user
 * can quote it in a report.
 */
export function ErrorScreen({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('error');

  return (
    <div className="flex flex-1 items-center justify-center px-6 py-16">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center text-center">
          <span className="mb-2 flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <TriangleAlertIcon aria-hidden className="size-5" />
          </span>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-3">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onClick={() => reset()}>{t('retry')}</Button>
            <Link href="/" className={buttonVariants({ variant: 'outline' })}>
              {t('home')}
            </Link>
          </div>
          {error.digest ? (
            <p className="font-mono text-xs text-muted-foreground">
              {t('digestLabel', { digest: error.digest })}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
