'use client';

import { type ReactNode, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import {
  CONTRACT_TYPES,
  ghostBand,
  JOB_STATUSES,
  WORK_MODES,
  type ContractType,
  type Job,
  type JobStatus,
  type JobUpdate,
  type WorkMode,
} from '@/types/job';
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
import { Textarea } from '@/components/ui/textarea';
import { GhostBadge } from './ghost-badge';
import { useBoard, useSelectedJob } from './board-context';

const NONE = 'none';

interface FormState {
  title: string;
  company: string;
  status: JobStatus;
  salary_min: string;
  salary_max: string;
  currency: string;
  work_mode: string;
  contract_type: string;
  description: string;
}

function toForm(job: Job): FormState {
  return {
    title: job.title,
    company: job.company,
    status: job.status,
    salary_min: job.salary_min?.toString() ?? '',
    salary_max: job.salary_max?.toString() ?? '',
    currency: job.currency ?? '',
    work_mode: job.work_mode ?? NONE,
    contract_type: job.contract_type ?? NONE,
    description: job.description ?? '',
  };
}

function toNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function buildPatch(form: FormState): JobUpdate {
  return {
    title: form.title.trim(),
    company: form.company.trim(),
    status: form.status,
    salary_min: toNumber(form.salary_min),
    salary_max: toNumber(form.salary_max),
    currency: form.currency.trim() ? form.currency.trim().toUpperCase() : null,
    work_mode: form.work_mode === NONE ? null : (form.work_mode as WorkMode),
    contract_type: form.contract_type === NONE ? null : (form.contract_type as ContractType),
    description: form.description.trim() ? form.description : null,
  };
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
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
  const [form, setForm] = useState<FormState>(() => toForm(job));
  const [pending, startTransition] = useTransition();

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
      </DialogHeader>

      <div className="grid gap-3">
        <Field label={td('titleLabel')}>
          <Input value={form.title} onChange={(e) => set('title', e.target.value)} />
        </Field>
        <Field label={td('companyLabel')}>
          <Input value={form.company} onChange={(e) => set('company', e.target.value)} />
        </Field>

        <Field label={td('statusLabel')}>
          <Select value={form.status} onValueChange={(v) => set('status', v as JobStatus)}>
            <SelectTrigger className="w-full">
              <SelectValue />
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

        <div className="grid grid-cols-2 gap-3">
          <Field label={td('workModeLabel')}>
            <Select value={form.work_mode} onValueChange={(v) => set('work_mode', String(v))}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{td('unset')}</SelectItem>
                {WORK_MODES.map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {tWork(mode)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={td('contractTypeLabel')}>
            <Select value={form.contract_type} onValueChange={(v) => set('contract_type', String(v))}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{td('unset')}</SelectItem>
                {CONTRACT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {tContract(type)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label={td('salaryMinLabel')}>
            <Input
              inputMode="numeric"
              value={form.salary_min}
              onChange={(e) => set('salary_min', e.target.value)}
            />
          </Field>
          <Field label={td('salaryMaxLabel')}>
            <Input
              inputMode="numeric"
              value={form.salary_max}
              onChange={(e) => set('salary_max', e.target.value)}
            />
          </Field>
          <Field label={td('currencyLabel')}>
            <Input
              maxLength={3}
              value={form.currency}
              onChange={(e) => set('currency', e.target.value)}
            />
          </Field>
        </div>

        <Field label={td('descriptionLabel')}>
          <Textarea
            rows={4}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </Field>

        <div className="flex items-center justify-between rounded-lg border px-3 py-2">
          <span className="text-sm text-muted-foreground">{td('appliedAtLabel')}</span>
          <span className="text-sm font-medium tabular-nums">
            {job.applied_at
              ? new Date(job.applied_at).toLocaleString(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : td('notAppliedYet')}
          </span>
        </div>

        <div className="rounded-lg border p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium">{td('ghostbusterTitle')}</span>
            <GhostBadge
              score={job.ghost_score}
              band={ghostBand(job.ghost_score)}
              reasons={job.ghost_reasons}
            />
          </div>
          {job.ghost_reasons.length === 0 ? (
            <p className="text-xs text-muted-foreground">{td('reasonsEmpty')}</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {job.ghost_reasons.map((reason) => (
                <li key={reason.code}>
                  <Badge variant="outline">{reason.label}</Badge>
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
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        {job ? <JobDetailForm key={job.id} job={job} /> : null}
      </DialogContent>
    </Dialog>
  );
}
