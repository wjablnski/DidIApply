'use client';

import { useTranslations } from 'next-intl';

import type { BoardJob } from '@/types/job';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * Confirmation for deleting a job.
 *
 * Deleting a card was a single click on a menu item — and it is genuinely
 * irreversible: the row is gone, and `job_events.job_id` is `on delete cascade`,
 * so the Phase 17 timeline behind it goes too. A "job deleted" toast is not a
 * recovery path, and an undo that re-created the row would hand back a *new*
 * card with no history, which is a different job wearing the same title.
 *
 * So the guard is asked before the fact rather than offered after it. It is
 * deliberately lighter than the account-deletion panel (Spec 19 §6.1), which
 * makes the user type their own email: that one destroys everything and cannot
 * be redone at all, this one loses a single card the user can re-add in five
 * seconds through the same dialog they created it in. Naming the job in the body
 * is the part that does the work — it is what catches the click that landed on
 * the wrong card.
 *
 * One dialog for the whole board, owned by the shell: both delete affordances
 * (the card's ⋮ menu and the detail dialog) route through the same `remove`, so
 * they cannot drift into one confirming and the other not.
 */
export function DeleteJobDialog({
  job,
  onCancel,
  onConfirm,
}: {
  /** The job awaiting confirmation, or `null` when nothing is pending. */
  job: BoardJob | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations('job.detail');

  return (
    <Dialog open={job !== null} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('confirmDeleteTitle')}</DialogTitle>
          <DialogDescription>
            {t('confirmDeleteBody', { title: job?.title ?? '', company: job?.company ?? '' })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            {t('cancel')}
          </Button>
          {/*
            `destructive` is the one legitimate red outside ghost risk (Spec 07
            §4) — the trio is reserved, a genuinely destructive control is the
            exception the token exists for.
          */}
          <Button variant="destructive" onClick={onConfirm}>
            {t('delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
