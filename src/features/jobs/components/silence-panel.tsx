'use client';

import { useTranslations } from 'next-intl';

import type { BoardJob } from '@/types/job';
import { silenceOf, type NotableStage } from '@/features/jobs/lib/silence';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useBoard, useNow } from './board-context';

/**
 * The silence explanation in the job detail dialog (Spec 10 §8.2).
 *
 * The cards carry a bare day count; this is the one place that says what the
 * count means and what to do about it — the same division of labour the ghost
 * score already uses (bare figure on the card, `ghostScoreExplainer` here).
 *
 * At `ghosted_likely` it offers **"Move to Ghosted"**. The app never moves a card
 * by itself (Spec 10 §5): an employer who replied by phone, a process paused over
 * the holidays, a recruiter on leave — none of it is visible from here, and a card
 * that relocated itself while the user was not looking is indistinguishable from
 * data loss. This adds the prompt, not the capability; the ⋮ menu could always do
 * the move.
 */
const TONE: Record<NotableStage, string> = {
  quiet: 'border-border',
  stale: 'border-caution/40 bg-caution-soft/30',
  ghosted_likely: 'border-risk/40 bg-risk-soft/30',
};

const EXPLAINER: Record<NotableStage, 'explainerQuiet' | 'explainerStale' | 'explainerGhosted'> = {
  quiet: 'explainerQuiet',
  stale: 'explainerStale',
  ghosted_likely: 'explainerGhosted',
};

export function SilencePanel({ job }: { job: BoardJob }) {
  const now = useNow();
  const t = useTranslations('job.silence');
  const { move, closeDetail } = useBoard();
  const silence = silenceOf(job, now);

  // A job the user has deliberately archived is not one they want prompted
  // about — the one place archived rows are filtered from a prompt, never a
  // count (Spec 30 §4.2).
  if (!silence || silence.stage === 'active' || job.archived_at !== null) return null;
  const stage = silence.stage;

  return (
    <div className={cn('rounded-lg border p-3', TONE[stage])}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{t(stage)}</span>
      </div>
      <p className="text-sm">
        {job.status === 'interviewing'
          ? t('sinceInterview', { days: silence.days })
          : t('sinceApplied', { days: silence.days })}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{t(EXPLAINER[stage])}</p>
      {stage === 'ghosted_likely' ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => {
            move(job.id, 'ghosted');
            closeDetail();
          }}
        >
          {t('markGhosted')}
        </Button>
      ) : null}
    </div>
  );
}
