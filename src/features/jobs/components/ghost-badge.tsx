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
 *
 * `assessed={false}` (a manually-entered job, Spec 11 §3.1) renders a **neutral**
 * "not assessed" badge instead. The heuristics score posting signals — age,
 * applicant counts, repost markers — and a job the user typed has none of them,
 * so they return 0, which would render here as a green "Clear": the app claiming
 * it checked the posting and found it trustworthy when it checked nothing. The
 * semantic trio is a verdict, and there is no verdict to give.
 */
export function GhostBadge({
  score,
  band,
  assessed = true,
}: {
  score: number;
  band: GhostBand;
  /** False when nothing was scored — see above. Never renders the `good` green. */
  assessed?: boolean;
}) {
  const tBand = useTranslations('job.ghostBand');
  const tJob = useTranslations('job');

  if (!assessed) {
    return (
      <Badge
        variant="secondary"
        className="bg-muted text-muted-foreground border-transparent"
        aria-label={tJob('notAssessedExplainer')}
      >
        {tJob('notAssessed')}
      </Badge>
    );
  }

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
