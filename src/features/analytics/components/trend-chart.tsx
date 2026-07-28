'use client';

import { useTranslations } from 'next-intl';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { TrendSeries } from '@/features/analytics/trend';

/**
 * The activity chart (Spec 24 §3.7 + §5.2 amendment).
 *
 * **recharts renders nothing on the server**, and the a11y gate reaches the board
 * only through `/preview`'s server render (Spec 22 §5.4). So the accessible
 * content of this card is *not* the SVG: it is the `sr-only` table below, which
 * is server-rendered, audited and readable, while the chart itself is
 * `aria-hidden` decoration over exactly the same numbers.
 *
 * Colour is Spec 24 §5.4's: applications `chart-1`, responses `chart-2`, the
 * projection a **dashed** muted line. Nothing here is green, amber or red — a
 * falling line is a fact about a fortnight the user had, not a hazard.
 */
export function TrendChart({ series }: { series: TrendSeries }) {
  const tm = useTranslations('momentum');

  const stroke = (token: string) => `var(--color-${token})`;

  return (
    <>
      <div aria-hidden className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series.points} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
            <CartesianGrid stroke={stroke('border')} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
              minTickGap={16}
              tick={{ fill: stroke('muted-foreground'), fontSize: 11 }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              width={40}
              tick={{ fill: stroke('muted-foreground'), fontSize: 11 }}
            />
            <Tooltip
              contentStyle={{
                background: stroke('popover'),
                border: `1px solid ${stroke('border')}`,
                borderRadius: 8,
                color: stroke('popover-foreground'),
                fontSize: 12,
              }}
              labelStyle={{ color: stroke('muted-foreground') }}
            />
            <Line
              type="monotone"
              dataKey="applications"
              name={tm('applicationsLegend')}
              stroke={stroke('chart-1')}
              strokeWidth={2}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="responses"
              name={tm('responsesLegend')}
              stroke={stroke('chart-2')}
              strokeWidth={2}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="projected"
              name={tm('projectionLegend')}
              stroke={stroke('muted-foreground')}
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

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
            <th scope="col">{tm('projectionLegend')}</th>
          </tr>
        </thead>
        <tbody>
          {series.points.map((point) => (
            <tr key={point.key}>
              <th scope="row">{point.key}</th>
              <td>{point.applications ?? '—'}</td>
              <td>{point.responses ?? '—'}</td>
              <td>{point.projected ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
