'use client';

import { useTranslations } from 'next-intl';

import {
  useJobEvents,
  useJobs,
  useNow,
  useTimeZone,
} from '@/features/jobs/components/board-context';
import { applicationRecords } from '@/features/analytics/time-stats';
import { dailySeries, streak, type DayPoint } from '@/features/analytics/momentum';
import { RESPONSE_BUCKETS, reachFunnel, responseTimeHistogram } from '@/features/analytics/outcomes';
import { Reveal } from '@/components/shared/motion';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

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

/** Percent height for a bar, with a visible floor so a `1` is not invisible. */
function barHeight(value: number, max: number): string {
  if (value <= 0) return '0%';
  return `${Math.max(8, Math.round((value / max) * 100))}%`;
}

function ActivityChart({ points, aria }: { points: DayPoint[]; aria: (p: DayPoint) => string }) {
  const max = Math.max(1, ...points.map((p) => Math.max(p.applications, p.responses)));

  return (
    <ul className="flex h-28 items-end gap-1" role="list">
      {points.map((point) => (
        <li key={point.key} className="flex h-full flex-1 items-end justify-center gap-0.5">
          {/*
            The label is on the day, not on each bar: a screen reader hearing
            "3" and "1" separately learns nothing, whereas "22 July: 3
            applications, 1 response" is the row of the table this chart is.
          */}
          <span className="sr-only">{aria(point)}</span>
          <span
            aria-hidden
            className="w-1/2 max-w-3 rounded-sm bg-chart-1"
            style={{ height: barHeight(point.applications, max) }}
          />
          <span
            aria-hidden
            className="w-1/2 max-w-3 rounded-sm bg-chart-2"
            style={{ height: barHeight(point.responses, max) }}
          />
        </li>
      ))}
    </ul>
  );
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

  const records = applicationRecords(events, jobs);
  const points = dailySeries(records, now, timeZone);
  const runs = streak(records, now, timeZone);
  const funnel = reachFunnel(events, jobs);
  const shape = responseTimeHistogram(records);

  // With no applications at all there is no momentum to show, and three empty
  // cards would say only that the feature exists.
  if (records.length === 0) return null;

  const asPercent = (value: number) => `${Math.round(value * 100)}%`;
  const dayAria = (point: DayPoint) =>
    tm('dayAria', {
      date: point.key,
      applications: point.applications,
      responses: point.responses,
    });

  return (
    <>
      <Reveal index={1} className="md:col-span-2">
        <Card className="h-full">
          <CardHeader>
            <CardTitle>{tm('activityTitle')}</CardTitle>
            <CardDescription>{tm('activityDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <ActivityChart points={points} aria={dayAria} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-4">
                <LegendDot className="bg-chart-1" label={tm('applicationsLegend')} />
                <LegendDot className="bg-chart-2" label={tm('responsesLegend')} />
              </div>
              <span className="text-xs text-muted-foreground">
                {tm('streakHint', { longest: runs.longest })}
              </span>
            </div>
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
