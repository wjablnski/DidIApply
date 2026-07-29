'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';

import type { TrendSeries } from '@/features/analytics/trend';

/**
 * The activity chart (Spec 24 §3.7): a deferred SVG plus the table that is the
 * real, accessible content.
 *
 * The split is the point. recharts and its d3 dependencies are the heaviest
 * thing in the dashboard bundle, they are used on **one** of the two tabs, and
 * they render nothing on the server — so the SVG is loaded through `next/dynamic`
 * with `ssr: false` and never enters the initial payload.
 *
 * `ssr: false` is only safe because the `sr-only` table stayed **here**, server
 * rendered. The a11y gate reaches the board solely through `/preview`'s SSR
 * (Spec 22 §5.4), so deferring the whole card would have removed from the server
 * render precisely the element the gate audits — a bundle win paid for by
 * un-auditing the accessible content. The chart is `aria-hidden` decoration over
 * the same numbers; the table is the chart.
 *
 * The placeholder reserves the chart's exact height, so the deferred SVG arrives
 * into a box the layout already made for it rather than pushing the cards below
 * it down.
 */
const TrendChartCanvas = dynamic(
  () => import('@/features/analytics/components/trend-chart-canvas').then((m) => m.TrendChartCanvas),
  { ssr: false, loading: () => <div aria-hidden className="h-56 w-full" /> },
);

export function TrendChart({ series }: { series: TrendSeries }) {
  const tm = useTranslations('momentum');

  return (
    <>
      <TrendChartCanvas series={series} />

      {/*
        The chart, as a table. This is what a screen reader reads and what the
        a11y gate audits at SSR — the SVG above exists for people who can see it.
      */}
      <table className="sr-only">
        <caption>{tm('tableCaption')}</caption>
        <thead>
          <tr>
            <th scope="col">{tm('tableBucket')}</th>
            <th scope="col">{tm('applicationsLegend')}</th>
            <th scope="col">{tm('responsesLegend')}</th>
            <th scope="col">{tm('trendLegend')}</th>
            <th scope="col">{tm('projectionLegend')}</th>
          </tr>
        </thead>
        <tbody>
          {series.points.map((point) => (
            <tr key={point.key}>
              <th scope="row">{point.key}</th>
              <td>{point.applications ?? '—'}</td>
              <td>{point.responses ?? '—'}</td>
              <td>{point.trend ?? '—'}</td>
              <td>{point.projected ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
