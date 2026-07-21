import Link from 'next/link';

import { cn } from '@/lib/utils';

/**
 * Pipeline-dot logomark — the product brand mark (Spec 08 §3). Shared by the
 * landing page, the app header and the footer so the brand renders identically
 * on every surface.
 */
export function Logomark() {
  return (
    <span aria-hidden className="flex items-center gap-0.5">
      <span className="size-2 rounded-sm bg-pipeline-saved" />
      <span className="size-2 rounded-sm bg-pipeline-applied" />
      <span className="size-2 rounded-sm bg-pipeline-offer" />
    </span>
  );
}

/**
 * Shared top bar (landing + dashboard): brand on the left, page-specific
 * controls (toggles, CTA, sign-out) as children on the right. Sticky with a
 * blur so board scrolling keeps the controls reachable.
 */
export function AppHeader({
  wide = false,
  children,
}: {
  /** Match the dashboard's wider content container instead of the marketing one. */
  wide?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
      <div
        className={cn(
          'mx-auto flex w-full items-center justify-between gap-4 px-6 py-3',
          wide ? 'max-w-[100rem]' : 'max-w-6xl',
        )}
      >
        <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
          <Logomark />
          DidIApply
        </Link>
        <div className="flex items-center gap-2">{children}</div>
      </div>
    </header>
  );
}
