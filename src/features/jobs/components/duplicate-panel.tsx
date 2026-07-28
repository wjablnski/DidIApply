'use client';

import { useTransition } from 'react';
import { CopyIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import type { BoardJob } from '@/types/job';
import {
  duplicateView,
  MERGE_BLOCKED,
  type DuplicateVerdict,
} from '@/features/jobs/lib/duplicate-resolve';
import { resolveDuplicate } from '@/features/jobs/duplicate-actions';
import { Button } from '@/components/ui/button';
import { useBoard, useJobEvents, useJobs } from './board-context';

/**
 * The duplicate question, asked in the detail dialog (Spec 18 §4).
 *
 * **Deliberately not coloured.** Green/amber/red is ghost risk (Spec 07), and a
 * duplicate is not a risk — it is housekeeping. A neutral border says "there is
 * something to tidy" without borrowing the vocabulary that means "this posting
 * may be fake".
 *
 * The panel never decides anything: it reports what the matcher suspects, offers
 * merge **only while merging is lossless**, and explains itself when it is not.
 */
export function DuplicatePanel({ job }: { job: BoardJob }) {
  const t = useTranslations('job.duplicate');
  const { closeDetail } = useBoard();
  const jobs = useJobs();
  const events = useJobEvents();
  const [pending, startTransition] = useTransition();

  const view = duplicateView(
    job,
    jobs,
    events.filter((event) => event.job_id === job.id),
  );
  if (!view) return null;

  function decide(verdict: DuplicateVerdict) {
    startTransition(async () => {
      const res = await resolveDuplicate(job.id, verdict);
      if (res.error) {
        toast.error(res.error === MERGE_BLOCKED ? t('mergeBlocked') : t('error'));
        return;
      }
      toast.success(t(verdict === 'merge' ? 'merged' : 'dismissed'));
      closeDetail();
    });
  }

  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 flex items-center gap-2">
        <CopyIcon className="size-4 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium">{t('title')}</span>
      </div>

      <p className="text-sm">
        {view.other
          ? t('body', { title: view.other.title, company: view.other.company })
          : t('bodyMissing')}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {view.mergeBlockedBy === 'has_history' ? t('explainerHistory') : t('explainer')}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {/* Merge is offered only while §4 says it costs nothing. When the newer
            card has its own timeline the button is absent and the explainer above
            says why — a disabled control the user cannot diagnose is worse. */}
        {view.canMerge ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => decide('merge')}>
            {t('merge')}
          </Button>
        ) : null}
        <Button variant="outline" size="sm" disabled={pending} onClick={() => decide('keep_both')}>
          {t('keepBoth')}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => decide('not_duplicate')}>
          {t('notDuplicate')}
        </Button>
      </div>
    </div>
  );
}

/**
 * Where else this one job was seen (Spec 18 §6).
 *
 * Only ever non-empty after a merge, and it is the whole point of merging: the
 * card absorbs the other listing instead of the user losing the fact that the
 * role was posted twice. Counted with an ICU plural — Polish has three forms,
 * so a bare "N" with a fixed noun would be wrong two-thirds of the time.
 */
export function AlternateUrlsNote({ job }: { job: BoardJob }) {
  const t = useTranslations('job.duplicate');
  const urls = job.alternate_urls;
  if (urls.length === 0) return null;

  return (
    <p className="text-xs text-muted-foreground">
      {t('alsoSeen', { count: urls.length })}
    </p>
  );
}

/**
 * The board marker (Spec 18 §4). Neutral by the same rule as the panel, and
 * silent for a card the user has already answered.
 */
export function DuplicateBadge({ job }: { job: BoardJob }) {
  const t = useTranslations('job.duplicate');
  if (job.duplicate_status !== 'suspected' || !job.duplicate_of) return null;

  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
      title={t('badgeTooltip')}
    >
      <CopyIcon className="size-3" aria-hidden />
      {t('badge')}
    </span>
  );
}
