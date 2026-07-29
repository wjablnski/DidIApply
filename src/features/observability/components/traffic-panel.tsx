import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { TrafficBucket, TrafficSummary } from '@/features/observability/lib/traffic';

/**
 * Traffic panel (Spec 25 §5) — what endpoints get called, read from the counters
 * the rate limiter has been writing since Phase 10.
 *
 * **It aggregates and never lists.** `rate_limit_hits.subject` holds plaintext
 * IPs, and Spec 19 §2 excuses that table from erasure precisely because it is a
 * counter nobody reads. So there is no table of callers here, no "noisiest"
 * ranking, and no address on a screen — only totals, distinct-counts and a
 * sparkline. The pure summary has no field to render one from, which is where
 * that rule is actually enforced (§5.1).
 *
 * **Neutral in colour**, like the failures dashboard above it: green/amber/red is
 * ghost risk (Spec 07), and a busy hour is an operational fact, not a hazard.
 * Bars are the cobalt accent, figures are mono numerals.
 */

const NUM = 'font-mono tabular-nums';

/** Humane label for a stored bucket name; unknown buckets fall back to the raw key. */
const BUCKET_LABELS: Record<string, string> = {
  parse_job_ip: 'Parse ingress — by IP',
  parse_job_user: 'Parse ingress — by account',
  auth_ip: 'Sign-in — by IP',
  auth_email: 'Sign-in — by address',
  signup_ip: 'Sign-up — by IP',
  password_reset_email: 'Password reset — by address',
  account_delete_ip: 'Account deletion — by IP',
  account_delete_user: 'Account deletion — by account',
};

function bucketLabel(bucket: string): string {
  return BUCKET_LABELS[bucket] ?? bucket;
}

/**
 * A bar per hour of the window. Deliberately a plain flex row of divs rather than
 * a chart library — this is 24 numbers on an operator page, and recharts is
 * already the heaviest thing in the app's client bundle.
 */
function Sparkline({ hourly, hours }: { hourly: number[]; hours: string[] }) {
  const peak = Math.max(1, ...hourly);
  const busiest = hours[hourly.indexOf(peak)];

  return (
    <div
      className="flex h-8 items-end gap-px"
      role="img"
      aria-label={
        peak > 0 && busiest
          ? `Requests per hour over the last ${hourly.length} hours; busiest hour ${busiest} UTC with ${peak}.`
          : `No requests in the last ${hourly.length} hours.`
      }
    >
      {hourly.map((count, index) => (
        <div key={hours[index] ?? index} className="flex h-full flex-1 items-end">
          <div
            className="w-full rounded-t-sm bg-primary"
            // A counted hour is never invisible: an empty hour is a flat 1px rule,
            // a busy one is the full height, and the two must not look alike.
            style={{ height: count === 0 ? '1px' : `${Math.max(8, (count / peak) * 100)}%` }}
          />
        </div>
      ))}
    </div>
  );
}

function BucketRow({ bucket, hours }: { bucket: TrafficBucket; hours: string[] }) {
  return (
    <li className="flex flex-col gap-2 border-b border-border pb-4 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-medium">{bucketLabel(bucket.bucket)}</span>
        <span className="text-xs text-muted-foreground">
          {bucket.limit === null ? (
            'no live policy'
          ) : (
            <>
              limit <span className={NUM}>{bucket.limit}</span> per{' '}
              <span className={NUM}>{bucket.windowSeconds}</span>s
            </>
          )}
        </span>
      </div>

      <Sparkline hourly={bucket.hourly} hours={hours} />

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
        <div className="flex items-baseline gap-1.5">
          <dt>Requests</dt>
          <dd className={`text-sm text-foreground ${NUM}`}>
            {bucket.requests.toLocaleString('en-US')}
          </dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt>Distinct callers</dt>
          <dd className={`text-sm text-foreground ${NUM}`}>
            {bucket.distinctSubjects.toLocaleString('en-US')}
          </dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt>Over the limit</dt>
          <dd className={`text-sm text-foreground ${NUM}`}>
            {bucket.rejectedRequests.toLocaleString('en-US')}
          </dd>
        </div>
      </dl>
    </li>
  );
}

export function TrafficPanel({ summary }: { summary: TrafficSummary }) {
  const { windowHours, hours, totalRequests, rejectedRequests, buckets } = summary;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Traffic</CardTitle>
        <CardDescription>
          Rate-limited endpoints over the last {windowHours} hours (UTC), read from the limiter&apos;s
          own counters. The table sweeps windows older than a day, so this is today and nothing
          before it. Aggregates only — callers are counted, never listed.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-wrap gap-x-8 gap-y-2">
          <div className="flex flex-col">
            <span className="text-xs uppercase tracking-wide text-muted-foreground">Requests</span>
            <span className={`text-2xl ${NUM}`}>{totalRequests.toLocaleString('en-US')}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-xs uppercase tracking-wide text-muted-foreground">
              Over the limit
            </span>
            <span className={`text-2xl ${NUM}`}>{rejectedRequests.toLocaleString('en-US')}</span>
          </div>
        </div>

        {buckets.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing counted in the last {windowHours} hours.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {buckets.map((bucket) => (
              <BucketRow key={bucket.bucket} bucket={bucket} hours={hours} />
            ))}
          </ul>
        )}

        <p className="text-xs text-muted-foreground">
          This is what <em>reached the application</em>. A flood absorbed or dropped at the edge
          never appears here and cannot — a client that is turned away executes nothing and counts
          nothing. Attack visibility belongs to the edge firewall (Spec 09 §8, backlog 4.3), and its
          dashboard is where traffic that never arrived is visible.
        </p>
      </CardContent>
    </Card>
  );
}
