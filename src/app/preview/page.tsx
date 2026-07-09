import { notFound } from 'next/navigation';

import { DashboardShell } from '@/features/jobs/components/dashboard-shell';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { Badge } from '@/components/ui/badge';
import { MOCK_JOBS } from './mock-jobs';

/**
 * Dev-only UI playground for the dashboard (Spec 04) with mock data — no auth,
 * no backend. Mutations run optimistically in the store (`preview`), so you can
 * feel drag-and-drop, the detail dialog, and analytics across every scenario.
 * 404s in production.
 */
export default function PreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">DidIApply</h1>
          <Badge variant="outline">preview · mock data</Badge>
        </div>
        <div className="flex items-center gap-2">
          <LocaleToggle />
          <ModeToggle />
        </div>
      </header>

      <DashboardShell initialJobs={MOCK_JOBS} preview />
    </main>
  );
}
