'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';

import {
  GHOST_BANDS,
  JOB_STATUSES,
  type GhostBand,
  type JobSource,
  type JobStatus,
  type Seniority,
  type WorkMode,
} from '@/types/job';
import {
  averageGhostScore,
  ghostDistribution,
  ghostInsights,
  pipelineFunnel,
  topGhostReasons,
} from '@/features/analytics/stats';
import { timeAnalytics, type SliceDimension } from '@/features/analytics/time-stats';
import {
  useJobEvents,
  useJobs,
  useNow,
  usePeriodJobs,
} from '@/features/jobs/components/board-context';
import { likelyGhosted } from '@/features/jobs/lib/silence';
import { GhostReasonText } from '@/features/ghostbuster/components/ghost-reason-text';
import { MomentumCards } from '@/features/analytics/components/momentum-cards';
import { Reveal } from '@/components/shared/motion';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

function Metric({
  label,
  value,
  hint,
  warn,
}: {
  label: string;
  value: number | string;
  /** A second muted line — the denominator, the spread, or why the value is "—". */
  hint?: string;
  warn?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span
        className={`font-mono text-3xl font-semibold tabular-nums ${warn ? 'text-risk' : 'text-foreground'}`}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{label}</span>
      {hint ? <span className="text-[0.6875rem] text-muted-foreground">{hint}</span> : null}
    </div>
  );
}

/**
 * What a metric renders below its minimum sample (Spec 14 §5) — an em dash, never
 * a number. Every "—" is paired with a hint saying why, so it reads as "not enough
 * data" rather than as a bug.
 */
const NO_DATA = '—';

/** Whole percent — a response rate is never precise enough to deserve decimals. */
const asPercent = (value: number) => `${Math.round(value * 100)}%`;

/** Days, with one decimal only while the figure is small enough for it to matter. */
const asDays = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));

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
  // Everything in this panel follows the selected period (Spec 34 §2.3) except
  // <MomentumCards />, which is anchored to today and reads the full history.
  const allJobs = useJobs();
  const jobs = usePeriodJobs();
  const allEvents = useJobEvents();
  // Events are narrowed to the jobs in the period, so a response time is only
  // counted for an application the period actually contains.
  const events = useMemo(() => {
    if (jobs === allJobs) return allEvents;
    const ids = new Set(jobs.map((job) => job.id));
    return allEvents.filter((event) => ids.has(event.job_id));
  }, [jobs, allJobs, allEvents]);
  const now = useNow();
  const ta = useTranslations('analytics');
  const tStatus = useTranslations('board.status');
  const tBand = useTranslations('job.ghostBand');
  const tSilence = useTranslations('job.silence');
  const tWorkMode = useTranslations('job.workMode');
  const tSeniority = useTranslations('job.seniority');
  const tSource = useTranslations('job.source');

  // A slice's `value` is the raw column value, which is also its catalog key —
  // localized here rather than in `time-stats.ts`, which stays pure and untranslated.
  const sliceLabel = (dimension: SliceDimension, value: string) => {
    if (dimension === 'work_mode') return tWorkMode(value as WorkMode);
    if (dimension === 'seniority') return tSeniority(value as Seniority);
    return tSource(value as JobSource);
  };

  if (allJobs.length === 0) {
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

  // Time-based metrics (Spec 14), read off the event log rather than the board.
  const { response, pace, slices } = timeAnalytics(events, jobs, now);
  // A board with no history at all would render three columns of dashes, which
  // reads as breakage rather than as "nothing to say yet" — so drop the section.
  const populatedSlices = slices.filter((group) => group.slices.length > 0);

  return (
    <div className="mt-2 grid gap-4 md:grid-cols-2">
      <Reveal className="md:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>{ta('insightsTitle')}</CardTitle>
            <CardDescription>{ta('insightsDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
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
            </div>

            {/*
              The timing block (Spec 14). Note that **nothing here is `warn`**: the
              semantic trio belongs to ghost risk, and a low response rate is the
              market, not a defect in the user (Spec 14 §7).
            */}
            <div className="flex flex-col gap-3 border-t border-border pt-5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {ta('timingTitle')}
              </p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Metric
                  label={ta('responseRate')}
                  value={response.responseRate === null ? NO_DATA : asPercent(response.responseRate)}
                  hint={
                    response.responseRate === null
                      ? ta('noData')
                      : ta('responseRateHint', {
                          responded: response.responded,
                          resolved: response.resolved,
                        })
                  }
                />
                <Metric
                  label={ta('pending')}
                  value={response.pending}
                  hint={ta('pendingHint')}
                />
                <Metric
                  label={ta('medianResponse')}
                  value={
                    response.medianResponseDays === null
                      ? NO_DATA
                      : asDays(response.medianResponseDays)
                  }
                  hint={
                    response.p75ResponseDays === null
                      ? ta('noData')
                      : ta('p75Hint', { value: asDays(response.p75ResponseDays) })
                  }
                />
                <Metric
                  label={ta('pace')}
                  value={
                    pace.applicationsPerWeek === null ? NO_DATA : pace.applicationsPerWeek.toFixed(1)
                  }
                  hint={
                    pace.applicationsPerWeek === null
                      ? ta('noData')
                      : ta('paceHint', { days: pace.spanDays })
                  }
                />
              </div>
            </div>

            {populatedSlices.length > 0 ? (
              <div className="flex flex-col gap-3 border-t border-border pt-5">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {ta('slicesTitle')}
                </p>
                <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  {populatedSlices.map((group) => (
                    <div key={group.dimension} className="flex flex-col gap-2">
                      <p className="text-xs text-muted-foreground">
                        {ta(`dimension.${group.dimension}`)}
                      </p>
                      <ul className="flex flex-col gap-1.5">
                        {group.slices.map((slice) => (
                          <li
                            key={slice.value}
                            className="grid grid-cols-[1fr_auto_auto_auto] items-baseline gap-3"
                          >
                            <span className="truncate text-sm">
                              {sliceLabel(group.dimension, slice.value)}
                            </span>
                            {/*
                              The denominator (Spec 24 §3.6, item 6.6). `sliceBy`
                              has always computed it — it is what the groups are
                              sorted by — and the panel threw it away, so a 100%
                              rate over two applications looked exactly like one
                              over forty. Not a new metric; a number stopped being
                              hidden.
                            */}
                            <span className="w-8 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
                              {ta('sliceCount', { count: slice.summary.applications })}
                            </span>
                            <span className="w-10 shrink-0 text-right font-mono text-sm tabular-nums">
                              {slice.summary.responseRate === null
                                ? NO_DATA
                                : asPercent(slice.summary.responseRate)}
                            </span>
                            <span className="w-12 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
                              {slice.summary.medianResponseDays === null
                                ? NO_DATA
                                : ta('sliceDays', {
                                    value: asDays(slice.summary.medianResponseDays),
                                  })}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <p className="text-[0.6875rem] text-muted-foreground">{ta('slicesHint')}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </Reveal>

      {/*
        Momentum (Spec 24 §5.3): activity, reach and response shape. Rendered as
        siblings inside the same grid so they flow with the existing cards rather
        than opening a second, differently-spaced section.
      */}
      <MomentumCards />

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
