/**
 * The add-job form's own logic (Spec 11 §4), kept out of the component.
 *
 * A form collects **strings**; `JobCreate` wants numbers, enums and nulls. That
 * conversion is where the judgement is — a blank field is not an error, `"12 000"`
 * is a number, and an unparseable salary must not silently become `NaN` or `0` —
 * so it lives here where it is tested, and the dialog stays a rendering concern.
 */

import { JobCreate, type JobStatus } from '@/types/job';

/** Every field as the form holds it: strings, because inputs produce strings. */
export interface CreateFormState {
  title: string;
  company: string;
  status: JobStatus;
  url: string;
  salary_min: string;
  salary_max: string;
  currency: string;
  work_mode: string;
  contract_type: string;
  seniority: string;
  description: string;
}

export const EMPTY_CREATE_FORM: CreateFormState = {
  title: '',
  company: '',
  status: 'saved',
  url: '',
  salary_min: '',
  salary_max: '',
  currency: '',
  work_mode: '',
  contract_type: '',
  seniority: '',
  description: '',
};

/** Catalog keys under `job.create.*`, so the component never holds copy. */
export type CreateErrorKey =
  | 'errorTitleRequired'
  | 'errorCompanyRequired'
  | 'errorUrl'
  | 'errorCurrency'
  | 'errorSalaryOrder'
  | 'errorSalaryNumber';

export type CreateFieldErrors = Partial<Record<keyof CreateFormState, CreateErrorKey>>;

export type CreateFormResult =
  { ok: true; value: JobCreate } | { ok: false; errors: CreateFieldErrors };

/**
 * A money field as typed.
 *
 * `''` is **absent**, not zero — the difference between "this job pays nothing"
 * and "I did not fill this in". Spaces and non-breaking spaces are stripped
 * because `12 000` and `12 000` are what a Polish keyboard produces, and a comma
 * is accepted as a decimal separator for the same reason.
 */
function parseMoney(raw: string): number | null | 'invalid' {
  const cleaned = raw.replace(/[\s ]/g, '').replace(',', '.');
  if (cleaned === '') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return 'invalid';
  return value;
}

/** `''` → null, for the optional enum selects. */
function optional<T extends string>(raw: string): T | null {
  return raw === '' ? null : (raw as T);
}

/**
 * Validate the form and produce a `JobCreate`, or the per-field errors.
 *
 * Field errors are returned as **catalog keys** rather than messages: this module
 * has no locale, and the product is Polish-default, so producing English here and
 * "translating later" is how a form ends up half-English.
 */
export function buildCreatePayload(form: CreateFormState): CreateFormResult {
  const errors: CreateFieldErrors = {};

  if (form.title.trim() === '') errors.title = 'errorTitleRequired';
  if (form.company.trim() === '') errors.company = 'errorCompanyRequired';

  const min = parseMoney(form.salary_min);
  const max = parseMoney(form.salary_max);
  if (min === 'invalid') errors.salary_min = 'errorSalaryNumber';
  if (max === 'invalid') errors.salary_max = 'errorSalaryNumber';
  if (min !== 'invalid' && max !== 'invalid' && min != null && max != null && max < min) {
    errors.salary_max = 'errorSalaryOrder';
  }

  const currency = form.currency.trim();
  if (currency !== '' && currency.length !== 3) errors.currency = 'errorCurrency';

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const parsed = JobCreate.safeParse({
    title: form.title,
    company: form.company,
    status: form.status,
    url: form.url.trim() === '' ? null : form.url.trim(),
    salary_min: min === 'invalid' ? null : min,
    salary_max: max === 'invalid' ? null : max,
    currency: currency === '' ? null : currency,
    work_mode: optional(form.work_mode),
    contract_type: optional(form.contract_type),
    seniority: optional(form.seniority),
    description: form.description.trim() === '' ? null : form.description,
  });

  if (parsed.success) return { ok: true, value: parsed.data };

  // The only rule the field checks above cannot express is the URL's scheme,
  // which `JobCreate` pins (a `javascript:` URL is a script-execution sink, not
  // merely a malformed link). Anything else here is a bug, and surfacing it on
  // the URL field would be a lie — so map only what we can attribute.
  const field = parsed.error.issues[0]?.path[0];
  return {
    ok: false,
    errors: field === 'url' ? { url: 'errorUrl' } : { title: 'errorTitleRequired' },
  };
}
