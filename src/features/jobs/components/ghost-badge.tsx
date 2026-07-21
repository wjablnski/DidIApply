'use client';

import { useTranslations } from 'next-intl';

import type { GhostBand } from '@/types/job';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// Semantic ghost-risk colours (Spec 07): green / amber / red, as soft badges.
const BAND_CLASS: Record<GhostBand, string> = {
  clear: 'bg-good-soft text-good border-transparent',
  caution: 'bg-caution-soft text-caution border-transparent',
  high_risk: 'bg-risk-soft text-risk border-transparent',
};

/**
 * Ghost risk badge (Spec 04 §3.3): band-coloured score with an `aria-label`.
 *
 * **Deliberately not a tooltip.** It used to open a panel listing the reasons,
 * which on a Kanban card is the wrong place for it: the card is a drag handle, so
 * the tooltip fired mid-drag and covered the columns the user was aiming at. The
 * badge states the band and the score — enough to triage at a glance — and the
 * reasons, with the explanation of what the number means, live in the job detail
 * dialog, which is where someone who wants the detail is already headed.
 */
export function GhostBadge({ score, band }: { score: number; band: GhostBand }) {
  const tBand = useTranslations('job.ghostBand');
  const tJob = useTranslations('job');

  return (
    <Badge
      variant="secondary"
      className={cn('gap-1.5 tabular-nums', BAND_CLASS[band])}
      aria-label={tJob('ghostScoreAria', { score, band: tBand(band) })}
    >
      <span className="inline-block size-1.5 rounded-full bg-current" aria-hidden />
      {/* "/100" makes the figure legible as a score rather than a count. */}
      {`${tBand(band)} · ${score}/100`}
    </Badge>
  );
}
