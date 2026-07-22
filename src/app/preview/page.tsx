import { notFound } from 'next/navigation';

import { DashboardShell } from '@/features/jobs/components/dashboard-shell';
import { requestNow } from '@/lib/now';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { Badge } from '@/components/ui/badge';
import { MOCK_EVENTS, MOCK_JOBS } from './mock-jobs';

/**
 * Dev-only UI playground for the dashboard (Spec 04) with mock data — no auth,
 * no backend. Mutations run optimistically in the store (`preview`), so you can
 * feel drag-and-drop, the detail dialog, and analytics across every scenario.
 *
 * 404s in production unless `ENABLE_PREVIEW=1`, which the Playwright webServer
 * sets so the **a11y suite can audit the board, cards and analytics** — the
 * dashboard itself needs a session and is unreachable in e2e (Spec 05 §6).
 * Deliberately a server-only variable (not `NEXT_PUBLIC_`): it is read at
 * request time, so it can never be baked into a client bundle or a deployed
 * build's static output.
 */
export default function PreviewPage() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_PREVIEW !== '1') notFound();

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader wide>
        <Badge variant="outline">preview · mock data</Badge>
        <LocaleToggle />
        <ModeToggle />
      </AppHeader>
      <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-5 p-6">
        <DashboardShell initialJobs={MOCK_JOBS} events={MOCK_EVENTS} now={requestNow()} preview />
      </main>
    </div>
  );
}
