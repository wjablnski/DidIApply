'use client';

import { useTranslations } from 'next-intl';

import { GHOST_BANDS, JOB_STATUSES, type GhostBand, type JobStatus } from '@/types/job';
import {
  averageGhostScore,
  ghostDistribution,
  ghostInsights,
  pipelineFunnel,
  topGhostReasons,
} from '@/features/analytics/stats';
import { useJobs, useNow } from '@/features/jobs/components/board-context';
import { likelyGhosted } from '@/features/jobs/lib/silence';
import { GhostReasonText } from '@/features/ghostbuster/components/ghost-reason-text';
import { Reveal } from '@/components/shared/motion';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

function Metric({ label, value, warn }: { label: string; value: number | string; warn?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <span
        className={`font-mono text-3xl font-semibold tabular-nums ${warn ? 'text-risk' : 'text-foreground'}`}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

// Ghost bands wear the semantic trio; pipeline stages wear their progression hue (Spec 07).
const BAND_BAR: Record<GhostBand, string> = {
  clear: 'bg-good',
  caution: 'bg-caution',
  high_risk: 'bg-risk',
};
const STATUS_BAR: Record<JobStatus, string> = {
  saved: 'bg-pipeline-saved',
  applied: 'bg-pipeline-applied',
  interviewing: 'bg-pipeline-interviewing',
  offer: 'bg-pipeline-offer',
  rejected: 'bg-pipeline-rejected',
  ghosted: 'bg-pipeline-ghosted',
};

function CountRow({
  label,
  count,
  total,
  barClass = 'bg-primary',
}: {
  label: string;
  count: number;
  total: number;
  barClass?: string;
}) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="w-28 shrink-0 text-sm text-muted-foreground">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-8 shrink-0 text-right font-mono text-sm tabular-nums">{count}</span>
      <span className="w-10 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
        {pct}%
      </span>
    </div>
  );
}

/**
 * Analytics tab (Spec 04 §5): pipeline funnel, ghost distribution, avg score, top
 * reasons.
 *
 * The cards reveal on `whileInView` rather than on mount: the tab panel is hidden
 * until selected, so a mount-triggered entrance would play unseen behind the
 * board and the tab would appear with no animation at all — which is exactly what
 * it did. An intersection observer fires when the panel is actually shown.
 */
export function AnalyticsPanel() {
  const jobs = useJobs();
  const now = useNow();
  const ta = useTranslations('analytics');
  const tStatus = useTranslations('board.status');
  const tBand = useTranslations('job.ghostBand');
  const tSilence = useTranslations('job.silence');

  if (jobs.length === 0) {
    return (
      <Card className="mt-2">
        <CardHeader>
          <CardDescription>{ta('empty')}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const funnel = pipelineFunnel(jobs);
  const distribution = ghostDistribution(jobs);
  const average = averageGhostScore(jobs);
  const reasons = topGhostReasons(jobs);
  const insights = ghostInsights(jobs);
  const total = jobs.length;
  // The application-side ghost (Spec 10 §8.4) — how many are silent long enough
  // that the app would suggest calling it, not how many postings looked fake.
  const ghostedInPractice = likelyGhosted(jobs, now).length;

  return (
    <div className="mt-2 grid gap-4 md:grid-cols-2">
      <Reveal className="md:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>{ta('insightsTitle')}</CardTitle>
            <CardDescription>{ta('insightsDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Metric
              label={tSilence('insightTitle')}
              value={ghostedInPractice}
              warn={ghostedInPractice > 0}
            />
            <Metric
              label={ta('atRiskPursued')}
              value={insights.atRiskPursued}
              warn={insights.atRiskPursued > 0}
            />
            <Metric
              label={ta('expiredPostings')}
              value={insights.expired}
              warn={insights.expired > 0}
            />
            <Metric label={ta('salaryDisclosed')} value={`${insights.salaryDisclosed}/${total}`} />
          </CardContent>
        </Card>
      </Reveal>

      <Reveal index={1}>
        <Card className="h-full">
          <CardHeader>
            <CardDescription>{ta('totalJobs')}</CardDescription>
            <CardTitle className="font-mono text-3xl tabular-nums">{total}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              {ta('avgScore')}:{' '}
              <span className="font-mono font-medium text-foreground tabular-nums">{average}</span>
            </p>
          </CardContent>
        </Card>
      </Reveal>

      <Reveal index={2}>
        <Card className="h-full">
          <CardHeader>
            <CardTitle>{ta('ghostTitle')}</CardTitle>
            <CardDescription>{ta('ghostDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {GHOST_BANDS.map((band) => (
              <CountRow
                key={band}
                label={tBand(band)}
                count={distribution[band]}
                total={total}
                barClass={BAND_BAR[band]}
              />
            ))}
          </CardContent>
        </Card>
      </Reveal>

      <Reveal index={3}>
        <Card className="h-full">
          <CardHeader>
            <CardTitle>{ta('pipelineTitle')}</CardTitle>
            <CardDescription>{ta('pipelineDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {JOB_STATUSES.map((status) => (
              <CountRow
                key={status}
                label={tStatus(status)}
                count={funnel[status]}
                total={total}
                barClass={STATUS_BAR[status]}
              />
            ))}
          </CardContent>
        </Card>
      </Reveal>

      <Reveal index={4}>
        <Card className="h-full">
          <CardHeader>
            <CardTitle>{ta('topReasons')}</CardTitle>
          </CardHeader>
          <CardContent>
            {reasons.length === 0 ? (
              <p className="text-sm text-muted-foreground">{ta('noReasons')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {reasons.map((reason) => (
                  <li key={reason.code} className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm">
                      <GhostReasonText reason={reason} />
                    </span>
                    <Badge variant="secondary" className="font-mono tabular-nums">
                      {reason.count}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </Reveal>
    </div>
  );
}
