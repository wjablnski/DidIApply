import { getTranslations } from 'next-intl/server';

import { JOB_STATUSES } from '@/types/job';
import { AppHeader } from '@/components/shared/app-header';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * The Suspense fallback for the whole `/dashboard` route (Spec 28 §3.3) — the
 * `(dashboard)` group has no `layout.tsx`, so this stands in for the header
 * bar too, not just the board. A skeleton of the real layout, not a centred
 * spinner: a blank screen or a spinner discards the one thing a returning
 * user already knows (roughly where their columns and cards are), and this
 * shape keeps it. Reuses the real `AppHeader` shell — it renders no session
 * data of its own — so the two cannot drift apart structurally.
 */
export default async function DashboardLoading() {
  const t = await getTranslations('dashboard');

  return (
    <div className="flex flex-1 flex-col" role="status" aria-live="polite">
      <span className="sr-only">{t('loading')}</span>
      <AppHeader wide>
        <Skeleton className="hidden h-4 w-40 sm:block" />
        <Skeleton className="size-9 rounded-md" />
        <Skeleton className="size-9 rounded-md" />
        <Skeleton className="h-9 w-20 rounded-md" />
      </AppHeader>

      <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-5 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-full max-w-xs rounded-md" />
          <Skeleton className="h-9 w-28 rounded-md" />
        </div>

        <div className="flex gap-3 overflow-x-auto pb-4">
          {JOB_STATUSES.map((status) => (
            <div
              key={status}
              aria-hidden
              className="flex w-72 shrink-0 flex-col gap-2 rounded-lg border bg-muted/40 p-3"
            >
              <div className="flex items-center gap-2">
                <Skeleton className="size-2 rounded-sm" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="ml-auto h-4 w-6 rounded-full" />
              </div>
              <Skeleton className="h-[88px] rounded-md" />
              <Skeleton className="h-[88px] rounded-md" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
