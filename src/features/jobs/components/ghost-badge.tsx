'use client';

import { useTranslations } from 'next-intl';

import type { GhostBand, GhostReason } from '@/types/job';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { GhostReasonText } from '@/features/ghostbuster/components/ghost-reason-text';

// Semantic ghost-risk colours (Spec 07): green / amber / red, as soft badges.
const BAND_CLASS: Record<GhostBand, string> = {
  clear: 'bg-good-soft text-good border-transparent',
  caution: 'bg-caution-soft text-caution border-transparent',
  high_risk: 'bg-risk-soft text-risk border-transparent',
};

/** Ghost risk badge (Spec 04 §3.3): band-colored score with a reasons tooltip + aria-label. */
export function GhostBadge({
  score,
  band,
  reasons,
}: {
  score: number;
  band: GhostBand;
  reasons: GhostReason[];
}) {
  const tBand = useTranslations('job.ghostBand');
  const tJob = useTranslations('job');
  const aria = tJob('ghostScoreAria', { score, band: tBand(band) });

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            variant="secondary"
            className={cn('gap-1.5 tabular-nums', BAND_CLASS[band])}
            aria-label={aria}
          >
            <span className="inline-block size-1.5 rounded-full bg-current" aria-hidden />
            {/* "/100" makes the figure legible as a score rather than a count. */}
            {`${tBand(band)} · ${score}/100`}
          </Badge>
        }
      />
      <TooltipContent>
        {/* The badge shows a bare number; without this the user has no way to
            learn what it counts, what its range is, or which way is bad. */}
        <p className="font-medium">{tJob('ghostScoreLabel', { score })}</p>
        <p className="text-xs opacity-80">{tJob('ghostScoreExplainer')}</p>
        {reasons.length === 0 ? (
          <p className="mt-1.5">{tJob('detail.reasonsEmpty')}</p>
        ) : (
          <ul className="mt-1.5 space-y-0.5">
            {reasons.slice(0, 4).map((reason) => (
              <li key={reason.code}>
                <GhostReasonText reason={reason} />
              </li>
            ))}
          </ul>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
