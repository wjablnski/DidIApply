'use client';

import { useTranslations } from 'next-intl';

import { atRiskPursuedCount, pipelineFunnel } from '@/features/analytics/stats';
import { countSilent } from '@/features/jobs/lib/silence';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { useJobs, useNow } from './board-context';

/**
 * Compact pipeline summary above the board (Spec 04 §3, Spec 07 patterns):
 * mono figures, pipeline-hue markers, `text-risk` only when there is actual
 * risk to look at. Pure view over the shared store + tested stats helpers.
 */

function Stat({
  label,
  value,
  marker,
  risk = false,
}: {
  label: string;
  value: number;
  marker?: string;
  risk?: boolean;
}) {
  return (
    <Card className="flex-1 basis-36 gap-1 px-4 py-3">
      <span
        className={cn(
          'font-mono text-2xl font-semibold tabular-nums',
          risk && value > 0 && 'text-risk',
        )}
      >
        {value}
      </span>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {marker ? <span className={cn('size-1.5 shrink-0 rounded-sm', marker)} /> : null}
        {label}
      </span>
    </Card>
  );
}

export function BoardSummary() {
  const jobs = useJobs();
  const now = useNow();
  const ta = useTranslations('analytics');
  const tStatus = useTranslations('board.status');
  const tSilence = useTranslations('job.silence');

  if (jobs.length === 0) return null;

  const funnel = pipelineFunnel(jobs);
  const atRisk = atRiskPursuedCount(jobs);
  // Surfaced here as well as on the cards so the signal survives a scrolled,
  // filtered or collapsed board (Spec 10 §8.3).
  const silent = countSilent(jobs, now);

  return (
    <div className="flex flex-wrap gap-3">
      <Stat label={ta('totalJobs')} value={jobs.length} />
      <Stat label={tStatus('applied')} value={funnel.applied} marker="bg-pipeline-applied" />
      <Stat
        label={tStatus('interviewing')}
        value={funnel.interviewing}
        marker="bg-pipeline-interviewing"
      />
      <Stat label={tStatus('offer')} value={funnel.offer} marker="bg-pipeline-offer" />
      <Stat label={ta('atRiskPursued')} value={atRisk} risk />
      <Stat label={tSilence('insightTitle')} value={silent} risk />
    </div>
  );
}
