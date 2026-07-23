'use client';

import { type ReactNode, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { ghostBand, JOB_STATUSES, type Job, type JobStatus, type JobUpdate } from '@/types/job';
import { formatMoney } from '@/features/jobs/lib/board';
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
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { GhostReasonText } from '@/features/ghostbuster/components/ghost-reason-text';
import { GhostBadge } from './ghost-badge';
import { AlternateUrlsNote, DuplicatePanel } from './duplicate-panel';
import { SilencePanel } from './silence-panel';
import { TimelinePanel } from './timeline-panel';
import { useBoard, useSelectedJob } from './board-context';

interface FormState {
  status: JobStatus;
  description: string;
}

function toForm(job: Job): FormState {
  return { status: job.status, description: job.description ?? '' };
}

function buildPatch(form: FormState): JobUpdate {
  return {
    status: form.status,
    description: form.description.trim() ? form.description : null,
  };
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
function JobDetailForm({ job }: { job: Job }) {
  const { save, remove, closeDetail } = useBoard();
  const td = useTranslations('job.detail');
  const locale = useLocale();
  const tStatus = useTranslations('board.status');
  const tWork = useTranslations('job.workMode');
  const tContract = useTranslations('job.contractType');
  const tSeniority = useTranslations('job.seniority');
  const tJob = useTranslations('job');
  const [form, setForm] = useState<FormState>(() => toForm(job));
  const [pending, startTransition] = useTransition();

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

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function onSave() {
    startTransition(async () => {
      const ok = await save(job.id, buildPatch(form));
      if (ok) closeDetail();
    });
  }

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
          <Select value={form.status} onValueChange={(v) => set('status', v as JobStatus)}>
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

        <Field label={td('descriptionLabel')} htmlFor="job-description">
          <Textarea
            id="job-description"
            rows={6}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </Field>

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
