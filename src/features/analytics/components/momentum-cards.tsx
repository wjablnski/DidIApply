'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  useJobEvents,
  useJobs,
  useNow,
  useTimeZone,
} from '@/features/jobs/components/board-context';
import { applicationRecords } from '@/features/analytics/time-stats';
import { streak } from '@/features/analytics/momentum';
import { RESPONSE_BUCKETS, reachFunnel, responseTimeHistogram } from '@/features/analytics/outcomes';
import {
  DEFAULT_TREND_RANGE,
  TREND_RANGES,
  trendSeries,
  type TrendRange,
  type TrendSeries,
} from '@/features/analytics/trend';
import { TrendChart } from '@/features/analytics/components/trend-chart';
import { Reveal } from '@/components/shared/motion';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/**
 * The three momentum cards (Spec 24 §5.3, items 6.2 / 6.4 / 6.5).
 *
 * **Nothing here is green, amber or red.** That trio is ghost risk and only ghost
 * risk (Spec 07 §4): a fortnight with three applications in it is a fact about a
 * week the user had, not a hazard, and colouring it as one would be the product
 * scolding them. Applications wear `chart-1` (the cobalt accent), responses
 * `chart-2` (teal), and the funnel wears the pipeline hues it already means.
 *
 * Each card renders **only when it has something to say** — an empty chart or a
 * histogram of two replies reads as breakage, or worse, as a distribution.
 */

/**
 * Which sentence describes the fitted slope.
 *
 * The dead band exists so a line that is flat to within a tenth of an
 * application per bucket is called flat rather than "rising" — the alternative
 * reads a rounding artefact back to the user as progress.
 */
function trendDirection(fit: TrendSeries['fit']): 'up' | 'down' | 'flat' {
  if (fit === null || Math.abs(fit.slope) < 0.1) return 'flat';
  return fit.slope > 0 ? 'up' : 'down';
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span aria-hidden className={`size-1.5 shrink-0 rounded-sm ${className}`} />
      {label}
    </span>
  );
}

/** A labelled bar row: label, track, count. Shared by the funnel and the histogram. */
function BarRow({
  label,
  count,
  total,
  barClass,
}: {
  label: string;
  count: number;
  total: number;
  barClass: string;
}) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="w-20 shrink-0 text-sm text-muted-foreground">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-8 shrink-0 text-right font-mono text-sm tabular-nums">{count}</span>
    </div>
  );
}

export function MomentumCards() {
  const jobs = useJobs();
  const events = useJobEvents();
  const now = useNow();
  const timeZone = useTimeZone();
  const tm = useTranslations('momentum');
  const [range, setRange] = useState<TrendRange>(DEFAULT_TREND_RANGE);
  const rangeId = useId();

  const records = applicationRecords(events, jobs);
  const series = trendSeries(records, now, timeZone, range);
  const runs = streak(records, now, timeZone);
  const funnel = reachFunnel(events, jobs);
  const shape = responseTimeHistogram(records);

  // With no applications at all there is no momentum to show, and three empty
  // cards would say only that the feature exists.
  if (records.length === 0) return null;

  const asPercent = (value: number) => `${Math.round(value * 100)}%`;

  return (
    <>
      <Reveal index={1} className="md:col-span-2">
        <Card className="h-full">
          <CardHeader>
            <CardTitle>{tm('activityTitle')}</CardTitle>
            <CardDescription>{tm('activityDescription')}</CardDescription>
            <div className="flex items-center gap-2 pt-2">
              <Label htmlFor={rangeId} className="text-xs text-muted-foreground">
                {tm('rangeLabel')}
              </Label>
              <Select value={range} onValueChange={(value) => setRange(value as TrendRange)}>
                <SelectTrigger id={rangeId} size="sm" className="w-40">
                  {/*
                    Base UI renders the raw value unless the label is derived
                    here, so an empty `<SelectValue />` reads "all" in every
                    locale — a key leaking into the UI.
                  */}
                  <SelectValue>
                    {(value: TrendRange) => tm(`range.${value}` as `range.${TrendRange}`)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {TREND_RANGES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {tm(`range.${option}` as `range.${TrendRange}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <TrendChart series={series} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <LegendDot className="bg-chart-1" label={tm('applicationsLegend')} />
                <LegendDot className="bg-chart-2" label={tm('responsesLegend')} />
                {/*
                  The fit and its continuation share the accent hue, at the same
                  reduced opacity the chart draws them with: the projection is
                  this trend extended, not a third measurement.
                */}
                {series.fit ? (
                  <>
                    <LegendDot className="bg-chart-1/55" label={tm('trendLegend')} />
                    <LegendDot className="bg-chart-1/55" label={tm('projectionLegend')} />
                  </>
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">
                {series.withheld === null
                  ? tm(`trend.${trendDirection(series.fit)}` as 'trend.up')
                  : tm(`withheld.${series.withheld}` as 'withheld.sample')}
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              {tm('streakHint', { longest: runs.longest })}
            </span>
          </CardContent>
        </Card>
      </Reveal>

      <Reveal index={2}>
        <Card className="h-full">
          <CardHeader>
            <CardTitle>{tm('reachTitle')}</CardTitle>
            <CardDescription>{tm('reachDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <BarRow
              label={tm('appliedLabel')}
              count={funnel.applied}
              total={funnel.applied}
              barClass="bg-pipeline-applied"
            />
            <BarRow
              label={tm('interviewedLabel')}
              count={funnel.interviewed}
              total={funnel.applied}
              barClass="bg-pipeline-interviewing"
            />
            <BarRow
              label={tm('offeredLabel')}
              count={funnel.offered}
              total={funnel.applied}
              barClass="bg-pipeline-offer"
            />
            <p className="pt-1 text-xs text-muted-foreground">
              {funnel.toInterview === null
                ? tm('noData')
                : tm('reachRates', {
                    toInterview: asPercent(funnel.toInterview),
                    toOffer: funnel.toOffer === null ? '—' : asPercent(funnel.toOffer),
                  })}
            </p>
          </CardContent>
        </Card>
      </Reveal>

      {shape.enough ? (
        <Reveal index={3}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle>{tm('shapeTitle')}</CardTitle>
              <CardDescription>{tm('shapeDescription')}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {shape.buckets.map((bucket) => (
                <BarRow
                  key={bucket.key}
                  label={tm(`bucket.${bucket.key}` as `bucket.${(typeof RESPONSE_BUCKETS)[number]['key']}`)}
                  count={bucket.count}
                  total={shape.samples}
                  barClass="bg-chart-2"
                />
              ))}
              <p className="pt-1 text-xs text-muted-foreground">
                {tm('shapeHint', { samples: shape.samples })}
              </p>
            </CardContent>
          </Card>
        </Reveal>
      ) : null}
    </>
  );
}
