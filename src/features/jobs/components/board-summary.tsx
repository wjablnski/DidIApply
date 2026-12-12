'use client';

import { useTranslations } from 'next-intl';

import { atRiskPursuedCount, pipelineFunnel } from '@/features/analytics/stats';
import { applicationRecords } from '@/features/analytics/time-stats';
import { countAppliedOn, streak, todayKey, weeklyProgress } from '@/features/analytics/momentum';
import { isArchived } from '@/features/jobs/lib/board';
import { countSilent } from '@/features/jobs/lib/silence';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import {
  useJobEvents,
  useJobs,
  useNow,
  usePeriodJobs,
  useTimeZone,
  useWeeklyTarget,
} from './board-context';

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

/**
 * Progress against the weekly target (Spec 24 §5.2, item 6.3).
 *
 * Rendered **only** when a target exists — with none set there is no row here at
 * all, not a greyed-out one inviting the user to set a goal. A dashboard that
 * nags is a dashboard people stop opening.
 *
 * The bar uses `bg-primary`, never the ghost trio: falling short of a target you
 * set yourself is not a risk signal (Spec 07 §4).
 */
function WeeklyProgressRow({
  applications,
  target,
  ratio,
  label,
}: {
  applications: number;
  target: number;
  ratio: number;
  label: string;
}) {
  // Clamped only for drawing — the figure beside it stays truthful, so beating a
  // target by double reads as "10 / 5" rather than a full bar and nothing more.
  const width = Math.min(1, Math.max(0, ratio));

  return (
    <Card className="gap-2 px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="font-mono text-sm font-semibold tabular-nums">
          {applications} / {target}
        </span>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={applications}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-label={label}
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${width * 100}%` }} />
      </div>
    </Card>
  );
}

export function BoardSummary() {
  // Pipeline figures follow the selected period (Spec 34 §2.3); momentum
  // (today, streak, weekly target) is anchored to *today* and reads every job,
  // or a month filter would make "applied today" read 0 on the 1st.
  const allJobs = useJobs();
  const jobs = usePeriodJobs();
  const events = useJobEvents();
  const now = useNow();
  const timeZone = useTimeZone();
  const target = useWeeklyTarget();
  const ta = useTranslations('analytics');
  const tm = useTranslations('momentum');
  const tStatus = useTranslations('board.status');
  const tSilence = useTranslations('job.silence');

  if (allJobs.length === 0) return null;

  const funnel = pipelineFunnel(jobs);
  const atRisk = atRiskPursuedCount(jobs);
  // Surfaced here as well as on the cards so the signal survives a scrolled,
  // filtered or collapsed board (Spec 10 §8.3). Excludes archived jobs — a
  // prompt, not a count (Spec 30 §4.2); `countSilent`'s `Timed` type has no
  // `archived_at`, so the filter is applied here rather than inside it.
  const silent = countSilent(
    jobs.filter((job) => !isArchived(job)),
    now,
  );

  // Momentum reads the event log, not the job rows: an application is the move
  // into `applied`, never the day a posting was captured (Spec 24 §3.0).
  const records = applicationRecords(events, allJobs);
  const today = countAppliedOn(records, todayKey(now, timeZone), timeZone);
  const runs = streak(records, now, timeZone);
  const week = weeklyProgress(records, now, timeZone, target);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <Stat label={ta('totalJobs')} value={jobs.length} />
        <Stat label={tStatus('applied')} value={funnel.applied} marker="bg-pipeline-applied" />
        <Stat
          label={tStatus('interviewing')}
          value={funnel.interviewing}
          marker="bg-pipeline-interviewing"
        />
        <Stat label={tStatus('offer')} value={funnel.offer} marker="bg-pipeline-offer" />
        <Stat label={tm('appliedToday')} value={today} />
        <Stat label={tm('streakLabel')} value={runs.current} />
        <Stat label={ta('atRiskPursued')} value={atRisk} risk />
        <Stat label={tSilence('insightTitle')} value={silent} risk />
      </div>
      {week.target !== null && week.ratio !== null ? (
        <WeeklyProgressRow
          applications={week.applications}
          target={week.target}
          ratio={week.ratio}
          label={tm('weekLabel')}
        />
      ) : null}
    </div>
  );
}
