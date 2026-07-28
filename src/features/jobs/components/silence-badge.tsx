'use client';

import { ClockAlertIcon, ClockIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

import type { BoardJob } from '@/types/job';
import { silenceOf, type NotableStage } from '@/features/jobs/lib/silence';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useNow } from './board-context';

/**
 * How long an application has gone unanswered (Spec 10 §8.1).
 *
 * The semantic trio is reserved for ghost risk (Spec 07), and silence *is* ghost
 * risk — the most literal form of it — so `stale` and `ghosted_likely` wear
 * `caution` and `risk` by the rule, not as an exception to it. `quiet` stays
 * neutral: it is information, not alarm.
 *
 * **Deliberately not a tooltip**, for the same reason the ghost badge lost its
 * one in Phase 11: the card is a drag surface, so a hover panel fires mid-drag
 * and covers the columns the user is aiming at. The full sentence lives in the
 * detail dialog.
 */
const STAGE_CLASS: Record<NotableStage, string> = {
  quiet: 'bg-muted text-muted-foreground border-transparent',
  stale: 'bg-caution-soft text-caution border-transparent',
  ghosted_likely: 'bg-risk-soft text-risk border-transparent',
};

export function SilenceBadge({ job }: { job: BoardJob }) {
  const now = useNow();
  const t = useTranslations('job.silence');
  const silence = silenceOf(job, now);

  // Nothing for a job with no clock, and nothing for one still inside a normal
  // response window — a silence marker on a three-day-old application would only
  // teach users to ignore the marker.
  if (!silence || silence.stage === 'active') return null;

  const stage = silence.stage;
  const Icon = stage === 'ghosted_likely' ? ClockAlertIcon : ClockIcon;

  return (
    <Badge
      variant="secondary"
      className={cn('gap-1.5 tabular-nums', STAGE_CLASS[stage])}
      aria-label={`${t(stage)} — ${t('cardLabel', { days: silence.days })}`}
    >
      <Icon className="size-3" aria-hidden />
      {t('cardLabel', { days: silence.days })}
    </Badge>
  );
}
