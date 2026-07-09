'use client';

import { useTranslations } from 'next-intl';

import type { GhostBand, GhostReason } from '@/types/job';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const BAND_VARIANT: Record<GhostBand, 'secondary' | 'outline' | 'destructive'> = {
  clear: 'secondary',
  caution: 'outline',
  high_risk: 'destructive',
};

const BAND_CLASS: Record<GhostBand, string> = {
  clear: '',
  caution: 'border-amber-500/60 text-amber-600 dark:text-amber-400',
  high_risk: '',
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
            variant={BAND_VARIANT[band]}
            className={cn('tabular-nums', BAND_CLASS[band])}
            aria-label={aria}
          >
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
