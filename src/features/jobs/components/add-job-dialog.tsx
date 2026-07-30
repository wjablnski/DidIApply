'use client';

import { type ReactNode, useState, useTransition } from 'react';
import { PlusIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { CONTRACT_TYPES, JOB_STATUSES, SENIORITIES, WORK_MODES, type JobStatus } from '@/types/job';
import type { DuplicateNotice } from '@/features/jobs/actions';
import { DUPLICATE_URL } from '@/features/jobs/lib/create';
import {
  EMPTY_CREATE_FORM,
  buildCreatePayload,
  type CreateFieldErrors,
  type CreateFormState,
} from '@/features/jobs/lib/create-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { useBoard } from './board-context';

/**
 * Add a job by hand (Spec 11).
 *
 * Until this existed the only `INSERT` in the codebase was the extension's
 * ingress, so a referral, an email application, or a site with no adapter was
 * untrackable — and the dashboard was inert until a Chrome extension was
 * installed.
 *
 * **Only title and company are required.** The point is capturing something in
 * five seconds before it is forgotten, so everything else sits behind a
 * disclosure. All the parsing judgement lives in `lib/create-form.ts`, which is
 * where it is tested; this file renders and reports.
 */

/**
 * A labelled field.
 *
 * The label is bound with `htmlFor`, and any error is bound with
 * `aria-describedby` + `aria-invalid` — announced, not merely painted nearby.
 * The axe gate has already caught one unlabelled field in this codebase, and a
 * form with eleven inputs is exactly where that recurs.
 */
function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Props every input needs to be described by its error, when it has one. */
function describedBy(id: string, error?: string) {
  return error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
}

/**
 * None of these fields is a fact about the *user*.
 *
 * "Company", "title" and a URL field look enough like an address form for a
 * browser or password manager to offer the user's own employer, name or saved
 * logins over a job posting's details — an unhelpful dropdown covering the form
 * at best, and a stored credential pasted into a job record at worst. Autofill
 * is suppressed on every one of them; the auth forms, where it is genuinely
 * wanted, are untouched.
 */
const NO_AUTOFILL = { autoComplete: 'off', 'data-1p-ignore': true, 'data-lpignore': 'true' } as const;

export function AddJobDialog({ prominent = false }: { prominent?: boolean }) {
  const t = useTranslations('job.create');
  const tStatus = useTranslations('board.status');
  const tWork = useTranslations('job.workMode');
  const tContract = useTranslations('job.contractType');
  const tSeniority = useTranslations('job.seniority');
  const { create } = useBoard();

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<CreateFormState>(EMPTY_CREATE_FORM);
  const [errors, setErrors] = useState<CreateFieldErrors>({});
  /**
   * The job was saved and it looks like one already on the board (Spec 18 §6).
   *
   * Held in state rather than shown as a toast because the form is replaced by
   * it: the save succeeded, so leaving the fields in front of the user invites a
   * second submission of the same job.
   */
  const [notice, setNotice] = useState<DuplicateNotice | null>(null);
  const [pending, startTransition] = useTransition();

  function set<K extends keyof CreateFormState>(key: K, value: CreateFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    // Clear the field's error as soon as the user works on it — leaving it up
    // while they type reads as the app not noticing they fixed it.
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  function reset() {
    setForm(EMPTY_CREATE_FORM);
    setErrors({});
    setNotice(null);
  }

  function onSubmit() {
    const result = buildCreatePayload(form);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }

    startTransition(async () => {
      const { error, duplicateOf } = await create(result.value);
      if (error) {
        // The duplicate is the one failure the user can act on, so it is named
        // and pinned to the field that caused it. Everything else says plainly
        // that it did not work rather than inventing a reason.
        const duplicate = error === DUPLICATE_URL;
        if (duplicate) setErrors({ url: 'errorUrl' });
        toast.error(duplicate ? t('errorDuplicate') : t('errorGeneric'));
        return;
      }
      toast.success(t('created'));
      // A fuzzy match is not a failure — the job is on the board either way
      // (Spec 18 §2). It only changes what the dialog shows on the way out.
      if (duplicateOf) {
        setNotice(duplicateOf);
        return;
      }
      setOpen(false);
      reset();
    });
  }

  const err = (key: keyof CreateFormState) => {
    const code = errors[key];
    return code ? t(code) : undefined;
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          // `prominent` is the empty board's hero CTA (Spec 26 §3.2): one
          // component, two appearances — never a second implementation of the
          // same dialog trigger.
          prominent ? (
            <Button size="lg">
              <PlusIcon />
              {t('trigger')}
            </Button>
          ) : (
            <Button variant="outline">
              <PlusIcon />
              {t('trigger')}
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        {notice ? (
          <DuplicateSaved
            notice={notice}
            onClose={() => {
              setOpen(false);
              reset();
            }}
          />
        ) : (
          <>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <Field id="create-title" label={t('titleLabel')} error={err('title')}>
            <Input
              id="create-title"
              value={form.title}
              placeholder={t('titlePlaceholder')}
              onChange={(e) => set('title', e.target.value)}
              {...NO_AUTOFILL}
              {...describedBy('create-title', err('title'))}
            />
          </Field>

          <Field id="create-company" label={t('companyLabel')} error={err('company')}>
            <Input
              id="create-company"
              value={form.company}
              placeholder={t('companyPlaceholder')}
              onChange={(e) => set('company', e.target.value)}
              {...NO_AUTOFILL}
              {...describedBy('create-company', err('company'))}
            />
          </Field>

          <Field id="create-status" label={t('statusLabel')}>
            <Select value={form.status} onValueChange={(v) => set('status', v as JobStatus)}>
              <SelectTrigger id="create-status" className="w-full">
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

          {/* Everything below is optional — a long required form defeats the
              five-second capture this exists for. */}
          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium">{t('moreDetails')}</summary>
            <div className="mt-3 grid gap-3">
              <Field id="create-url" label={t('urlLabel')} error={err('url')}>
                <Input
                  id="create-url"
                  type="url"
                  inputMode="url"
                  placeholder="https://"
                  value={form.url}
                  onChange={(e) => set('url', e.target.value)}
                  {...NO_AUTOFILL}
                  {...describedBy('create-url', err('url'))}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-3">
                <Field id="create-salary-min" label={t('salaryMinLabel')} error={err('salary_min')}>
                  <Input
                    id="create-salary-min"
                    inputMode="decimal"
                    value={form.salary_min}
                    onChange={(e) => set('salary_min', e.target.value)}
                    {...NO_AUTOFILL}
                    {...describedBy('create-salary-min', err('salary_min'))}
                  />
                </Field>
                <Field id="create-salary-max" label={t('salaryMaxLabel')} error={err('salary_max')}>
                  <Input
                    id="create-salary-max"
                    inputMode="decimal"
                    value={form.salary_max}
                    onChange={(e) => set('salary_max', e.target.value)}
                    {...NO_AUTOFILL}
                    {...describedBy('create-salary-max', err('salary_max'))}
                  />
                </Field>
                <Field id="create-currency" label={t('currencyLabel')} error={err('currency')}>
                  <Input
                    id="create-currency"
                    maxLength={3}
                    placeholder="PLN"
                    value={form.currency}
                    onChange={(e) => set('currency', e.target.value)}
                    {...NO_AUTOFILL}
                    {...describedBy('create-currency', err('currency'))}
                  />
                </Field>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <EnumField
                  id="create-work-mode"
                  label={t('workModeLabel')}
                  unset={t('unset')}
                  value={form.work_mode}
                  options={WORK_MODES}
                  render={(v) => tWork(v)}
                  onChange={(v) => set('work_mode', v)}
                />
                <EnumField
                  id="create-contract-type"
                  label={t('contractTypeLabel')}
                  unset={t('unset')}
                  value={form.contract_type}
                  options={CONTRACT_TYPES}
                  render={(v) => tContract(v)}
                  onChange={(v) => set('contract_type', v)}
                />
                <EnumField
                  id="create-seniority"
                  label={t('seniorityLabel')}
                  unset={t('unset')}
                  value={form.seniority}
                  options={SENIORITIES}
                  render={(v) => tSeniority(v)}
                  onChange={(v) => set('seniority', v)}
                />
              </div>

              <Field id="create-description" label={t('descriptionLabel')}>
                <Textarea
                  id="create-description"
                  rows={4}
                  value={form.description}
                  onChange={(e) => set('description', e.target.value)}
                />
              </Field>
            </div>
          </details>
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline">{t('cancel')}</Button>} />
          <Button onClick={onSubmit} disabled={pending}>
            {pending ? t('submitting') : t('submit')}
          </Button>
        </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * What the dialog becomes after a save that looks like an existing card
 * (Spec 18 §6).
 *
 * It confirms the save first, because that is what happened — a fuzzy match
 * never blocks the write (§2). The resolution itself lives on the card, not
 * here: choosing between merge and keep-both needs the other job's history in
 * front of you, and this dialog does not have it.
 */
function DuplicateSaved({
  notice,
  onClose,
}: {
  notice: DuplicateNotice;
  onClose: () => void;
}) {
  const t = useTranslations('job.create');
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('created')}</DialogTitle>
        <DialogDescription>
          {t('duplicateNotice', { title: notice.title, company: notice.company })}
        </DialogDescription>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">{t('duplicateHint')}</p>
      <DialogFooter>
        <Button onClick={onClose}>{t('done')}</Button>
      </DialogFooter>
    </>
  );
}

/** An optional enum select, with an explicit "not set" choice. */
function EnumField<T extends string>({
  id,
  label,
  unset,
  value,
  options,
  render,
  onChange,
}: {
  id: string;
  label: string;
  unset: string;
  value: string;
  options: readonly T[];
  render: (value: T) => string;
  onChange: (value: string) => void;
}) {
  const UNSET = '__unset__';
  return (
    <Field id={id} label={label}>
      <Select
        value={value === '' ? UNSET : value}
        onValueChange={(v) => onChange(v == null || v === UNSET ? '' : v)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>
            {(v: string | null) => (v == null || v === UNSET ? unset : render(v as T))}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={UNSET}>{unset}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {render(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
