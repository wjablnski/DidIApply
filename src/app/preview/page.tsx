import { notFound } from 'next/navigation';

import { requestNow } from '@/lib/now';
import { AppHeader } from '@/components/shared/app-header';
import { LocaleToggle } from '@/components/shared/locale-toggle';
import { ModeToggle } from '@/components/shared/mode-toggle';
import { Badge } from '@/components/ui/badge';
import { clampPreviewRows, MOCK_EVENTS, previewBoard } from './mock-jobs';
import { PreviewShell } from './preview-shell';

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
 *
 * `?rows=<n>` (clamped, and gated behind the same 404 as the rest of the route)
 * repeats the fixtures until every column holds `n` cards, which is the only way
 * the virtualized branch gets a route to be tested on (Spec 23 §4.5). Absent, the
 * board is the fixture set exactly as it has always been.
 *
 * `?rows=0` is the other end of the same knob and the reason it accepts zero: it
 * renders a genuinely **empty** board, which is how the first screen of the
 * product reaches the axe gate at all (Spec 26 §3.5).
 */
export default async function PreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ rows?: string }>;
}) {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_PREVIEW !== '1') notFound();

  const { rows } = await searchParams;
  const { jobs, descriptions } = previewBoard(clampPreviewRows(rows));

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader wide>
        <Badge variant="outline">preview · mock data</Badge>
        <LocaleToggle />
        <ModeToggle />
      </AppHeader>
      <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-5 p-6">
        <PreviewShell
          jobs={jobs}
          events={MOCK_EVENTS}
          descriptions={descriptions}
          now={requestNow()}
        />
      </main>
    </div>
  );
}
