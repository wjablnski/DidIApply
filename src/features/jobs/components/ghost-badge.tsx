'use client';

import { useTranslations } from 'next-intl';

import type { GhostBand, GhostReason } from '@/types/job';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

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
            {`${tBand(band)} · ${score}`}
          </Badge>
        }
      />
      <TooltipContent>
        {reasons.length === 0 ? (
          tJob('detail.reasonsEmpty')
        ) : (
          <ul className="space-y-0.5">
            {reasons.slice(0, 4).map((reason) => (
              <li key={reason.code}>{reason.label}</li>
            ))}
          </ul>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
