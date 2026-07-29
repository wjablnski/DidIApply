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

import { axisTick, type TrendSeries } from '@/features/analytics/trend';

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

  // The **base** token, not the `--color-*` alias. `globals.css` declares those
  // aliases inside `@theme inline`, which is exactly the Tailwind v4 directive
  // that does NOT emit them as runtime custom properties — it inlines them into
  // the utilities instead. Read from an inline `style`/SVG attribute they resolve
  // to nothing, and an SVG with no resolvable fill paints **black**, in both
  // themes. These are still tokens, never hex.
  const stroke = (token: string) => `var(--${token})`;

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
              // A `MM-DD` label is five characters wide, and thirty of them do
              // not fit across a card at any legible size — so recharts dropped
              // most of them and the axis read as an arbitrary handful of dates.
              // The **tick** is therefore shortened to the part that changes
              // (the day, or the month on a monthly axis); the tooltip and the
              // `sr-only` table keep the full, unambiguous key. With a two-
              // character tick the gap can come down to the width of one
              // character, so every bucket gets a label at ordinary widths and
              // only a genuinely narrow viewport thins them out.
              tickFormatter={axisTick}
              minTickGap={6}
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
            {/*
              The fitted line over history. Straight by construction (it is an
              OLS fit, not a smoothing of the data), so `linear` — drawing a
              regression as a curve would claim a shape the fit does not have.
            */}
            <Line
              type="linear"
              dataKey="trend"
              name={tm('trendLegend')}
              stroke={stroke('chart-1')}
              strokeWidth={1.5}
              strokeOpacity={0.55}
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="projected"
              name={tm('projectionLegend')}
              // The same hue as the trend it continues — a projection in another
              // colour reads as a third measurement rather than as this one,
              // extended. The dashes are what say "not observed yet".
              stroke={stroke('chart-1')}
              strokeOpacity={0.55}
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
