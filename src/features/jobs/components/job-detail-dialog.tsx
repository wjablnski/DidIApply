'use client';

import { type ReactNode, useCallback, useEffect, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import {
  ghostBand,
  JOB_STATUSES,
  type BoardJob,
  type JobStatus,
  type JobUpdate,
} from '@/types/job';
import { formatMoney } from '@/features/jobs/lib/board';
import { nextActionKind, offersNextAction } from '@/features/jobs/lib/next-action';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { GhostReasonText } from '@/features/ghostbuster/components/ghost-reason-text';
import { GhostBadge } from './ghost-badge';
import { AlternateUrlsNote, DuplicatePanel } from './duplicate-panel';
import { SilencePanel } from './silence-panel';
import { TimelinePanel } from './timeline-panel';
import { useBoard, useSelectedJob } from './board-context';

/**
 * The posting text's lifecycle inside the dialog (Spec 23 §3.3).
 *
 * The board holds `BoardJob`, which has no `description` at all, so the dialog
 * opens without one and fetches it. The three states stay distinct on purpose:
 * an empty textarea while the read is in flight is indistinguishable from a
 * posting that genuinely has no text, and a *failed* read rendered as empty
 * would be written back over the real description on the next save.
 */
type DescriptionState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; text: string };

/**
 * The patch the save button sends.
 *
 * `description` is **omitted entirely** until it has loaded — the runtime half of
 * the guard `BoardJob` gives at compile time (Spec 23 §3.2/§3.3). `JobUpdate` is
 * `.partial()`, so an absent key means "leave it alone", whereas `null` means
 * "erase the posting text"; sending the second because a fetch had not finished
 * would destroy data the user never even saw.
 *
 * `next_action_at` follows the same absent-vs-null rule (Spec 30 §3.1): when the
 * chosen status doesn't offer the field, it is left out of the patch entirely so
 * a date set in a lane that supports it survives a round trip through one that
 * doesn't — the field is merely *hidden*, not implicitly cleared. Clearing it is
 * a first-class action, done by explicitly emptying the input.
 */
function buildPatch(
  status: JobStatus,
  description: DescriptionState,
  nextActionAt: string | null,
): JobUpdate {
  const patch: JobUpdate = description.status !== 'ready'
    ? { status }
    : { status, description: description.text.trim() ? description.text : null };
  if (offersNextAction(status)) {
    patch.next_action_at = nextActionAt ? new Date(`${nextActionAt}T00:00:00Z`).toISOString() : null;
  }
  return patch;
}

/**
 * A labelled editable field. `htmlFor` is required, not optional: without it the
 * `<Label>` is decorative text and the control ships unlabelled to screen
 * readers (axe `label`, critical) — which is exactly what happened to the notes
 * textarea before the a11y gate landed.
 */
function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

/** A field extracted from the posting: shown as a record, never editable. */
function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm">{value}</span>
    </div>
  );
}

/** Editable job detail form (Spec 04 §4). Remounts per job via `key` for a clean reset. */
function JobDetailForm({ job }: { job: BoardJob }) {
  const { save, remove, closeDetail, loadDescription } = useBoard();
  const td = useTranslations('job.detail');
  const locale = useLocale();
  const tStatus = useTranslations('board.status');
  const tWork = useTranslations('job.workMode');
  const tContract = useTranslations('job.contractType');
  const tSeniority = useTranslations('job.seniority');
  const tJob = useTranslations('job');
  const tNextAction = useTranslations('job.nextAction');
  const [status, setStatus] = useState<JobStatus>(job.status);
  const [description, setDescription] = useState<DescriptionState>({ status: 'loading' });
  // The date-only input's value: an empty string is "not set", never `null`
  // directly — `<input type="date">` speaks in strings, and the ISO round trip
  // to/from `next_action_at` happens only at load and at save (Spec 30 §3.2:
  // the input is a date, not a datetime).
  const [nextActionAt, setNextActionAt] = useState(job.next_action_at?.slice(0, 10) ?? '');
  const [pending, startTransition] = useTransition();

  // Bumped by the retry button to re-run the read below. A counter rather than a
  // call, because the effect owns the request: starting a second one beside it
  // would leave two in flight with no way to say which answer is current.
  const [attempt, setAttempt] = useState(0);

  const jobId = job.id;
  useEffect(() => {
    // The form is keyed by job id, so this runs once per opened job. The flag
    // covers the dialog being closed while the read is still in flight.
    let live = true;
    loadDescription(jobId)
      .then((text) => {
        if (live) setDescription({ status: 'ready', text: text ?? '' });
      })
      .catch(() => {
        if (live) setDescription({ status: 'error' });
      });
    return () => {
      live = false;
    };
  }, [jobId, loadDescription, attempt]);

  const retryDescription = useCallback(() => {
    setDescription({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const { salary_min, salary_max, currency } = job;
  let salary = tJob('salary.notDisclosed');
  if (salary_min != null && salary_max != null) {
    salary = tJob('salary.range', {
      min: formatMoney(salary_min, currency, locale),
      max: formatMoney(salary_max, currency, locale),
    });
  } else if (salary_min != null) {
    salary = tJob('salary.from', {
      value: formatMoney(salary_min, currency, locale),
    });
  } else if (salary_max != null) {
    salary = tJob('salary.upTo', {
      value: formatMoney(salary_max, currency, locale),
    });
  }

  const appliedAt = job.applied_at
    ? new Date(job.applied_at).toLocaleString(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : td('notAppliedYet');

  function onSave() {
    startTransition(async () => {
      const ok = await save(job.id, buildPatch(status, description, nextActionAt || null));
      if (ok) closeDetail();
    });
  }

  const nextActionKindForStatus = nextActionKind(status);

  return (
    <>
      <DialogHeader>
        <DialogTitle>{td('title')}</DialogTitle>
        {job.url ? (
          <DialogDescription>
            <a href={job.url} target="_blank" rel="noopener noreferrer">
              {td('openOriginal')}
            </a>
          </DialogDescription>
        ) : null}
        {/* Sits with the link because that is what it qualifies: this card stands
            for the same job posted in more than one place (Spec 18 §6). */}
        <AlternateUrlsNote job={job} />
      </DialogHeader>

      <div className="grid gap-3">
        {/* Extracted from the posting — a record of what was published, not user data. */}
        <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
          <ReadOnlyField label={td('titleLabel')} value={job.title} />
          <ReadOnlyField label={td('companyLabel')} value={job.company} />
          <ReadOnlyField label={td('salaryLabel')} value={salary} />
          <ReadOnlyField
            label={td('workModeLabel')}
            value={job.work_mode ? tWork(job.work_mode) : td('unset')}
          />
          <ReadOnlyField
            label={td('contractTypeLabel')}
            value={job.contract_type ? tContract(job.contract_type) : td('unset')}
          />
          <ReadOnlyField
            label={td('seniorityLabel')}
            value={job.seniority ? tSeniority(job.seniority) : td('unset')}
          />
          <ReadOnlyField label={td('appliedAtLabel')} value={appliedAt} />
        </div>

        <Field label={td('statusLabel')} htmlFor="job-status">
          <Select value={status} onValueChange={(v) => setStatus(v as JobStatus)}>
            <SelectTrigger id="job-status" className="w-full">
              {/* Base UI renders the raw value unless given a formatter, which is
                  why this showed "saved" instead of the translated label. */}
              <SelectValue>{(value: JobStatus) => tStatus(value)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {JOB_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {tStatus(status)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {/* Offered only where the lane implies a kind of date (Spec 30 §3.1) —
            a status change that stops offering the field leaves an
            already-set value untouched but hidden, per `buildPatch` above. */}
        {nextActionKindForStatus ? (
          <Field label={tNextAction(`kind.${nextActionKindForStatus}`)} htmlFor="job-next-action">
            <div className="flex items-center gap-2">
              <Input
                id="job-next-action"
                type="date"
                value={nextActionAt}
                onChange={(e) => setNextActionAt(e.target.value)}
                className="w-auto"
              />
              {/* Clearing is first-class (Spec 30 §3.3), not merely "leave it
                  blank and hope" — an explicit action distinct from never
                  having set one. */}
              {nextActionAt ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setNextActionAt('')}
                >
                  {td('clearDate')}
                </Button>
              ) : null}
            </div>
          </Field>
        ) : null}

        {/* The board fetch omits the posting text (Spec 23 §3.1), so it is read
            here, on open. A skeleton rather than an empty box and a retry rather
            than silence: an empty textarea would assert the posting has no text,
            and saving that assertion would erase the real one. */}
        {description.status === 'ready' ? (
          <Field label={td('descriptionLabel')} htmlFor="job-description">
            <Textarea
              id="job-description"
              rows={6}
              value={description.text}
              onChange={(e) => setDescription({ status: 'ready', text: e.target.value })}
            />
          </Field>
        ) : (
          <div className="flex flex-col gap-1.5">
            {/* A plain span, not a <Label>: there is no control to point at yet,
                and a `htmlFor` aimed at nothing is worse than no label. */}
            <span className="text-xs text-muted-foreground">{td('descriptionLabel')}</span>
            {description.status === 'loading' ? (
              <div role="status" aria-live="polite" className="flex flex-col gap-2 py-1">
                <span className="sr-only">{td('descriptionLoading')}</span>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3">
                <span className="text-sm text-muted-foreground">{td('descriptionError')}</span>
                <Button variant="outline" size="sm" onClick={retryDescription}>
                  {td('descriptionRetry')}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Asked first, because it is the only panel whose answer can remove this
            card: deciding "merge" makes everything below it moot (Spec 18 §4). */}
        <DuplicatePanel job={job} />

        {/* The application's silence, above the posting's ghost score: two
            different ghosts (Spec 10 §3), and this one is actionable. */}
        <SilencePanel job={job} />

        {/* What actually happened, and the user's own words about it (Spec 13). */}
        <TimelinePanel job={job} />

        <div className="rounded-lg border p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium">{td('ghostbusterTitle')}</span>
            <GhostBadge
              score={job.ghost_score}
              band={ghostBand(job.ghost_score)}
              assessed={job.source !== 'manual'}
            />
          </div>
          {/* The badge is a bare figure everywhere else in the app; this is the
              one place that says what it counts and which way is bad. For a job
              the user typed there was no posting to check, and saying "0 out of
              100, lower is better" about an unscored row would be a lie with a
              number attached. */}
          <p className="mb-2 text-xs text-muted-foreground">
            {job.source === 'manual' ? tJob('notAssessedExplainer') : tJob('ghostScoreExplainer')}
          </p>
          {job.source === 'manual' ? null : job.ghost_reasons.length === 0 ? (
            <p className="text-xs text-muted-foreground">{td('reasonsEmpty')}</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {job.ghost_reasons.map((reason) => (
                <li key={reason.code}>
                  <Badge variant="outline">
                    <GhostReasonText reason={reason} />
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <DialogFooter>
        <Button
          variant="ghost"
          className="text-destructive sm:mr-auto"
          onClick={() => remove(job.id)}
        >
          {td('delete')}
        </Button>
        <DialogClose render={<Button variant="outline">{td('cancel')}</Button>} />
        <Button onClick={onSave} disabled={pending}>
          {pending ? td('saving') : td('save')}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Detail dialog shell — opens when a job is selected (Spec 04 §4). */
export function JobDetailDialog() {
  const job = useSelectedJob();
  const { closeDetail } = useBoard();

  return (
    <Dialog
      open={job != null}
      onOpenChange={(open) => {
        if (!open) closeDetail();
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        {job ? <JobDetailForm key={job.id} job={job} /> : null}
      </DialogContent>
    </Dialog>
  );
}
